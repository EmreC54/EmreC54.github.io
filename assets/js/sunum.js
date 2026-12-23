// Garage — sunum modu (sunum.js). ui.js ihtiyaç anında yükler: G.openSunum(ne, slayt).
// Dersleri tam ekran slaytlara çevirir. "ne": ders kimliği (izdiham), "durak-onbellek" (duraktaki bütün dersler),
// "soru-onbellek" (yalnız o durağın soruları) ya da hazır bir deste (haftalık rapor). Slaytta kısa cümle, konuşmacı notunda
// dersin kendi paragrafı durur; ikisi de aynı ders metninden üretilir (assets/data/sunum/<durak>.json, açılınca iner).
//
// Klavye: → boşluk PageDown ileri · ← PageUp geri · Home / End · O genel bakış · N notlar · S konuşmacı penceresi
//         F tam ekran · B karart · Z açık/koyu zemin · P yazdır ya da PDF · ? tuşlar · Esc kapat
// Bütün ölçüler 1600×900'lük bir sahneye göredir (--u = sahnenin 1 pikseli): her ekranda ve kâğıtta aynı görünür.
// "Canlı dene" sunumu kapatıp laboratuvara götürür; oradaki "Sunuma dön" düğmesi kalınan slayda geri getirir.
(() => {
  'use strict';
  const G = window.GARAGE;
  if (!G || window.GarageSunum) return;
  const src = (document.currentScript && document.currentScript.src) || '';
  const KOK = src.replace(/js\/sunum\.js.*$/, ''), VQ = (src.match(/\?v=[\w.-]+/) || [''])[0];   // …/assets/
  const ROTA = /* ROTA */ {'http':['http-onbellek','cors','idempotentlik'],'dotnet':['middleware','yasam-suresi','async-await','linq','bellek','csharp-tarayicida'],'veritabani':['dizin','sorgu-plani','join','islem'],'onbellek':['onbellek-desenleri','tahliye','gecersiz-kilma','izdiham'],'dayaniklilik':['yeniden-deneme','devre-kesici','zaman-asimi','bolme'],'kuyruk':['kuyruk','doluluk','teslim-garantileri','zehirli-mesaj','mesaj-sirasi'],'olcmek':['gozlemlenebilirlik','metrik-turleri','yapilandirilmis-log','yuzdelik','az-veri'],'sayfa-hizi':['web-vitals','selale','rum-sentetik'],'isletmek':['slo','uyari','olay-yonetimi','dora']} /* ROTA */;
  const KAYIT = 'garage-sunum';
  const esc = G.esc, T = (tr, en) => G.t(tr, en), dil = () => (G.lang() === 'en' ? 1 : 0);
  const L = (x) => (Array.isArray(x) ? x[dil()] : x == null ? '' : x);
  const duz = (h) => String(h).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const yavas = () => G.reduce || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const kisaAd = (d) => L(d.t).split(':')[0];

  let stil = null;
  const stilYukle = () => stil || (stil = new Promise((ok, no) => {
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = KOK + 'css/sunum.css' + VQ; l.onload = ok; l.onerror = () => { stil = null; no(new Error('sunum.css')); };
    document.head.appendChild(l);
  }));
  const veri = {};
  const durakVeri = (d) => veri[d] || (veri[d] = fetch(KOK + 'data/sunum/' + d + '.json' + VQ).then((r) => { if (!r.ok) throw new Error(d); return r.json(); }).catch((e) => { delete veri[d]; throw e; }));

  // ================================================================== DESTE: ders verisi → slaytlar
  const BASLIK = { ne: ['Bu ne?', 'What is it?'], neden: ['Neden önemli?', 'Why it matters'], gercek: ['Gerçek hayatta', 'In real life'] };
  const adres = (yol) => (G.site || location.origin) + '/' + yol;
  function dersSlaytlari(d, durak, yer) {
    const ust = (tr, en) => [tr, en], ortak = { ders: d, durak };
    return [Object.assign({ tur: 'kapak', ust: ust(durak.no + '. durak · ' + durak.ad[0] + ' · ders ' + yer + '/' + durak.dersler.length, 'Stop ' + durak.no + ' · ' + durak.ad[1] + ' · lesson ' + yer + '/' + durak.dersler.length), b: d.t, o: d.o, dk: d.dk, no: yer, not: [d.o] }, ortak)]
      .concat(d.s.map((s) => Object.assign({ tur: 'madde', ust: BASLIK[s.k], b: s.b, m: s.m, x: s.x, not: s.n }, ortak)),
        d.kod.map((k) => Object.assign({ tur: 'kod', ust: ust('Kodda · ' + k.ad, 'In code · ' + k.ad), k, b: ust('Kod: ' + k.ad, 'Code: ' + k.ad), not: [] }, ortak)),
        [Object.assign({ tur: 'dene', ust: ust('Canlı dene', 'Try it live'), b: ust('Şimdi kendin dene', 'Now try it yourself'), m: d.dene.m, git: d.dene.git, not: [d.dene.m] }, ortak), soruSlayt(d, durak),
          Object.assign({ tur: 'terim', ust: ust('Terimler', 'Terms'), b: ust('Bu derste geçenler', 'Used in this lesson'), l: d.terim, not: [] }, ortak)]);
  }
  const soruSlayt = (d, durak) => ({ tur: 'soru', ust: ['Soru', 'Question'], b: d.soru[0], c: d.soru[1], adim: 1, not: [d.soru[1]], ders: d, durak });
  function sonraki(id) {
    const sira = Object.keys(ROTA).flatMap((k) => ROTA[k]), s = sira[sira.indexOf(id) + 1];
    return s || null;
  }
  async function desteKur(ne) {
    if (typeof ne === 'object') return ne;
    const m = /^(durak|soru)-(.+)$/.exec(ne), durakId = m && ROTA[m[2]] ? m[2] : Object.keys(ROTA).find((k) => ROTA[k].includes(ne));
    if (!durakId) throw new Error(ne);
    const v = await durakVeri(durakId);
    if (m && ROTA[m[2]]) {
      const ad = v.ad, son = { tur: 'son', b: ['Durağın dersleri burada', 'This stop’s lessons are here'], url: adres('ogren.html#' + durakId), not: [] };
      if (m[1] === 'soru') return { ne, ad: [ad[0] + ' · sorular', ad[1] + ' · questions'], slaytlar: [{ tur: 'kapak', ust: [v.no + '. durak · sorularla tekrar', 'Stop ' + v.no + ' · review with questions'], b: ad, o: ['Önce kendin cevapla, sonra → ile cevabı gör.', 'Answer it yourself first, then press → to see the answer.'], not: [] }].concat(v.dersler.map((d) => soruSlayt(d, v)), son) };
      return { ne, ad, slaytlar: [{ tur: 'durak', ust: ['Öğren rotası · ' + v.no + '. durak', 'Learn route · stop ' + v.no], no: v.no, b: ad, o: v.ozet, l: v.dersler, not: [v.ozet] }].concat(v.dersler.flatMap((d, i) => dersSlaytlari(d, v, i + 1)),
        { tur: 'ozet', ust: ['Akılda kalsın', 'To remember'], b: ad, l: v.dersler, not: [] }, son) };
    }
    const d = v.dersler.find((x) => x.id === ne), s = sonraki(ne);
    let sira = null;
    if (s) { const sv = await durakVeri(Object.keys(ROTA).find((k) => ROTA[k].includes(s))); sira = sv.dersler.find((x) => x.id === s); }
    return { ne, ad: d.t, slaytlar: dersSlaytlari(d, v, v.dersler.indexOf(d) + 1).concat({ tur: 'son', b: ['Dersin tamamı burada', 'The full lesson is here'], url: adres(d.href), ders: d, sira, not: [] }) };
  }

  // ================================================================== SLAYT → HTML
  const kod = (k) => '<div class="sl-kod" style="--en:' + k.en + ';--boy:' + k.boy + '"><pre><code>' + L(k.h) + '</code></pre></div>';
  const rakam = (x) => '<p class="sl-x"><b>' + (dil() ? x[1] : x[0]) + '</b><span>' + (dil() ? x[3] : x[2]) + '</span></p>';
  const bas = (h) => (h.includes('<') ? h : h.replace(/[^\s-]+(?:-[^\s-]+)+/g, '<span class="sl-nb">$&</span>'));   // write-through gibi adlar satır sonunda bölünmesin
  const boyut = (s) => { const n = duz(s).length; return n > 62 ? ' uzun' : n > 40 ? ' orta' : ''; };
  const GOVDE = {
    durak: (s) => '<div class="sl-iki"><div class="sl-sol"><span class="sl-no">' + s.no + '</span><h2 class="sl-buyuk' + boyut(L(s.b)) + '">' + bas(L(s.b)) + '</h2><p class="sl-alt">' + L(s.o) + '</p></div><ol class="sl-dizi">' + s.l.map((d) => '<li><b>' + L(d.t) + '</b><span>' + L(d.o) + '</span></li>').join('') + '</ol></div>',
    kapak: (s) => (s.no ? '<span class="sl-sus" aria-hidden="true">' + s.no + '</span>' : '') + '<div class="sl-orta"><h2 class="sl-buyuk' + boyut(L(s.b)) + '">' + bas(L(s.b)) + '</h2><p class="sl-alt">' + L(s.o) + '</p>' + (s.dk ? '<p class="sl-dk">' + s.dk + T(' dakika', ' minutes') + '</p>' : '') + '</div>',
    madde: (s) => '<div class="sl-iki"><div class="sl-sol"><h2 class="sl-baslik' + boyut(L(s.b)) + '">' + bas(L(s.b)) + '</h2>' + (s.x ? rakam(s.x) : '') + '</div><ul class="sl-madde">' + s.m.map((m) => '<li>' + L(m) + '</li>').join('') + '</ul></div>',
    kod: (s) => kod(s.k),
    dene: (s) => '<div class="sl-iki"><div class="sl-sol"><h2 class="sl-baslik">' + L(s.b) + '</h2><div class="sl-git">' + s.git.map((g, i) => '<button type="button" class="sl-btn" data-dene="' + i + '">' + G.icon('target') + '<span>' + L(g.ad) + '</span></button>').join('') + '</div></div><p class="sl-metin">' + L(s.m) + '</p></div>',
    soru: (s) => '<div class="sl-soru"><h2 class="sl-s">' + L(s.b) + '</h2><div class="sl-c-yer"><div class="sl-cevap" data-adim="1"><p>' + L(s.c) + '</p></div><button type="button" class="sl-btn sl-goster" data-is="ileri">' + G.icon('eye') + '<span>' + T('Cevabı göster', 'Show the answer') + '</span></button></div></div>',
    terim: (s) => '<dl class="sl-terim">' + s.l.map(([ad, tn]) => '<div><dt>' + L(ad) + (ad[0] !== ad[1] ? ' <small>' + ad[1 - dil()] + '</small>' : '') + '</dt><dd>' + esc(L(tn)) + '</dd></div>').join('') + '</dl>',
    ozet: (s) => '<ol class="sl-dizi sl-ozet">' + s.l.map((d) => '<li><span>' + esc(duz(kisaAd(d))) + '</span><b>' + L(d.s[0].b) + '</b></li>').join('') + '</ol>',
    son: (s) => '<div class="sl-iki sl-sonu"><div class="sl-qr" data-qr-adres="' + esc(s.url) + '"></div><div class="sl-sol"><h2 class="sl-baslik">' + L(s.b) + '</h2><p class="sl-url">' + esc(s.url.replace(/^https?:\/\//, '')) + '</p><div class="sl-git">' +
      (s.ders ? '<button type="button" class="sl-btn" data-okundu="' + s.ders.id + '" aria-pressed="' + !!G.okuma().o[s.ders.id] + '">' + G.icon('check') + '<span>' + T('Okudum', 'Read') + '</span></button>' : '') +
      (s.sira ? '<button type="button" class="sl-btn" data-sira="' + s.sira.id + '">' + G.icon('arrow') + '<span>' + T('Sıradaki ders: ', 'Next lesson: ') + esc(duz(kisaAd(s.sira))) + '</span></button>' : '') + '</div></div></div>',
    // haftalık rapor
    cumle: (s) => '<div class="sl-orta"><p class="sl-cumle">' + s.h + '</p></div>',
    sayilar: (s) => '<div class="sl-sayilar">' + s.l.map((k) => '<div><b>' + esc(k.v) + '</b><span>' + esc(k.ad) + '</span><small>' + esc(k.a) + '</small></div>').join('') + '</div>',
    liste: (s) => '<ul class="sl-liste">' + s.l.map((k) => '<li><span class="k">' + esc(k.k) + '</span><b>' + esc(k.b) + '</b><small>' + esc(k.a) + '</small></li>').join('') + '</ul>'
  };
  const slaytAdi = (s) => duz(L(s.tur === 'soru' || s.tur === 'madde' || s.tur === 'kapak' || s.tur === 'durak' ? s.b : s.b || s.ust));
  function slaytHtml(s, i, n) {
    const yan = s.ders && s.tur !== 'kapak' && s.tur !== 'son' ? esc(duz(kisaAd(s.ders))) : '';
    return '<div class="sl-ust"><span class="tape ogren" aria-hidden="true"></span><span>' + (s.ust ? L(s.ust) : T('Son', 'End')) + '</span>' + (yan ? '<span class="sl-yan">' + yan + '</span>' : '') + '</div>' +
      '<div class="sl-govde">' + GOVDE[s.tur](s) + '</div>' +
      '<div class="sl-ayak"><span>' + esc(G.name) + ' · ' + esc((G.site || location.origin).replace(/^https?:\/\//, '')) + '</span><span>' + (i + 1) + ' / ' + n + '</span></div>';
  }
  function qrCiz(kap) {
    const q = kap.querySelector('[data-qr-adres]');
    if (!q) return;
    G.loadScript('qr.js').then(() => { q.innerHTML = window.GarageQR.svg(q.dataset.qrAdres, { ecc: 'M', border: 2, label: T('QR kod: ', 'QR code: ') + q.dataset.qrAdres }); }).catch(() => { q.remove(); });
  }

  // ================================================================== GÖSTERİCİ
  let el = null, sahne = null, D = null, I = 0, A = 0, basla = 0, eskiAdres = null, bosta = 0, pencere = null, saatT = 0;
  const tus = (k, is, tr, en, ic, ek) => '<button type="button" data-is="' + is + '"' + (ek || '') + ' title="' + esc(T(tr, en) + (k ? ' (' + k + ')' : '')) + '" aria-label="' + esc(T(tr, en)) + '">' + G.icon(ic) + '</button>';
  function kur() {
    el = document.createElement('div');
    el.className = 'sunum'; el.hidden = true; el.tabIndex = -1;
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = '<div class="sl-sahne" aria-live="polite" aria-atomic="true"></div><aside class="sl-notlar" hidden></aside><div class="sl-genel" hidden></div><div class="sl-kara" hidden></div><div class="sl-tuslar" hidden></div><div class="sl-cubuk"></div><div class="sl-ilerleme" aria-hidden="true"><i></i></div>';
    sahne = el.querySelector('.sl-sahne');
    el.addEventListener('click', tikla);
    el.addEventListener('mousemove', uyandir, { passive: true });
    el.addEventListener('focusin', uyandir);
    el.addEventListener('wheel', (e) => { if (!e.target.closest('.sl-notlar, .sl-genel, .sl-tuslar')) e.preventDefault(); }, { passive: false });   // arkadaki sayfa kaymasın
    if (G.store.get('garage-sunum-zemin') === 'acik') el.classList.add('acik');
  }
  const parca = (s) => el.querySelector(s);
  function cubuk() {
    parca('.sl-cubuk').innerHTML = tus('←', 'geri', 'Geri', 'Back', 'arrow', ' class="sl-don"') + '<span class="sl-sayac mono"></span>' + tus('→', 'ileri', 'İleri', 'Forward', 'arrow') + '<i></i>' +
      tus('O', 'genel', 'Genel bakış', 'Overview', 'table') + tus('N', 'not', 'Notlar', 'Notes', 'logs') + tus('S', 'konusmaci', 'Konuşmacı penceresi', 'Speaker window', 'user') + '<i></i>' +
      tus('Z', 'zemin', 'Açık / koyu zemin', 'Light / dark background', 'zemin') + '<button type="button" data-is="dil" class="mono" title="' + T('Dil', 'Language') + '" aria-label="' + T('EN: Switch to English', 'TR: Türkçeye geç') + '">' + T('EN', 'TR') + '</button>' +
      tus('P', 'yazdir', 'Yazdır ya da PDF olarak kaydet', 'Print or save as PDF', 'printer') + tus('F', 'tam', 'Tam ekran', 'Full screen', 'external') + tus('?', 'tuslar', 'Tuşlar', 'Keys', 'keyboard') + '<i></i>' + tus('Esc', 'kapat', 'Sunumu kapat', 'Close the slides', 'x');
  }
  // Çubuk ve imleç, fare 2,5 saniye durunca kaybolur (odak çubuktayken kalır)
  function uyandir() {
    el.classList.remove('bosta'); clearTimeout(bosta);
    bosta = setTimeout(() => { if (el && !parca('.sl-cubuk').matches(':hover, :focus-within')) el.classList.add('bosta'); }, 2500);
  }

  function goster(yon) {
    const s = D.slaytlar[I], n = D.slaytlar.length, yeni = document.createElement('section');
    yeni.className = 'slayt t-' + s.tur; yeni.setAttribute('aria-roledescription', T('slayt', 'slide')); yeni.setAttribute('aria-label', (I + 1) + ' / ' + n);
    yeni.innerHTML = slaytHtml(s, I, n);
    const eski = sahne.querySelector('.slayt:not(.cikan)');
    sahne.appendChild(yeni);
    if (eski) {
      if (!yon || yavas()) eski.remove();
      else {   // yalnız opaklık ve küçük bir kayma: düzen hesabı yok
        sahne.querySelectorAll('.cikan').forEach((x) => x.remove());
        eski.classList.add('cikan'); eski.setAttribute('aria-hidden', 'true');
        yeni.classList.add(yon > 0 ? 'sagdan' : 'soldan');
        setTimeout(() => eski.remove(), 240);
      }
    }
    qrCiz(yeni); adimla();
    parca('.sl-sayac').textContent = (I + 1) + ' / ' + n;
    parca('.sl-ilerleme i').style.transform = 'scaleX(' + ((I + 1) / n).toFixed(4) + ')';
    el.querySelector('[data-is="geri"]').disabled = !I && !A;
    notlar(); konusmaci();
    if (G.metrics) G.metrics.inc('garage_slides_total');
    if (D.ne) try { history.replaceState(history.state, '', '#sunum-' + D.ne + (I ? ':' + (I + 1) : '')); } catch (e) { /* file:// */ }
  }
  const adimla = () => { const s = sahne.querySelector('.slayt:not(.cikan)'); s.querySelectorAll('[data-adim]').forEach((x) => x.classList.toggle('acildi', +x.dataset.adim <= A)); s.classList.toggle('cevapli', A > 0); };
  function git(i, a) {
    const y = Math.max(0, Math.min(D.slaytlar.length - 1, i));
    const yon = Math.sign(y - I); I = y; A = a || 0;
    goster(yon);
  }
  function ileri() {
    if (A < (D.slaytlar[I].adim || 0)) { A++; adimla(); konusmaci(); return; }
    if (I < D.slaytlar.length - 1) git(I + 1);
  }
  function geri() {
    if (A > 0) { A--; adimla(); konusmaci(); return; }
    if (I > 0) git(I - 1, D.slaytlar[I - 1].adim || 0);
  }

  // ------------------------------------------------------------------ notlar, genel bakış, tuşlar, karartma
  const notHtml = (s) => (s.not || []).map((p) => '<p>' + L(p) + '</p>').join('') || '<p class="bos">' + T('Bu slaytın notu yok.', 'No notes for this slide.') + '</p>';
  function notlar() { const k = parca('.sl-notlar'); if (!k.hidden) { k.innerHTML = '<h3>' + T('Konuşmacı notu', 'Speaker notes') + '</h3>' + notHtml(D.slaytlar[I]); k.scrollTop = 0; } }
  function notAc(v) { const k = parca('.sl-notlar'); k.hidden = v === undefined ? !k.hidden : !v; el.classList.toggle('notlu', !k.hidden); notlar(); }
  function genel(v) {
    const k = parca('.sl-genel'), ac = v === undefined ? k.hidden : v;
    k.hidden = !ac;
    if (!ac) { el.focus({ preventScroll: true }); return; }
    k.innerHTML = '<ol>' + D.slaytlar.map((s, i) => '<li><button type="button" data-git="' + i + '"' + (i === I ? ' aria-current="true"' : '') + '><small class="mono">' + (i + 1) + ' · ' + (s.ust ? L(s.ust) : T('Son', 'End')) + '</small><b>' + esc(slaytAdi(s)) + '</b></button></li>').join('') + '</ol>';
    const b = k.querySelector('[aria-current]'); b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'center' });
  }
  function tuslar(v) {
    const k = parca('.sl-tuslar'), ac = v === undefined ? k.hidden : v;
    k.hidden = !ac;
    if (!ac) return;
    const s = [['→', T('boşluk', 'space'), T('ileri (soruda önce cevap)', 'forward (on a question, the answer first)')], ['←', '', T('geri', 'back')], ['Home', 'End', T('ilk / son slayt', 'first / last slide')], ['O', '', T('genel bakış', 'overview')], ['N', '', T('konuşmacı notu', 'speaker notes')], ['S', '', T('konuşmacı penceresi: not, sıradaki slayt, süre', 'speaker window: notes, next slide, timer')],
      ['F', '', T('tam ekran', 'full screen')], ['B', '.', T('ekranı karart', 'black out the screen')], ['Z', '', T('açık / koyu zemin', 'light / dark background')], ['P', '', T('yazdır ya da PDF olarak kaydet', 'print or save as PDF')], ['Esc', '', T('kapat', 'close')]];
    k.innerHTML = '<h3>' + T('Sunum tuşları', 'Slide keys') + '</h3><ul>' + s.map(([a, b, n]) => '<li><span><kbd>' + a + '</kbd>' + (b ? ' <kbd>' + b + '</kbd>' : '') + '</span>' + n + '</li>').join('') + '</ul>';
  }
  const kara = (v) => { const k = parca('.sl-kara'); k.hidden = v === undefined ? !k.hidden : !v; };
  function zemin() { const a = el.classList.toggle('acik'); G.store.set('garage-sunum-zemin', a ? 'acik' : 'koyu'); }
  function tamEkran() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).then(() => el.focus({ preventScroll: true })).catch(() => G.toast(T('Tarayıcı tam ekrana izin vermedi', 'The browser didn’t allow full screen'), 'x'));
  }

  // ------------------------------------------------------------------ konuşmacı penceresi: not, sıradaki slayt, süre
  // Ayrı bir pencere (projektörde slayt, dizüstünde bu). Aynı adla açıldığı için canlı denemeden dönünce yeniden bulunur.
  const sureYaz = () => { const s = Math.max(0, Math.floor((Date.now() - basla) / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  function konusmaciAc() {
    if (pencere && !pencere.closed && pencere.document.getElementById('m')) { pencere.focus(); return; }
    pencere = window.open('', 'garage-konusmaci', 'popup,width=980,height=620');
    if (!pencere) { G.toast(T('Tarayıcı pencereyi engelledi; not burada açıldı', 'The browser blocked the window; notes opened here'), 'x'); notAc(true); return; }
    const d = pencere.document;
    d.documentElement.lang = G.lang();
    d.body.replaceWith(d.createElement('body'));   // önceki sayfadan kalan dinleyiciler gitsin
    d.head.innerHTML = '<meta charset="utf-8"><title>' + T('Konuşmacı', 'Speaker') + '</title><style>' +
      'body{margin:0;height:100vh;display:grid;grid-template:auto 1fr auto/1.7fr 1fr;background:#0b0c0f;color:#e8e6e1;font:18px/1.6 Inter,system-ui,sans-serif}' +
      'header{grid-column:1/-1;display:flex;gap:24px;align-items:center;padding:14px 24px;border-bottom:1px solid #2a2d33;font:600 20px ui-monospace,monospace}header b{font-size:30px;color:#fff}header span:last-of-type{margin-left:auto;color:#a9aeb6}' +
      'main{padding:22px 24px;overflow:auto}main h2{margin:0 0 14px;font-size:24px;line-height:1.3;color:#fff}main p{margin:0 0 14px;font-size:21px}aside{padding:22px 24px;border-left:1px solid #2a2d33;color:#c3c6cc;overflow:auto}aside small{display:block;margin-bottom:8px;color:#a9aeb6}aside b{font-size:20px;line-height:1.35;color:#fff}' +
      'footer{grid-column:1/-1;display:flex;gap:10px;padding:14px 24px;border-top:1px solid #2a2d33}button{min-height:44px;padding:0 20px;border-radius:999px;border:1px solid #555a63;background:#17191d;color:#fff;font:600 16px Inter,system-ui,sans-serif;cursor:pointer}button:hover{border-color:#c9a2ff}button:focus-visible{outline:3px solid #c9a2ff;outline-offset:2px}code{font-family:ui-monospace,monospace;color:#ffd9a0}.bos{color:#a9aeb6}</style>';
    d.body.innerHTML = '<header><b id="s"></b><span id="n"></span><span id="h"></span></header><main id="m"></main><aside id="a"></aside><footer><button type="button" data-is="geri">←</button><button type="button" data-is="ileri"></button><button type="button" data-is="sifirla"></button></footer>';
    d.addEventListener('keydown', tusla);
    d.body.addEventListener('click', (e) => { const b = e.target.closest('[data-is]'); if (!b || !D) return; if (b.dataset.is === 'sifirla') { basla = Date.now(); saat(); } else if (b.dataset.is === 'ileri') ileri(); else geri(); });
    konusmaci();
    clearInterval(saatT); saatT = setInterval(saat, 1000);
  }
  function saat() {
    if (!pencere || pencere.closed) { clearInterval(saatT); pencere = null; return; }
    const d = pencere.document, s = d.getElementById('s');
    if (s) { s.textContent = sureYaz(); d.getElementById('h').textContent = new Date().toLocaleTimeString(dil() ? 'en-GB' : 'tr-TR', { hour: '2-digit', minute: '2-digit' }); }
  }
  function konusmaci() {
    if (!pencere || pencere.closed || !pencere.document.getElementById('m')) return;
    const d = pencere.document, s = D.slaytlar[I], y = D.slaytlar[I + 1];
    d.getElementById('n').textContent = (I + 1) + ' / ' + D.slaytlar.length;
    d.getElementById('m').innerHTML = '<h2>' + esc(slaytAdi(s)) + '</h2>' + notHtml(s); d.getElementById('m').scrollTop = 0;
    d.getElementById('a').innerHTML = '<small>' + T('sıradaki', 'next') + '</small>' + (A < (s.adim || 0) ? '<b>' + T('Cevap', 'The answer') + '</b>' : y ? '<small>' + (y.ust ? L(y.ust) : T('Son', 'End')) + '</small><b>' + esc(slaytAdi(y)) + '</b>' : '<b>' + T('Sunumun sonu', 'End of the slides') + '</b>');
    d.querySelector('[data-is="ileri"]').textContent = T('İleri →', 'Forward →'); d.querySelector('[data-is="sifirla"]').textContent = T('Süreyi sıfırla', 'Reset the timer');
    saat();
  }

  // ------------------------------------------------------------------ yazdır / PDF: her slayt bir sayfa, açık zemin
  function yazdir() {
    const b = document.createElement('div'), sayfa = document.createElement('style'), n = D.slaytlar.length;
    b.className = 'sl-baski sunum acik';
    b.innerHTML = D.slaytlar.map((s, i) => '<section class="slayt cevapli t-' + s.tur + '">' + slaytHtml(s, i, n) + '</section>').join('');
    b.querySelectorAll('[data-adim]').forEach((x) => x.classList.add('acildi'));
    sayfa.textContent = '@page{size:1600px 900px;margin:0}';
    document.head.appendChild(sayfa); document.body.appendChild(b);
    const bitir = () => { document.documentElement.classList.remove('sunum-baski'); b.remove(); sayfa.remove(); window.removeEventListener('afterprint', bitir); };
    window.addEventListener('afterprint', bitir);
    b.querySelectorAll('.t-son').forEach(qrCiz);
    document.documentElement.classList.add('sunum-baski');
    G.loadScript('qr.js').catch(() => {}).then(() => setTimeout(() => window.print(), 60));
  }

  // ------------------------------------------------------------------ canlı deneme: laboratuvara git, sonra kaldığın slayda dön
  function dene(g) {
    const [yol, cengel] = g.href.split('#'), buSayfa = (location.pathname.split('/').pop() || 'index.html') === yol;
    G.store.setJson(KAYIT, { ne: D.ne, i: I, a: A, ad: D.ad, n: D.slaytlar.length, t: basla, olay: g.olay ? { olay: g.olay, arg: g.arg } : null }, true);
    kapat(true);
    if (!buSayfa) { location.href = g.href; return; }
    if (g.olay) document.dispatchEvent(new CustomEvent('garage:ders', { detail: { olay: g.olay, arg: g.arg } }));
    else if (/^lab-/.test(cengel || '')) document.dispatchEvent(new CustomEvent('garage:ders', { detail: { olay: 'lab', arg: cengel.slice(4) } }));
    else if (cengel && G.ders) G.ders.goTo('#' + cengel);
    donus();
  }
  let hap = null;
  function donus() {
    const k = G.store.json(KAYIT, true);
    if (!k || D) return;
    if (k.olay) {   // hedef sayfa yeni açıldı: sayfanın kendi betiği hazır olunca denemeyi başlat
      const o = k.olay; delete k.olay; G.store.setJson(KAYIT, k, true);
      const at = () => setTimeout(() => document.dispatchEvent(new CustomEvent('garage:ders', { detail: o })), 300);
      if (document.readyState === 'complete') at(); else window.addEventListener('load', at, { once: true });
    }
    stilYukle().then(() => {
      if (hap) hap.remove();
      hap = document.createElement('div');
      hap.className = 'sl-hap';
      hap.innerHTML = '<button type="button" class="sl-hap-d">' + G.icon('slayt') + '<span>' + T('Sunuma dön', 'Back to the slides') + '</span><small class="mono">' + (k.i + 1) + '/' + k.n + '</small></button><button type="button" class="sl-hap-x" aria-label="' + T('Sunumu bitir', 'End the slides') + '">' + G.icon('x') + '</button>';
      hap.querySelector('.sl-hap-d').addEventListener('click', () => ac(k.ne, k.i, k));
      hap.querySelector('.sl-hap-x').addEventListener('click', () => { G.store.sset(KAYIT, null); hap.remove(); hap = null; });
      document.body.appendChild(hap);
    }).catch(() => {});
  }

  // ------------------------------------------------------------------ olaylar
  const IS = { ileri, geri, genel: () => genel(), not: () => notAc(), konusmaci: konusmaciAc, zemin, dil: () => G.setLang(G.lang() === 'tr' ? 'en' : 'tr'), yazdir, tam: tamEkran, tuslar: () => tuslar(), kapat: () => kapat() };
  function tikla(e) {
    const b = e.target.closest('button');
    if (!parca('.sl-kara').hidden) { kara(false); return; }
    if (!b) { if (!parca('.sl-tuslar').hidden) tuslar(false); return; }
    if (b.dataset.is) IS[b.dataset.is]();
    else if (b.dataset.git != null) { genel(false); git(+b.dataset.git); }
    else if (b.dataset.dene != null) dene(D.slaytlar[I].git[+b.dataset.dene]);
    else if (b.dataset.sira) ac(b.dataset.sira);
  }
  function tusla(e) {
    if (!D || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key, dugme = e.target.closest && e.target.closest('button'), G0 = parca('.sl-genel');
    const ye = () => { e.preventDefault(); e.stopImmediatePropagation(); uyandir(); };
    if (k === 'Escape') {
      ye();
      if (!parca('.sl-kara').hidden) kara(false); else if (!parca('.sl-tuslar').hidden) tuslar(false); else if (!G0.hidden) genel(false); else kapat();
      return;
    }
    if (k === 'Tab') return;                                      // odak tuzağı: ui.js
    if (!parca('.sl-kara').hidden) { ye(); kara(false); return; }
    if ((k === 'Enter' || k === ' ') && dugme) { e.stopImmediatePropagation(); return; }   // düğme kendi işini yapsın
    if (!G0.hidden) {   // genel bakışta oklar kartlar arasında gezer
      const l = Array.from(G0.querySelectorAll('button')), i = l.indexOf(document.activeElement), sutun = Math.max(1, Math.round(G0.clientWidth / l[0].parentElement.offsetWidth) || 1);
      const h = { ArrowRight: i + 1, ArrowLeft: i - 1, ArrowDown: i + sutun, ArrowUp: i - sutun, Home: 0, End: l.length - 1 }[k];
      if (h != null) { ye(); (l[Math.max(0, Math.min(l.length - 1, h))]).focus(); return; }
      if (k === 'o' || k === 'O') { ye(); genel(false); return; }
      e.stopImmediatePropagation(); return;
    }
    const m = { ArrowRight: ileri, ArrowDown: ileri, PageDown: ileri, ' ': e.shiftKey ? geri : ileri, Enter: ileri, ArrowLeft: geri, ArrowUp: geri, PageUp: geri, Backspace: geri, Home: () => git(0), End: () => git(D.slaytlar.length - 1),
      o: IS.genel, n: IS.not, s: konusmaciAc, f: tamEkran, b: () => kara(), '.': () => kara(), z: zemin, p: yazdir, '?': IS.tuslar }[k.length === 1 ? k.toLowerCase() : k];
    if (k !== '?' && !parca('.sl-tuslar').hidden) tuslar(false);
    if (m) { ye(); m(); }
  }
  async function dilDegisti() {
    if (!D) return;
    if (D.yenile) { const i = I; D = Object.assign(D.yenile(), { ne: D.ne }); I = Math.min(i, D.slaytlar.length - 1); }
    cubuk(); tuslar(false); if (!parca('.sl-genel').hidden) genel(true);
    el.setAttribute('aria-label', T('Sunum: ', 'Slides: ') + duz(L(D.ad)));
    goster(0);
  }

  async function ac(ne, i, kayit) {
    const [d] = await Promise.all([desteKur(ne), stilYukle()]);
    if (!el) kur();
    const zatenAcik = !el.hidden && D;
    D = d; I = Math.max(0, Math.min(d.slaytlar.length - 1, i || 0)); A = kayit ? kayit.a || 0 : 0;
    G.store.sset(KAYIT, null); if (hap) { hap.remove(); hap = null; }
    basla = kayit && kayit.t ? kayit.t : zatenAcik ? basla : Date.now();
    el.setAttribute('aria-label', T('Sunum: ', 'Slides: ') + duz(L(D.ad)));
    if (!zatenAcik) {
      eskiAdres = /^#sunum-/.test(location.hash) ? '' : location.hash;
      cubuk(); sahne.innerHTML = ''; genelKapat();
      window.addEventListener('keydown', tusla, true);
      G.emit('idle', true);    // arkadaki sayfanın süs animasyonları dursun
      G.openLayer(el, el);
      if (kayit && !pencere && G.store.sget('garage-konusmaci')) konusmaciAc();   // denemeden dönüldü: açık kalan konuşmacı penceresi yeniden bağlansın
      if (G.log) G.log('info', 'slides opened', { ne: d.ne || 'rapor', n: d.slaytlar.length });
    }
    goster(0); uyandir();
  }
  const genelKapat = () => ['.sl-genel', '.sl-kara', '.sl-tuslar'].forEach((s) => { parca(s).hidden = true; });
  function kapat(denemeye) {
    if (!D) return;
    window.removeEventListener('keydown', tusla, true);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    G.emit('idle', false);
    G.store.sset('garage-konusmaci', denemeye && pencere && !pencere.closed ? '1' : null);
    if (!denemeye && pencere && !pencere.closed) pencere.close();
    if (!denemeye) { clearInterval(saatT); pencere = null; }
    G.closeLayer(el);
    if (D.ne) try { history.replaceState(history.state, '', location.pathname + location.search + (eskiAdres || '')); } catch (e) { /* file:// */ }
    D = null;
  }
  document.addEventListener('garage:lang', dilDegisti);

  window.GarageSunum = { ac, kapat, donus, acik: () => !!D };
})();
