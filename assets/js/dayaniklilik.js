// Garage — Dayanıklılık laboratuvarının arayüzü (dayaniklilik.js)
// API sayfasındaki beş deneyin çizimi ve metinleri. Hesap dayaniklilik-motor.js'te, bir Web Worker'da; sekmeler, ayarlar,
// tablo ve çizgi grafiği lab.js'te. ders.js bu dosyayı laboratuvara yaklaşınca yükler (sayfa açılışında indirilmez).
(function () {
  'use strict';
  const G = window.GARAGE;
  if (!G || !window.GarageLab || G.lab || !document.getElementById('dayanikLab')) return;
  const D = {
    deney: 'deneme', tohum: 42,
    deneme: { ariza: 'donma', doluluk: 0.5, iptal: 0 }, devre: { senaryo: 'kesinti', trafik: 50, esik: 0.1, mola: 5 },
    bekleme: { esik: 100, cagri: 1, kaynak: 'sunucu' }, bolme: { trafik: 20, sinir: 30 },
    boru: { senaryo: 'donma', toplam: 0, yeniden: 'ustel', devre: 'yok', sinir: 1 }
  };
  const { $, $$, T, esc, sayi, yuzde, ms, sn, sonuc, alan, ozetle, tablo, cizgi, basla } = window.GarageLab({
    kok: 'dayanikLab', ad: 'dayaniklilik', motor: 'dayaniklilik-motor.js', yedek: 'GarageDayaniklilikMotor', D,
    kisayol: { deneme: 'ariza', devre: 'senaryo', bekleme: 'esik', bolme: 'sinir', boru: 'senaryo' },
    tikla(e) { if (e.target.closest('[data-oynat]')) havuzOynat(); }
  });

  // =================================================================== ORTAK
  const GRI = '#7D8590', MOR = '#A371F7', SARI = '#F2B33D', MAVI = '#6CB6FF', YESIL = '#8FE3C8';   // renk körlüğünde de ayrılıyorlar (OKLab uzaklığı en az 11)
  const duz = (a, w) => Array.from(a, (_, i) => { let k = 0, t = 0; for (let j = Math.max(0, i - w); j <= Math.min(a.length - 1, i + w); j++) { k++; t += a[j]; } return t / k; });   // kayan ortalama
  const oranlar = (x) => { const a = duz(x.basariSn, 2), b = duz(x.istekSn, 2); return a.map((v, i) => (b[i] ? Math.min(1, v / b[i]) : 1)); };
  const kat = (x) => '×' + sayi(x, 2);
  const sureY = (v) => (v == null ? T('toparlanamadı', 'never') : v === 0 ? T('hemen', 'at once') : v + T(' sn', ' s'));
  const toparV = (v, enb) => (v == null ? enb : v);
  const saniye = (i) => T(i + '. saniye', 'second ' + i);
  const snEt = (v) => v + T(' sn', ' s');

  // =================================================================== 1 · YENİDEN DENEME
  const STR = {
    yok: [['yeniden deneme yok', 'no retries'], ['deneme yok', 'no retries'], GRI], hemen: [['hemen, 3 kez', 'at once, 3 times'], ['hemen', 'at once'], MOR],
    ustel: [['üstel + jitter, 3 kez', 'exponential + jitter, 3 times'], ['üstel + jitter', 'exp. + jitter'], SARI], butce: [['üstel + jitter + bütçe', 'exponential + jitter + budget'], ['+ bütçe', '+ budget'], MAVI],
    devre: [['üstel + jitter + devre kesici', 'exponential + jitter + breaker'], ['+ devre kesici', '+ breaker'], YESIL]
  };
  const ad = (k, kisa) => T(STR[k][kisa ? 1 : 0][0], STR[k][kisa ? 1 : 0][1]);
  // Arıza sürerken tek bir istek: her deneme 1 sn'lik süre sınırına takılıyor. Beklemeler, Polly'nin jitter formülünün ortalaması (taban 1 sn)
  const ARA = [870, 1160, 2080];
  function tekCiz() {
    const TOP = 9000, pay = (v) => (v / TOP * 100).toFixed(2) + '%', d = (t, w) => '<i class="dn" style="left:' + pay(t) + ';width:' + pay(w) + '"></i>', b = (t, w) => '<i class="ar" style="left:' + pay(t) + ';width:' + pay(w) + '"></i>';
    let u = '', t = 0; for (let k = 0; k < 4; k++) { u += d(t, 1000); t += 1000; if (k < 3) { u += b(t, ARA[k]); t += ARA[k]; } }
    const satir = (k, ic, son, not) => '<li><b><i style="background:' + STR[k][2] + '" aria-hidden="true"></i>' + esc(ad(k)) + '</b><div class="lab-d-yol" aria-hidden="true">' + ic + '<span style="left:' + pay(son) + '">' + esc(not) + '</span></div></li>';
    alan('deneme', 'tek').innerHTML = '<ul class="lab-d">' +
      satir('yok', d(0, 1000), 1000, T('hata · 1 sn', 'error · 1 s')) +
      satir('hemen', [0, 1, 2, 3].map((k) => d(k * 1000, 1000)).join(''), 4000, T('hata · 4 sn, 4 çağrı', 'error · 4 s, 4 calls')) +
      satir('ustel', u, t, T('hata · ', 'error · ') + sn(t)) +
      satir('butce', d(0, 1000), 1000, T('hata · 1 sn; yeniden deneme bütçesi bitti', 'error · 1 s; the retry budget is spent')) +
      satir('devre', '', 0, T('devre açık: beklemeden hata, sunucuya çağrı gitmez', 'breaker open: error at once, nothing reaches the server')) + '</ul>' +
      '<p class="lab-d-alt"><span><i class="dn"></i>' + esc(T('1 sn beklenip kesilen çağrı', 'a call cut off after 1 s')) + '</span><span><i class="ar"></i>' + esc(T('bir sonraki denemeden önceki bekleme', 'the wait before the next attempt')) + '</span></p>';
  }
  function denemeCiz(canli) {
    const { olay, kapasite, sonuc: r } = sonuc.deneme.r, { ariza, doluluk, iptal } = D.deneme, o = {}; r.forEach((x) => { o[x.strateji] = x; });
    tekCiz();
    const enb = Math.max(...r.map((x) => Math.max(...duz(x.gelen, 1)))), yMax = Math.ceil(Math.max(enb, kapasite) * 1.04 / 100) * 100, bant = olay ? { bant: olay, bantAd: T('sunucu donuyor', 'the server freezes') } : {};
    const g1 = cizgi(alan('deneme', 'yuk'), Object.assign({
      seriler: r.map((x) => ({ ad: ad(x.strateji, 1), renk: STR[x.strateji][2], v: duz(x.gelen, 1), uc: ad(x.strateji, 1) })), H: 200, sag: 126,
      x: (i) => i, ters: (v) => v, xMax: 180, xAdim: 30, xEt: snEt, yMax, yAdim: yMax > 300 ? 200 : 100, yEt: (v) => sayi(v), deger: (v) => sayi(v) + T(' çağrı/sn', ' calls/s'), baslik: saniye,
      ref: { v: kapasite, ad: T('sunucunun kapasitesi: ', 'server capacity: ') + sayi(kapasite) + '/' + T('sn', 's') },
      ad: T('Sunucuya saniyede gelen çağrı, 3 dakika boyunca. En yüksek: ', 'Calls per second reaching the server, across 3 minutes. Peak: ') + r.map((x) => ad(x.strateji, 1) + ' ' + sayi(Math.max(...duz(x.gelen, 1)))).join(', ')
    }, bant), canli);
    const g2 = cizgi(alan('deneme', 'grafik'), Object.assign({
      seriler: r.map((x) => { const v = oranlar(x); return { ad: ad(x.strateji, 1), renk: STR[x.strateji][2], v, uc: ad(x.strateji, 1) }; }), H: 200, sag: 126,
      x: (i) => i, ters: (v) => v, xMax: 180, xAdim: 30, xEt: snEt, yMax: 1, yAdim: 0.25, yEt: (v) => yuzde(v, 0), deger: (v) => yuzde(v, 0), baslik: saniye,
      ad: T('Gönderildiği saniyeye göre başarılı istek oranı. Toplam: ', 'Share of successful requests by the second they were sent. Overall: ') + r.map((x) => ad(x.strateji, 1) + ' ' + yuzde(x.basari / x.istek)).join(', ')
    }, bant), canli);
    g1.es.push(g2); g2.es.push(g1);
    const enT = Math.max(...r.map((x) => x.toparlanma || 0), 130);
    alan('deneme', 'tablo').innerHTML = tablo([
      [T('başarı oranı', 'success rate'), T('3 dakikanın tamamı', 'all 3 minutes')], [T('sunucuya giden çağrı', 'calls to the server'), T('istek başına', 'per request')], [T('iki kez işlenen', 'processed twice'), T('istek', 'requests')],
      [T('en uzun bekleyiş', 'longest wait'), 'p99'], [T('toparlanma', 'recovery'), olay ? T('donma bitince', 'after the freeze') : T('arıza yok', 'no outage')]
    ], r.map((x) => ({ ad: ad(x.strateji), renk: STR[x.strateji][2], h: [{ v: x.basari / x.istek, y: yuzde(x.basari / x.istek) }, { v: x.cagri / x.istek, y: kat(x.cagri / x.istek) }, { v: x.cift, y: sayi(x.cift) }, { v: x.p99, y: x.p99 < 1000 ? ms(x.p99) : sn(x.p99) }, olay ? { v: toparV(x.toparlanma, enT), y: sureY(x.toparlanma) } : { v: 0, y: '—' }] })));
    const carpan = 4 * doluluk, h = o.hemen, u = o.ustel, y = o.yok, c = o.devre, b = o.butce;
    let m;
    if (ariza === 'hata') m = T('Hata geçiciyse yeniden denemek tam yerinde: başarı <b>' + yuzde(y.basari / y.istek) + ' → ' + yuzde(u.basari / u.istek) + '</b>, sunucunun yükü yalnız ' + yuzde(u.cagri / u.istek - 1, 0) + ' artıyor. Bütçe burada biraz kısıyor (' + yuzde(b.basari / b.istek) + '), çünkü her yeni istek kovaya yalnız onda bir jeton atıyor. Şimdi arızayı <b>10 sn donma</b> yap.',
      'When errors are transient, retrying is exactly right: success goes <b>' + yuzde(y.basari / y.istek) + ' → ' + yuzde(u.basari / u.istek) + '</b> while the server’s load grows by only ' + yuzde(u.cagri / u.istek - 1, 0) + '. The budget holds back a little here (' + yuzde(b.basari / b.istek) + ') because each new request adds only a tenth of a token. Now switch the trouble to a <b>10 s freeze</b>.');
    else if (u.toparlanma == null) m = T('Donma 10 saniye sürdü, etkisi hiç bitmedi: yeniden deneyen iki strateji deneyin sonuna kadar toparlanamıyor. Her istek 4 kez deneniyor, yani yük 4 × ' + yuzde(doluluk, 0) + ' = <b>' + yuzde(carpan, 0) + '</b>; sunucu ancak ' + yuzde(1, 0) + '’ünü kaldırabilir. Üstel bekleme çağrıyı <b>azaltmıyor, yalnız erteliyor</b>. Bütçe (' + sureY(b.toparlanma) + ') ve devre kesici (' + sureY(c.toparlanma) + ') çağrıyı gerçekten azalttığı için sunucu ayağa kalkıyor.' + (iptal ? ' Vazgeçilen istekleri sunucuda da iptal etmek burada yetmiyor: kuyruk hep süresi dolmak üzere olanlarla dolu.' : ''),
      'The freeze lasted 10 seconds; its effect never ends: both retrying strategies fail to recover until the end of the run. Every request is tried 4 times, so the load is 4 × ' + yuzde(doluluk, 0) + ' = <b>' + yuzde(carpan, 0) + '</b> of what the server can take. Exponential backoff <b>doesn’t reduce the calls, it only delays them</b>. The budget (' + sureY(b.toparlanma) + ') and the breaker (' + sureY(c.toparlanma) + ') really do cut calls, so the server gets back on its feet.' + (iptal ? ' Cancelling abandoned requests on the server isn’t enough here: the queue is always full of requests about to expire.' : ''));
    else m = T('Bu kez fırtına kendiliğinden sönüyor: sunucunun boş payı büyük. Her istek 4 kez denense bile yük 4 × ' + yuzde(doluluk, 0) + ' = <b>' + yuzde(carpan, 0) + '</b>, kapasitenin altında. ' + (iptal ? 'Vazgeçilen istekler sunucuda da iptal olduğu için yetişilecek bir yığın da kalmıyor.' : 'Donmadan sonra hemen deneyen ' + sureY(h.toparlanma) + ', üstel bekleyen ' + sureY(u.toparlanma) + ' içinde toparlanıyor.') + ' Doluluğu ' + yuzde(0.5, 0) + ' yapıp yeniden bak.',
      'This time the storm dies down by itself: the server has plenty of headroom. Even with 4 attempts per request the load is 4 × ' + yuzde(doluluk, 0) + ' = <b>' + yuzde(carpan, 0) + '</b>, below capacity. ' + (iptal ? 'Abandoned requests are cancelled on the server too, so there is no backlog to work through.' : 'After the freeze, retrying at once recovers in ' + sureY(h.toparlanma) + ', exponential backoff in ' + sureY(u.toparlanma) + '.') + ' Set the load to ' + yuzde(0.5, 0) + ' and look again.');
    ozetle('deneme', m);
  }

  // =================================================================== 2 · DEVRE KESİCİ
  const DURUM = { kapali: ['kapalı', 'closed'], acik: ['açık', 'open'], yari: ['yarı açık', 'half-open'] };
  function devreCiz(canli) {
    const { olay, sonuc: [y, v] } = sonuc.devre.r, { senaryo, trafik, esik, mola } = D.devre, N = 150, kes = senaryo === 'kesinti';
    const g = v.devre, parca = g.map(([t, d], i) => ({ a: t, b: Math.min(N, i + 1 < g.length ? g[i + 1][0] : N), tur: d, ad: T(DURUM[d][0], DURUM[d][1]) })).filter((s) => s.a < N && s.b > s.a);
    const suan = (i) => { const d = i < 0 ? null : (parca.filter((s) => s.a <= i).pop() || parca[0]).tur; $$('#lab-devre [data-durum]').forEach((e) => { e.classList.toggle('suan', e.dataset.durum === d); }); };
    alan('devre', 'durum').innerHTML = '<ol class="lab-dk">' + [
      ['kapali', T('istekler geçer, hatalar sayılır', 'requests go through, failures are counted'), T('son 30 sn’de en az 100 çağrı ve hata oranı ≥ ', 'at least 100 calls in 30 s and a failure rate ≥ ') + yuzde(esik, 0)],
      ['acik', T('çağrı gitmez, istek hemen hata alır', 'no calls are made, requests fail at once'), T(mola + ' sn mola', 'a ' + mola + ' s break')],
      ['yari', T('tek bir deneme çağrısı geçer', 'a single trial call goes through'), T('başarırsa kapanır, başaramazsa yeniden açılır', 'success closes it, failure opens it again')]
    ].map(([d, ne, ok]) => '<li data-durum="' + d + '" class="' + d + '"><b>' + esc(T(DURUM[d][0], DURUM[d][1])) + '</b><span>' + esc(ne) + '</span></li><li class="ok" aria-label="' + esc(T('geçiş', 'transition')) + '">' + G.icon('arrow') + '<small>' + esc(ok) + '</small></li>').join('') + '</ol>';
    const s = (x) => (kes ? duz(x.bekleSn, 1).map((b) => b / 1000) : oranlar(x)), a1 = T('devre kesici yok', 'no breaker'), a2 = T('devre kesici var', 'with a breaker');
    alan('devre', 'grafik-ad').textContent = kes ? T('Kullanıcının beklediği süre · ortalama', 'How long the user waits · average') : T('Başarılı istek oranı', 'Share of successful requests');
    cizgi(alan('devre', 'grafik'), Object.assign({
      seriler: [{ ad: a1, renk: GRI, v: s(y), uc: a1 }, { ad: a2, renk: YESIL, v: s(v), uc: a2 }], H: 250, sag: 132, serit: parca, seritAd: T('devre', 'breaker'), seritInce: 'kapali',
      x: (i) => i, ters: (k) => k, xMax: N, xAdim: 30, xEt: snEt, baslik: (i) => saniye(i) + ' · ' + T('devre ', 'breaker ') + (parca.filter((q) => q.a <= i).pop() || parca[0]).ad, sec: suan,
      ad: (kes ? T('Ortalama bekleyiş, saniye saniye.', 'Average wait, second by second.') : T('Başarı oranı, saniye saniye.', 'Success rate, second by second.')) + ' ' + T('Devre ' + g.filter((q) => q[1] === 'acik').length + ' kez açıldı.', 'The breaker opened ' + g.filter((q) => q[1] === 'acik').length + ' times.')
    }, olay ? { bant: olay, bantAd: T('servis cevap vermiyor', 'the service doesn’t answer') } : {}, kes ? { yMax: 2.5, yAdim: 0.5, yEt: (k) => sayi(k, 1) + T(' sn', ' s'), deger: (k) => (k < 1 ? ms(k * 1000) : sayi(k, 2) + T(' sn', ' s')) } : { yMax: 1, yAdim: 0.25, yEt: (k) => yuzde(k, 0), deger: (k) => yuzde(k, 0) }), canli);
    const ara = (x) => { let k = 0, t = 0; for (let i = 30; i < 90; i++) { k += x.istekSn[i]; t += x.bekleSn[i] * x.istekSn[i]; } return t / k; }, cagri = (x) => x.gelen.slice(30, 90).reduce((p, q) => p + q, 0), acilma = (x) => (x.devre ? x.devre.filter((q) => q[1] === 'acik').length : 0);
    alan('devre', 'tablo').innerHTML = tablo([[T('ortalama bekleyiş', 'average wait'), T('30.–90. saniyeler', 'seconds 30–90')], [T('servise giden çağrı', 'calls to the service'), T('30.–90. saniyeler', 'seconds 30–90')], [T('başarı oranı', 'success rate'), T('deneyin tamamı', 'the whole run')], [T('boşuna reddedilen', 'rejected for nothing'), T('servis sağlamken', 'while it was healthy')], [T('devre açıldı', 'breaker opened'), T('kez', 'times')]],
      [[y, a1, GRI], [v, a2, YESIL]].map(([x, n, renk]) => ({ ad: n, renk, h: [{ v: ara(x), y: ms(ara(x)) }, { v: cagri(x), y: sayi(cagri(x)) }, { v: x.basari / x.istek, y: yuzde(x.basari / x.istek) }, { v: x.redSaglam, y: sayi(x.redSaglam) }, { v: acilma(x), y: sayi(acilma(x)) }] })));
    let m;
    if (!acilma(v) && !kes && esik === 0.1 && trafik >= 4) m = T('Bu dizide devre açılmadı, ama şans eseri: hata oranı tam eşikte geziniyor. Trafiği 50 yap ya da <b>Başka dizi</b>’ye bas.', 'The breaker didn’t open in this sequence, but only by luck: the failure rate hovers right at the threshold. Set the traffic to 50 or press <b>Another sequence</b>.');
    else if (!acilma(v)) m = trafik < 4 ? T('Devre hiç açılmadı. Polly’nin varsayılan ayarı karar vermek için 30 saniyede <b>en az 100 çağrı</b> istiyor; saniyede ' + trafik + ' istekle pencerede yalnız ' + trafik * 30 + ' çağrı birikiyor. Az trafikli bir serviste <code>MinimumThroughput</code>’u düşürmezsen devre kesicin var sanırsın, yoktur.',
        'The breaker never opened. Polly’s default needs <b>at least 100 calls</b> in 30 seconds to decide; at ' + trafik + ' requests per second the window holds only ' + trafik * 30 + '. On a low-traffic service, unless you lower <code>MinimumThroughput</code>, you think you have a breaker but you don’t.')
      : T('Eşik ' + yuzde(esik, 0) + ' iken devre açılmıyor: hatalar eşiğin çok altında, istekler olduğu gibi geçiyor ve arada kalan hataları yeniden deneme toplar. Eşiği ' + yuzde(0.1, 0) + ' yapıp farkı gör.', 'With a ' + yuzde(esik, 0) + ' threshold the breaker stays closed: failures are far below it, requests go through as they are, and retries can pick up the odd error. Set the threshold to ' + yuzde(0.1, 0) + ' and see the difference.');
    else if (!kes) m = T('Servis isteklerin ' + yuzde(0.9, 0) + '’ına doğru cevap veriyor, ama hata oranı tam eşikte: devre <b>' + acilma(v) + ' kez</b> açılıyor ve sağlam isteklerin de önünü kesiyor. Başarı <b>' + yuzde(y.basari / y.istek, 0) + ' → ' + yuzde(v.basari / v.istek, 0) + '</b>. ' + (mola > 5 ? 'Uzun mola zararı büyütüyor. ' : '') + 'Eşik, servisin normal hata oranından belirgin biçimde yüksek olmalı; ' + yuzde(0.5, 0) + ' ile dene.',
        'The service answers ' + yuzde(0.9, 0) + ' of requests correctly, but its failure rate sits right at the threshold: the breaker opens <b>' + acilma(v) + ' times</b> and blocks healthy requests too. Success goes <b>' + yuzde(y.basari / y.istek, 0) + ' → ' + yuzde(v.basari / v.istek, 0) + '</b>. ' + (mola > 5 ? 'The long break makes it worse. ' : '') + 'The threshold should be clearly above the service’s normal failure rate; try ' + yuzde(0.5, 0) + '.');
    else m = T('Devre kesici arızayı gidermez, <b>bekleyişi ve boş çağrıyı</b> keser: kullanıcı hata cevabını ' + ms(ara(y)) + ' yerine ortalama <b>' + ms(ara(v)) + '</b> içinde alıyor, arızalı servise ' + sayi(cagri(y)) + ' yerine <b>' + sayi(cagri(v)) + '</b> çağrı gidiyor. Devrenin açılması ' + sayi(parca.find((q) => q.tur === 'acik').a - 30, 1) + ' sn sürdü. ' + (v.redSaglam ? 'Bedeli: servis düzeldikten sonra mola bitene kadar <b>' + sayi(v.redSaglam) + ' istek</b> boşuna reddedildi.' : 'Bu dizide mola tam zamanında bitti: boşuna reddedilen istek olmadı.'),
      'A breaker doesn’t fix the outage; it cuts <b>the waiting and the pointless calls</b>: users get their error in <b>' + ms(ara(v)) + '</b> on average instead of ' + ms(ara(y)) + ', and the failing service receives <b>' + sayi(cagri(v)) + '</b> calls instead of ' + sayi(cagri(y)) + '. It took ' + sayi(parca.find((q) => q.tur === 'acik').a - 30, 1) + ' s to open. ' + (v.redSaglam ? 'The price: after the service recovered, <b>' + sayi(v.redSaglam) + ' requests</b> were rejected for nothing until the break ended.' : 'In this sequence the break ended just in time: no request was rejected for nothing.'));
    ozetle('devre', m);
  }

  // =================================================================== 3 · NE KADAR BEKLEMELİ?
  const BEK = { bekle: [['sonuna kadar bekle', 'wait it out'], GRI], kes: [['kes, yeniden dene', 'cut off, retry'], SARI], yedek: [['yedek istek gönder', 'send a hedge'], MAVI] };
  const bAd = (k) => T(BEK[k][0][0], BEK[k][0][1]);
  function beklemeCiz(canli) {
    const r = sonuc.bekleme.r, { esik, cagri, kaynak } = D.bekleme, o = {}; r.forEach((x) => { o[x.strateji] = x; });
    const P = (i) => 1 - Math.pow(10, -i / 20), enb = o.bekle.p999, yMax = Math.ceil(enb / 1000) * 1000, pAd = (p) => 'p' + sayi(p * 100, p > 0.99 ? 1 : 0);
    alan('bekleme', 'desen').textContent = (cagri > 1 ? T('Sayfa ' + cagri + ' servise aynı anda soruyor ve hepsini bekliyor: en az birinin yavaş çıkma olasılığı ' + yuzde(1 - Math.pow(0.97, cagri), 0) + '.', 'The page asks ' + cagri + ' services at once and waits for all of them: the chance that at least one is slow is ' + yuzde(1 - Math.pow(0.97, cagri), 0) + '.')
      : T('Sayfa tek bir servise soruyor: 100 çağrının 3’ü yavaş.', 'The page asks a single service: 3 calls in 100 are slow.')) + ' ' + (kaynak === 'istek' ? T('Yavaşlık isteğin kendisinden (ağır sorgu): kime sorarsan sor yavaş.', 'The request itself is slow (a heavy query): it’s slow whoever you ask.') : T('Yavaşlık sunucudan: başka bir kopyaya sorunca büyük olasılıkla geçiyor.', 'The server is slow: asking another replica will most likely avoid it.'));
    cizgi(alan('bekleme', 'grafik'), {
      seriler: r.map((x) => ({ ad: bAd(x.strateji), renk: BEK[x.strateji][1], v: x.egri, uc: bAd(x.strateji) })), H: 260, sag: 150,
      x: (i) => i / 20, ters: (v) => v * 20, xMax: 3, xIsaret: [[Math.log10(2), 'p50'], [1, 'p90'], [2, 'p99'], [3, T('p99,9', 'p99.9')]], yMax, yAdim: yMax > 3000 ? 1000 : 500, yEt: (v) => sayi(v / 1000, 1) + T(' sn', ' s'), deger: (v) => ms(v),
      baslik: (i) => pAd(P(i)) + T(' · sayfaların ' + yuzde(P(i), 1) + ' kadarı en çok bu sürede bitiyor', ' · ' + yuzde(P(i), 1) + ' of pages finish within this time'),
      ref: { v: esik, ad: T('eşik: ', 'threshold: ') + (esik < 1000 ? esik + ' ms' : esik / 1000 + T(' sn', ' s')) },
      ad: T('Sayfa süresinin yüzdelik eğrisi. ', 'Percentile curve of the page time. ') + r.map((x) => bAd(x.strateji) + ': p50 ' + ms(x.p50) + ', p99 ' + ms(x.p99)).join('; ')
    }, canli);
    alan('bekleme', 'tablo').innerHTML = tablo([['p50', T('sayfaların yarısı', 'half of the pages')], ['p99', T('100 sayfadan 99’u', '99 pages in 100')], [T('p99,9', 'p99.9'), T('1.000 sayfadan 999’u', '999 pages in 1,000')], [T('başarısız sayfa', 'failed pages'), T('3 deneme de yetmedi', 'even 3 attempts weren’t enough')], [T('ek yük', 'extra load'), T('fazladan çağrı', 'additional calls')]],
      r.map((x) => ({ ad: bAd(x.strateji), renk: BEK[x.strateji][1], h: [{ v: x.p50, y: ms(x.p50) }, { v: x.p99, y: ms(x.p99) }, { v: x.p999, y: ms(x.p999) }, { v: 1 - x.basari, y: x.basari === 1 ? yuzde(0, 0) : yuzde(1 - x.basari, 1 - x.basari < 0.01 ? 2 : 1) }, { v: x.ek, y: x.ek ? '+' + yuzde(x.ek) : '—' }] })));
    const k = o.kes, h = o.yedek, w = o.bekle, basarisiz = yuzde(1 - k.basari, 1 - k.basari < 0.01 ? 2 : 0);
    let m;
    if (kaynak === 'istek') m = T('Yavaşlık isteğin kendisindeyse iki çözüm de çalışmıyor: yedek istek de aynı ağır sorguyu çalıştırıyor (p99 ' + ms(w.p99) + ' → ' + ms(h.p99) + '), kesip yeniden denemek ise o sayfaları <b>hiç bitiremiyor</b> (başarısız: ' + basarisiz + '). Burada yapılacak iş sorguyu hızlandırmak ya da sınırı uzatmak. Eşik koymadan önce yavaşlığın nedenine bak.',
      'When the request itself is slow, neither remedy works: the hedge runs the same heavy query (p99 ' + ms(w.p99) + ' → ' + ms(h.p99) + '), and cutting off and retrying means those pages <b>never finish</b> (' + basarisiz + ' failed). The job here is to speed up the query or allow more time. Find out why it’s slow before you set a threshold.');
    else if (esik === 50) m = T('Eşik çok kısa: sağlam çağrıların da dörtte birinden fazlası 50 ms’yi geçiyor. Fazladan yük <b>+' + yuzde(k.ek, 0) + '</b>, kesip yeniden deneyince sayfaların ' + basarisiz + ' kadarı üç denemede de bitemiyor. Yedek istek sonucu bozmuyor ama benzer bir bedel ödüyor. Eşiği 100 ms yap.',
      'The threshold is too short: more than a quarter of healthy calls take longer than 50 ms. The extra load is <b>+' + yuzde(k.ek, 0) + '</b>, and ' + basarisiz + ' of the pages that cut off and retry can’t finish in three attempts. Hedging doesn’t break the result but pays a similar price. Set the threshold to 100 ms.');
    else if (esik === 1000) m = T('Eşik çok uzun: yavaş çağrıların çoğu 1 saniyeden önce bittiği için onlara ikinci bir şans hiç verilmiyor. Yedek istek p99’u ' + ms(w.p99) + ' → <b>' + ms(h.p99) + '</b> yapıyor; 100 ms ile çok daha aşağı iner. Eşik, çağrıların yaklaşık ' + yuzde(0.95, 0) + ' kadarının zaten bittiği yere (p95) yakın olmalı.',
      'The threshold is too long: most slow calls finish before 1 second, so they never get a second chance. Hedging takes p99 from ' + ms(w.p99) + ' to <b>' + ms(h.p99) + '</b>; with 100 ms it goes much lower. Put the threshold near the point where about ' + yuzde(0.95, 0) + ' of calls have already finished (p95).');
    else m = T('Yavaş çağrıyı beklemek yerine ikinci bir şans vermek p99’u <b>' + ms(w.p99) + ' → ' + ms(h.p99) + '</b> yapıyor; bedeli yalnız <b>+' + yuzde(h.ek) + '</b> çağrı. ' + (cagri > 1 ? 'Çağrı sayısı arttıkça nadir yavaşlık sıradanlaşıyor: ' + cagri + ' çağrı yapan 100 sayfadan yaklaşık ' + sayi(100 * (1 - Math.pow(0.97, cagri)), 0) + ' tanesi en az bir yavaş çağrıya takılıyor.' : 'Yalnız okuma isteklerinde: yedek istek, işlemi iki kez yaptırabilir.'),
      'Giving a slow call a second chance instead of waiting takes p99 from <b>' + ms(w.p99) + ' to ' + ms(h.p99) + '</b>, for only <b>+' + yuzde(h.ek) + '</b> more calls. ' + (cagri > 1 ? 'The more calls a page makes, the more ordinary a rare slowdown becomes: with ' + cagri + ' calls, ' + sayi(100 * (1 - Math.pow(0.97, cagri)), 0) + ' pages in 100 hit at least one slow call.' : 'For reads only: a hedge can make an operation run twice.'));
    ozetle('bekleme', m);
  }

  // =================================================================== 4 · BÖLME (BULKHEAD)
  const havuzHtml = (i, b, a) => '<figure class="lab-h100" data-havuz="' + i + '"><figcaption><b>' + esc(b) + '</b><span class="mono"></span></figcaption><div role="img">' + '<i></i>'.repeat(100) + '</div><p>' + esc(a) + '</p></figure>';
  let havuzOyn = 0, havuzG = null;
  function havuzCiz(i) {
    const { sonuc: r } = sonuc.bolme.r, k = i < 0 ? 120 : Math.min(r[0].kare.length - 1, i * 2);
    r.forEach((x, j) => {
      const f = $('#lab-bolme [data-havuz="' + j + '"]'), [a, b] = x.kare[k], bos = 100 - a - b;
      $$('i', f).forEach((e, n) => { const c = n < a ? 'od' : n < a + b ? 'on' : ''; if (e.className !== c) e.className = c; });
      $('span', f).textContent = saniye(k / 2);
      $('[role="img"]', f).setAttribute('aria-label', T('100 yerlik havuz: ödeme ' + a + ', öneri ' + b + ', boş ' + bos, a + ' of 100 slots used by payments, ' + b + ' by recommendations, ' + bos + ' free'));
    });
  }
  function havuzOynat() {
    clearInterval(havuzOyn);
    if (!havuzG) return;
    if (G.reduce) { havuzG.goster(45); return; }
    let t = 26; havuzG.goster(t);
    havuzOyn = setInterval(() => { t++; if (t > 100) { clearInterval(havuzOyn); havuzG.gizle(); return; } havuzG.goster(t); }, 95);
  }
  function bolmeCiz(canli) {
    const { olay, sonuc: r } = sonuc.bolme.r, { trafik, sinir } = D.bolme, [y, v] = r, a1 = T('bölme yok', 'no bulkhead'), a2 = T('öneriye en çok 20 yer', 'recommendations capped at 20'), gerek = trafik * sinir;
    clearInterval(havuzOyn);
    alan('bolme', 'havuz').innerHTML = '<div class="lab-h2">' + havuzHtml(0, a1, T('ikisi de 100 yerin tamamını kullanabilir', 'either can use all 100 slots')) + havuzHtml(1, a2, T('en az 80 yer hep ödemeye kalır', 'at least 80 slots always stay free for payments')) + '</div>' +
      '<div class="lab-lej"><span><i style="background-color:' + MAVI + '"></i>' + esc(T('ödeme', 'payments')) + '</span><span><i style="background-color:' + SARI + '"></i>' + esc(T('öneri', 'recommendations')) + '</span><span><i class="bos"></i>' + esc(T('boş', 'free')) + '</span></div>';
    alan('bolme', 'desen').textContent = T('Arıza sırasında öneri çağrıları ' + sayi(trafik) + '/sn × ' + sayi(sinir, sinir % 1 ? 1 : 0) + ' sn = ' + sayi(gerek) + ' yer istiyor (Little yasası); havuz 100 yerlik.', 'During the outage recommendation calls need ' + sayi(trafik) + '/s × ' + sayi(sinir, sinir % 1 ? 1 : 0) + ' s = ' + sayi(gerek) + ' slots (Little’s law); the pool has 100.');
    havuzG = cizgi(alan('bolme', 'grafik'), {
      seriler: [{ ad: a1, renk: GRI, v: duz(y.odemeSn, 1), uc: a1 }, { ad: a2, renk: MAVI, v: duz(v.odemeSn, 1), uc: T('bölme var', 'bulkhead') }], H: 200, sag: 118,
      x: (i) => i, ters: (k) => k, xMax: 120, xAdim: 30, xEt: snEt, yMax: 1, yAdim: 0.25, yEt: (k) => yuzde(k, 0), deger: (k) => yuzde(k, 0), baslik: saniye, sec: havuzCiz, bant: olay, bantAd: T('öneri servisi cevap vermiyor', 'the recommendation service doesn’t answer'),
      ad: T('Başarılı ödeme oranı, saniye saniye. Arıza sırasında: bölme yokken ', 'Share of successful payments, second by second. During the outage: without a bulkhead ') + yuzde(y.odeme, 0) + T(', bölme varken ', ', with one ') + yuzde(v.odeme, 0)
    }, canli);
    havuzCiz(-1);
    alan('bolme', 'tablo').innerHTML = tablo([[T('ödeme başarısı', 'payment success'), T('arıza sırasında', 'during the outage')], [T('ödemenin bekleyişi', 'payment wait'), T('p95, arıza sırasında', 'p95, during the outage')], [T('öneri başarısı', 'recommendation success'), T('arızadan önce', 'before the outage')], [T('en çok dolu yer', 'most slots in use'), T('100 yerin', 'of 100')]],
      [[y, a1, GRI], [v, a2, MAVI]].map(([x, n, renk]) => ({ ad: n, renk, h: [{ v: x.odeme, y: yuzde(x.odeme) }, { v: x.p95, y: ms(x.p95) }, { v: x.saglam, y: yuzde(x.saglam, 0) }, { v: x.enDolu, y: sayi(x.enDolu) }] })));
    ozetle('bolme', y.odeme < 0.97 ? T('Bozulan öneri servisi, ama ödeme çöküyor: cevap gelmeyen çağrılar havuzu dolduruyor ve ödemeye yer kalmıyor. Bölme varken öneri yine bozuk, ama zarar kendi 20 yerinde kalıyor: ödeme başarısı <b>' + yuzde(y.odeme, 0) + ' → ' + yuzde(v.odeme, 0) + '</b>. ' + (sinir > 2 ? 'Süre sınırını kısaltmak da yardım eder: 2 sn ile dene.' : 'Süre sınırı ' + sayi(sinir, 0) + ' sn olduğu hâlde yetmiyor, çünkü trafik yüksek.'),
        'It’s the recommendation service that broke, yet payments collapse: calls that never get an answer fill the pool and leave no room. With a bulkhead recommendations are still broken, but the damage stays within their own 20 slots: payment success goes <b>' + yuzde(y.odeme, 0) + ' → ' + yuzde(v.odeme, 0) + '</b>. ' + (sinir > 2 ? 'A shorter timeout helps too: try 2 s.' : 'A ' + sayi(sinir, 0) + ' s timeout isn’t enough here, because the traffic is high.'))
      : T('Bu ayarda bölmeye gerek kalmıyor: çağrılar ' + sayi(sinir, sinir % 1 ? 1 : 0) + ' saniyede kesildiği için öneri en çok ' + sayi(gerek) + ' yer tutuyor ve havuz dolmuyor. Kısa bir süre sınırı arızanın yayılmasını önleyen ilk adım; bölme, trafik arttığında da tutan güvence. ' + (trafik < 60 ? 'Trafiği 60 yap ve 2 sn ile yeniden bak.' : 'Sınırı 2 sn yapıp yeniden bak.'),
        'With these settings you don’t need a bulkhead: calls are cut off after ' + sayi(sinir, sinir % 1 ? 1 : 0) + ' s, so recommendations hold at most about ' + sayi(gerek) + ' slots and the pool never fills. A short timeout is the first step against a spreading failure; the bulkhead is the guarantee that holds when traffic grows. ' + (trafik < 60 ? 'Set the traffic to 60 with a 2 s timeout and look again.' : 'Set the timeout to 2 s and look again.')), 'bulb');
  }

  // =================================================================== 5 · KENDİ BORU HATTIN
  const BORU = { ciplak: [['hiçbiri (yalnız HttpClient)', 'none (plain HttpClient)'], ['hiçbiri', 'none'], GRI], senin: [['senin boru hattın', 'your pipeline'], ['seninki', 'yours'], SARI], standart: [['standart (varsayılan ayarlar)', 'standard (default settings)'], ['standart', 'standard'], MAVI] };
  // Küçük C# renklendirici (kod burada, ayarlara göre üretiliyor)
  const renkle = (s) => esc(s).replace(/(\/\/[^\n]*)|(&quot;.*?&quot;)|\b(var|new|await|return)\b|\b(true|false|\d+(?:\.\d+)?)\b|\b([A-Z]\w*)(?=\(|&lt;\w+&gt;\()|\b([A-Z]\w*)\b/g, (m, c, q, k, n, f, t) => (c ? '<span class="tk-c">' + c + '</span>' : q ? '<span class="tk-s">' + q + '</span>' : k ? '<span class="tk-k">' + k + '</span>' : n ? '<span class="tk-n">' + n + '</span>' : f ? '<span class="tk-f">' + f + '</span>' : '<span class="tk-t">' + t + '</span>'));
  function boruKodu() {
    const { toplam, yeniden, devre, sinir } = D.boru, l = [], yorum = (s, y) => s + ' '.repeat(Math.max(2, 68 - s.length)) + '// ' + y;
    if (toplam) l.push(yorum('        .AddTimeout(TimeSpan.FromSeconds(' + toplam + '))', T('toplam süre: bütün denemeler', 'total time: all attempts')));
    if (yeniden !== 'yok') l.push('        .AddRetry(new HttpRetryStrategyOptions\n        {\n            MaxRetryAttempts = 3,\n' + (yeniden === 'ustel' ? '            Delay = TimeSpan.FromSeconds(1),\n            BackoffType = DelayBackoffType.Exponential,\n            UseJitter = true' : '            Delay = TimeSpan.Zero,\n            BackoffType = DelayBackoffType.Constant,\n            UseJitter = false') + '\n        })');
    if (devre !== 'yok') l.push('        .AddCircuitBreaker(new HttpCircuitBreakerStrategyOptions\n        {\n' + (devre === 'hassas' ? yorum('            FailureRatio = 0.1,', T('varsayılan değerler', 'the defaults')) + '\n            MinimumThroughput = 100,\n            SamplingDuration = TimeSpan.FromSeconds(30),' : '            FailureRatio = 0.5,\n            MinimumThroughput = 20,\n            SamplingDuration = TimeSpan.FromSeconds(10),') + '\n            BreakDuration = TimeSpan.FromSeconds(5)\n        })');
    l.push(yorum('        .AddTimeout(TimeSpan.FromSeconds(' + sinir + ')));', T('her bir deneme', 'each attempt')));
    return 'builder.Services.AddHttpClient<' + T('KatalogClient', 'CatalogClient') + '>()\n    .AddResilienceHandler("' + T('katalog', 'catalog') + '", b => b\n' + l.join('\n');
  }
  function boruCiz(canli) {
    const { olay, sonuc: r } = sonuc.boru.r, { senaryo, toplam, yeniden, devre, sinir } = D.boru, o = {}; r.forEach((x) => { o[x.strateji] = x; });
    const n = (k, kisa) => T(BORU[k][kisa ? 1 : 0][0], BORU[k][kisa ? 1 : 0][1]), bantAd = { donma: T('servis donuyor', 'the service freezes'), yavas: T('servis 20 kat yavaş', 'the service is 20× slower'), kapali: T('servis cevap vermiyor', 'the service doesn’t answer') }[senaryo];
    $$('#lab-boru .lab-br li[data-kat]').forEach((e) => { const k = e.dataset.kat, v = D.boru[k]; e.classList.toggle('kapali', v === 'yok' || v === 0); });
    cizgi(alan('boru', 'grafik'), Object.assign({
      seriler: r.map((x) => ({ ad: n(x.strateji, 1), renk: BORU[x.strateji][2], v: oranlar(x), uc: n(x.strateji, 1) })), H: 220, sag: 100,
      x: (i) => i, ters: (v) => v, xMax: 180, xAdim: 30, xEt: snEt, yMax: 1, yAdim: 0.25, yEt: (v) => yuzde(v, 0), deger: (v) => yuzde(v, 0), baslik: saniye,
      ad: T('3 saniye içinde doğru cevap alan isteklerin oranı. ', 'Share of requests that got the right answer within 3 seconds. ') + r.map((x) => n(x.strateji, 1) + ' ' + yuzde(x.basari / x.istek)).join(', ')
    }, olay ? { bant: olay.slice(0, 2), bantAd } : {}), canli);
    const enT = Math.max(...r.map((x) => x.toparlanma || 0), 100);
    alan('boru', 'tablo').innerHTML = tablo([[T('3 sn içinde başarı', 'success within 3 s'), T('3 dakikanın tamamı', 'all 3 minutes')], [T('en uzun bekleyiş', 'longest wait'), 'p99'], [T('servise giden çağrı', 'calls to the service'), T('istek başına', 'per request')], [T('iki kez işlenen', 'processed twice'), T('istek', 'requests')], [T('toparlanma', 'recovery'), olay ? T('arıza bitince', 'after the outage') : T('arıza yok', 'no outage')]],
      r.map((x) => ({ ad: n(x.strateji), renk: BORU[x.strateji][2], secili: x.strateji === 'senin', h: [{ v: x.basari / x.istek, y: yuzde(x.basari / x.istek) }, { v: x.p99, y: x.p99 < 1000 ? ms(x.p99) : sn(x.p99) }, { v: x.cagri / x.istek, y: kat(x.cagri / x.istek) }, { v: x.cift, y: sayi(x.cift) }, olay ? { v: toparV(x.toparlanma, enT), y: sureY(x.toparlanma) } : { v: 0, y: '—' }] })));
    const s = o.senin, c = o.ciplak, bs = yuzde(s.basari / s.istek), bc = yuzde(c.basari / c.istek), bek = (x) => (x.p99 < 1000 ? ms(x.p99) : sn(x.p99));
    let m;
    if (!olay) m = yeniden === 'yok' ? T('Servis her 100 isteğin 3’üne geçici bir hata veriyor ve bu hatalar kullanıcıya olduğu gibi gidiyor (başarı ' + bs + '). Bu boru hattında eksik olan yeniden deneme.', 'The service gives 3 requests in 100 a transient error, and those errors go straight to the user (success ' + bs + '). What this pipeline lacks is a retry.')
      : T('Geçici hatalar kayboldu: başarı <b>' + bc + ' → ' + bs + '</b>, servise yalnız ' + yuzde(s.cagri / s.istek - 1, 0) + ' fazla çağrı gidiyor. Şimdi aynı boru hattını bir arızada dene.', 'The transient errors are gone: success goes <b>' + bc + ' → ' + bs + '</b> with only ' + yuzde(s.cagri / s.istek - 1, 0) + ' more calls to the service. Now try the same pipeline in an outage.');
    else if (s.toparlanma == null) m = T('<b>Yeniden deneme fırtınası:</b> arıza bitti ama servis toparlanamadı. İstek başına ' + kat(s.cagri / s.istek).slice(1) + ' çağrı gidiyor, başarı ' + bs + '; hiçbir strateji kullanmasaydın ' + bc + ' olurdu. Bir devre kesici ekle ya da yeniden denemeyi kaldır.', '<b>A retry storm:</b> the outage is over but the service never recovered. Each request turns into ' + kat(s.cagri / s.istek).slice(1) + ' calls and success is ' + bs + '; with no strategy at all it would have been ' + bc + '. Add a circuit breaker or remove the retries.');
    else m = T('Boru hattın arıza bittikten sonra <b>' + (s.toparlanma ? s.toparlanma + ' sn içinde' : 'hemen') + '</b> toparlandı ve istekler en çok <b>' + bek(s) + '</b> bekledi (hiçbir strateji yokken ' + bek(c) + '). ', 'Your pipeline recovered <b>' + (s.toparlanma ? sureY(s.toparlanma) + ' after the outage' : 'as soon as the outage ended') + '</b>, and requests waited at most <b>' + bek(s) + '</b> (' + bek(c) + ' with no strategy). ') +
      (s.p99 > 3500 ? T('Kullanıcı 3 saniyeden sonra gelen cevabı zaten beklemiyor: ' + (sinir > 1 ? 'deneme süresi 80 ms’lik bir servis için çok uzun, 1 sn yap.' : 'toplam süreyi 3 sn yap.'), 'Users won’t wait for an answer that takes longer than 3 seconds: ' + (sinir > 1 ? 'the attempt timeout is far too long for an 80 ms service, make it 1 s.' : 'set the total time to 3 s.'))
        : devre === 'yok' ? T('Devre kesici yok: arıza sürerken her istek süre sınırını sonuna kadar bekliyor.', 'There’s no breaker: during the outage every request waits out its full timeout.') : s.red ? T('Devre kesici arıza sırasında ' + sayi(s.red) + ' isteği beklemeden geri çevirdi; servise yetişemeyeceği çağrı gitmedi.', 'During the outage the breaker turned away ' + sayi(s.red) + ' requests without waiting, sparing the service calls it couldn’t keep up with.') : T('Devre kesici bu arızada hiç açılmadı.', 'The breaker never opened in this outage.'));
    ozetle('boru', m, s.toparlanma == null && olay ? 'zap' : 'bulb');
    alan('boru', 'kod').innerHTML = renkle(boruKodu());
  }

  basla({ deneme: denemeCiz, devre: devreCiz, bekleme: beklemeCiz, bolme: bolmeCiz, boru: boruCiz });
})();
