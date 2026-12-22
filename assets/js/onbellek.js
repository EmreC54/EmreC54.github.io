// Garage — Önbellek laboratuvarının arayüzü (onbellek.js)
// Hesap onbellek-motor.js'te, bir Web Worker'da yapılır; sekmeler, ayarlar, tablo ve grafik lab.js'te. Burada dört deneyin
// çizimi ve metinleri var. ders.js bu dosyayı laboratuvara yaklaşınca yükler (sayfa açılışında indirilmez).
(function () {
  'use strict';
  const G = window.GARAGE;
  if (!G || !window.GarageLab || G.lab || !document.getElementById('onbellekLab')) return;
  const D = { deney: 'yazma', tohum: 42, yazma: { oran: 0.2 }, tahliye: { desen: 'populer', kapasite: 100 }, bayat: {}, dalga: { jitter: 0.2 }, adim: 'sonra' };
  const { $, $$, T, esc, sayi, yuzde, ms, sn, sonuc, alan, ozetle, tablo, cizgi, lejant, basla } = window.GarageLab({
    kok: 'onbellekLab', ad: 'onbellek', motor: 'onbellek-motor.js', yedek: 'GarageOnbellekMotor', D,
    kisayol: { yazma: 'oran', tahliye: 'desen', bayat: 'sira', dalga: 'jitter' },
    ozel: { 'bayat.sira': (v) => { D.adim = v; if (sonuc.bayat) bayatCiz(); } },
    tikla(e) {
      if (e.target.closest('[data-oynat]')) { oynatBasla(); return; }
      const iz = e.target.closest('[data-izle]');
      if (iz && G.sema) G.sema.izle(iz.dataset.izle);
    }
  });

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

  basla({ yazma: yazmaCiz, tahliye: tahliyeCiz, bayat: bayatCiz, dalga: dalgaCiz });
})();
