// Garage — Kuyruk laboratuvarının arayüzü (kuyruk.js)
// Kontrol Odası'ndaki beş deneyin çizimi ve metinleri. Hesap kuyruk-motor.js'te, bir Web Worker'da; sekmeler, ayarlar, tablo
// ve çizgi grafiği lab.js'te. ders.js bu dosyayı laboratuvara yaklaşınca yükler (sayfa açılışında indirilmez).
(function () {
  'use strict';
  const G = window.GARAGE;
  if (!G || !window.GarageLab || G.lab || !document.getElementById('kuyrukLab')) return;
  const D = {
    deney: 'yuk', tohum: 42, yuk: { yuk: 10, isci: 4 }, doluluk: { tur: 'normal' }, tabloIsci: 4, teslim: { cokme: 0.01 },
    zehir: { sorun: 'zehir' }, sira: { isci: 8, ara: 60, buyuk: 0.4 }, gonderen: 'db', alan: 'sonra'
  };
  const { $, $$, T, esc, sayi, yuzde, ms, sn, sonuc, alan, ozetle, tablo, cizgi, basla } = window.GarageLab({
    kok: 'kuyrukLab', ad: 'kuyruk', motor: 'kuyruk-motor.js', yedek: 'GarageKuyrukMotor', D,
    kisayol: { yuk: 'yuk', doluluk: 'tur', teslim: 'gonderen', zehir: 'sorun', sira: 'isci' },
    ozel: { 'doluluk.isci': (v) => { D.tabloIsci = +v; if (sonuc.doluluk) dolulukCiz(); }, 'teslim.gonderen': (v) => { D.gonderen = v; if (sonuc.teslim) teslimCiz(); }, 'teslim.alan': (v) => { D.alan = v; if (sonuc.teslim) teslimCiz(); } },
    tikla(e) {
      if (e.target.closest('[data-oynat]')) { isciOynat(); return; }
      const h = e.target.closest('[data-hucre]'); if (!h) return;   // 3×3 tabloda bir hücre: iki ayarı birden seçer
      const [g, a] = h.dataset.hucre.split(':'); $('[data-ayar="teslim.gonderen"] [data-v="' + g + '"]').click(); $('[data-ayar="teslim.alan"] [data-v="' + a + '"]').click();
      $('[data-hucre="' + h.dataset.hucre + '"]').focus({ preventScroll: true });
    }
  });

  // =================================================================== ORTAK
  const GRI = '#7D8590', MOR = '#A371F7', SARI = '#F2B33D', MAVI = '#6CB6FF', YESIL = '#8FE3C8';
  const duz = (a, w) => Array.from(a, (_, i) => { let k = 0, t = 0; for (let j = Math.max(0, i - w); j <= Math.min(a.length - 1, i + w); j++) { k++; t += a[j]; } return t / k; });   // kayan ortalama
  const dk = (s) => (s < 60 ? sayi(s, 0) + T(' sn', ' s') : sayi(s / 60, s % 60 && s < 600 ? 1 : 0) + T(' dk', ' min'));
  const saniye = (i) => (i < 60 ? T(i + '. saniye', 'second ' + i) : T(Math.floor(i / 60) + ' dk' + (i % 60 ? ' ' + (i % 60) + ' sn' : ''), Math.floor(i / 60) + ' min' + (i % 60 ? ' ' + (i % 60) + ' s' : '')));
  const sure = (v) => (v < .05 ? '0 ms' : v < 1000 ? ms(v) : v < 60000 ? sn(v) : dk(v / 1000));
  const eksen = (v) => { for (let p = Math.pow(10, Math.floor(Math.log10(v)) - 1); ; p *= 10) for (const m of p < 10 ? [1, 2, 5] : [1, 2, 2.5, 5]) if (v <= m * p * 5) return { yMax: Math.ceil(v / (m * p) - 1e-9) * m * p, yAdim: m * p }; };   // en çok 5 aralık, yuvarlak sayılar

  // =================================================================== 1 · ANİ YÜK
  function yukCiz(canli) {
    const { olay, sonuc: r } = sonuc.yuk.r, { yuk, isci } = D.yuk, [y, s, o] = r, kalici = yuk === 'kalici', kat = kalici ? 3 : +yuk;
    const gelen = 20 * kat, kap = isci * 10, artis = gelen - kap, birikme = artis * 60;
    alan('yuk', 'desen').textContent = artis <= 0 ? T('Saniyede ' + gelen + ' iş geliyor, ' + isci + ' işçi saniyede ' + kap + ' iş bitirebiliyor: kuyruk birikmiyor.', gelen + ' jobs arrive per second and ' + isci + ' workers can finish ' + kap + ' per second: no backlog builds up.')
      : T('Yük sürerken saniyede ' + gelen + ' iş geliyor, ' + isci + ' işçi ' + kap + ' iş bitiriyor: kuyruk saniyede ' + artis + ' iş uzuyor. ', 'During the surge ' + gelen + ' jobs arrive per second and ' + isci + ' workers finish ' + kap + ': the queue grows by ' + artis + ' per second. ') +
        (kalici ? T('Yük hiç bitmediği için kuyruk da hiç kısalmıyor.', 'The load never ends, so the queue never shrinks.') : T('Erimesi: ' + sayi(birikme) + ' ÷ (' + kap + ' − 20) = ' + dk(birikme / (kap - 20)) + '.', 'Clearing it: ' + sayi(birikme) + ' ÷ (' + kap + ' − 20) = ' + dk(birikme / (kap - 20)) + '.'));
    const a2 = T(isci + ' işçi', isci + ' workers'), a3 = T('otomatik', 'autoscaled'), bant = { bant: olay, bantAd: kalici ? T('yük 3 kat ve kalıcı', '3× load, for good') : T('yük ' + kat + ' kat', kat + '× load') };
    // otomatik ölçeklemede çalışan işçi sayısı: grafiğin üstündeki şerit
    const serit = []; o.isciSn.forEach((n, i) => { const l = serit[serit.length - 1]; if (l && l.n === n) l.b = i + 1; else serit.push({ a: i, b: i + 1, n, tur: n > isci ? 'cok' : 'az', ad: String(n) }); });
    const ortak = { x: (i) => i, ters: (v) => v, xMax: 720, xAdim: 120, xEt: (v) => (v ? v / 60 + T(' dk', ' min') : '0'), baslik: saniye, sag: 100, sol: 54 };
    const g1 = cizgi(alan('yuk', 'kuyruk'), Object.assign({
      seriler: [{ ad: a2, renk: SARI, v: s.boy, uc: a2 }, { ad: a3, renk: MAVI, v: o.boy, uc: a3 }], H: 250, serit, seritAd: T('işçi', 'workers'), seritInce: 'az',
      yEt: (v) => sayi(v), deger: (v) => sayi(v) + T(' iş', ' jobs'),
      ad: T('Kuyrukta bekleyen iş, 12 dakika boyunca. En çok: ', 'Jobs waiting in the queue across 12 minutes. Peak: ') + a2 + ' ' + sayi(s.enUzun) + ', ' + a3 + ' ' + sayi(o.enUzun)
    }, eksen(Math.max(s.enUzun, o.enUzun, 10)), ortak, bant), canli);
    const g2 = cizgi(alan('yuk', 'yas'), Object.assign({
      seriler: [{ ad: a2, renk: SARI, v: s.yas, uc: a2 }, { ad: a3, renk: MAVI, v: o.yas, uc: a3 }], H: 200,
      yEt: (v) => sayi(v) + T(' sn', ' s'), deger: (v) => dk(v), ref: { v: 60, ad: T('uyarı sınırı: 1 dakika', 'alert threshold: 1 minute') },
      ad: T('Kuyruktaki en eski işin yaşı. En çok: ', 'Age of the oldest job in the queue. Peak: ') + a2 + ' ' + dk(s.enYas) + ', ' + a3 + ' ' + dk(o.enYas)
    }, eksen(Math.max(s.enYas, o.enYas, 80)), ortak, bant), canli);
    g1.es.push(g2); g2.es.push(g1);
    const don = (x) => (x.normal == null ? (x.sonda > 50 ? T('dönemedi', 'never') : '—') : x.normal === 0 ? T('hemen', 'at once') : dk(x.normal));
    alan('yuk', 'tablo').innerHTML = tablo([[T('hata alan istek', 'failed requests'), T('5 sn’de cevap yok', 'no answer in 5 s')], [T('kullanıcının beklediği', 'the user waits'), 'p95'], [T('işin bitmesi', 'job finished after'), 'p95'], [T('en uzun kuyruk', 'longest queue'), T('iş', 'jobs')], [T('normale dönüş', 'back to normal'), kalici ? T('yük artınca', 'after the load rose') : T('yük bitince', 'after the surge')]],
      [[y, T('kuyruk yok', 'no queue'), GRI], [s, T('kuyruk, ' + isci + ' işçi', 'queue, ' + isci + ' workers'), SARI], [o, T('kuyruk, otomatik ' + isci + '–' + isci * 4, 'queue, autoscaled ' + isci + '–' + isci * 4), MAVI]].map(([x, ad, renk]) => ({ ad, renk, h: [{ v: x.kayip, y: x.kayip ? sayi(x.kayip) + ' (' + yuzde(x.kayip / x.gelen, 0) + ')' : '0' }, { v: x.bekle95, y: x.bekle95 === 5 ? '5 ms' : sure(x.bekle95) }, { v: x.is95, y: sure(x.is95) }, { v: x.enUzun, y: sayi(x.enUzun) }, { v: x.normal == null ? (x.sonda > 50 ? 700 : 0) : x.normal, y: don(x) }] })));
    let m;
    if (artis <= 0) m = T('Bu yükü ' + isci + ' işçi zaten kaldırıyor: kuyruk olsa da olmasa da sıra bekleyen yok. Kuyruk kapasite <b>eklemez</b>; yalnız geçici fazlalığı sonraya taşır. İşçi sayısını 4 yap ya da yükü 10 kata çıkar, yeniden bak.', isci + ' workers can take this load anyway: queue or no queue, nobody waits in line. A queue <b>adds no capacity</b>; it only carries a temporary excess forward. Set the workers to 4 or the load to 10× and look again.');
    else if (kalici) m = T('Kuyruk burada <b>çözüm değil, sorunu gizleyen perde</b>: gelen iş kapasiteden kalıcı olarak fazla ve kuyruk 12 dakikada ' + sayi(s.sonda) + ' işe ulaşıyor. Kullanıcı hata görmüyor, ama işin bitmesi ' + dk(s.is95 / 1000) + ' buluyor ve bu süre büyümeye devam ediyor. Kapasite eklemek gerekiyor; otomatik ölçekleme ' + dk(o.normal) + ' içinde yetişiyor.' + (o.isciSn[700] !== o.enIsci || serit.filter((x) => x.tur === 'cok').length > 1 ? ' Kuyruğun sonradan yeniden uzaması, boşalınca fazla işçilerin geri çekilmesinden.' : ''),
      'Here the queue is <b>not a fix but a curtain over the problem</b>: more work arrives than can be done, for good, and the queue reaches ' + sayi(s.sonda) + ' jobs in 12 minutes. Users see no errors, but finishing their work takes up to ' + dk(s.is95 / 1000) + ', and that keeps growing. You need more capacity; autoscaling catches up within ' + dk(o.normal) + '.' + (o.isciSn[700] !== o.enIsci || serit.filter((x) => x.tur === 'cok').length > 1 ? ' The queue grows again later because the extra workers are let go once it’s empty.' : ''));
    else m = T('Kuyruk olmayınca <b>' + sayi(y.kayip) + ' istek</b> hata alıyor. Kuyrukla kimse hata almıyor, kullanıcı cevabı hemen görüyor; bedeli, işin sonradan bitmesi. Bir dakikalık yükün izi, yük bittikten sonra ' + isci + ' işçiyle <b>' + dk(s.normal) + '</b> daha sürüyor. Otomatik ölçeklemede bu süre ' + dk(o.normal) + ': sıfır değil, çünkü kuyruğa 30 saniyede bir bakılıyor ve yeni işçinin açılması 20 saniye sürüyor.',
      'Without a queue <b>' + sayi(y.kayip) + ' requests</b> fail. With one, nobody gets an error and users see an answer at once; the price is that the work finishes later. With ' + isci + ' workers, the mark a one-minute surge leaves lasts another <b>' + dk(s.normal) + '</b> after it ends. With autoscaling it’s ' + dk(o.normal) + ', not zero: the queue is checked every 30 seconds and a new worker takes 20 seconds to start.');
    ozetle('yuk', m, kalici ? 'zap' : 'bulb');
  }

  // =================================================================== 2 · DOLULUK VE BEKLEME
  const ISCI = { 1: MOR, 4: SARI, 16: MAVI };
  function dolulukCiz(canli) {
    const { egri } = sonuc.doluluk.r, { tur } = D.doluluk, isci = D.tabloIsci, bul = (c) => egri.find((e) => e.c === c), e = bul(isci), ad = (c) => T(c + ' işçi', c === 1 ? '1 worker' : c + ' workers');
    const yMax = { sabit: 500, normal: 1000, cok: 2500 }[tur];
    cizgi(alan('doluluk', 'grafik'), {
      seriler: egri.map((x) => ({ ad: ad(x.c), renk: ISCI[x.c], v: x.formul.map((v) => (v > yMax ? null : v)), ham: x.formul, uc: ad(x.c), nokta: x.olculen.map((o) => [o.ro * 100, o.bekle]) })), H: 280, sag: 100,
      x: (i) => i, ters: (v) => v, xMax: 100, xAdim: 20, xEt: (v) => yuzde(v / 100, 0), yMax, yAdim: yMax / 5, yEt: (v) => sayi(v), deger: sure, baslik: (i) => T('işçiler ' + yuzde(i / 100, 0) + ' dolu', 'workers ' + yuzde(i / 100, 0) + ' busy'),
      ad: T('Ortalama bekleme, işçilerin doluluğuna göre. ', 'Average wait by how busy the workers are. ') + egri.map((x) => ad(x.c) + ': ' + yuzde(.5, 0) + ' ' + ms(x.formul[50]) + ', ' + yuzde(.9, 0) + ' ' + ms(x.formul[90])).join('; ')
    }, canli);
    const sat = [.5, .8, .9, .95].map((ro) => e.olculen.find((o) => o.ro === ro)), f = (ro) => e.formul[Math.round(ro * 100)];
    alan('doluluk', 'tablo').innerHTML = tablo([[T('ortalama bekleme', 'average wait'), T('simülasyonda ölçülen', 'measured in the simulation')], [T('formül', 'formula'), T('kuyruk kuramı', 'queueing theory')], [T('100 işten 1’i', '1 job in 100'), T('en az bu kadar bekler (p99)', 'waits at least this long (p99)')], [T('kuyrukta bekleyen', 'waiting in the queue'), T('ortalama iş', 'jobs on average')]],
      sat.map((o) => ({ ad: T(yuzde(o.ro, 0) + ' dolu', yuzde(o.ro, 0) + ' busy'), secili: o.ro === .95, h: [{ v: o.bekle, y: sure(o.bekle) }, { v: f(o.ro), y: sure(f(o.ro)) }, { v: o.p99, y: sure(o.p99) }, { v: o.bekle * isci * o.ro / 100, y: sayi(o.bekle * isci * o.ro / 100, 1) }] })));
    const k = sat[3].bekle / sat[1].bekle, tek = bul(1).olculen.find((o) => o.ro === .9).bekle, on = bul(16).olculen.find((o) => o.ro === .9).bekle;
    ozetle('doluluk', T('Bir iş ortalama 100 ms sürüyor. ' + ad(isci) + ' ' + yuzde(.8, 0) + ' doluyken ortalama <b>' + sure(sat[1].bekle) + '</b>, ' + yuzde(.95, 0) + ' doluyken <b>' + sure(sat[3].bekle) + '</b> bekleniyor: son ' + sayi(15) + ' puanlık verim beklemeyi <b>' + sayi(k, 1) + ' katına</b> çıkarıyor. Aynı doluluktaki 16 işçilik ortak bir kuyruk ise tek işçiden ' + sayi(tek / on, 0) + ' kat az bekletiyor (' + yuzde(.9, 0) + ' dolulukta ' + sure(tek) + ' yerine ' + sure(on) + '): işçileri ayrı kuyruklara bölmek yerine tek kuyrukta topla.' + (tur === 'cok' ? ' Uzun işler arada kısaları da bekletiyor; mümkünse ayrı bir kuyruğa al.' : ''),
      'A job takes 100 ms on average. With ' + ad(isci) + ' ' + yuzde(.8, 0) + ' busy the average wait is <b>' + sure(sat[1].bekle) + '</b>; at ' + yuzde(.95, 0) + ' it’s <b>' + sure(sat[3].bekle) + '</b>: the last ' + sayi(15) + ' points of efficiency multiply the wait by <b>' + sayi(k, 1) + '</b>. At the same utilisation, one shared queue with 16 workers makes you wait ' + sayi(tek / on, 0) + '× less than a single worker (' + sure(on) + ' instead of ' + sure(tek) + ' at ' + yuzde(.9, 0) + '): pool your workers on one queue instead of splitting them.' + (tur === 'cok' ? ' Long jobs hold up the short ones too; give them their own queue if you can.' : '')));
  }

  // =================================================================== 3 · TESLİM GARANTİSİ
  const COK = '✕';
  // [komut, TR, EN, tür]  tür: '' olağan adım · 'cok' süreç burada çöküyor · 'son' sonuç (iyi / kötü)
  const GON = {
    db: [['BEGIN; INSERT Siparis …; COMMIT', 'sipariş veritabanında', 'the order is in the database'], [COK, 'süreç tam burada çöküyor', 'the process crashes right here', 'cok'], ['Publish("SiparisAlindi")', 'hiç çalışmadı', 'never ran', 'yok'], ['', 'Sipariş var, haberi yok: kargo ondan habersiz.', 'The order exists but nobody was told: shipping doesn’t know about it.', 'kotu']],
    kuyruk: [['Publish("SiparisAlindi")', 'mesaj kuyrukta', 'the message is in the queue'], [COK, 'süreç tam burada çöküyor', 'the process crashes right here', 'cok'], ['BEGIN; INSERT Siparis …; COMMIT', 'hiç çalışmadı', 'never ran', 'yok'], ['', 'Hayalet mesaj: kargo, var olmayan bir siparişi hazırlıyor.', 'A phantom message: shipping prepares an order that doesn’t exist.', 'kotu']],
    outbox: [['INSERT Siparis; INSERT Outbox; COMMIT', 'sipariş ve mesaj aynı işlemde', 'order and message in one transaction'], ['Publish(outbox)', 'ayrı bir iş mesajı kuyruğa taşıyor', 'a separate job moves the message to the queue'], [COK, '“gönderildi” diye işaretleyemeden çöküyor', 'it crashes before marking it as sent', 'cok'], ['Publish(outbox)', 'açılınca aynı mesajı yeniden gönderiyor', 'on restart it sends the same message again'], ['', 'Mesaj kaybolmadı ama iki kez gitti: alan taraf hazır olmalı.', 'Nothing was lost, but the message went out twice: the receiver must be ready.', 'orta']]
  };
  const ALA = {
    otomatik: [['Teslim, autoAck: true', 'kuyruk mesajı teslim ettiği an sildi', 'the queue deleted the message on delivery'], ['KargoHazirla(42)', 'iş yarıda', 'the work is half done'], [COK, 'süreç tam burada çöküyor', 'the process crashes right here', 'cok'], ['', 'Mesaj artık hiçbir yerde yok: iş yapılmadı ve kimse bilmiyor.', 'The message is gone from everywhere: the work wasn’t done and nobody knows.', 'kotu']],
    sonra: [['Teslim, autoAck: false', 'mesaj kuyrukta duruyor, onay bekliyor', 'the message stays in the queue, awaiting an ack'], ['KargoHazirla(42)', 'iş bitti', 'the work is done'], [COK, 'onay (ack) gitmeden çöküyor', 'it crashes before the ack is sent', 'cok'], ['Yeniden teslim, redelivered', 'başka bir işçi aynı mesajı alıyor', 'another worker gets the same message'], ['', 'İş iki kez yapıldı: iki kargo yola çıktı.', 'The work was done twice: two parcels are on their way.', 'orta']],
    kimlik: [['BEGIN; INSERT Islenen(mesajId)', 'mesajın kimliği aynı işlemde yazılıyor', 'the message ID is written in the same transaction'], ['KargoHazirla(42); COMMIT', 'iş bitti', 'the work is done'], [COK, 'onay (ack) gitmeden çöküyor', 'it crashes before the ack is sent', 'cok'], ['Yeniden teslim → INSERT Islenen', 'UNIQUE hatası: bu mesaj işlenmiş', 'UNIQUE violation: already processed'], ['', 'İkinci teslim atlandı: iş tam bir kez yapıldı.', 'The second delivery was skipped: the work was done exactly once.', 'iyi']]
  };
  const G_AD = { db: ['önce veritabanı', 'database first'], kuyruk: ['önce kuyruk', 'queue first'], outbox: ['outbox tablosu', 'outbox table'] }, A_AD = { otomatik: ['otomatik onay', 'automatic ack'], sonra: ['işten sonra onay', 'ack after the work'], kimlik: ['onay + mesaj kimliği', 'ack + message ID'] };
  const CEVIR = (k) => T(k, k.replace('INSERT Siparis', 'INSERT Orders').replace('INSERT Islenen', 'INSERT Processed').replace('mesajId', 'messageId').replace('SiparisAlindi', 'OrderPlaced').replace('KargoHazirla', 'PrepareShipment').replace('Yeniden teslim', 'Redelivery').replace('Teslim', 'Delivery'));
  function teslimCiz() {
    const r = sonuc.teslim.r, gi = ['db', 'kuyruk', 'outbox'], ai = ['otomatik', 'sonra', 'kimlik'], s = r[gi.indexOf(D.gonderen)][ai.indexOf(D.alan)];
    const kart = (bas, ad, l) => '<section class="lab-k"><h3>' + esc(bas) + ' <b>' + esc(ad) + '</b></h3><ol>' + l.map(([k, tr, en, tur]) => '<li class="' + (tur || '') + '">' + (k && k !== COK ? '<code>' + esc(CEVIR(k)) + '</code>' : k === COK ? G.icon('zap') : '') + '<span>' + esc(T(tr, en)) + '</span></li>').join('') + '</ol></section>';
    alan('teslim', 'adim').innerHTML = '<div class="lab-h2">' + kart(T('Gönderen çökerse:', 'If the sender crashes:'), T(G_AD[D.gonderen][0], G_AD[D.gonderen][1]), GON[D.gonderen]) + kart(T('Alan çökerse:', 'If the receiver crashes:'), T(A_AD[D.alan][0], A_AD[D.alan][1]), ALA[D.alan]) + '</div>';
    const cip = (n, tr, en, tur) => (n ? '<span class="' + tur + '"><b>' + sayi(n) + '</b> ' + esc(T(tr, en)) + '</span>' : '');
    alan('teslim', 'tablo').innerHTML = '<div class="lab-tw" tabindex="0" role="region" aria-label="' + esc(T('Dokuz birleşim', 'Nine combinations')) + '"><table class="lab-m"><thead><tr><td></td>' + ai.map((a) => '<th scope="col">' + esc(T(A_AD[a][0], A_AD[a][1])) + '</th>').join('') + '</tr></thead><tbody>' +
      gi.map((g, i) => '<tr><th scope="row">' + esc(T(G_AD[g][0], G_AD[g][1])) + '</th>' + ai.map((a, j) => { const x = r[i][j], bos = !(x.kayip + x.cift + x.hayalet); return '<td><button type="button" data-hucre="' + g + ':' + a + '" aria-pressed="' + (g === D.gonderen && a === D.alan) + '"' + (bos ? ' class="temiz"' : '') + '>' + (bos ? G.icon('check') + '<b>' + esc(T('sorun yok', 'no problems')) + '</b>' : cip(x.kayip, 'kayıp', 'lost', 'kotu') + cip(x.hayalet, 'hayalet', 'phantom', 'kotu') + cip(x.cift, 'iki kez', 'twice', 'orta')) + '</button></td>'; }).join('') + '</tr>').join('') + '</tbody></table></div>';
    const temiz = !(s.kayip + s.cift + s.hayalet), l = [s.kayip ? T('<b>' + sayi(s.kayip) + ' sipariş</b> haber verilmeden kayboluyor', '<b>' + sayi(s.kayip) + ' orders</b> are lost without anyone being told') : '', s.hayalet ? T('<b>' + sayi(s.hayalet) + ' hayalet mesaj</b> olmayan siparişler için iş yaptırıyor', '<b>' + sayi(s.hayalet) + ' phantom messages</b> trigger work for orders that don’t exist') : '', s.cift ? T('<b>' + sayi(s.cift) + ' iş</b> iki kez yapılıyor', '<b>' + sayi(s.cift) + ' jobs</b> are done twice') : ''].filter(Boolean);
    ozetle('teslim', temiz ? T('Outbox kaybı önlüyor ama aynı mesajı iki kez gönderebiliyor; mesaj kimliği de ikinciyi eliyor. Kuyruklar <b>“tam bir kez” teslim edemez</b>; ama “en az bir kez” teslim ile tekrarları eleyen bir alıcı birlikte aynı sonucu verir. 10.000 siparişte sorun: <b>0</b>.', 'The outbox prevents losses but may send the same message twice; the message ID filters out the second one. Queues <b>can’t deliver “exactly once”</b>, but “at least once” delivery plus a receiver that drops repeats gives the same result. Problems in 10,000 orders: <b>0</b>.')
      : T('10.000 siparişte, her kritik adımda ' + yuzde(D.teslim.cokme, D.teslim.cokme < .01 ? 1 : 0) + ' çökme olasılığıyla: ', 'In 10,000 orders, with a ' + yuzde(D.teslim.cokme, D.teslim.cokme < .01 ? 1 : 0) + ' chance of a crash at each critical step: ') + l.join(', ') + '. ' + (s.kayip || s.hayalet ? T('Kayıp ve hayalet geri getirilemez; iki kez yapılan iş ise ayıklanabilir. Bu yüzden önce kaybı önle, sonra tekrarı ele: <b>outbox + mesaj kimliği</b>.', 'Lost and phantom messages can’t be undone, but repeats can be filtered out. So prevent losses first, then drop repeats: <b>outbox + message ID</b>.') : T('Kaybolan yok, yalnız tekrar var; alan tarafa <b>mesaj kimliği</b> ekleyince o da bitiyor.', 'Nothing is lost, there are only repeats; adding a <b>message ID</b> on the receiving side ends those too.')), temiz ? 'shield' : 'bulb');
  }

  // =================================================================== 4 · ZEHİRLİ MESAJ
  const POL = { basa: [['hemen geri koy (başa)', 'put it back at once (to the front)'], ['başa koy', 'to the front'], MOR], sona: [['kuyruğun sonuna koy', 'put it at the back'], ['sona koy', 'to the back'], SARI], dlq: [['3 deneme, sonra DLQ', '3 attempts, then the DLQ'], ['3 deneme + DLQ', '3 attempts + DLQ'], MAVI], aralikli: [['aralıklı deneme, sonra DLQ', 'spaced attempts, then the DLQ'], ['aralıklı + DLQ', 'spaced + DLQ'], YESIL] };
  const pAd = (k, kisa) => T(POL[k][kisa ? 1 : 0][0], POL[k][kisa ? 1 : 0][1]);
  let isciOyn = 0, isciG = null;
  function isciCiz(i) {
    const r = sonuc.zehir.r.sonuc, k = i < 0 ? (D.zehir.sorun === 'zehir' ? 420 : 135) : i;
    alan('zehir', 'isci-ad').textContent = T('İşçiler ne yapıyor? · ', 'What are the workers doing? · ') + saniye(k);
    r.forEach((x) => { const li = $('#lab-zehir [data-pol="' + x.politika + '"]'), n = x.tutsak[k]; $$(':scope > div i', li).forEach((e, j) => { e.className = j < n ? 'tut' : ''; }); $('span', li).textContent = (n ? T(n + ' işçi boşa çalışıyor', n + (n === 1 ? ' worker' : ' workers') + ' working in vain') : T('boşa çalışan yok', 'none working in vain')) + (x.dlqSn[599] ? T(' · DLQ’da ' + sayi(x.dlqSn[k]) + ' mesaj', ' · ' + sayi(x.dlqSn[k]) + ' in the DLQ') : ''); });
  }
  function isciOynat() {
    clearInterval(isciOyn); if (!isciG) return;
    if (G.reduce) { isciG.goster(D.zehir.sorun === 'zehir' ? 420 : 135); return; }
    let t = D.zehir.sorun === 'zehir' ? 0 : 110; const son = D.zehir.sorun === 'zehir' ? 420 : 170, adim = D.zehir.sorun === 'zehir' ? 5 : 1; isciG.goster(t);
    isciOyn = setInterval(() => { t += adim; if (t > son) { clearInterval(isciOyn); isciG.gizle(); return; } isciG.goster(t); }, 90);
  }
  function zehirCiz(canli) {
    const { olay, sonuc: r } = sonuc.zehir.r, { sorun } = D.zehir, z = sorun === 'zehir', o = {}; r.forEach((x) => { o[x.politika] = x; });
    clearInterval(isciOyn);
    alan('zehir', 'desen').textContent = z ? T('Saniyede 50 mesaj, 8 işçi. Binde biri zehirli: ne zaman denense hata veriyor (bozuk JSON, silinmiş bir ürün…).', '50 messages per second, 8 workers. One in a thousand is poison: it fails every time it’s tried (broken JSON, a deleted product…).') : T('Mesajların hepsi sağlam, ama 120. saniyede veritabanı 30 saniyeliğine kapanıyor ve o sırada işlenen her mesaj hata veriyor.', 'Every message is healthy, but at second 120 the database goes down for 30 seconds and every message processed meanwhile fails.');
    alan('zehir', 'isci').innerHTML = '<ul class="lab-i8">' + r.map((x) => '<li data-pol="' + x.politika + '"><b><i style="background:' + POL[x.politika][2] + '" aria-hidden="true"></i>' + esc(pAd(x.politika)) + '</b><div aria-hidden="true">' + '<i></i>'.repeat(8) + '</div><span></span></li>').join('') + '</ul>';
    const son = z ? 600 : 360;
    isciG = cizgi(alan('zehir', 'grafik'), Object.assign({
      seriler: r.map((x) => ({ ad: pAd(x.politika, 1), renk: POL[x.politika][2], v: duz(x.iyi, 4).slice(0, son), uc: pAd(x.politika, 1) })), H: 250, sag: 128, x: (i) => i, ters: (v) => v, xMax: son, xAdim: z ? 120 : 60, xEt: (v) => (v ? v / 60 + T(' dk', ' min') : '0'), yMax: z ? 75 : 100, yAdim: 25, yEt: (v) => sayi(v), deger: (v) => sayi(v) + T(' mesaj/sn', ' messages/s'), baslik: saniye, sec: isciCiz,
      ref: { v: 50, ad: '' }, ad: T('Saniyede başarıyla biten mesaj. İşlenen sağlam mesajların oranı: ', 'Messages completed per second. Share of healthy messages processed: ') + r.map((x) => pAd(x.politika, 1) + ' ' + yuzde(x.biten / x.gelen, 0)).join(', ')
    }, olay ? { bant: olay, bantAd: T('veritabanı kapalı', 'database down') } : {}), canli);
    isciCiz(-1);
    alan('zehir', 'tablo').innerHTML = tablo([[T('işlenen sağlam mesaj', 'healthy messages done'), T('10 dakikada', 'in 10 minutes')], [T('kuyrukta kalan', 'left in the queue'), T('10. dakikada', 'at minute 10')], [T('boşa deneme', 'wasted attempts'), T('hata veren işleme', 'processing that failed')], [T('DLQ’ya giden sağlam', 'healthy ones in the DLQ'), T('elle geri alınmalı', 'to be recovered by hand')]],
      r.map((x) => ({ ad: pAd(x.politika), renk: POL[x.politika][2], h: [{ v: x.biten / x.gelen, y: yuzde(x.biten / x.gelen) }, { v: x.sonda, y: sayi(x.sonda) }, { v: x.bosa, y: sayi(x.bosa) }, { v: x.dlqSaglam, y: sayi(x.dlqSaglam) }] })));
    ozetle('zehir', z ? T('Binde bir bozuk mesaj kuyruğu durduruyor: <code>requeue: true</code> mesajı <b>kuyruğun başına</b> koyduğu için aynı işçi onu durmadan yeniden alıyor. Her zehirli mesaj bir işçiyi tutsak ediyor. ' + (o.basa.dolu != null ? dk(o.basa.dolu) + ' sonra <b>8 işçinin 8’i de</b> bozuk mesajlarla uğraşıyor ve kuyruk duruyor; 10. dakikada ' : '10. dakikada ') + sayi(o.basa.sonda) + ' mesaj bekliyor. Sona koymak kuyruğu açıyor, ama bozuk mesajlar durmadan dolaşıyor: ' + sayi(o.sona.bosa) + ' boş deneme. Çözüm, deneme sayısını sınırlayıp mesajı bir kenara ayırmak: <b>DLQ</b>.',
        'One bad message in a thousand stops the queue: <code>requeue: true</code> puts the message <b>back at the front</b>, so a worker picks it up again and again. Each poison message captures one worker. ' + (o.basa.dolu != null ? 'After ' + dk(o.basa.dolu) + ' <b>all 8 workers</b> are busy with bad messages and the queue stops; at minute 10 ' : 'At minute 10 ') + sayi(o.basa.sonda) + ' messages are waiting. Putting it at the back unblocks the queue, but the bad messages keep going round: ' + sayi(o.sona.bosa) + ' wasted attempts. The fix is to cap the attempts and set the message aside: a <b>DLQ</b>.')
      : T('Bu kez sorun mesajda değil, veritabanında. Üç denemeyi arka arkaya yapmak 30 saniyelik kesintiyi atlatamıyor ve <b>' + sayi(o.dlq.dlqSaglam) + ' sağlam mesaj</b> DLQ’ya düşüyor. Denemelerin arasını açınca (5, 30, 120 sn) DLQ’ya giden sağlam mesaj <b>' + sayi(o.aralikli.dlqSaglam) + '</b>. İki sorunda da iyi olan tek yol bu: <b>aralıklı deneme + DLQ</b>.',
        'This time the message isn’t the problem, the database is. Three attempts in a row can’t outlast a 30-second outage, and <b>' + sayi(o.dlq.dlqSaglam) + ' healthy messages</b> land in the DLQ. Space the attempts out (5, 30, 120 s) and <b>' + sayi(o.aralikli.dlqSaglam) + '</b> healthy messages do. It’s the only option that works for both problems: <b>spaced attempts + a DLQ</b>.'));
  }

  // =================================================================== 5 · MESAJ SIRASI
  const SIR = { ortak: [['tek kuyruk, kim boşsa', 'one queue, whoever is free'], ['tek kuyruk', 'one queue'], GRI], siparis: [['bölümler, anahtar: sipariş', 'partitions, key: order'], ['anahtar: sipariş', 'key: order'], MAVI], musteri: [['bölümler, anahtar: müşteri', 'partitions, key: customer'], ['anahtar: müşteri', 'key: customer'], SARI] };
  const sAd = (k, kisa) => T(SIR[k][kisa ? 1 : 0][0], SIR[k][kisa ? 1 : 0][1]);
  function siraCiz(canli) {
    const { aralik: [t0, t1], secili: [id, k0, k1], sonuc: r } = sonuc.sira.r, { isci, buyuk, ara } = D.sira, [o, s, m] = r, W = t1 - t0;
    const OLAY = [T('oluşturuldu', 'created'), T('ödendi', 'paid'), T('hazırlandı', 'packed'), T('kargolandı', 'shipped')], bizim = (b) => b[3] === id && b[4] >= k0 && b[4] <= k1;
    alan('sira', 'gantt-ad').textContent = k1 - k0 > 1 ? T('Tek bir siparişin dört olayı işçilere nasıl dağıldı?', 'How were the four events of one order spread over the workers?') : T('Bir siparişin art arda iki olayı işçilere nasıl dağıldı?', 'How were two consecutive events of one order spread over the workers?');
    const gantt = (x) => {
      const sirayla = x.blok.filter(bizim).sort((p, q) => p[2] - q[2]).map((b) => b[4]), dogru = sirayla.every((v, i) => !i || v > sirayla[i - 1]);
      return '<figure class="lab-gt"><figcaption><b>' + esc(sAd(x.strateji)) + '</b><span>' + esc(T('bitiş sırası ', 'finished ')) + '<b class="' + (dogru ? 'iyi' : 'kotu') + '">' + sirayla.map((v) => v + 1).join(' → ') + '</b></span></figcaption><div role="img" style="--h:' + (isci > 8 ? 13 : isci > 4 ? 19 : 26) + 'px" aria-label="' + esc(sAd(x.strateji) + ', ' + T('bitiş sırası: ', 'finished in this order: ') + sirayla.map((v) => OLAY[v]).join(', ')) + '">' +
        Array.from({ length: isci }, (_, i) => '<p>' + x.blok.filter((b) => b[0] === i).map((b) => { const sol = Math.max(0, (b[1] - t0) / W * 100), sag = Math.min(100, (b[2] - t0) / W * 100), su = bizim(b); return '<i' + (su ? ' class="su"' : '') + ' style="left:' + sol.toFixed(2) + '%;width:' + Math.max(.6, sag - sol - .3).toFixed(2) + '%">' + (su ? b[4] + 1 : '') + '</i>'; }).join('') + '</p>').join('') + '</div></figure>';
    };
    alan('sira', 'gantt').innerHTML = '<div class="lab-h2">' + gantt(o) + gantt(s) + '</div><p class="lab-gt-alt">' + esc(T('Her satır bir işçi, her kutu bir mesaj; zaman soldan sağa. Mavi olanlar aynı siparişin: ', 'Each row is a worker, each box a message; time runs left to right. The blue ones belong to the same order: ')) + OLAY.map((x, i) => (i < k0 || i > k1 ? '' : '<b>' + (i + 1) + '</b> ' + esc(x))).filter(Boolean).join(', ') + '.</p>';
    cizgi(alan('sira', 'grafik'), Object.assign({
      seriler: r.map((x) => ({ ad: sAd(x.strateji, 1), renk: SIR[x.strateji][2], v: duz(x.enGeri, 1), uc: sAd(x.strateji, 1) })), H: 200, sag: 132, x: (i) => i, ters: (v) => v, xMax: 300, xAdim: 60, xEt: (v) => (v ? v / 60 + T(' dk', ' min') : '0'), yEt: (v) => sayi(v), deger: (v) => sayi(v) + T(' mesaj', ' messages'), baslik: saniye,
      ad: T('En geride kalan kuyrukta ya da bölümde bekleyen mesaj. Sonda: ', 'Messages waiting in the queue or partition that is furthest behind. At the end: ') + r.map((x) => sAd(x.strateji, 1) + ' ' + sayi(x.sonda)).join(', ')
    }, eksen(Math.max(...r.map((x) => Math.max(...x.enGeri)), 8))), canli);
    const bz = (x) => yuzde(x, x && x < .1 ? 1 : 0);
    alan('sira', 'tablo').innerHTML = tablo([[T('sırası bozulan sipariş', 'orders out of sequence')], [T('ortalama bekleme', 'average wait')], [T('en çok bekleyen %1', 'slowest 1% wait'), T('en az bu kadar (p99)', 'at least (p99)')], [T('işçilerin doluluğu', 'how busy workers are'), T('en boş – en dolu', 'least – most')], [T('en geride kalan', 'furthest behind'), T('bekleyen mesaj', 'messages waiting')]],
      r.map((x) => ({ ad: sAd(x.strateji), renk: SIR[x.strateji][2], h: [{ v: x.bozuk, y: bz(x.bozuk) }, { v: x.bekleOrt, y: sure(x.bekleOrt) }, { v: x.bekle99, y: sure(x.bekle99) }, { v: x.dolu[1], y: isci > 1 ? yuzde(x.dolu[0], 0) + ' – ' + yuzde(x.dolu[1], 0) : yuzde(x.dolu[1], 0) }, { v: x.sonda, y: sayi(x.sonda) }] })));
    const seyrek = ara < 1000 ? '' : T(' Olayların arası ortalama ' + sayi(ara / 1000) + ' saniye olduğu hâlde bitmiyor, yalnız seyrekleşiyor: testte görünmeyip canlıda çıkan hatalar böyle doğar.', ' Events are ' + (ara === 1000 ? 'a second' : sayi(ara / 1000) + ' seconds') + ' apart on average and it still happens, just less often: that’s how bugs slip past your tests and show up in production.');
    ozetle('sira', isci === 1 ? T('Tek işçi mesajları geliş sırasıyla bitiriyor: sıra kendiliğinden korunuyor. Sorun, hızlanmak için ikinci işçiyi ekleyince başlıyor. İşçi sayısını 8 yap.', 'A single worker finishes messages in the order they arrive: the sequence takes care of itself. The trouble starts when you add a second worker to go faster. Set the workers to 8.')
      : T('Tek kuyrukta mesaj, boş olan işçiye gidiyor; aynı siparişin iki olayı iki işçide yarışıyor ve siparişlerin <b>' + bz(o.bozuk) + '</b> kadarında sonraki olay öncekinden önce bitiyor.' + seyrek + ' Anahtarı sipariş numarası olan bölümlerde bu <b>hiç</b> olmuyor; bedeli, boş işçilerin yardıma gelememesi (bekleme ' + ms(o.bekleOrt) + ' yerine ' + ms(s.bekleOrt) + '). ',
        'With one queue a message goes to whichever worker is free; two events of the same order race on two workers, and in <b>' + bz(o.bozuk) + '</b> of orders a later event finishes before an earlier one.' + seyrek + ' With partitions keyed by order number this <b>never</b> happens; the price is that idle workers can’t come and help (a wait of ' + ms(s.bekleOrt) + ' instead of ' + ms(o.bekleOrt) + '). ') +
      (m.bekleOrt > 2000 ? T('Anahtar müşteri olunca trafiğin ' + yuzde(buyuk, 0) + ' kadarı tek bir bölüme yığılıyor: orada <b>' + sayi(m.sonda) + ' mesaj</b> beklerken en boş işçi yalnız ' + yuzde(m.dolu[0], 0) + ' dolu. İşçi eklemek buna çare değil.', 'Key by customer and ' + yuzde(buyuk, 0) + ' of the traffic piles onto one partition: <b>' + sayi(m.sonda) + ' messages</b> wait there while the idlest worker is only ' + yuzde(m.dolu[0], 0) + ' busy. Adding workers doesn’t help.')
        : T('Müşteri anahtarı da sırayı koruyor, ama en dolu bölüm (' + yuzde(m.dolu[1], 0) + ') en boşundan (' + yuzde(m.dolu[0], 0) + ') çok daha yüklü: büyük müşteri biraz daha büyürse tıkanır.', 'A customer key keeps the order too, but the busiest partition (' + yuzde(m.dolu[1], 0) + ') carries far more than the idlest (' + yuzde(m.dolu[0], 0) + '): if the big customer grows a little more, it clogs up.')));
  }

  basla({ yuk: yukCiz, doluluk: dolulukCiz, teslim: teslimCiz, zehir: zehirCiz, sira: siraCiz });
})();
