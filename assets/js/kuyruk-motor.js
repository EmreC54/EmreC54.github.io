// Garage — Kuyruk laboratuvarının motoru (kuyruk-motor.js)
// Kontrol Odası'ndaki beş deneyin hesabı: ani yük, doluluk ve bekleme, teslim garantisi, zehirli mesaj, mesaj sırası.
// Sayfanın ana iş parçacığında değil, bir Web Worker'da çalışır; arayüz kuyruk.js'te. DOM'a dokunmaz, Node'da da çalışır.
//
// Kurallar belgelerden: RabbitMQ'da requeue: true ile geri verilen mesaj kuyruktaki eski yerine, yani başa döner; ack'ten önce
// çöken tüketicinin mesajı yeniden teslim edilir; Kafka'da aynı anahtar aynı bölüme gider ve bir bölümü tek tüketici okur;
// KEDA kuyruğa 30 saniyede bir bakar. Doluluk deneyi ayrıca kuyruk kuramının formülüyle (Erlang C, Allen–Cunneen) karşılaştırılır.
// Rastgelelik tohumludur: aynı tohum her tarayıcıda aynı sonucu verir. Gelen mesajlar bütün stratejilerde birebir aynıdır.
(function () {
  'use strict';
  const rastgele = (tohum) => {   // mulberry32
    let s = tohum | 0;
    return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  };
  const ustel = (rnd, ort) => -Math.log(1 - rnd()) * ort;   // Poisson gelişlerinin arası
  const logn = (rnd, ort, sigma) => ort * Math.exp(-sigma * sigma / 2 + sigma * Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()));   // ortalaması "ort"
  const yuzdelik = (a, p) => { if (!a.length) return 0; const b = Float64Array.from(a).sort(); return b[Math.min(b.length - 1, Math.ceil(p * b.length) - 1)]; };

  // Olay kuyruğu: zamana göre ikili yığın; aynı anda olanlar eklenme sırasıyla işlenir
  function olaylar() {
    const h = []; let sira = 0, simdi = 0;
    const once = (a, b) => a.t < b.t || (a.t === b.t && a.s < b.s);
    return {
      simdi: () => simdi,
      ekle(t, f) {
        const e = { t, s: sira++, f }; let i = h.length; h.push(e);
        while (i > 0) { const u = (i - 1) >> 1; if (!once(e, h[u])) break; h[i] = h[u]; i = u; }
        h[i] = e;
      },
      calis(son) {
        while (h.length && h[0].t <= son) {
          const e = h[0], l = h.pop();
          if (h.length) { let i = 0; const n = h.length; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && once(h[c + 1], h[c])) c++; if (!once(h[c], l)) break; h[i] = h[c]; i = c; } h[i] = l; }
          simdi = e.t; e.f();
        }
        simdi = son;
      }
    };
  }
  // Baştan alınan, sona eklenen dizi
  const sira = () => { let a = [], b = 0; return { ekle: (x) => { a.push(x); }, al: () => { const x = a[b++]; if (b > 4096) { a = a.slice(b); b = 0; } return x; }, bak: () => a[b], boy: () => a.length - b }; };

  // ------------------------------------------------------------------ 1 · ani yük
  // Normalde saniyede 20 iş; 60. saniyede yük artar. Her iş ortalama 100 ms sürer, yani bir işçi saniyede 10 iş bitirir.
  const YUK = { taban: 20, is: 100, bas: 60, bit: 120, son: 720, sabir: 5000, kontrol: 30, acilis: 20, hedef: 50, inis: 300 };
  function yukCalistir({ yuk, isci }, strateji, tohum) {
    const O = olaylar(), rg = rastgele(tohum), rs = rastgele(tohum * 31 + 7), N = YUK.son, Q = sira();
    const kat = yuk === 'kalici' ? 3 : +yuk, hiz = (t) => YUK.taban * (t >= YUK.bas && (yuk === 'kalici' || t < YUK.bit) ? kat : 1);
    const boy = new Float64Array(N), yas = new Float64Array(N), isciSn = new Float64Array(N), sureler = [], bekleyis = [];
    let n = isci, mesgul = 0, bekleyen = 0, gelen = 0, kayip = 0, hedefIsci = isci, azaldi = null;
    const calis = () => {
      while (mesgul < n && Q.boy()) {
        const m = Q.al(); if (m.vaz) continue;
        bekleyen--; mesgul++; m.basladi = true;
        const is = logn(rs, YUK.is, 0.5);
        O.ekle(O.simdi() + is, () => { mesgul--; const s = O.simdi() - m.t; sureler.push(s); if (strateji === 'yok') bekleyis.push(s); calis(); });
      }
    };
    (function gelis(t) {
      if (t >= N * 1000) return;
      O.ekle(t, () => {
        const m = { t, vaz: false, basladi: false }; gelen++; bekleyen++; Q.ekle(m);
        if (strateji === 'yok') O.ekle(t + YUK.sabir, () => { if (!m.basladi) { m.vaz = true; bekleyen--; kayip++; bekleyis.push(YUK.sabir); } });   // kullanıcı 5 sn bekler, sonra hata alır
        else bekleyis.push(5);   // yalnız kuyruğa yazmanın süresi: 202 Accepted
        calis();
        gelis(t + ustel(rg, 1000 / hiz(t / 1000)));
      });
    })(ustel(rg, 1000 / YUK.taban));
    for (let s = 0; s < N; s++) O.ekle(s * 1000 + 999, () => { while (Q.boy() && Q.bak().vaz) Q.al(); boy[s] = bekleyen; yas[s] = Q.boy() ? (O.simdi() - Q.bak().t) / 1000 : 0; isciSn[s] = n; });
    // Otomatik ölçekleme: 30 sn'de bir kuyruğa bak, işçi başına 50 mesaj hedefle; yeni işçi 20 sn'de hazır; azaltmak için 5 dk bekle
    if (strateji === 'oto') for (let s = YUK.kontrol; s < N; s += YUK.kontrol) O.ekle(s * 1000, () => {
      const ist = Math.max(isci, Math.min(isci * 4, Math.ceil(bekleyen / YUK.hedef)));
      if (ist > hedefIsci) { hedefIsci = ist; azaldi = null; O.ekle(O.simdi() + YUK.acilis * 1000, () => { n = Math.max(n, ist); calis(); }); }
      else if (ist < hedefIsci) { if (azaldi == null) azaldi = s; else if (s - azaldi >= YUK.inis) { hedefIsci = n = ist; azaldi = null; } } else azaldi = null;
    });
    O.calis(N * 1000);
    let normal = null; const b0 = yuk === 'kalici' ? YUK.bas : YUK.bit;
    if (yuk !== 'kalici' || strateji === 'oto') for (let s = b0; s + 10 <= N; s++) { let ok = true; for (let j = s; j < s + 10; j++) if (boy[j] > isci * 2) { ok = false; break; } if (ok) { normal = s - b0; break; } }
    if (yuk === 'kalici' && strateji !== 'yok' && boy[N - 1] > 200) normal = null;
    return { strateji, boy, yas, isciSn, gelen, kayip, bekle95: yuzdelik(bekleyis, .95), is95: yuzdelik(sureler, .95), enUzun: Math.max(...boy), enYas: Math.max(...yas), normal, sonda: boy[N - 1], enIsci: Math.max(...isciSn) };
  }

  // ------------------------------------------------------------------ 2 · doluluk ve bekleme
  const IS = 100, CV2 = { sabit: 0, normal: 1, cok: 3.88 };
  // cok: 10 işten 9'u ortalama 60 ms, biri 460 ms (ortalama yine 100 ms)
  const isSuresi = { sabit: () => IS, normal: (r) => ustel(r, IS), cok: (r) => ustel(r, r() < 0.1 ? 460 : 60) };
  function erlangC(c, a) { let b = 1; for (let k = 1; k <= c; k++) b = a * b / (k + a * b); const ro = a / c; return b / (1 - ro + ro * b); }   // bekleme olasılığı
  const formul = (c, ro, tur) => (ro <= 0 ? 0 : erlangC(c, c * ro) * IS / (c * (1 - ro)) * (1 + CV2[tur]) / 2);   // ortalama bekleme, ms (Allen–Cunneen)
  function dolulukOlc(c, ro, tur, tohum) {   // tek kuyruk, c işçi: her iş, ilk boşalan işçiye gider
    const r = rastgele(tohum), N = ro >= 0.9 ? 600000 : 150000, bos = new Float64Array(c), ISIN = N * 0.05, ornek = [], sure = isSuresi[tur];
    let t = 0, w = 0, k = 0;
    for (let i = 0; i < N; i++) {
      t += ustel(r, IS / (c * ro));
      let j = 0; for (let x = 1; x < c; x++) if (bos[x] < bos[j]) j = x;
      const b = Math.max(t, bos[j]); bos[j] = b + sure(r);
      if (i >= ISIN) { w += b - t; k++; if (i % 10 === 0) ornek.push(b - t); }
    }
    return { ro, bekle: w / k, p99: yuzdelik(ornek, .99) };
  }
  const NOKTA = [0.5, 0.6, 0.7, 0.8, 0.9, 0.95], EGRI = Array.from({ length: 98 }, (_, i) => i / 100);

  // ------------------------------------------------------------------ 3 · teslim garantisi: çökme en kötü yere denk gelirse
  function teslimCalistir(gonderen, alan, p, tohum) {
    const r = rastgele(tohum), N = 10000, s = { gonderen, alan, kayip: 0, cift: 0, hayalet: 0, dogru: 0 };
    for (let i = 0; i < N; i++) {
      let siparis = true, kopya = 1, etki = 0;
      if (gonderen === 'db') { if (r() < p) kopya = 0; }   // COMMIT oldu, mesaj gönderilmeden süreç çöktü
      else if (gonderen === 'kuyruk') { if (r() < p) siparis = false; }   // mesaj gitti, COMMIT'ten önce süreç çöktü
      else while (r() < p) kopya++;   // outbox: gönderdi, "gönderildi" diye işaretleyemeden çöktü; aynı mesajı yeniden gönderir
      for (let k = 0; k < kopya; k++) {
        if (alan === 'otomatik') { if (r() >= p) etki++; continue; }   // mesaj teslim edildiği an silindi; iş sırasında çökerse gitti
        for (;;) {
          if (r() < p) continue;   // iş bitmeden çöktü: işlem geri alındı, mesaj yeniden teslim edildi
          if (alan === 'sonra' || !etki) etki++;   // "kimlik": bu mesajı daha önce işlediyse atlar
          if (r() < p) continue;   // iş bitti, ack gitmeden çöktü: mesaj yeniden teslim edildi
          break;
        }
      }
      if (!siparis) { if (etki) s.hayalet++; } else if (!etki) s.kayip++; else if (etki > 1) s.cift++; else s.dogru++;
    }
    return s;
  }

  // ------------------------------------------------------------------ 4 · zehirli mesaj
  const ZEHIR = { hiz: 50, isci: 8, is: 100, sure: 600, oran: 0.001, kesinti: [120, 150], ara: [5000, 30000, 120000], deneme: 3 };
  function zehirCalistir(sorun, politika, tohum) {
    const O = olaylar(), rg = rastgele(tohum), rs = rastgele(tohum * 31 + 7), N = ZEHIR.sure, Q = sira(), bas = [];   // bas: requeue ile kuyruğun başına dönenler, eskiden yeniye
    const iyi = new Float64Array(N), boy = new Float64Array(N), tutsak = new Float64Array(N), dlqSn = new Float64Array(N), s = { politika, gelen: 0, biten: 0, bosa: 0, dlqSaglam: 0, dlqZehir: 0 };
    const kapali = () => { const t = O.simdi() / 1000; return sorun === 'kesinti' && t >= ZEHIR.kesinti[0] && t < ZEHIR.kesinti[1]; };
    const isler = new Array(ZEHIR.isci).fill(null);
    const basaKoy = (m) => { let i = bas.length; while (i > 0 && bas[i - 1].id > m.id) i--; bas.splice(i, 0, m); };
    function olmadi(m) {
      s.bosa++; m.deneme++;
      if (politika === 'basa') basaKoy(m);
      else if (politika === 'sona') Q.ekle(m);
      else if (politika === 'dlq') { if (m.deneme < ZEHIR.deneme) basaKoy(m); else dlq(m); }
      else { const ara = ZEHIR.ara[m.deneme - 1]; if (ara) O.ekle(O.simdi() + ara, () => { Q.ekle(m); calis(); }); else dlq(m); }
    }
    const dlq = (m) => { if (m.zehir) s.dlqZehir++; else s.dlqSaglam++; };
    function calis() {
      for (let i = 0; i < isler.length; i++) if (!isler[i]) {
        const m = bas.length ? bas.shift() : Q.boy() ? Q.al() : null; if (!m) return;
        isler[i] = m;
        O.ekle(O.simdi() + logn(rs, ZEHIR.is, 0.4), () => {
          isler[i] = null;
          if (m.zehir || kapali()) olmadi(m); else { s.biten++; const sn = Math.floor(O.simdi() / 1000); if (sn < N) iyi[sn]++; }
          calis();
        });
      }
    }
    let id = 0;
    (function gelis(t) {
      if (t >= N * 1000) return;
      O.ekle(t, () => { const z = rg() < ZEHIR.oran, m = { id: id++, t, zehir: sorun === 'zehir' && z, deneme: 0 }; if (!m.zehir) s.gelen++; Q.ekle(m); calis(); gelis(t + ustel(rg, 1000 / ZEHIR.hiz)); });
    })(ustel(rg, 1000 / ZEHIR.hiz));
    for (let k = 0; k < N; k++) O.ekle(k * 1000 + 999, () => { boy[k] = Q.boy() + bas.length; tutsak[k] = isler.filter((m) => m && (m.zehir || kapali())).length; dlqSn[k] = s.dlqSaglam + s.dlqZehir; });
    O.calis(N * 1000);
    let dolu = null; for (let k = 0; k + 5 < N; k++) if (tutsak[k] === ZEHIR.isci && tutsak[k + 5] === ZEHIR.isci) { dolu = k; break; }
    return Object.assign(s, { iyi, boy, tutsak, dlqSn, sonda: boy[N - 1], enUzun: Math.max(...boy), dolu });
  }

  // ------------------------------------------------------------------ 5 · mesaj sırası
  // Her siparişin 4 olayı var (oluşturuldu, ödendi, hazırlandı, kargolandı), aralarında ortalama "ara" ms. İşçiler ortalama yarı dolu.
  const SIRA = { is: 100, sure: 300, olay: 4 };
  function siraCalistir({ isci, buyuk, ara }, strateji, tohum) {
    const O = olaylar(), rg = rastgele(tohum), rs = rastgele(tohum * 31 + 7), N = SIRA.sure, hiz = isci * 5 / SIRA.olay;   // sipariş/sn
    const Q = strateji === 'ortak' ? [sira()] : Array.from({ length: isci }, sira), mesgul = new Array(isci).fill(false), gorev = new Float64Array(isci);
    const enGeri = new Float64Array(N), bekle = [], siparisler = [], blok = [];
    const karistir = (x) => { let h = Math.imul(x ^ 0x9E3779B9, 0x85EBCA6B); h ^= h >>> 13; h = Math.imul(h, 0xC2B2AE35); return ((h ^ (h >>> 16)) >>> 0) % isci; };
    function calis(i) {
      const q = Q[strateji === 'ortak' ? 0 : i]; if (mesgul[i] || !q.boy()) return;
      const m = q.al(), t = O.simdi(), is = logn(rs, SIRA.is, 0.6); mesgul[i] = true; bekle.push(t - m.t); m.s.basla[m.k] = t;
      blok.push([i, t, t + is, m.s.id, m.k]);
      O.ekle(t + is, () => { mesgul[i] = false; gorev[i] += is; m.s.bitti[m.k] = O.simdi(); calis(i); });
    }
    let id = 0;
    (function gelis(t) {
      if (t >= N * 1000) return;
      O.ekle(t, () => {
        const s = { id: id++, buyuk: rg() < buyuk, basla: [], bitti: [], t }, m0 = Math.floor(rg() * 1000); siparisler.push(s);
        const bolum = strateji === 'ortak' ? 0 : strateji === 'siparis' ? karistir(s.id) : s.buyuk ? 0 : karistir(m0 + 7);
        let g = t; for (let k = 0; k < SIRA.olay; k++) { const gg = g; O.ekle(gg, () => { Q[bolum].ekle({ t: gg, s, k }); if (strateji === 'ortak') { for (let i = 0; i < isci; i++) if (!mesgul[i]) { calis(i); break; } } else calis(bolum); }); g += ustel(rg, ara); }
        gelis(t + ustel(rg, 1000 / hiz));
      });
    })(ustel(rg, 1000 / hiz));
    for (let k = 0; k < N; k++) O.ekle(k * 1000 + 999, () => { enGeri[k] = Math.max(...Q.map((q) => q.boy())); });
    O.calis(N * 1000);
    // Sırası bozulan: sonraki bir olayı, öncekinden önce biten sipariş
    const tam = siparisler.filter((s) => s.bitti.filter((x) => x != null).length === SIRA.olay), bozuk = (s) => s.bitti.some((x, k) => k && x < s.bitti[k - 1]);
    const dolu = gorev.map((g) => g / (N * 1000));
    return { strateji, bozuk: tam.filter(bozuk).length / tam.length, siparis: tam.length, bekleOrt: bekle.reduce((a, b) => a + b, 0) / bekle.length, bekle99: yuzdelik(bekle, .99), enGeri, sonda: enGeri[N - 1], dolu: [Math.min(...dolu), Math.max(...dolu)], blok, tam };
  }
  // Şemada gösterilecek sipariş: bütün olayları kısa bir aralığa sığan bir sipariş; yoksa art arda gelen iki olayı en yakın olan.
  // Sırası bozulmuş (ve bozulduğu gözle görülen) olanlar önce gelir. a: ortak kuyruktaki, b: bölümlü kuyruktaki siparişler → [sipariş, ilk olay, son olay]
  function siparisSec(a, b) {
    const diger = new Map(b.map((s) => [s.id, s])), ters = (s, k) => s.bitti[k - 1] - s.bitti[k] > 25;
    let en = null, ep = Infinity;
    const bak = (s, k0, k1, ceza) => {
      const y = diger.get(s.id); if (!y) return;
      let t0 = Infinity, t1 = 0; for (let k = k0; k <= k1; k++) { t0 = Math.min(t0, s.basla[k], y.basla[k]); t1 = Math.max(t1, s.bitti[k], y.bitti[k]); }
      const p = Math.max(450, t1 - t0) + ceza; if (p < ep) { ep = p; en = [s.id, k0, k1]; }
    };
    a.forEach((s) => {
      if (s.buyuk || s.t < 15000) return;
      const orta = ters(s, 2), kenar = ters(s, 1) || ters(s, 3);
      bak(s, 0, SIRA.olay - 1, orta ? 0 : kenar ? 100 : 1e6);
      for (let k = 1; k < SIRA.olay; k++) bak(s, k - 1, k, ters(s, k) ? 700 : 1e6 + 700);   // yalnız iki olay: bütünü sığmıyorsa
    });
    return en;
  }

  // ------------------------------------------------------------------ deneyler (arayüzün çağırdığı)
  const DENEY = {
    yuk: (a) => ({ olay: a.yuk === 'kalici' ? [YUK.bas, YUK.son] : [YUK.bas, YUK.bit], sonuc: ['yok', 'sabit', 'oto'].map((s) => yukCalistir(a, s, a.tohum)) }),
    doluluk: ({ tur, tohum }) => ({ egri: [1, 4, 16].map((c) => ({ c, formul: EGRI.map((ro) => formul(c, ro, tur)), olculen: NOKTA.map((ro, i) => dolulukOlc(c, ro, tur, tohum * 101 + c * 7 + i)) })) }),
    teslim: ({ cokme, tohum }) => ['db', 'kuyruk', 'outbox'].map((g, i) => ['otomatik', 'sonra', 'kimlik'].map((a, j) => teslimCalistir(g, a, cokme, tohum * 13 + i * 3 + j))),
    zehir: ({ sorun, tohum }) => ({ olay: sorun === 'kesinti' ? ZEHIR.kesinti : null, sonuc: ['basa', 'sona', 'dlq', 'aralikli'].map((p) => zehirCalistir(sorun, p, tohum)) }),
    sira(a) {
      const r = ['ortak', 'siparis', 'musteri'].map((x) => siraCalistir(a, x, a.tohum)), [id, k0, k1] = siparisSec(r[0].tam, r[1].tam), t = [];
      r.slice(0, 2).forEach((x) => { const s = x.tam.find((y) => y.id === id); for (let k = k0; k <= k1; k++) t.push(s.basla[k], s.bitti[k]); });   // ilk iki şemada görünecek aralık
      const t0 = Math.min(...t) - 120, t1 = Math.max(...t) + 120;
      return { aralik: [t0, t1], secili: [id, k0, k1], sonuc: r.map(({ tam, blok, ...x }) => Object.assign(x, { blok: blok.filter((b) => b[2] > t0 && b[1] < t1) })) };
    }
  };

  const api = { DENEY, rastgele, olaylar, erlangC, formul, dolulukOlc, yukCalistir, teslimCalistir, zehirCalistir, siraCalistir, siparisSec, YUK, ZEHIR, SIRA, CV2, NOKTA };
  if (typeof module === 'object' && module.exports) module.exports = api;   // Node (testler)
  else if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
    self.onmessage = (e) => { const { id, deney, ayar } = e.data; try { self.postMessage({ id, ok: true, r: DENEY[deney](ayar) }); } catch (x) { self.postMessage({ id, ok: false, error: String(x && x.message || x) }); } };
  } else window.GarageKuyrukMotor = api;   // Worker yoksa sayfada çalışır
})();
