// Garage — Dayanıklılık laboratuvarının motoru (dayaniklilik-motor.js)
// API sayfasındaki beş deneyin hesabı: yeniden deneme fırtınası, devre kesici, ne kadar beklemeli (süre sınırı ve yedek
// istek), bölme (bulkhead) ve kendi boru hattın. Sayfanın ana iş parçacığında değil, bir Web Worker'da çalışır; arayüz
// dayaniklilik.js'te. DOM'a dokunmaz, Node'da da çalışır.
//
// Olay olay ilerleyen (discrete-event) bir simülasyon. Stratejilerin davranışı Polly v8'in kaynak kodundan:
//   · yeniden deneme beklemesi: DecorrelatedJitterBackoffV2 (RetryHelper.cs)
//   · devre kesici: 10 dilimli kayan pencere, "en az çağrı" ve "hata oranı" ikisi de >= ile, açıkken hemen hata, mola
//     bitince TEK deneme çağrısı, başarırsa kapanır ve sayaçlar sıfırlanır, başaramazsa yeniden açılır
//   · sıra (dıştan içe): toplam süre → yeniden deneme → devre kesici → deneme süresi (AddStandardResilienceHandler gibi)
// Rastgelelik tohumludur: aynı tohum her tarayıcıda aynı sonucu verir. Gelen istekler bütün stratejilerde birebir aynıdır.
(function () {
  'use strict';
  const rastgele = (tohum) => {   // mulberry32
    let s = tohum | 0;
    return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  };
  const ustel = (rnd, ort) => -Math.log(1 - rnd()) * ort;   // Poisson gelişlerinin arası
  const logn = (rnd, ortanca, sigma) => ortanca * Math.exp(sigma * Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd()));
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

  // ------------------------------------------------------------------ Polly v8 parçaları
  // RetryHelper.DecorrelatedJitterBackoffV2: üstel büyüyen bir eğrinin iki rastgele noktası arasındaki fark
  const JIT = { us: 2, p: 4, olcek: 1 / 1.4 };
  function ustelJitter(deneme, q, taban, rnd) {
    const t = deneme + rnd(), sonraki = Math.pow(JIT.us, t) * Math.tanh(Math.sqrt(JIT.p * t)), artis = sonraki - q.onceki;
    q.onceki = sonraki;
    return Math.max(0, artis * JIT.olcek * taban);
  }
  // CircuitStateController + AdvancedCircuitBehavior + RollingHealthMetrics (10 dilim)
  function devreKesici(a, O) {
    const DILIM = 10, en = a.pencere / DILIM;
    let durum = 'kapali', engel = 0, dilim = [];   // dilim: { t, iyi, kotu }
    const gecmis = [[0, 'kapali']];
    const gec = (d) => { durum = d; gecmis.push([O.simdi(), d]); };
    const su = () => { const t = O.simdi(); let d = dilim[dilim.length - 1]; if (!d || t - d.t >= en) { d = { t, iyi: 0, kotu: 0 }; dilim.push(d); } while (dilim.length && t - dilim[0].t >= a.pencere) dilim.shift(); return d; };
    const ac = () => { engel = O.simdi() + a.mola; gec('acik'); };
    return {
      gecmis, durum: () => durum,
      izin() {
        if (durum === 'kapali') return true;
        if (durum === 'acik' && O.simdi() >= engel) { engel = O.simdi() + a.mola; gec('yari'); return true; }   // tek deneme çağrısı
        return false;
      },
      sonuc(iyi) {
        if (iyi) { if (durum === 'yari') { gec('kapali'); dilim = []; } else su().iyi++; return; }
        if (durum === 'yari') { ac(); return; }
        su().kotu++;
        if (durum !== 'kapali') return;   // kesilmeden önce başlamış çağrılar molayı uzatmaz
        let i = 0, k = 0; for (const d of dilim) { i += d.iyi; k += d.kotu; }
        if (i + k >= a.enAz && k / (i + k) >= a.oran) ac();
      }
    };
  }
  // Yeniden deneme bütçesi (token bucket): her yeni istek kovaya "oran" kadar jeton atar, her yeniden deneme bir jeton harcar
  const butce = (oran, tavan) => { let j = tavan; return { istek() { j = Math.min(tavan, j + oran); }, al() { if (j < 1) return false; j--; return true; } }; };

  // ------------------------------------------------------------------ istemci + sunucu
  // o: { sure (sn), hiz (istek/sn), isci, is (ms), donma: [a,b], kapali: [a,b], yavas: [a,b,kat], hata: oran, iptal: bool, hedef: ms (bundan geç biten başarı sayılmaz) }
  // b: { toplam, sinir (ms, 0 = yok), yeniden: { sayi, tur, taban }, butce: { oran, tavan }, devre: { oran, enAz, pencere, mola } }
  function boruCalistir(o, b, tohum) {
    const O = olaylar(), rg = rastgele(tohum), rs = rastgele(tohum * 31 + 7), ri = rastgele(tohum * 17 + 3), N = o.sure;
    const dizi = () => new Float64Array(N);
    const gelen = dizi(), istek = dizi(), basari = dizi(), bekle = dizi(), kacBitti = dizi(), HEDEF = o.hedef || Infinity;
    const D = b.devre ? devreKesici(b.devre, O) : null, B = b.butce ? butce(b.butce.oran, b.butce.tavan) : null;
    const s = { istek: 0, basari: 0, cagri: 0, islenen: 0, cift: 0, bosa: 0, red: 0, redSaglam: 0, toplamAsimi: 0 }, sureler = [];
    const icinde = (a, t) => !!a && t >= a[0] * 1000 && t < a[1] * 1000;
    const saglam = (t) => !icinde(o.donma, t) && !icinde(o.kapali, t) && !icinde(o.yavas, t);

    // --- sunucu: isci kadar iş aynı anda, gerisi kuyrukta
    let bosta = o.isci, kuyruk = [], bas = 0;
    const isSuresi = () => { const t = O.simdi(), k = icinde(o.yavas, t) ? o.yavas[2] : 1; return logn(rs, o.is * k * 0.883, 0.5); };   // ortalaması o.is
    function calis() {
      while (bosta > 0 && bas < kuyruk.length && !icinde(o.donma, O.simdi())) {
        const d = kuyruk[bas++];
        if (bas > 8192) { kuyruk = kuyruk.slice(bas); bas = 0; }
        if (o.iptal && d.bitti) continue;   // istemci vazgeçti ve iptal sunucuya ulaştı: hiç başlama
        bosta--;
        O.ekle(O.simdi() + isSuresi(), () => {
          bosta++; s.islenen++;
          const ok = !(o.hata && rs() < o.hata);
          if (ok && ++d.q.islendi === 2) s.cift++;
          if (d.bitti) s.bosa++;
          else denemeBitti(d, ok);
          calis();
        });
      }
    }
    if (o.donma) O.ekle(o.donma[1] * 1000, calis);

    // --- istemci
    function dene(q) {
      if (q.bitti) return;
      if (D && !D.izin()) { s.red++; if (saglam(O.simdi())) s.redSaglam++; bitir(q, false); return; }   // BrokenCircuitException: beklemeden hata, yeniden denenmez
      const d = { q, bitti: false }; q.d = d; s.cagri++;
      const sn = Math.floor(O.simdi() / 1000); if (sn < N) gelen[sn]++;
      if (!icinde(o.kapali, O.simdi())) { kuyruk.push(d); calis(); }   // kapalıysa cevap hiç gelmez (kara delik)
      if (b.sinir) O.ekle(O.simdi() + b.sinir, () => { if (!d.bitti) denemeBitti(d, false); });
    }
    function denemeBitti(d, ok) {
      d.bitti = true;
      if (D) D.sonuc(ok);
      const q = d.q; if (q.bitti) return;
      if (ok) { bitir(q, true); return; }
      const y = b.yeniden;
      if (y && q.deneme < y.sayi && (!B || B.al())) {
        const ara = y.tur === 'hemen' ? 0 : ustelJitter(q.deneme, q, y.taban, ri);
        q.deneme++;
        O.ekle(O.simdi() + ara, () => dene(q));
      } else bitir(q, false);
    }
    function bitir(q, ok) {
      if (q.bitti) return;
      q.bitti = true;
      const sn = Math.floor(q.t / 1000), t = O.simdi();
      sureler.push(t - q.t); bekle[sn] += t - q.t; kacBitti[sn]++;
      if (ok && t - q.t <= HEDEF) { s.basari++; basari[sn]++; }
    }
    (function gelis(t) {
      if (t >= N * 1000) return;
      O.ekle(t, () => {
        const q = { t, deneme: 0, onceki: 0, islendi: 0, bitti: false, d: null };
        s.istek++; istek[Math.floor(t / 1000)]++; if (B) B.istek();
        if (b.toplam) O.ekle(t + b.toplam, () => { if (q.bitti) return; s.toplamAsimi++; if (q.d && !q.d.bitti) { q.d.bitti = true; if (D) D.sonuc(false); } bitir(q, false); });
        dene(q);
        gelis(t + ustel(rg, 1000 / o.hiz));
      });
    })(ustel(rg, 1000 / o.hiz));
    O.calis(N * 1000 + 120000);   // son istekler de sonuçlansın
    // Toparlanma: arıza bittikten sonra isteklerin en az %95'inin 5 sn boyunca başarılı olduğu ilk an
    const son = Math.max(o.donma ? o.donma[1] : 0, o.kapali ? o.kapali[1] : 0, o.yavas ? o.yavas[1] : 0);
    let toparlanma = null;
    if (son) for (let i = son; i + 5 <= N; i++) { let k = 0, a = 0; for (let j = i; j < i + 5; j++) { k += istek[j]; a += basari[j]; } if (a / k >= 0.95) { toparlanma = i - son; break; } }
    return Object.assign(s, { gelen, istekSn: istek, basariSn: basari, bekleSn: bekle.map((x, i) => (kacBitti[i] ? x / kacBitti[i] : 0)), p50: yuzdelik(sureler, .5), p95: yuzdelik(sureler, .95), p99: yuzdelik(sureler, .99), toparlanma, devre: D ? D.gecmis.map(([t, d]) => [t / 1000, d]) : null });
  }

  // ------------------------------------------------------------------ bekleme: süre sınırı mı, yedek istek mi?
  // Bir çağrının süresi: çoğu hızlı (ortanca 40 ms), küçük bir kısmı yavaş (ortanca 700 ms). Yavaşlık "sunucu" kaynaklıysa
  // her deneme yeni bir şans (başka bir kopyaya denk gelir), "istek" kaynaklıysa (ağır sorgu) aynı istek hep yavaştır.
  const GEC = { pay: 0.03, hizli: [40, 0.35], yavas: [700, 0.6], deneme: 3 };
  const P = Array.from({ length: 61 }, (_, i) => 1 - Math.pow(10, -i / 20));   // 0 … p99,9 (her "dokuz" eşit aralık)
  function beklemeCalistir({ esik, cagri, kaynak }, tohum) {
    const r = rastgele(tohum), N = cagri >= 50 ? 10000 : 20000, sure = { bekle: new Float64Array(N), kes: new Float64Array(N), yedek: new Float64Array(N) }, say = { bekle: 0, kes: 0, yedek: 0 }, hata = { bekle: 0, kes: 0, yedek: 0 };
    const cek = (yavas) => (yavas ? logn(r, GEC.yavas[0], GEC.yavas[1]) : logn(r, GEC.hizli[0], GEC.hizli[1]));
    for (let i = 0; i < N; i++) {
      let tb = 0, tk = 0, ty = 0, kotu = false;
      for (let c = 0; c < cagri; c++) {
        const y = [r() < GEC.pay, r() < GEC.pay, r() < GEC.pay], L = y.map((x) => cek(kaynak === 'istek' ? y[0] : x));
        if (kaynak === 'istek' && y[0]) L[1] = L[2] = L[0];
        tb = Math.max(tb, L[0]); say.bekle++;
        let t = 0, ok = false;
        for (let d = 0; d < GEC.deneme; d++) { say.kes++; if (L[d] <= esik) { t += L[d]; ok = true; break; } t += esik; }
        tk = Math.max(tk, t); if (!ok) kotu = true;
        say.yedek++; if (L[0] > esik) say.yedek++;
        ty = Math.max(ty, L[0] > esik ? Math.min(L[0], esik + L[1]) : L[0]);
      }
      sure.bekle[i] = tb; sure.kes[i] = tk; sure.yedek[i] = ty; if (kotu) hata.kes++;
    }
    return ['bekle', 'kes', 'yedek'].map((s) => { const a = sure[s].sort(), q = (p) => a[Math.min(N - 1, Math.max(0, Math.ceil(p * N) - 1))]; return { strateji: s, egri: P.map(q), p50: q(.5), p99: q(.99), p999: q(.999), basari: 1 - hata[s] / N, ek: say[s] / say.bekle - 1 }; });
  }

  // ------------------------------------------------------------------ bölme (bulkhead): 100 yerlik ortak havuz
  const HAVUZ = { yer: 100, sure: 120, ariza: [30, 90], odeme: 40, is: 100, kuyruk: 1000 };   // sn, istek/sn, ms
  function bolmeCalistir({ sinir, trafik, bolme }, tohum) {
    const O = olaylar(), ro = rastgele(tohum), rn = rastgele(tohum * 13 + 5), rs = rastgele(tohum * 29 + 11), N = HAVUZ.sure;
    const ist = { odeme: new Float64Array(N), oneri: new Float64Array(N) }, ok = { odeme: new Float64Array(N), oneri: new Float64Array(N) }, dolu = { odeme: 0, oneri: 0 }, kare = [], bekle = [];
    let kuyruk = [], enDolu = 0;
    const bozuk = () => { const t = O.simdi() / 1000; return t >= HAVUZ.ariza[0] && t < HAVUZ.ariza[1]; };
    const siginir = (tur) => dolu.odeme + dolu.oneri < HAVUZ.yer && !(tur === 'oneri' && bolme && dolu.oneri >= bolme);
    function al(x) {
      dolu[x.tur]++; x.bitti = true; enDolu = Math.max(enDolu, dolu.odeme + dolu.oneri);
      const takildi = x.tur === 'oneri' && bozuk(), is = logn(rs, HAVUZ.is * 0.883, 0.5), t = O.simdi();
      if (x.tur === 'odeme') bekle.push([x.sn, t - x.t + is]);
      O.ekle(t + (takildi ? sinir : Math.min(is, sinir)), () => {
        dolu[x.tur]--; if (!takildi) ok[x.tur][x.sn]++;
        kuyruk = kuyruk.filter((k) => !k.bitti);
        const i = kuyruk.findIndex((k) => siginir(k.tur)); if (i >= 0) al(kuyruk.splice(i, 1)[0]);
      });
    }
    const gelis = (tur, hiz, r) => { const sonra = (t) => { if (t >= N * 1000) return; O.ekle(t, () => {
      const x = { tur, t, sn: Math.floor(t / 1000), bitti: false }; ist[tur][x.sn]++;
      if (siginir(tur)) al(x);
      else if (!(tur === 'oneri' && bolme && dolu.oneri >= bolme)) { kuyruk.push(x); O.ekle(t + HAVUZ.kuyruk, () => { if (!x.bitti) { x.bitti = true; if (tur === 'odeme') bekle.push([x.sn, HAVUZ.kuyruk]); } }); }   // yer yok: 1 sn bekler, sonra 503
      sonra(t + ustel(r, 1000 / hiz));
    }); }; sonra(ustel(r, 1000 / hiz)); };
    gelis('odeme', HAVUZ.odeme, ro); gelis('oneri', trafik, rn);
    for (let t = 0; t < N * 1000; t += 500) O.ekle(t, () => kare.push([dolu.odeme, dolu.oneri]));
    O.calis(N * 1000 + 60000);
    const oran = (tur, a, b) => { let k = 0, t = 0; for (let i = a; i < b; i++) { k += ist[tur][i]; t += ok[tur][i]; } return t / k; }, [a, b] = HAVUZ.ariza;
    return { bolme: !!bolme, odemeSn: ok.odeme.map((x, i) => (ist.odeme[i] ? x / ist.odeme[i] : 1)), kare, enDolu, odeme: oran('odeme', a + 5, b), oneri: oran('oneri', a + 5, b), saglam: oran('oneri', 0, a), p95: yuzdelik(bekle.filter((x) => x[0] >= a + 5 && x[0] < b).map((x) => x[1]), .95) };
  }

  // ------------------------------------------------------------------ deneyler (arayüzün çağırdığı)
  const ADIM = 1000, YENI = { sayi: 3, tur: 'ustel', taban: ADIM }, VARSAYILAN = { oran: 0.1, enAz: 100, pencere: 30000, mola: 5000 };
  const DONMA = [40, 50], isci = (doluluk) => Math.round(8 / doluluk);   // 100 istek/sn × 80 ms = 8 işçilik yük
  const DENEY = {
    deneme({ ariza, doluluk, iptal, tohum }) {
      const o = { sure: 180, hiz: 100, isci: isci(doluluk), is: 80, iptal: !!iptal };
      if (ariza === 'donma') o.donma = DONMA; else o.hata = 0.1;
      const S = { yok: {}, hemen: { yeniden: { sayi: 3, tur: 'hemen' } }, ustel: { yeniden: YENI }, butce: { yeniden: YENI, butce: { oran: 0.1, tavan: 20 } }, devre: { yeniden: YENI, devre: { oran: 0.5, enAz: 20, pencere: 10000, mola: 5000 } } };
      return { olay: ariza === 'donma' ? DONMA : null, kapasite: o.isci * 12.5, sonuc: Object.keys(S).map((k) => Object.assign({ strateji: k }, boruCalistir(o, Object.assign({ sinir: 1000 }, S[k]), tohum))) };
    },
    devre({ senaryo, trafik, esik, mola, tohum }) {
      const o = { sure: 150, hiz: trafik, isci: 1000, is: 80 };
      if (senaryo === 'kesinti') o.kapali = [30, 90]; else o.hata = 0.1;
      const b = { sinir: 2000 };
      return { olay: o.kapali || null, sonuc: [Object.assign({ strateji: 'yok' }, boruCalistir(o, b, tohum)), Object.assign({ strateji: 'var' }, boruCalistir(o, Object.assign({ devre: { oran: esik, enAz: 100, pencere: 30000, mola: mola * 1000 } }, b), tohum))] };
    },
    bekleme: (a) => beklemeCalistir(a, a.tohum),
    bolme: ({ sinir, trafik, tohum }) => ({ olay: HAVUZ.ariza, sonuc: [0, 20].map((bolme) => bolmeCalistir({ sinir: sinir * 1000, trafik, bolme }, tohum)) }),
    boru({ senaryo, sinir, yeniden, devre, toplam, tohum }) {
      const o = { sure: 180, hiz: 100, isci: 16, is: 80, hedef: 3000 };
      if (senaryo === 'gecici') o.hata = 0.03; else if (senaryo === 'yavas') o.yavas = [40, 80, 20]; else if (senaryo === 'kapali') o.kapali = [40, 80]; else o.donma = DONMA;
      const Y = { hemen: { sayi: 3, tur: 'hemen' }, ustel: YENI }, b = { sinir: sinir * 1000, toplam: toplam * 1000, yeniden: Y[yeniden] || null, devre: devre === 'yok' ? null : devre === 'hassas' ? VARSAYILAN : { oran: 0.5, enAz: 20, pencere: 10000, mola: 5000 } };
      const S = { ciplak: { sinir: 100000 }, senin: b, standart: { toplam: 30000, sinir: 10000, yeniden: { sayi: 3, tur: 'ustel', taban: 2000 }, devre: VARSAYILAN } };
      return { olay: o.yavas || o.kapali || o.donma || null, sonuc: Object.keys(S).map((k) => Object.assign({ strateji: k }, boruCalistir(o, S[k], tohum))) };
    }
  };

  const api = { DENEY, rastgele, olaylar, ustelJitter, devreKesici, boruCalistir, beklemeCalistir, bolmeCalistir, yuzdelik, logn, ustel, GEC, HAVUZ, VARSAYILAN };
  if (typeof module === 'object' && module.exports) module.exports = api;   // Node (testler)
  else if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
    self.onmessage = (e) => { const { id, deney, ayar } = e.data; try { self.postMessage({ id, ok: true, r: DENEY[deney](ayar) }); } catch (x) { self.postMessage({ id, ok: false, error: String(x && x.message || x) }); } };
  } else window.GarageDayaniklilikMotor = api;   // Worker yoksa sayfada çalışır
})();
