// Garage — Önbellek laboratuvarının motoru (onbellek-motor.js)
// Şema sayfasındaki dört deneyin hesabı: yazma stratejileri, bellek dolunca kim atılır (LRU / LFU / rastgele), geçersiz
// kılma ve yarış durumu, aynı anda dolan TTL'ler. Sayfanın ana iş parçacığında değil, bir Web Worker'da çalışır (kaydırma ve
// animasyon takılmasın); arayüz onbellek.js'te. DOM'a dokunmaz, Node'da da çalışır.
//
// Bu bir simülasyondur ama algoritmalar gerçek: tahliye, Redis'in kendi yöntemiyle yapılır (tüm anahtarları sıralamak
// yerine 5 rastgele anahtar örneklenir, adaylar 16'lık bir havuzda tutulur; LFU sayacı 8 bitlik, olasılıkla artan ve
// dakikada bir azalan bir sayaçtır). Diğer deneyler olay olay (discrete-event) ilerler. Rastgelelik tohumludur: aynı tohum
// her tarayıcıda aynı sonucu verir. Gecikmeler temsilidir ve Şema'daki simülasyonla aynı aralıklardadır.
(function () {
  'use strict';
  const rastgele = (tohum) => {   // mulberry32
    let s = tohum | 0;
    return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  };
  // Zipf dağılımı: r. sıradaki anahtarın payı 1 / r^us ile orantılı (az sayıda anahtar trafiğin çoğunu alır)
  function zipf(n, us) {
    const c = new Float64Array(n); let t = 0;
    for (let i = 0; i < n; i++) { t += 1 / Math.pow(i + 1, us); c[i] = t; }
    return (u) => { const x = u * t; let a = 0, b = n - 1; while (a < b) { const m = (a + b) >> 1; if (c[m] < x) a = m + 1; else b = m; } return a; };
  }

  // ------------------------------------------------------------------ tahliye (maxmemory-policy)
  const REDIS = { ornek: 5, havuz: 16, lfuIlk: 5, lfuFaktor: 10, lfuAzalma: 1 };   // maxmemory-samples, EVPOOL_SIZE, LFU_INIT_VAL, lfu-log-factor, lfu-decay-time (dk)
  // LFU sayacı (0–255): değer büyüdükçe artma olasılığı düşer; 100 okumada ~10, 1.000'de ~18, 1 milyonda 255
  const lfuArtir = (c, rnd, faktor) => (c >= 255 ? 255 : rnd() < 1 / (Math.max(0, c - REDIS.lfuIlk) * faktor + 1) ? c + 1 : c);
  function tahliyeci(politika, kapasite, rnd) {
    const yer = new Map(), ad = [], son = [], say = [], dk = [];
    let havuz = [], atilan = 0;   // havuz: { k, puan } puana göre artan; en sağdaki en iyi aday
    const sonme = (i, simdi) => Math.max(0, say[i] - Math.floor((simdi - dk[i]) / REDIS.lfuAzalma));
    const puan = (i, t, simdi) => (politika === 'lfu' ? 255 - sonme(i, simdi) : t - son[i]);
    function doldur(t, simdi) {   // evictionPoolPopulate
      for (let j = 0; j < REDIS.ornek; j++) {
        const i = Math.floor(rnd() * ad.length), p = puan(i, t, simdi), dolu = havuz.length >= REDIS.havuz;
        if (havuz.some((x) => x.k === ad[i])) continue;
        let k = 0; while (k < havuz.length && havuz[k].puan < p) k++;
        if (k === 0 && dolu) continue;   // havuzdaki en kötüden de kötü aday
        if (dolu) { havuz.shift(); k--; }
        havuz.splice(k, 0, { k: ad[i], puan: p });
      }
    }
    function cikar(i) {
      const l = ad.length - 1;
      yer.delete(ad[i]);
      if (i !== l) { ad[i] = ad[l]; son[i] = son[l]; say[i] = say[l]; dk[i] = dk[l]; yer.set(ad[i], i); }
      ad.pop(); son.pop(); say.pop(); dk.pop(); atilan++;
    }
    function at(t, simdi) {
      if (politika === 'rastgele') { cikar(Math.floor(rnd() * ad.length)); return; }
      for (;;) {
        doldur(t, simdi);
        while (havuz.length) { const a = havuz.pop(), i = yer.get(a.k); if (i !== undefined) { cikar(i); return; } }   // artık bellekte olmayan aday atlanır
      }
    }
    return {
      // Anahtarı oku: isabetse true; değilse (gerekirse yer açıp) yaz ve false
      oku(k, t, simdi) {
        const i = yer.get(k);
        if (i !== undefined) { son[i] = t; say[i] = lfuArtir(sonme(i, simdi), rnd, REDIS.lfuFaktor); dk[i] = simdi; return true; }
        if (ad.length >= kapasite) at(t, simdi);
        yer.set(k, ad.length); ad.push(k); son.push(t); say.push(REDIS.lfuIlk); dk.push(simdi);
        return false;
      },
      icerik: () => ad,
      atilan: () => atilan
    };
  }

  // Erişim deseni: 20 dakika, dakikada 1.000 kullanıcı isteği, 1.000 anahtar
  const DK = 20, HIZ = 1000, ANAHTAR = 1000;
  function erisimIzi(desen, tohum) {
    const rnd = rastgele(tohum), z = zipf(ANAHTAR, 1), k = [], kul = [], dk = [];
    const TOPLU = 3000, T0 = 8, T1 = 11;   // toplu iş: 8.–11. dakikalar arasında 3.000 soğuk kayıt birer kez okunur
    let toplu = 0;
    for (let i = 0; i < DK * HIZ; i++) {
      const t = i / HIZ;
      if (desen === 'tarama') { const hedef = Math.min(TOPLU, Math.max(0, (t - T0) / (T1 - T0) * TOPLU)); while (toplu < hedef) { k.push(ANAHTAR + toplu++); kul.push(0); dk.push(Math.floor(t)); } }
      let a = z(rnd());
      if (desen === 'dongu') a = i % 250;                                   // 250 kaydı baştan sona, tekrar tekrar okuyan bir iş
      else if (desen === 'kayma' && t >= 10) a = (a + 500) % ANAHTAR;       // 10. dakikada ilgi bambaşka anahtarlara kayar
      k.push(a); kul.push(1); dk.push(Math.floor(t));
    }
    return { desen, k, kul, dk, olay: desen === 'tarama' ? [T0, T1] : desen === 'kayma' ? [10, 10] : null };
  }
  // Bir politikayı iz üzerinde çalıştır: son 1 dakikanın isabet oranı (100 istekte bir nokta) ve belleğin içi
  const ADIM = 100, PENCERE = 1000;
  function tahliyeCalistir(politika, iz, kapasite, tohum) {
    const o = tahliyeci(politika, kapasite, rastgele(tohum + 7919)), son = new Uint8Array(PENCERE);
    let n = 0, isabet = 0, pencerede = 0;
    const oran = [], ic = [];
    for (let j = 0; j < iz.k.length; j++) {
      const h = o.oku(iz.k[j], j, iz.dk[j]);
      if (!iz.kul[j]) continue;   // oran yalnız kullanıcı isteklerinin
      const y = n % PENCERE;
      if (n >= PENCERE) pencerede -= son[y];
      son[y] = h ? 1 : 0; pencerede += son[y]; isabet += son[y]; n++;
      if (n % ADIM === 0) {
        oran.push(pencerede / Math.min(n, PENCERE));
        const s = [0, 0, 0, 0], kaydi = iz.desen === 'kayma' && n / HIZ >= 10;
        o.icerik().forEach((a) => { const r = a >= ANAHTAR ? -1 : iz.desen === 'dongu' ? 100 : kaydi ? (a + 500) % ANAHTAR : a; s[r < 0 ? 3 : r < 50 ? 0 : r < 200 ? 1 : 2]++; });
        ic.push(s);
      }
    }
    return { politika, oran, ic, isabet: isabet / n, db: n - isabet, atilan: o.atilan() };
  }

  // ------------------------------------------------------------------ olay kuyruğu (ikili yığın)
  function olaylar() {
    const h = []; let sira = 0;
    const once = (a, b) => a.t < b.t || (a.t === b.t && a.s < b.s);
    return {
      ekle(t, f) { let i = h.push({ t, s: sira++, f }) - 1; while (i > 0) { const p = (i - 1) >> 1; if (once(h[i], h[p])) { const x = h[i]; h[i] = h[p]; h[p] = x; i = p; } else break; } },
      calistir() {
        while (h.length) {
          const e = h[0], l = h.pop();
          if (h.length) { h[0] = l; let i = 0; for (;;) { const a = 2 * i + 1, b = a + 1; let m = i; if (a < h.length && once(h[a], h[m])) m = a; if (b < h.length && once(h[b], h[m])) m = b; if (m === i) break; const x = h[i]; h[i] = h[m]; h[m] = x; i = m; } }
          e.f(e.t);
        }
      }
    };
  }
  const yuzdelik = (l, p) => { if (!l.length) return 0; const s = Float64Array.from(l).sort(); return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))]; };
  // Gecikmeler (ms): Şema'daki simülasyonla aynı aralıklar. Redis 0,3–1,2 · MSSQL okuma 18–46 · yazma bunun 1,4 katı
  const redisMs = (r) => 0.3 + r() * 0.9, dbOku = (r) => 18 + r() * 28, dbYaz = (r) => (18 + r() * 28) * 1.4;

  // ------------------------------------------------------------------ yazma stratejileri
  // 60 saniyede 12.000 istek (saniyede 200), 500 kullanıcı, TTL 30 sn. Üç strateji aynı istek dizisini aynı gecikmelerle görür.
  const YAZ = { n: 12000, hiz: 200, anahtar: 500, ttl: 30000, bosalt: 1000 };
  function yazmaIzi(oran, tohum) {
    const r = rastgele(tohum), z = zipf(YAZ.anahtar, 1), iz = []; let t = 0;
    for (let i = 0; i < YAZ.n; i++) { t += -Math.log(1 - r()) * 1000 / YAZ.hiz; iz.push({ t, k: z(r()), yaz: r() < oran, r1: redisMs(r), r2: redisMs(r), o: dbOku(r), w: dbYaz(r) }); }
    return iz;
  }
  function yazmaCalistir(strateji, iz) {
    const q = olaylar(), K = YAZ.anahtar;
    const dbS = new Int32Array(K), onay = new Int32Array(K), cS = new Int32Array(K).fill(-1), cX = new Float64Array(K);
    let surum = 0, isabet = 0, iska = 0, dbO = 0, dbY = 0, gidis = 0, bayat = 0, bekleyen = 0, enCok = 0, alan = 0, sonT = 0;
    const yazMs = [], okuMs = [], kirli = new Map();
    const say = (t, d) => { alan += bekleyen * (t - sonT); sonT = t; bekleyen += d; if (bekleyen > enCok) enCok = bekleyen; };
    iz.forEach((x) => q.ekle(x.t, (t0) => {
      if (!x.yaz) {   // okuma: üç stratejide de aynı (GET → ıskada SELECT → SET)
        const gerek = onay[x.k];
        q.ekle(t0 + x.r1, (t1) => {
          if (cS[x.k] >= 0 && cX[x.k] > t1) { isabet++; if (cS[x.k] < gerek) bayat++; okuMs.push(x.r1); return; }
          iska++; dbO++;
          let s = 0;
          q.ekle(t1 + x.o / 2, () => { s = dbS[x.k]; });
          q.ekle(t1 + x.o + x.r2, (t3) => { if (!kirli.has(x.k)) { cS[x.k] = s; cX[x.k] = t3 + YAZ.ttl; } if (s < gerek) bayat++; okuMs.push(x.r1 + x.o + x.r2); });
        });
        return;
      }
      if (strateji === 'behind') {   // yalnız Redis'e yaz + kuyruğa ekle; veritabanı sonra, toplu
        q.ekle(t0 + x.r1, () => { cS[x.k] = ++surum; cX[x.k] = Infinity; });
        q.ekle(t0 + x.r1 + x.r2, (t2) => { onay[x.k] = Math.max(onay[x.k], cS[x.k]); const p = kirli.get(x.k) || { adet: 0 }; p.adet++; kirli.set(x.k, p); say(t2, 1); yazMs.push(x.r1 + x.r2); });
        return;
      }
      q.ekle(t0 + x.w, (t1) => {   // önce veritabanı
        dbY++; gidis++; const s = ++surum; dbS[x.k] = s;
        q.ekle(t1 + x.r1, (t2) => {
          if (strateji === 'aside') cS[x.k] = -1;                       // DEL
          else { cS[x.k] = s; cX[x.k] = t2 + YAZ.ttl; }                 // SET
          onay[x.k] = Math.max(onay[x.k], s); yazMs.push(x.w + x.r1);
        });
      });
    }));
    if (strateji === 'behind') {
      const son = iz[iz.length - 1].t + 2 * YAZ.bosalt, r = rastgele(4242);
      for (let t = YAZ.bosalt; t <= son; t += YAZ.bosalt) q.ekle(t, (t0) => {
        if (!kirli.size) return;
        const parti = [...kirli.entries()].map(([k, p]) => [k, p.adet, cS[k]]); kirli.clear();
        q.ekle(t0 + dbYaz(r), (t1) => { gidis++; let n = 0; parti.forEach(([k, adet, s]) => { dbS[k] = Math.max(dbS[k], s); dbY++; n += adet; if (!kirli.has(k)) cX[k] = t1 + YAZ.ttl; }); say(t1, -n); });
      });
    }
    q.calistir();
    return { strateji, yazma: yazMs.length, okuma: okuMs.length, yazP50: yuzdelik(yazMs, 0.5), yazP95: yuzdelik(yazMs, 0.95), okuP50: yuzdelik(okuMs, 0.5), okuP95: yuzdelik(okuMs, 0.95),
      isabet: isabet / (isabet + iska), dbOkuma: dbO, dbYazma: dbY, gidis, bayat, riskEnCok: enCok, riskOrt: sonT ? alan / sonT : 0 };
  }

  // ------------------------------------------------------------------ geçersiz kılma: tek sıcak anahtar, okuyanlar ve yazan yarışır
  // Saniyede 20 okuma, ortalama 5 saniyede bir yazma, 1.000 yazma, TTL 30 sn. Bayat okuma: okuma başlamadan önce onaylanmış
  // bir yazmadan daha eski değerin dönmesi.
  const YARIS = { yazma: 1000, okumaHizi: 20, yazmaAra: 5000, ttl: 30000 };
  function yarisCalistir(strateji, tohum) {
    const q = olaylar(), r1 = rastgele(tohum), r2 = rastgele(tohum + 1), rl = rastgele(tohum + 2);
    let dbS = 0, onay = 0, c = null, kiraNo = 0, okuma = 0, bayat = 0, isabet = 0, yazilan = 0, onayT = 0;
    const kotu = new Map();   // yazma sürümü → ilk ve son bayat okuma
    const gec = (gerek, gerekT, s, t) => { if (s >= gerek) return; bayat++; const x = kotu.get(gerek); if (x) x.son = t; else kotu.set(gerek, { ilk: gerekT, son: t }); };
    const okuBas = (t0) => {
      okuma++;
      const gerek = onay, gerekT = onayT;
      q.ekle(t0 + redisMs(rl), (t) => {
        if (c && c.x > t && !c.kira) { isabet++; gec(gerek, gerekT, c.s, t); return; }
        const kira = strateji === 'kira' && !(c && c.x > t) ? ++kiraNo : 0;
        if (kira) c = { kira, x: t + 5000 };                             // SET anahtar belirteç NX EX 5
        const d = dbOku(rl); let s = 0;
        q.ekle(t + d / 2, () => { s = dbS; });
        q.ekle(t + d + redisMs(rl), (t2) => {
          if (strateji !== 'kira') c = { s, x: t2 + YARIS.ttl };
          else if (kira && c && c.kira === kira) c = { s, x: t2 + YARIS.ttl };   // SET … IFEQ belirteç: DEL araya girdiyse yazılmaz
          gec(gerek, gerekT, s, t2);
        });
      });
      if (yazilan < YARIS.yazma) q.ekle(t0 - Math.log(1 - r1()) * 1000 / YARIS.okumaHizi, okuBas);
    };
    const yazBas = (t0) => {
      yazilan++;
      const bitir = (t) => { onay = dbS; onayT = t; };
      const guncelle = (t, sonra) => q.ekle(t + dbYaz(rl), (t2) => { dbS++; sonra(t2); });
      if (strateji === 'once') q.ekle(t0 + redisMs(rl), (t) => { c = null; guncelle(t, bitir); });                         // DEL → UPDATE
      else if (strateji === 'ttl') guncelle(t0, bitir);                                                                   // yalnız UPDATE
      else guncelle(t0, (t) => q.ekle(t + redisMs(rl), (t2) => { c = null; bitir(t2); }));                                // UPDATE → DEL
      if (yazilan < YARIS.yazma) q.ekle(t0 - Math.log(1 - r2()) * YARIS.yazmaAra, yazBas);
    };
    q.ekle(0, okuBas); q.ekle(2500, yazBas); q.calistir();
    let enUzun = 0, bayatYazma = 0;
    kotu.forEach((x) => { const s = x.son - x.ilk; if (s > 100) bayatYazma++; if (s > enUzun) enUzun = s; });   // 100 ms'den kısa süren, yoldaki okumalar sayılmaz
    return { strateji, okuma, bayat, bayatOran: bayat / okuma, isabet: isabet / okuma, yazma: yazilan, bayatYazma, enUzun };
  }

  // ------------------------------------------------------------------ aynı anda dolan TTL'ler (cache avalanche) ve jitter
  // 1.000 anahtar yayından hemen sonra birlikte ısıtılır, TTL 60 sn; saniyede 400 okuma. Saniye başına veritabanı sorgusu sayılır.
  const DALGA = { anahtar: 1000, hiz: 400, ttl: 60, sure: 300 };
  function dalgaCalistir(jitter, tohum) {
    const r = rastgele(tohum), j = rastgele(tohum + 1), x = new Float64Array(DALGA.anahtar), sn = new Array(DALGA.sure).fill(0);
    const omur = () => DALGA.ttl * (1 + (j() * 2 - 1) * jitter);
    for (let k = 0; k < DALGA.anahtar; k++) x[k] = k / DALGA.anahtar + omur();   // ısıtma 1 saniye sürer
    let t = 1;
    for (;;) {
      t += -Math.log(1 - r()) / DALGA.hiz;
      if (t >= DALGA.sure) break;
      const k = Math.floor(r() * DALGA.anahtar);
      if (x[k] <= t) { sn[Math.floor(t)]++; x[k] = t + 0.03 + omur(); }
    }
    return { jitter, sn, tepe: Math.max(...sn), toplam: sn.reduce((a, b) => a + b, 0) };
  }

  // ------------------------------------------------------------------ deneyler: arayüzün istediği dört iş
  const DENEY = {
    yazma: (a) => { const iz = yazmaIzi(a.oran, a.tohum); return ['aside', 'through', 'behind'].map((s) => yazmaCalistir(s, iz)); },
    tahliye: (a) => { const iz = erisimIzi(a.desen, a.tohum); return { olay: iz.olay, sonuc: ['lru', 'lfu', 'rastgele'].map((p) => tahliyeCalistir(p, iz, a.kapasite, a.tohum)) }; },
    bayat: (a) => ['once', 'sonra', 'kira', 'ttl'].map((s) => yarisCalistir(s, a.tohum)),
    dalga: (a) => [0, a.jitter].map((j) => dalgaCalistir(j, a.tohum))
  };
  if (typeof window === 'undefined' && typeof self !== 'undefined' && self.postMessage) {   // işçide: { id, deney, ayar } → { id, ok, r }
    self.onmessage = (e) => {
      const m = e.data || {};
      try { self.postMessage({ id: m.id, ok: true, r: DENEY[m.deney](m.ayar) }); }
      catch (err) { self.postMessage({ id: m.id, ok: false, error: String((err && err.message) || err) }); }
    };
  } else window.GarageOnbellekMotor = { DENEY, rastgele, zipf, lfuArtir, tahliyeci, erisimIzi, tahliyeCalistir, yazmaIzi, yazmaCalistir, yarisCalistir, dalgaCalistir, REDIS, YAZ, YARIS, DALGA, DK, HIZ, ANAHTAR, ADIM };
})();
