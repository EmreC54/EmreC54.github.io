// Garage — Öğren rotası (ogren.js). Sayfa, bütün derslerin bağlantılarıyla hazır gelir; burası yalnız ilerlemeyi işler:
// okunan dersler, durakların sayısı, haritadaki çizgiler ve üstteki "kaldığın yer". Kayıt site.js'te (G.okuma / G.okundu),
// yalnız bu tarayıcıda. "Okudum" düğmelerinin tıklanması ve durumu ui.js'te (derslerin altındaki düğmeyle ortak).
(() => {
  'use strict';
  const G = window.GARAGE;
  const $ = (s, r) => (r || document).querySelector(s), $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const T = (tr, en) => G.t(tr, en);
  const devam = $('#devam');
  if (!devam) return;

  // Rota sayfanın kendisinden okunur: durak sırası, dersler, adresler, süreler
  const DURAK = $$('.og-durak').map((el, i) => ({ el, id: el.dataset.durak, no: i + 1, ad: $('h2', el), say: $('.og-durak-say', el), hat: $$('.og-hat li')[i], ders: $$('.og-dersler li', el) }));
  const ROTA = DURAK.flatMap((d) => d.ders.map((li, i) => ({ id: li.dataset.ders, li, d, i, a: $('a', li), dk: parseInt($('.og-yer', li).lastElementChild.textContent, 10) || 0 })));
  const cizgi = new Map($$('.og-hat-d i').map((i) => [i.dataset.ders, i]));

  // Sıradaki ders: en son okunanın ardından gelen ilk okunmamış; hiç yoksa rotadaki ilk okunmamış
  function siradaki(o, son) {
    const n = ROTA.length, k = ROTA.findIndex((x) => x.id === son);
    for (let j = 1; j <= n; j++) { const x = ROTA[(k + j) % n]; if (!o[x.id]) return x; }
    return null;
  }
  function ciz() {
    const { o, son } = G.okuma(), n = ROTA.filter((x) => o[x.id]).length, sira = siradaki(o, son);
    ROTA.forEach((x) => {
      x.li.classList.toggle('ok', !!o[x.id]);
      const c = cizgi.get(x.id);
      c.classList.toggle('ok', !!o[x.id]); c.classList.toggle('simdi', n > 0 && x === sira);
    });
    DURAK.forEach((d) => {
      const k = d.ders.filter((li) => o[li.dataset.ders]).length, bitti = k === d.ders.length;
      d.el.classList.toggle('bitti', bitti); d.hat.classList.toggle('bitti', bitti);
      d.say.textContent = !k ? '' : bitti ? T('✓ hepsi okundu', '✓ all read') : T(k + '/' + d.ders.length + ' okundu', k + '/' + d.ders.length + ' read');
    });
    $('#ogSay').innerHTML = '<b>' + n + '</b>/' + ROTA.length + ' ' + T('ders okundu', 'lessons read');
    $('#ogSil').hidden = !n;
    const git = $('#ogDevamGit'), gitYazi = $('span', git);
    if (sira) {
      const kalan = ROTA.reduce((a, x) => a + (o[x.id] ? 0 : x.dk), 0);
      $('#ogDevamK').textContent = n ? T('Kaldığın yer', 'Where you left off') : T('Başlangıç', 'Start here');
      $('#ogDevamH').textContent = $('b', sira.a).textContent;
      $('#ogDevamA').textContent = T(sira.d.no + '. durak · ', 'Stop ' + sira.d.no + ' · ') + sira.d.ad.textContent + ' · ' + sira.dk + T(' dk', ' min') + (n ? T(' · kalan ~' + kalan + ' dk', ' · ~' + kalan + ' min left') : '');
      git.href = sira.a.getAttribute('href');
      gitYazi.textContent = n ? T('Devam et', 'Continue') : T('Başla', 'Start');
    } else {
      $('#ogDevamK').textContent = T('Rotanın sonu', 'End of the route');
      $('#ogDevamH').textContent = T('Bütün dersleri okudun', 'You’ve read every lesson');
      $('#ogDevamA').textContent = T('Akılda kalanı görmek için duraklardaki “Sorularla tekrar”ı dene.', 'To see what stuck, try “Review with questions” at the stops.');
      git.href = 'sozluk.html';
      gitYazi.textContent = T('Sözlüğe bak', 'Open the glossary');
    }
  }
  // Bu öğelerin yazısını ciz() verir: dil değişince sayfanın hazır çevirisi üstüne yazmasın
  ['#ogDevamK', '#ogDevamH', '#ogDevamA', '#ogSay', '#ogDevamGit span', '#ogSil span'].forEach((s) => { const el = $(s); delete el.dataset.en; delete el.dataset.tr; });
  // Silmek iki adım: ilk tık sorar, 4 saniye içinde ikinci tık siler
  const sil = $('#ogSil'), silYazi = $('span', sil);
  let sor = 0;
  const silSor = (acik) => { clearTimeout(sor); sor = acik ? setTimeout(() => silSor(false), 4000) : 0; silYazi.textContent = acik ? T('Emin misin? Sil', 'Are you sure? Clear it') : T('İlerlememi sil', 'Clear my progress'); };
  sil.addEventListener('click', () => {
    if (!sor) { silSor(true); return; }
    silSor(false); G.okumaSil(); G.toast(T('İlerleme silindi', 'Progress cleared'), 'trash');
  });
  document.addEventListener('garage:okundu', ciz);
  document.addEventListener('garage:lang', () => { silSor(false); ciz(); });
  // Sayfa arkada önceden hazırlanmış ya da geri tuşuyla dönülmüş olabilir: gösterilince yeniden bak
  G.whenActive(ciz);
  window.addEventListener('pageshow', (e) => { if (e.persisted) ciz(); });
})();
