// Garage — Önbellek laboratuvarının arayüzü (onbellek.js)
// sema.js bu dosyayı laboratuvara yaklaşınca yükler (sayfa açılışında indirilmez). Hesap onbellek-motor.js'te, bir Web
// Worker'da yapılır; burada sekmeler, ayarlar, grafikler (SVG), tablolar ve metinler var. Sonuçlar ayar + tohumla saklanır:
// aynı ayara dönünce yeniden hesaplanmaz. Dil değişince yalnız yeniden çizilir.
(function () {
  'use strict';
  const G = window.GARAGE, lab = document.getElementById('onbellekLab');
  if (!G || !lab || window.GarageOnbellek) return;
  const $ = (s, r) => (r || lab).querySelector(s), $$ = (s, r) => [...(r || lab).querySelectorAll(s)];
  const T = (tr, en) => G.t(tr, en), esc = G.esc;
  const VTAG = ((((document.currentScript && document.currentScript.src) || '').match(/\?v=[\w.-]+/)) || [''])[0];
  const MOTOR = (document.body.dataset.root || '') + 'assets/js/onbellek-motor.js' + VTAG;
  const yerel = () => (G.lang() === 'en' ? 'en-US' : 'tr-TR');
  const sayi = (n, d) => Number(n).toLocaleString(yerel(), { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  const yuzde = (x, d) => { const s = sayi(x * 100, d == null ? 1 : d); return G.lang() === 'en' ? s + '%' : '%' + s; };
  const ms = (v) => sayi(v, v < 10 ? 1 : 0) + ' ms';
  const sn = (v) => sayi(v / 1000, v < 10000 ? 1 : 0) + T(' sn', ' s');

  // =================================================================== DURUM
  const D = { deney: 'yazma', tohum: 42, yazma: { oran: 0.2 }, tahliye: { desen: 'populer', kapasite: 100 }, bayat: {}, dalga: { jitter: 0.2 }, adim: 'sonra' };
  const sonuc = {};   // deney → { ozet, r }
  const ayar = (d) => Object.assign({ tohum: D.tohum }, D[d]);

  // =================================================================== MOTOR İSTEMCİSİ
  let isci = null, sira = 0, yedek = null;
  const bekleyen = new Map();
  function yedekMotor() {   // Worker yoksa: aynı motor sayfada çalışır
    if (!yedek) yedek = new Promise((ok, no) => { const s = document.createElement('script'); s.src = MOTOR; s.onload = () => ok(window.GarageOnbellekMotor.DENEY); s.onerror = () => { yedek = null; no(new Error('onbellek-motor.js')); }; document.head.appendChild(s); });
    return yedek;
  }
  function hesapla(deney, a) {
    if (typeof Worker !== 'function') return yedekMotor().then((M) => M[deney](a));
    return new Promise((ok, no) => {
      if (!isci) {
        isci = new Worker(MOTOR);
        isci.onmessage = (e) => { const p = bekleyen.get(e.data.id); if (!p) return; bekleyen.delete(e.data.id); if (e.data.ok) p.ok(e.data.r); else p.no(new Error(e.data.error)); };
        isci.onerror = (e) => { if (e.preventDefault) e.preventDefault(); const l = [...bekleyen.values()]; bekleyen.clear(); isci = null; l.forEach((p) => p.no(new Error(e.message || 'worker'))); };
      }
      const id = ++sira; bekleyen.set(id, { ok, no }); isci.postMessage({ id, deney, ayar: a });
    });
  }
  async function calistir(deney, kullanici) {
    const a = ayar(deney), ozet = JSON.stringify(a), eski = sonuc[deney];
    if (kullanici && G.metrics) G.metrics.inc('garage_lab_runs_total', { lab: 'onbellek', deney });
    if (eski && eski.ozet === ozet) { CIZ[deney](false); return; }
    const p = $('#lab-' + deney); p.setAttribute('aria-busy', 'true');
    try {
      const r = await hesapla(deney, a);
      if (JSON.stringify(ayar(deney)) !== ozet) return;   // bu arada ayar değişti: yeni hesap yolda
      sonuc[deney] = { ozet, r };
      CIZ[deney](true);
    } catch (e) {
      $$('[data-alan]', p).forEach((x, i) => { x.innerHTML = i ? '' : '<p class="lab-bekle mono">' + esc(T('Deney çalıştırılamadı: ', 'The experiment could not run: ') + e.message) + '</p>'; });
    } finally { p.removeAttribute('aria-busy'); }
  }
  const alan = (deney, ad) => $('#lab-' + deney + ' [data-alan="' + ad + '"]');
  const ozetle = (deney, metin, ikon) => { alan(deney, 'ozet').innerHTML = G.icon(ikon || 'bulb') + '<p>' + metin + '</p>'; };

  // =================================================================== ORTAK PARÇALAR
  // Karşılaştırma tablosu: her sayının altında, kendi sütununun en büyüğüne göre bir çubuk (sütunlar farklı birimlerde)
  function tablo(basliklar, satirlar) {
    const enb = basliklar.map((_, k) => Math.max(...satirlar.map((s) => s.h[k].v), 1e-9));
    return '<div class="lab-tw" tabindex="0" role="region" aria-label="' + esc(T('Karşılaştırma tablosu', 'Comparison table')) + '"><table class="lab-t"><thead><tr><th scope="col"><span class="vh">' + esc(T('strateji', 'strategy')) + '</span></th>' +
      basliklar.map((b) => '<th scope="col">' + esc(b[0]) + (b[1] ? '<small>' + esc(b[1]) + '</small>' : '') + '</th>').join('') + '</tr></thead><tbody>' +
      satirlar.map((s) => '<tr' + (s.secili ? ' class="sec"' : '') + '><th scope="row">' + (s.renk ? '<i style="background:' + s.renk + '" aria-hidden="true"></i>' : '') + esc(s.ad) + '</th>' +
        s.h.map((h, k) => '<td>' + esc(h.y) + '<span class="lab-cb" aria-hidden="true"><i style="width:' + Math.max(h.v > 0 ? 1.5 : 0, h.v / enb[k] * 100).toFixed(1) + '%"></i></span></td>').join('') + '</tr>').join('') + '</tbody></table></div>';
  }
  // Çizgi grafiği: üstte gezinince (ya da ok tuşlarıyla) dikey imleç ve ipucu; seri adları çizginin ucunda
  function cizgi(kutu, o, canli) {
    const svg = $('svg', kutu), tip = $('.ts-tip', kutu), W = Math.max(460, Math.round(kutu.clientWidth || 900)), H = 250, L = 50, R = o.sag || 118, U = 18, A = 30;
    const X = (v) => L + (W - L - R) * v / o.xMax, Y = (v) => U + (H - U - A) * (1 - v / o.yMax);
    let h = '';
    if (o.bant) { const x0 = X(o.bant[0]), x1 = Math.max(x0 + 1.5, X(o.bant[1])); h += '<rect class="lab-bant" x="' + x0.toFixed(1) + '" y="' + U + '" width="' + (x1 - x0).toFixed(1) + '" height="' + (H - U - A) + '"/><text class="lab-ax" x="' + (x0 + 5).toFixed(1) + '" y="' + (U - 6) + '">' + esc(o.bantAd) + '</text>'; }
    for (let v = 0; v <= o.yMax + 1e-9; v += o.yAdim) h += '<line class="lab-iz" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '"/><text class="lab-ax" x="' + (L - 8) + '" y="' + (Y(v) + 3.5).toFixed(1) + '" text-anchor="end">' + esc(o.yEt(v)) + '</text>';
    for (let v = 0; v <= o.xMax + 1e-9; v += o.xAdim) h += '<text class="lab-ax" x="' + X(v).toFixed(1) + '" y="' + (H - 9) + '" text-anchor="middle">' + esc(o.xEt(v)) + '</text>';
    const uc = o.seriler.map((s) => ({ s, y: Y(s.v[s.v.length - 1]) })).sort((a, b) => a.y - b.y);
    for (let k = 1; k < uc.length; k++) uc[k].y = Math.max(uc[k].y, uc[k - 1].y + 17);
    const tasma = uc.length ? uc[uc.length - 1].y - (H - A + 4) : 0; if (tasma > 0) uc.forEach((x) => { x.y -= tasma; });
    o.seriler.forEach((s) => { h += '<path class="lab-c' + (canli && !G.reduce && !G.lite() ? ' ciz' : '') + '" pathLength="1" stroke="' + s.renk + '" d="' + s.v.map((v, i) => (i ? 'L' : 'M') + X(o.x(i)).toFixed(1) + ' ' + Y(v).toFixed(1)).join('') + '"/>'; });
    uc.forEach(({ s, y }) => { h += '<circle cx="' + (W - R + 8) + '" cy="' + y.toFixed(1) + '" r="4" fill="' + s.renk + '"/><text class="lab-uc" x="' + (W - R + 17) + '" y="' + (y + 4).toFixed(1) + '">' + esc(s.uc) + '</text>'; });
    h += '<g class="lab-im" visibility="hidden"><line y1="' + U + '" y2="' + (H - A) + '"/>' + o.seriler.map((s) => '<circle r="4" fill="' + s.renk + '"/>').join('') + '</g>';
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('height', H); svg.innerHTML = h;
    svg.setAttribute('aria-label', o.ad);
    const im = $('.lab-im', svg), n = o.seriler[0].v.length;
    let i = -1;
    const goster = (k) => {
      i = Math.max(0, Math.min(n - 1, k));
      const x = X(o.x(i));
      im.setAttribute('visibility', 'visible'); $('line', im).setAttribute('x1', x); $('line', im).setAttribute('x2', x);
      $$('circle', im).forEach((c, j) => { c.setAttribute('cx', x); c.setAttribute('cy', Y(o.seriler[j].v[i])); });
      tip.innerHTML = o.seriler.map((s) => '<p><i style="background:' + s.renk + '"></i><b>' + esc(o.deger(s.v[i])) + '</b><span>' + esc(s.ad) + '</span></p>').join('') + '<small>' + esc(o.baslik(i)) + '</small>';
      tip.hidden = false;
      const olcek = svg.getBoundingClientRect().width / W, tw = tip.offsetWidth, px = x * olcek;
      tip.style.left = (px + 14 + tw > kutu.clientWidth ? px - tw - 14 : px + 14) + 'px'; tip.style.top = (U * olcek + 4) + 'px';
      if (o.sec) o.sec(i);
    };
    const gizle = () => { tip.hidden = true; im.setAttribute('visibility', 'hidden'); i = -1; if (o.sec) o.sec(-1); };
    svg.onpointermove = (e) => { const r = svg.getBoundingClientRect(), v = ((e.clientX - r.left) / r.width * W - L) / (W - L - R) * o.xMax; goster(Math.round(o.ters(v))); };
    svg.onpointerleave = gizle; svg.onblur = gizle;
    svg.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key]; if (e.key === 'Home') goster(0); else if (e.key === 'End') goster(n - 1); else if (e.key === 'Escape') gizle(); else if (d) goster(i < 0 ? 0 : i + d); else return; e.preventDefault(); };
    gizle();
  }
  const lejant = (l) => '<div class="lab-lej">' + l.map(([renk, ad, cls]) => '<span><i class="' + (cls || '') + '" style="background-color:' + renk + '"></i>' + esc(ad) + '</span>').join('') + '</div>';

  // =================================================================== 1 · YAZMA STRATEJİLERİ
  const STR = { aside: 'cache-aside', through: 'write-through', behind: 'write-behind' };
  const REDIS_MS = 0.75;   // bir Redis komutunun ortanca süresi (motor: 0,3–1,2 ms)
  function yazmaCiz() {
    const r = sonuc.yazma.r, o = {}; r.forEach((x) => { o[x.strateji] = x; });
    // tek bir yazma: kullanıcının beklediği süre (dolu çubuklar) ve arka planda kalan iş (taralı)
    const olcek = Math.max(...r.map((x) => x.yazP50)) * 1.32, pay = (v) => (v / olcek * 100).toFixed(2) + '%';
    const db = o.aside.yazP50 - REDIS_MS;
    const satir = (s, parcalar, ek, arka) => {
      let t = 0; const toplam = parcalar.reduce((a, x) => a + x[1], 0);
      return '<li><b class="mono">' + STR[s] + '</b><div class="lab-z-yol" aria-hidden="true">' + parcalar.map(([tur, sure, ad]) => { const h = '<i class="' + tur + '" style="left:' + pay(t) + ';width:' + pay(sure) + '">' + (sure > 8 ? '<span>' + ad + '</span>' : '') + '</i>'; t += sure; return h; }).join('') +
        '<span class="lab-z-son" style="left:' + pay(toplam) + '">' + ek + '</span></div><div class="lab-z-arka" aria-hidden="true">' + (arka || '') + '</div>' +
        '<p class="lab-z-sure"><b>' + ms(toplam) + '</b> <span>' + esc(T('bekler', 'wait')) + '</span></p>' +
        '<button type="button" class="btn btn-sm" data-izle="' + s + '" aria-label="' + esc(T('Şemada izle: ' + STR[s], 'Watch above: ' + STR[s])) + '">' + G.icon('play') + '<span>' + esc(T('Şemada izle', 'Watch above')) + '</span></button></li>';
    };
    alan('yazma', 'tek').innerHTML = '<ul class="lab-z">' +
      satir('aside', [['db', db, 'UPDATE Users'], ['rd', REDIS_MS]], '<code>DEL</code> → 204') +
      satir('through', [['db', db, 'UPDATE Users'], ['rd', REDIS_MS]], '<code>SET</code> → 204') +
      satir('behind', [['rd', REDIS_MS], ['rd', REDIS_MS]], '<code>SET</code> + ' + esc(T('kuyruk', 'queue')) + ' → 204', '<i class="ar"><span>UPDATE · ' + esc(T('toplu', 'batch')) + '</span></i>') + '</ul>' +
      '<div class="lab-z-alt" aria-hidden="true"><span>0 ms</span><span>' + esc(T('kullanıcı bekliyor', 'the user waits')) + ' →</span><span>' + esc(T('arka planda, 1 sn içinde', 'in the background, within 1 s')) + '</span></div>';
    alan('yazma', 'tablo').innerHTML = tablo([
      [T('yazma (p95)', 'write (p95)'), T('kullanıcının beklediği', 'what the user waits')], [T('isabet oranı', 'hit ratio'), T('okumalarda', 'for reads')],
      [T('DB okuması', 'DB reads')], [T('DB yazması', 'DB writes'), T('güncellenen satır', 'rows updated')],
      [T('bayat okuma', 'stale reads')], [T('çökmede kayıp', 'lost on a crash'), T('en kötü anda, yazma', 'worst moment, writes')]
    ], r.map((x) => ({ ad: STR[x.strateji], h: [{ v: x.yazP95, y: ms(x.yazP95) }, { v: x.isabet, y: yuzde(x.isabet) }, { v: x.dbOkuma, y: sayi(x.dbOkuma) }, { v: x.dbYazma, y: sayi(x.dbYazma) }, { v: x.bayat, y: sayi(x.bayat) }, { v: x.riskEnCok, y: sayi(x.riskEnCok) }] })));
    const p = yuzde(D.yazma.oran, 0), a = o.aside, t = o.through, b = o.behind;
    ozetle('yazma', T(
      'Yazma oranı ' + p + ' iken cache-aside’da isabet <b>' + yuzde(a.isabet) + '</b>: her yazma kopyayı siliyor, sonraki okuma veritabanına gidiyor. Write-through kopyayı taze tuttuğu için <b>' + yuzde(t.isabet) + '</b>. Write-behind yazmayı ' + ms(a.yazP95) + '’den <b>' + ms(b.yazP95) + '</b>’ye indiriyor ve ' + sayi(b.yazma) + ' yazmayı ' + sayi(b.dbYazma) + ' satır güncellemesinde birleştiriyor; bedeli, Redis en kötü anda çökerse kaybolacak <b>' + sayi(b.riskEnCok) + ' yazma</b>.',
      'With ' + p + ' writes, cache-aside’s hit ratio is <b>' + yuzde(a.isabet) + '</b>: every write deletes the copy, so the next read goes to the database. Write-through keeps the copy fresh: <b>' + yuzde(t.isabet) + '</b>. Write-behind cuts a write from ' + ms(a.yazP95) + ' to <b>' + ms(b.yazP95) + '</b> and merges ' + sayi(b.yazma) + ' writes into ' + sayi(b.dbYazma) + ' row updates; the price is <b>' + sayi(b.riskEnCok) + ' writes</b> lost if Redis crashes at the worst moment.'));
  }

  // =================================================================== 2 · BELLEK DOLUNCA
  const POL = { lru: ['LRU', '#6CB6FF'], lfu: ['LFU', '#F2B33D'], rastgele: [null, '#7D8590'] };
  const polAd = (p) => POL[p][0] || T('rastgele', 'random');
  const DESEN = {
    populer: ['1.000 anahtar; trafiğin %60’ı en çok okunan 50 anahtara gidiyor (Zipf dağılımı). Gerçek trafik çoğunlukla buna benzer.', '1,000 keys; 60% of the traffic goes to the 50 most read ones (a Zipf distribution). Real traffic mostly looks like this.'],
    tarama: ['Aynı trafik, ama 8.–11. dakikalar arasında bir rapor 3.000 soğuk kaydı birer kez okuyor. Grafik yalnız kullanıcı isteklerini sayar.', 'The same traffic, but between minutes 8 and 11 a report reads 3,000 cold records, once each. The chart counts user requests only.'],
    kayma: ['10. dakikada ilgi bambaşka anahtarlara kayıyor: bir kampanya bitti, yenisi başladı.', 'At minute 10 interest moves to entirely different keys: one campaign ended, another began.'],
    dongu: ['Bir iş 250 kaydı baştan sona, tekrar tekrar okuyor. Bellek 250’den küçükse LRU, birazdan gerekecek anahtarı atar.', 'A job reads 250 records start to finish, over and over. With room for fewer than 250, LRU evicts the very key it is about to need.']
  };
  const SINIF = [['#E4D3FF', ['en çok okunan 50', 'top 50']], ['#B38CEB', ['51–200. sıradakiler', 'ranks 51–200']], ['#6F52A8', ['seyrek okunanlar', 'rarely read']], ['#59606B', ['toplu işin getirdiği', 'brought in by the batch job'], 'tarali']];
  function icerikCiz(i) {
    const { sonuc: r } = sonuc.tahliye.r, dongu = D.tahliye.desen === 'dongu', C = D.tahliye.kapasite;
    const k = i >= 0 ? i : D.tahliye.desen === 'tarama' ? 99 : D.tahliye.desen === 'kayma' ? 104 : r[0].ic.length - 1, dk = (k + 1) / 10;
    alan('tahliye', 'icerik-ad').textContent = T('Belleğin içi · ' + sayi(dk, dk % 1 ? 1 : 0) + '. dakika', 'Inside the memory · minute ' + sayi(dk, dk % 1 ? 1 : 0));
    r.forEach((x) => {
      const li = $('#lab-tahliye [data-pol="' + x.politika + '"]'), s = x.ic[k];
      $$('i', li).forEach((b, j) => { const v = s[j], p = v / C * 100; b.style.width = p.toFixed(2) + '%'; b.textContent = p >= 7 ? sayi(v) : ''; });
      $('.lab-ic-b', li).setAttribute('aria-label', dongu ? T(sayi(s[1]) + ' anahtar', sayi(s[1]) + ' keys') : SINIF.map((c, j) => T(c[1][0], c[1][1]) + ': ' + sayi(s[j])).join(', '));
    });
  }
  function tahliyeCiz(canli) {
    const { olay, sonuc: r } = sonuc.tahliye.r, { desen, kapasite: C } = D.tahliye, o = {};
    r.forEach((x) => { o[x.politika] = x; });
    const dongu = desen === 'dongu', dk = (i) => (i + 1) / 10;
    alan('tahliye', 'desen').textContent = T(DESEN[desen][0], DESEN[desen][1]);
    alan('tahliye', 'icerik').innerHTML = '<ul class="lab-ic">' + r.map((x) => '<li data-pol="' + x.politika + '"><b>' + esc(polAd(x.politika)) + '</b><div class="lab-ic-b" role="img">' + SINIF.map((c, j) => '<i class="s' + j + '"></i>').join('') + '</div></li>').join('') + '</ul>' +
      (dongu ? lejant([[SINIF[1][0], T('döngünün 250 kaydından bellekte olanlar', 'records of the 250-record loop held in memory')]]) : lejant(SINIF.slice(0, desen === 'tarama' ? 4 : 3).map((c) => [c[0], T(c[1][0], c[1][1]), c[2]])));
    cizgi(alan('tahliye', 'grafik'), {
      seriler: r.map((x) => ({ ad: polAd(x.politika), renk: POL[x.politika][1], v: x.oran, uc: polAd(x.politika) + ' ' + yuzde(x.oran[x.oran.length - 1], 0) })),
      x: dk, ters: (v) => v * 10 - 1, xMax: 20, xAdim: 5, xEt: (v) => (v ? v + T('. dk', ' min') : '0'), yMax: 1, yAdim: 0.25, yEt: (v) => yuzde(v, 0),
      bant: olay, bantAd: desen === 'tarama' ? T('toplu iş', 'batch job') : T('ilgi kaydı', 'interest shifts'), deger: (v) => yuzde(v), baslik: (i) => T(sayi(dk(i), 1) + '. dakika · son 1 dakika', 'minute ' + sayi(dk(i), 1) + ' · last minute'),
      sec: icerikCiz, ad: T('Son bir dakikanın isabet oranı, 20 dakika boyunca. ', 'Hit ratio over the last minute, across 20 minutes. ') + r.map((x) => polAd(x.politika) + ' ' + yuzde(x.isabet)).join(', ')
    }, canli);
    alan('tahliye', 'tablo').innerHTML = tablo([[T('isabet oranı', 'hit ratio'), T('20 dakikanın tamamı', 'all 20 minutes')], [T('veritabanına giden', 'went to the database'), T('istek', 'requests')], [T('atılan anahtar', 'keys evicted'), 'evicted_keys']],
      r.map((x) => ({ ad: 'allkeys-' + (x.politika === 'rastgele' ? 'random' : x.politika), renk: POL[x.politika][1], h: [{ v: x.isabet, y: yuzde(x.isabet) }, { v: x.db, y: sayi(x.db) }, { v: x.atilan, y: sayi(x.atilan) }] })));
    const dip = (x, a, b) => Math.min(...x.oran.slice(a, b)), ok = (x) => yuzde(x.oran[99], 0) + ' → ' + yuzde(dip(x, 100, 125), 0);
    const fark = sayi((o.lfu.isabet - o.lru.isabet) * 100, 1), enBuyuk = C >= 400;
    let m;
    if (dongu && C >= 250) m = T('250 kaydın hepsi belleğe sığıyor: politikanın önemi kalmıyor. Belleği 200’e indirip yeniden bak.', 'All 250 records fit in memory: the policy no longer matters. Drop the memory to 200 and look again.');
    else if (dongu && C < 100) m = T('Bellek, döngünün beşte biri kadar: hangi politikayı seçersen seç, bir kayıt yeniden istenene kadar çoktan atılmış oluyor. Belleği 200’e çıkar; politikaların farkı orada görünüyor.', 'The memory holds a fifth of the loop: whichever policy you pick, a record is long gone by the time it’s needed again. Raise the memory to 200; that’s where the policies differ.');
    else if (dongu) m = T('LRU’nun en kötü günü: sırası gelecek anahtar hep en uzun süredir okunmayan, yani ilk atılan. İsabet <b>' + yuzde(o.lru.isabet) + '</b>; rastgele atmak bile <b>' + yuzde(o.rastgele.isabet) + '</b>. Redis belgeleri de tekrar eden döngüsel okumalar için <code>allkeys-random</code>’ı öneriyor.', 'LRU’s worst day: the key it needs next is always the one unread the longest, so the first to go. It hits <b>' + yuzde(o.lru.isabet) + '</b>; even evicting at random gets <b>' + yuzde(o.rastgele.isabet) + '</b>. The Redis docs suggest <code>allkeys-random</code> for repeating, cyclic reads too.');
    else if (desen === 'tarama') m = T('Toplu iş sürerken LRU’nun en düşük noktası <b>' + yuzde(dip(o.lru, 80, 112), 0) + '</b>, LFU’nun <b>' + yuzde(dip(o.lfu, 80, 112), 0) + '</b>. Bir kez okunan kayıtlar LRU’da “en son okunan” sayıldığı için sıcak anahtarları yerinden ediyor; LFU’da sayaçları düşük kaldığından önce onlar gidiyor. Grafikte gezin, belleğin içinin nasıl değiştiğini gör.', 'While the batch job runs, LRU’s low is <b>' + yuzde(dip(o.lru, 80, 112), 0) + '</b> and LFU’s <b>' + yuzde(dip(o.lfu, 80, 112), 0) + '</b>. In LRU, records read once count as “most recently used” and push out the hot keys; in LFU their counters stay low and they go first. Move along the chart to see the memory change.');
    else if (desen === 'kayma') m = T('İlgi kayınca LFU <b>' + ok(o.lfu) + '</b>, LRU <b>' + ok(o.lru) + '</b> (önce → en düşük): bu kez daha çok zorlanan LFU. Eski gözdelerin sayacı hâlâ yüksek ve dakikada yalnız bir azalıyor (<code>lfu-decay-time</code>); sönene kadar bellekte yer tutuyorlar.', 'When interest shifts, LFU goes <b>' + ok(o.lfu) + '</b> and LRU <b>' + ok(o.lru) + '</b> (before → lowest): this time LFU struggles more. The old favourites’ counters are still high and drop by only one a minute (<code>lfu-decay-time</code>); until they fade, they hold on to memory.');
    else m = T('LFU, LRU’dan <b>' + fark + ' puan</b> önde: arada bir okunan anahtarlar LRU’da sıcak anahtarları yerinden edebiliyor, LFU’da çoğunlukla edemiyor. Belleği bir kademe ' + (enBuyuk ? 'küçültüp' : 'büyütüp') + ' karşılaştır: bu trafikte daha çok bellek, politika değiştirmekten fazla kazandırıyor.', 'LFU is <b>' + fark + ' points</b> ahead of LRU: keys read once in a while can push hot keys out of LRU, but mostly not out of LFU. ' + (enBuyuk ? 'Lower' : 'Raise') + ' the memory one step and compare: with this traffic, more memory buys more than switching the policy.');
    ozetle('tahliye', m);
  }

  // =================================================================== 3 · BAYAT VERİ
  const K = 'cache:user:42', BT = 'kira:7f3a';
  // [kim, komut, açıklama TR, EN, Redis'teki değer, MSSQL'deki değer]
  const ADIMLAR = {
    once: [
      ['B', 'DEL ' + K, 'kopya silindi', 'the copy is deleted', null, 'Ali'],
      ['A', 'GET ' + K, 'ıska', 'miss', null, 'Ali'],
      ['A', 'SELECT Name …', 'Ali okundu', 'read Ali', null, 'Ali'],
      ['A', "SET … 'Ali' EX 30", 'önbelleğe yazıldı', 'written to the cache', 'Ali', 'Ali'],
      ['B', "UPDATE … 'Veli'", 'yavaş sorgu ancak bitti', 'the slow query finishes only now', 'Ali', 'Veli'],
      ['A', 'GET ' + K, 'isabet: Ali, TTL bitene kadar', 'hit: Ali, until the TTL ends', 'Ali', 'Veli']],
    sonra: [
      ['A', 'GET ' + K, 'ıska: TTL az önce doldu', 'miss: the TTL has just expired', null, 'Ali'],
      ['A', 'SELECT Name …', 'Ali okundu; cevap yolda takıldı', 'read Ali; the reply is held up', null, 'Ali'],
      ['B', "UPDATE … 'Veli'", 'değer değişti', 'the value changed', null, 'Veli'],
      ['B', 'DEL ' + K, 'silinecek kopya yok', 'there is no copy to delete', null, 'Veli'],
      ['A', "SET … 'Ali' EX 30", 'eski değer önbelleğe girdi', 'the old value goes into the cache', 'Ali', 'Veli'],
      ['A', 'GET ' + K, 'isabet: Ali, TTL bitene kadar', 'hit: Ali, until the TTL ends', 'Ali', 'Veli']],
    kira: [
      ['A', 'GET ' + K, 'ıska', 'miss', null, 'Ali'],
      ['A', 'SET … "' + BT + '" NX EX 5', 'belirteç bırakıldı', 'left a token', BT, 'Ali'],
      ['A', 'SELECT Name …', 'Ali okundu; cevap yolda takıldı', 'read Ali; the reply is held up', BT, 'Ali'],
      ['B', "UPDATE … 'Veli'", 'değer değişti', 'the value changed', BT, 'Veli'],
      ['B', 'DEL ' + K, 'belirteç de silindi', 'the token is deleted too', null, 'Veli'],
      ['A', "SET … 'Ali' IFEQ \"" + BT + '"', 'yazılmadı: belirteç artık yok', 'not written: the token is gone', null, 'Veli'],
      ['A', 'GET ' + K, 'ıska → veritabanından Veli', 'miss → Veli from the database', 'Veli', 'Veli']],
    ttl: [
      ['A', 'GET ' + K, 'isabet: Ali (TTL’e 25 sn var)', 'hit: Ali (25 s of TTL left)', 'Ali', 'Ali'],
      ['B', "UPDATE … 'Veli'", 'değer değişti, önbelleğe dokunulmadı', 'the value changed; the cache wasn’t touched', 'Ali', 'Veli'],
      ['A', 'GET ' + K, 'isabet: Ali; 25 sn boyunca hep eski', 'hit: Ali; stale for 25 s', 'Ali', 'Veli'],
      [null, 'TTL', 'süre doldu, anahtar silindi', 'time is up, the key is gone', null, 'Veli'],
      ['A', 'GET ' + K, 'ıska → veritabanından Veli', 'miss → Veli from the database', 'Veli', 'Veli']]
  };
  const SIRA = {
    once: ['DEL → UPDATE', ['Yanlış sıra: kopya silindikten sonra, UPDATE bitmeden gelen ilk okuma eski değeri önbelleğe geri koyuyor. Yarışı yazmanın kendisi başlatıyor.', 'The wrong order: the first read that arrives after the copy is deleted, but before the UPDATE finishes, puts the old value back. The write itself starts the race.']],
    sonra: ['UPDATE → DEL', ['Doğru sıra, ama yarış yine de mümkün: kopya tam yazma sırasında yoksa ve okuyan gecikirse eski değer geri yazılabilir. Nadirdir ve zararını TTL sınırlar; bu yüzden DEL yapsan bile bir TTL koy.', 'The right order, yet a race is still possible: if the copy happens to be missing during the write and the reader is delayed, the old value can be written back. It’s rare, and the TTL limits the damage; so set a TTL even if you DEL.']],
    kira: [['UPDATE → DEL + kiralama', 'UPDATE → DEL + lease'], ['Iskada okuyan, anahtara bir belirteç bırakır ve değeri yalnız belirteç hâlâ yerindeyse yazar. Araya giren DEL belirteci de sildiği için eski değer önbelleğe giremez. Facebook’un memcache makalesindeki “lease” fikri; Redis 8.4’te <code>SET … IFEQ</code> ile tek komut.', 'On a miss the reader leaves a token on the key and writes the value only if the token is still there. A DEL in between removes the token too, so the old value can’t get into the cache. It’s the “lease” idea from Facebook’s memcache paper; a single command, <code>SET … IFEQ</code>, in Redis 8.4.']],
    ttl: [['yalnız TTL', 'TTL only'], ['Hiç silmezsen kopya, TTL bitene kadar eski kalır. Haber listesi için kabul edilebilir; stok, fiyat ya da bakiye için değil.', 'If you never delete it, the copy stays stale until the TTL ends. Fine for a news list; not for stock, prices or balances.']]
  };
  const sirAd = (s) => (Array.isArray(SIRA[s][0]) ? T(SIRA[s][0][0], SIRA[s][0][1]) : SIRA[s][0]);
  let oynat = 0;
  function adimCiz(kac) {   // kac: gösterilen adım sayısı (verilmezse hepsi)
    const l = ADIMLAR[D.adim], n = kac == null ? l.length : kac;
    const kutu = (v, bayat) => '<span class="lab-v' + (v == null ? ' yok' : bayat ? ' bayat' : /^kira:/.test(v) ? ' belirtec' : '') + '">' + (v == null ? esc(T('yok', 'none')) : esc(v)) + (bayat ? '<em>' + esc(T('bayat', 'stale')) + '</em>' : '') + '</span>';
    alan('bayat', 'adim').innerHTML = '<div class="lab-tw" tabindex="0" role="region" aria-label="' + esc(T('İki isteğin adımları: ', 'The steps of the two requests: ') + sirAd(D.adim)) + '"><table class="lab-y"><thead><tr><th scope="col"><span class="vh">' + esc(T('adım', 'step')) + '</span></th><th scope="col">' + esc(T('okuyan istek', 'reading request')) + '</th><th scope="col">' + esc(T('yazan istek', 'writing request')) + '</th><th scope="col">Redis</th><th scope="col">MSSQL</th></tr></thead><tbody>' +
      l.map(([kim, komut, tr, en, r, d], i) => {
        const hucre = '<code>' + esc(komut) + '</code><small>' + esc(T(tr, en)) + '</small>', bayat = r != null && r !== d && !/^kira:/.test(r);
        return '<tr class="' + (i >= n ? 'gizli' : i === n - 1 && kac != null ? 'simdi' : '') + '"><th scope="row">' + (i + 1) + '</th><td>' + (kim === 'A' ? hucre : kim ? '' : hucre) + '</td><td>' + (kim === 'B' ? hucre : '') + '</td><td>' + kutu(r, bayat) + '</td><td>' + kutu(d, false) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  function oynatBasla() {
    clearInterval(oynat);
    if (G.reduce) { adimCiz(); return; }
    let n = 1; adimCiz(n);
    oynat = setInterval(() => { n++; if (n > ADIMLAR[D.adim].length) { clearInterval(oynat); adimCiz(); return; } adimCiz(n); }, 1100);
  }
  function bayatCiz() {
    const r = sonuc.bayat.r;
    clearInterval(oynat); adimCiz();
    alan('bayat', 'tablo').innerHTML = tablo([[T('bayat okuma', 'stale reads'), T('okumalar içinde', 'of all reads')], [T('eski kalan yazma', 'writes left stale'), T('1.000 yazmada', 'out of 1,000')], [T('en uzun bayat süre', 'longest stale spell')], [T('isabet oranı', 'hit ratio')]],
      r.map((x) => ({ ad: sirAd(x.strateji), secili: x.strateji === D.adim, h: [{ v: x.bayatOran, y: yuzde(x.bayatOran, x.bayatOran === 0 ? 0 : x.bayatOran < 0.01 ? 2 : 1) }, { v: x.bayatYazma, y: sayi(x.bayatYazma) }, { v: x.enUzun, y: x.enUzun ? sn(x.enUzun) : '—' }, { v: x.isabet, y: yuzde(x.isabet) }] })));
    ozetle('bayat', T(SIRA[D.adim][1][0], SIRA[D.adim][1][1]), D.adim === 'kira' ? 'shield' : 'bulb');
  }

  // =================================================================== 4 · AYNI ANDA DOLAN TTL'LER
  function dalgaCiz(canli) {
    const [a, b] = sonuc.dalga.r, j = yuzde(D.dalga.jitter, 0), ja = T('jitter yok', 'no jitter'), jb = '±' + j + ' jitter', yMax = Math.ceil(a.tepe / 100) * 100;
    cizgi(alan('dalga', 'grafik'), {
      seriler: [{ ad: ja, renk: '#6CB6FF', v: a.sn, uc: ja }, { ad: jb, renk: '#F2B33D', v: b.sn, uc: jb }],
      x: (i) => i, ters: (v) => v, xMax: 300, xAdim: 60, xEt: (v) => v + T(' sn', ' s'), yMax, yAdim: 100, yEt: (v) => sayi(v), deger: (v) => sayi(v) + T(' sorgu/sn', ' queries/s'), baslik: (i) => T(i + '. saniye', 'second ' + i), sag: 132,
      ad: T('Saniyedeki veritabanı sorgusu, 5 dakika boyunca. En yüksek: jitter yokken ', 'Database queries per second across 5 minutes. Peak: without jitter ') + sayi(a.tepe) + ', ' + jb + ' ' + sayi(b.tepe)
    }, canli);
    alan('dalga', 'tablo').innerHTML = tablo([[T('en yüksek yük', 'peak load'), T('sorgu/sn', 'queries/s')], [T('toplam sorgu', 'total queries'), T('5 dakikada', 'in 5 minutes')]],
      [[a, ja, '#6CB6FF'], [b, jb, '#F2B33D']].map(([x, ad, renk]) => ({ ad, renk, h: [{ v: x.tepe, y: sayi(x.tepe) }, { v: x.toplam, y: sayi(x.toplam) }] })));
    ozetle('dalga', T('En yüksek yük <b>' + sayi(a.tepe) + ' → ' + sayi(b.tepe) + '</b> sorgu/sn (' + sayi(a.tepe / b.tepe, 1) + ' kat az). Toplam sorgu neredeyse aynı: jitter işi azaltmaz, zamana yayar. Jitter yokken de süreler ilk dalgadan sonra kendiliğinden biraz dağılıyor, çünkü her anahtar yeniden ancak istendiği anda yazılıyor.',
      'Peak load <b>' + sayi(a.tepe) + ' → ' + sayi(b.tepe) + '</b> queries/s (' + sayi(a.tepe / b.tepe, 1) + '× less). The total barely changes: jitter doesn’t remove work, it spreads it out. Even without jitter the lifetimes drift apart a little after the first wave, because each key is written again only when someone asks for it.'));
  }
  const CIZ = { yazma: yazmaCiz, tahliye: tahliyeCiz, bayat: bayatCiz, dalga: dalgaCiz };

  // =================================================================== SEKMELER VE AYARLAR
  const sekmeler = $$('.lab-sc [data-deney]');
  function sec(deney, odak) {
    if (!CIZ[deney]) return;
    D.deney = deney;
    sekmeler.forEach((b) => { const on = b.dataset.deney === deney; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on && odak) b.focus(); });
    $$('.lab-p').forEach((p) => { p.hidden = p.id !== 'lab-' + deney; });
    calistir(deney);
  }
  const basili = (seg, v) => $$('button', seg).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(v))));
  function ayarla(deney, alanAdi, v) {
    const seg = $('[data-ayar="' + deney + '.' + alanAdi + '"]');
    if (!seg || !$('[data-v="' + v + '"]', seg)) return false;
    basili(seg, v);
    if (deney === 'bayat') { D.adim = v; if (sonuc.bayat) bayatCiz(); return true; }
    D[deney][alanAdi] = isNaN(+v) ? v : +v;
    return true;
  }
  lab.addEventListener('click', (e) => {
    const t = e.target.closest('.lab-sc [data-deney]');
    if (t) { sec(t.dataset.deney); return; }
    const b = e.target.closest('[data-ayar] [data-v]');
    if (b) { const [d, k] = b.closest('[data-ayar]').dataset.ayar.split('.'); if (ayarla(d, k, b.dataset.v) && d !== 'bayat') calistir(d, true); return; }
    const kod = e.target.closest('[data-kod]');
    if (kod) { const g = kod.closest('.lab-kod'); $$('[data-kod]', g).forEach((x) => x.setAttribute('aria-pressed', String(x === kod))); $$('[data-kodp]', g).forEach((x) => { x.hidden = x.dataset.kodp !== kod.dataset.kod; }); return; }
    if (e.target.closest('[data-oynat]')) { oynatBasla(); return; }
    if (e.target.closest('[data-tohum]')) { D.tohum++; tohumYaz(); calistir(D.deney, true); return; }
    const iz = e.target.closest('[data-izle]');
    if (iz && G.sema) G.sema.izle(iz.dataset.izle);
  });
  $('.lab-sc').addEventListener('keydown', (e) => {
    const i = sekmeler.findIndex((b) => b.dataset.deney === D.deney), n = sekmeler.length;
    const k = { ArrowDown: (i + 1) % n, ArrowRight: (i + 1) % n, ArrowUp: (i - 1 + n) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (k == null) return;
    e.preventDefault(); sec(sekmeler[k].dataset.deney, true);
  });
  const tohumYaz = () => { $('[data-alan="tohum"]').textContent = D.tohum; };
  // Derslerden, yazılardan ve adresten (#lab-tahliye): "tahliye", "tahliye:tarama", "bayat:once"
  function ac(yol, kaydir) {
    const [deney, v] = String(yol || '').split(':');
    if (!CIZ[deney]) return false;
    if (v) ayarla(deney, { yazma: 'oran', tahliye: 'desen', bayat: 'sira', dalga: 'jitter' }[deney], v);
    sec(deney);
    if (kaydir) {
      lab.scrollIntoView({ behavior: G.reduce ? 'auto' : 'smooth', block: 'start' });
      lab.classList.remove('ders-hedef'); void lab.offsetWidth; lab.classList.add('ders-hedef'); setTimeout(() => lab.classList.remove('ders-hedef'), 1900);
      setTimeout(() => { const b = $('.lab-sc [aria-selected="true"]'); if (b) b.focus({ preventScroll: true }); }, G.reduce ? 0 : 420);
    }
    return true;
  }
  let boy = 0, zt = 0;
  new ResizeObserver(() => { const w = lab.clientWidth; if (w === boy) return; const ilk = !boy; boy = w; if (ilk) return; clearTimeout(zt); zt = setTimeout(() => { if (sonuc[D.deney]) CIZ[D.deney](false); }, 120); }).observe(lab);
  document.addEventListener('garage:lang', () => { Object.keys(sonuc).forEach((d) => CIZ[d](false)); });

  window.GarageOnbellek = { ac };
  tohumYaz(); sec('yazma');
  lab.classList.add('hazir');
})();
