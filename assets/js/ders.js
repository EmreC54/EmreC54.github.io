// Garage — ders kartları (ders.js). Her teknik odanın altında "Bu odanın dersleri" bölümü var: her ders bir
// <details class="ders" id="ders-…"> (Bu ne? · Neden önemli? · Gerçek hayatta · kodda · burada dene · kısa soru · terimler).
// Panel başlıklarındaki "ders" düğmesi (data-ders="…") aynı dersi sağdan açılan çekmecede gösterir: içerik sayfadaki
// karttan kopyalanır, yani tek kaynak. "Burada dene" düğmeleri (data-ders-hedef) ilgili paneli gösterip vurgular;
// data-ders-olay="…" (+ data-ders-arg) taşıyanlar sayfaya garage:ders olayı gönderir (ör. Veri Odası sorguyu konsola koyar).
// Kartın altındaki çubuk (.ders-rota) Öğren rotasıdır: önceki ders, "Okudum", sunum ve sıradaki ders (başka odada olabilir).
// Terim etiketleri (a.terim) sözlüğe gider; üzerine gelince ya da odaklanınca kısa tanımı gösterir.
(() => {
  'use strict';
  const G = window.GARAGE;
  if (!G) return;
  const $ = (s, r) => (r || document).querySelector(s);
  const reduce = () => G.reduce || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const VTAG = ((((document.currentScript && document.currentScript.src) || '').match(/\?v=[\w.-]+/)) || [''])[0];

  // ------------------------------------------------------------------ çekmece
  let drawer = null, opener = null, current = null;
  function build() {
    drawer = document.createElement('aside');
    drawer.className = 'ders-cekmece';
    drawer.id = 'dersCekmece';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'false');
    drawer.setAttribute('aria-labelledby', 'dcBaslik');
    drawer.innerHTML =
      '<header class="dc-h"><p class="kicker" id="dcUst"></p><h2 id="dcBaslik" tabindex="-1"></h2><p id="dcOzet"></p>' +
      '<button type="button" class="dc-kapat" aria-label="Dersi kapat" data-en-label="Close the lesson">' + G.icon('x') + '</button></header>' +
      '<div class="dc-b" id="dcIcerik"></div>' +
      '<footer class="dc-f"><a href="#dersler" data-dc-liste>' + G.icon('book') + '<span data-en="All lessons on this page">Bu sayfadaki bütün dersler</span></a>' +
      '<a href="sozluk.html">' + G.icon('search') + '<span data-en="Glossary">Sözlük</span></a></footer>';
    document.body.appendChild(drawer);
    G.applyLang(drawer);
    drawer.querySelector('.dc-kapat').addEventListener('click', () => close(true));
    drawer.querySelector('[data-dc-liste]').addEventListener('click', (e) => { e.preventDefault(); close(false); const l = document.getElementById('dersler'); if (l) l.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'start' }); });
  }
  // Metni dil öznitelikleriyle birlikte taşı (çekmecede dil değişince de doğru kalsın)
  function copyText(dst, src) {
    if (!src) { dst.textContent = ''; return; }
    dst.innerHTML = src.innerHTML;
    ['en', 'tr'].forEach((k) => { if (src.dataset[k] != null) dst.dataset[k] = src.dataset[k]; else delete dst.dataset[k]; });
  }
  function open(id, from) {
    const card = document.getElementById('ders-' + id);
    if (!card) { if (from && from.dataset.dersHref) location.href = from.dataset.dersHref; return; }
    if (!drawer) build();
    if (opener && opener !== from) opener.setAttribute('aria-expanded', 'false');
    opener = from || null;
    current = id;
    copyText($('#dcBaslik', drawer), $('.ders-baslik b', card));
    copyText($('#dcOzet', drawer), $('.ders-ozet', card));
    copyText($('#dcUst', drawer), $('.ders-ust', card));
    const body = $('.ders-b', card).cloneNode(true);
    body.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    const box = $('#dcIcerik', drawer);
    box.innerHTML = '';
    box.appendChild(body);
    box.scrollTop = 0;
    drawer.classList.add('on');
    if (opener) opener.setAttribute('aria-expanded', 'true');
    // çekmece görünür olunca başlığa odaklan (ekran okuyucu dersin adını okusun); görünür olana kadar birkaç kare dene
    let n = 0;
    const odak = () => { const h = $('#dcBaslik', drawer); if (!h || !drawer.classList.contains('on')) return; h.focus({ preventScroll: true }); if (document.activeElement !== h && n++ < 12) requestAnimationFrame(odak); };
    requestAnimationFrame(odak);
    say(id, 'cekmece');
  }
  function close(refocus) {
    if (!drawer || !drawer.classList.contains('on')) return;
    drawer.classList.remove('on');
    if (opener) { opener.setAttribute('aria-expanded', 'false'); if (refocus) opener.focus({ preventScroll: true }); }
    opener = null; current = null;
  }
  const opened = new Set();
  function say(id, nerede) {
    if (opened.has(id + nerede)) return;
    opened.add(id + nerede);
    if (G.metrics) G.metrics.inc('garage_lessons_opened_total', { ders: id });
    if (G.log) G.log('info', 'lesson opened', { ders: id, where: nerede });
  }

  // ------------------------------------------------------------------ "burada dene"
  function goTo(sel, fill) {
    const t = sel && document.querySelector(sel);
    if (!t) return false;
    const det = t.closest('details:not([open])');
    if (det) det.open = true;
    t.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'center' });
    t.classList.remove('ders-hedef');
    void t.offsetWidth;   // animasyonu yeniden başlat
    t.classList.add('ders-hedef');
    setTimeout(() => t.classList.remove('ders-hedef'), 1900);
    const f = t.matches('input, textarea, select, button, a[href], [tabindex]') ? t : t.querySelector('input, textarea, select, button, a[href]');
    if (fill != null && f && 'value' in f) {
      f.value = fill;
      f.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (f) setTimeout(() => f.focus({ preventScroll: true }), reduce() ? 0 : 380);
    return true;
  }

  // ------------------------------------------------------------------ sayfadaki kartlar ve derin bağlantı (#ders-…)
  function fromHash() {
    const m = /^#ders-([\w-]+)$/.exec(location.hash);
    if (!m) return;
    const card = document.getElementById('ders-' + m[1]);
    if (!card) return;
    card.open = true;
    requestAnimationFrame(() => {
      card.scrollIntoView({ behavior: 'auto', block: 'start' });
      card.classList.remove('vurgu'); void card.offsetWidth; card.classList.add('vurgu');
      setTimeout(() => card.classList.remove('vurgu'), 1700);
    });
  }
  document.querySelectorAll('details.ders').forEach((card) => {
    card.addEventListener('toggle', () => {
      if (!card.open) return;
      say(card.dataset.ders, 'sayfa');
      // adres çubuğu bu dersi göstersin (paylaşılabilir); sayfanın kendi #… bağlantılarına dokunma
      if (!location.hash || /^#ders-/.test(location.hash)) try { history.replaceState(history.state, '', '#ders-' + card.dataset.ders); } catch (e) { /* file:// vb. */ }
    });
  });
  window.addEventListener('hashchange', fromHash);
  fromHash();

  // ------------------------------------------------------------------ tıklamalar (tek dinleyici)
  document.addEventListener('click', (e) => {
    const ac = e.target.closest('[data-ders]:not(details)');
    if (ac && ac.classList.contains('ders-ac')) {
      e.preventDefault();
      if (current === ac.dataset.ders && drawer && drawer.classList.contains('on')) close(true);
      else open(ac.dataset.ders, ac);
      return;
    }
    // Rota çubuğu: "okudum, sıradaki" dersi okundu işaretler; ders bu sayfadaysa burada açılır, değilse bağlantı kendi odasına gider
    const sira = e.target.closest('.ders-rota .dr-git');
    if (sira) {
      const kart = sira.closest('details.ders'), cek = !!sira.closest('.ders-cekmece'), id = sira.dataset.dersGit;
      if (sira.classList.contains('dr-son')) G.okundu(cek ? current : kart.dataset.ders);
      if (e.ctrlKey || e.metaKey || e.shiftKey || !id || !document.getElementById('ders-' + id)) return;
      e.preventDefault();
      if (cek) { open(id, opener); return; }
      kart.open = false;
      if (location.hash === '#ders-' + id) fromHash(); else location.hash = 'ders-' + id;
      return;
    }
    const git = e.target.closest('[data-ders-hedef], [data-ders-olay]');
    if (git) {
      e.preventDefault();
      close(false);
      if (git.dataset.dersHedef) goTo(git.dataset.dersHedef, git.dataset.dersDoldur);
      if (git.dataset.dersOlay) document.dispatchEvent(new CustomEvent('garage:ders', { detail: { olay: git.dataset.dersOlay, arg: git.dataset.dersArg || '' } }));
      return;
    }
    const kopya = e.target.closest('.ders-pre .copy-code');
    if (kopya) {
      const code = kopya.closest('.ders-pre').querySelector('code');
      if (code && G.copy) G.copy(code.textContent, G.t('Kod', 'Code'));
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !drawer || !drawer.classList.contains('on')) return;
    if (G.topLayer && G.topLayer()) return;   // önce üstteki palet / plan kapansın
    if (tip && tip.classList.contains('on')) return;
    close(true);
  });

  // ------------------------------------------------------------------ terim ipucu
  let tip = null, tipFor = null, hideT = 0;
  function showTip(a) {
    const b = G.lang() === 'en' ? a.dataset.tipBEn : a.dataset.tipB, t = G.lang() === 'en' ? a.dataset.tipEn : a.dataset.tip;
    if (!t) return;
    clearTimeout(hideT);
    if (!tip) {
      tip = document.createElement('div');
      tip.className = 'terim-ipucu';
      tip.id = 'terimIpucu';
      tip.setAttribute('role', 'tooltip');
      tip.addEventListener('mouseenter', () => clearTimeout(hideT));
      tip.addEventListener('mouseleave', () => hideTip());
      document.body.appendChild(tip);
    }
    tip.innerHTML = (b ? '<b>' + G.esc(b) + '</b>' : '') + G.esc(t);
    tipFor = a;
    a.setAttribute('aria-describedby', 'terimIpucu');
    const r = a.getBoundingClientRect();
    tip.style.left = '0px'; tip.style.top = '0px';
    tip.classList.add('on');
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let x = Math.min(Math.max(8, r.left), innerWidth - w - 8), y = r.top - h - 8;
    if (y < 8) y = r.bottom + 8;
    tip.style.left = Math.round(x) + 'px'; tip.style.top = Math.round(y) + 'px';
  }
  function hideTip(now) {
    clearTimeout(hideT);
    const go = () => { if (tip) tip.classList.remove('on'); if (tipFor) tipFor.removeAttribute('aria-describedby'); tipFor = null; };
    if (now) go(); else hideT = setTimeout(go, 140);
  }
  document.addEventListener('mouseover', (e) => { const a = e.target.closest && e.target.closest('a.terim'); if (a && a !== tipFor) showTip(a); });
  document.addEventListener('mouseout', (e) => { const a = e.target.closest && e.target.closest('a.terim'); if (a && !a.contains(e.relatedTarget)) hideTip(); });
  document.addEventListener('focusin', (e) => { const a = e.target.closest && e.target.closest('a.terim'); if (a) showTip(a); else if (tipFor) hideTip(true); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && tip && tip.classList.contains('on')) { hideTip(true); e.stopPropagation(); } }, true);
  window.addEventListener('scroll', () => { if (tipFor) hideTip(true); }, { passive: true, capture: true });

  // ------------------------------------------------------------------ laboratuvar (<section class="lab" data-lab="onbellek">)
  // Ortak kabuk (lab.js) ve deneyler (<data-lab>.js) sayfa açılışında indirilmez: bölüme yaklaşınca, bir dersin "Burada dene"
  // düğmesiyle ya da adresle (#lab-tahliye:tarama) yüklenir.
  const labEl = document.querySelector('.lab[data-lab]');
  if (labEl) {
    const betik = (f) => new Promise((ok, no) => { const s = document.createElement('script'); s.async = false; s.src = (document.body.dataset.root || '') + 'assets/js/' + f + '.js' + VTAG; s.onload = ok; s.onerror = () => no(new Error(f)); document.head.appendChild(s); });
    let p = null;
    const yukle = () => {
      if (!p) {
        p = G.lab ? Promise.resolve(G.lab)   // C# Laboratuvarı sayfanın kendisi: betiği (csharp.js) sayfayla gelir
          : Promise.all(['lab', labEl.dataset.lab].map(betik)).then(() => { if (!G.lab) throw new Error('lab'); return G.lab; });
        p.catch(() => { p = null; G.toast(G.t('Laboratuvar yüklenemedi', 'The lab failed to load'), 'zap'); });
      }
      return p;
    };
    const ac = (yol) => yukle().then((l) => l.ac(yol, true)).catch(() => {});
    const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); yukle().catch(() => {}); } }, { rootMargin: '900px 0px' });
    // Yükleme bittikten biraz sonra gözle: API'de üstteki belge sonradan geliyor, o gelene kadar laboratuvar olduğundan yukarıda durur
    const gozle = () => setTimeout(() => io.observe(labEl), 700);
    if (document.readyState === 'complete') gozle(); else window.addEventListener('load', gozle, { once: true });
    document.addEventListener('garage:ders', (e) => { const d = e.detail || {}; if (d.olay === 'lab') ac(d.arg); });
    const adresten = () => { const m = /^#lab-([\w:.-]+)$/.exec(location.hash); if (m) ac(m[1]); };
    window.addEventListener('hashchange', adresten); adresten();
  }

  // ------------------------------------------------------------------ adresle gelinen yer yerinde kalsın
  // #ders-…, #lab-… ya da bir bölüm: üstteki içerik sonradan gelip sayfayı uzatınca (API'nin belgesi) hedef aşağı kaçıyordu.
  // Ziyaretçi sayfaya dokunana kadar, en çok 5 sn, sayfa her uzadığında hedefe yeniden dönülür.
  const adres = decodeURIComponent(location.hash.slice(1)), varis = !adres ? null : /^lab-/.test(adres) ? labEl : document.getElementById(adres);
  if (varis && 'ResizeObserver' in window) {
    const el = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    let boy = document.documentElement.scrollHeight;
    const ro = new ResizeObserver(() => { const y = document.documentElement.scrollHeight; if (y === boy) return; boy = y; varis.scrollIntoView({ behavior: 'auto', block: 'start' }); });
    const birak = () => { ro.disconnect(); el.forEach((t) => window.removeEventListener(t, birak, true)); };
    ro.observe(document.body);
    el.forEach((t) => window.addEventListener(t, birak, { capture: true, passive: true }));
    setTimeout(birak, 5000);
  }

  G.ders = { open, close, goTo };
})();
