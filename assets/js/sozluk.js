// Garage — sözlük (sozluk.js): terimler sozluk.html'de düz HTML olarak durur; burada arama, kategori ve harf
// süzgeci eklenir. Dil değişince kartlar o dilin alfabesine göre yeniden sıralanır (Intl.Collator), harf şeridi
// de görünen terimlerden yeniden kurulur. Arama Türkçe harfleri katlar: "onbellek" yazınca "önbellek" de bulunur.
// Adres: sozluk.html#t-slo (terime git), sozluk.html?q=cache (aramayla aç).
(() => {
  'use strict';
  const G = window.GARAGE;
  if (!G || G.page() !== 'sozluk') return;
  const $ = (id) => document.getElementById(id);
  const liste = $('szlListe'), input = $('szlAra'), say = $('szlSay'), bos = $('szlBos'), harf = $('szlHarf');
  if (!liste || !input) return;
  const kartlar = [...liste.querySelectorAll('.tm')];
  const norm = (s) => String(s || '').toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  let kat = '', q = '';
  const ad = (k) => (G.lang() === 'en' ? k.dataset.adEn : k.dataset.adTr);
  const bas = (s) => { const c = String(s || '').charAt(0); return G.lang() === 'en' ? c.toLocaleUpperCase('en') : c.toLocaleUpperCase('tr'); };

  function sirala() {
    const col = new Intl.Collator(G.lang() === 'en' ? 'en' : 'tr', { sensitivity: 'base', numeric: true });
    kartlar.slice().sort((a, b) => col.compare(ad(a), ad(b))).forEach((k) => liste.appendChild(k));
  }
  function suz() {
    const qq = norm(q);
    let n = 0;
    kartlar.forEach((k) => {
      const ok = (!kat || k.dataset.kat === kat) && (!qq || k.dataset.ara.includes(qq));
      k.hidden = !ok;
      if (ok) n++;
    });
    say.textContent = G.t(n + ' terim', n + (n === 1 ? ' term' : ' terms')) + (qq || kat ? G.t(' (toplam ' + kartlar.length + ')', ' (of ' + kartlar.length + ')') : '');
    bos.hidden = n > 0;
    harfler();
  }
  // Harf şeridi: alfabenin bütün harfleri; görünen bir terimle başlayanlar bağlantı, diğerleri soluk
  const ALF = { tr: 'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ', en: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' };
  function harfler() {
    const ilk = {};
    [...liste.children].forEach((k) => { if (!k.hidden) { const c = bas(ad(k)); if (!ilk[c]) ilk[c] = k.id; } });
    const alf = ALF[G.lang() === 'en' ? 'en' : 'tr'].split('');
    Object.keys(ilk).forEach((c) => { if (!alf.includes(c)) alf.push(c); });   // rakam ya da başka bir harfle başlayan terim
    harf.innerHTML = alf.map((c) => (ilk[c] ? '<a href="#' + ilk[c] + '">' + G.esc(c) + '</a>' : '<span aria-hidden="true">' + G.esc(c) + '</span>')).join('');
  }
  function git(id, vurgu) {
    const k = document.getElementById(id);
    if (!k) return;
    if (k.hidden) { kat = ''; q = ''; input.value = ''; setKat(''); suz(); }
    k.scrollIntoView({ block: 'start', behavior: 'auto' });
    const h = k.querySelector('.tm-ad');
    if (h) h.focus({ preventScroll: true });
    if (vurgu) { k.classList.remove('vurgu'); void k.offsetWidth; k.classList.add('vurgu'); setTimeout(() => k.classList.remove('vurgu'), 1700); }
  }
  function setKat(v) {
    kat = v;
    document.querySelectorAll('#szlKat .szl-k').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kat === v)));
  }

  let t = 0;
  input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { q = input.value; suz(); }, 60); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && input.value) { e.preventDefault(); e.stopPropagation(); input.value = ''; q = ''; suz(); }
    else if (e.key === 'Enter') { const k = kartlar.find((x) => !x.hidden); if (k) { e.preventDefault(); git(k.id, true); } }
  });
  $('szlKat').addEventListener('click', (e) => { const b = e.target.closest('.szl-k'); if (!b) return; setKat(b.dataset.kat); suz(); });
  $('szlTemizle').addEventListener('click', () => { input.value = ''; q = ''; setKat(''); suz(); input.focus(); });
  // harf şeridi ve kartlardaki "ilgili" bağlantıları: sayfa içinde kal, terimi vurgula
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#t-"]');
    if (!a) return;
    e.preventDefault();
    const id = a.getAttribute('href').slice(1);
    try { history.replaceState(history.state, '', '#' + id); } catch (er) { /* file:// */ }
    git(id, true);
  });
  document.addEventListener('garage:lang', () => { sirala(); suz(); });

  const p = new URLSearchParams(location.search).get('q');
  if (p) { input.value = p; q = p; }
  if (G.lang() === 'en') sirala();
  suz();
  if (/^#t-[\w-]+$/.test(location.hash)) requestAnimationFrame(() => git(location.hash.slice(1), true));
  window.addEventListener('hashchange', () => { if (/^#t-[\w-]+$/.test(location.hash)) git(location.hash.slice(1), true); });
})();
