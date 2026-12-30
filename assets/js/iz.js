// Garage — ziyaret kaydı (iz.js). Hangi sayfada ne kadar kalındığını Emre'nin kendi sunucusuna (panel/ klasörü, Cloudflare) yazar.
// site.js, yalnız config.js → analytics.ofis doluysa ve ziyaretçi saymayı kapatmadıysa, sayfa açıldıktan sonra yükler.
// Çerez yok, tarayıcıda bir şey saklanmaz, yazılan metin ve arama gönderilmez. Sunucu IP adresini kaydetmez. Ne gittiği: gizlilik.html
(() => {
  'use strict';
  const G = window.GARAGE, U = String(G.analytics.ofis).replace(/\/+$/, '') + '/t', sayfa = G.page(), yol = sayfa === '404' ? '/404.html' : location.pathname, soru = new URLSearchParams(location.search);
  const yeniK = () => { let s = ''; crypto.getRandomValues(new Uint8Array(16)).forEach((b) => { s += (b % 36).toString(36); }); return s; };
  const BEKLE = 12e4;   // bu kadar süre dokunulmayan sayfa okunmuyor sayılır
  let k = yeniK(), ilk = true, sn = 0, son = performance.now(), hareket = son, acik = document.visibilityState === 'visible', en = 0, sira = [], giden = '', kur = 0;
  const kod = (/^[a-z0-9]{4,12}$/.exec(soru.get('b') || '') || [''])[0], oldu = new Set(), hatalar = new Set();
  const nereden = () => { const u = soru.get('utm_source'); if (u) return u.slice(0, 80); const m = /^(?:https?|android-app):\/\/([^/:]+)/.exec(document.referrer || ''); return m && m[1] !== location.hostname ? m[1] : ''; };
  const sure = () => { const n = performance.now(); if (acik) sn += Math.max(0, Math.min(n, hareket + BEKLE) - son); son = n; };
  const derinlik = () => { const d = document.documentElement; en = Math.max(en, Math.min(100, Math.round((scrollY + innerHeight) / Math.max(1, d.scrollHeight) * 100))); };

  function yolla(cikis) {
    if (G.store.get('garage-notrack')) return;
    sure(); derinlik(); if (G.sayilan) G.sayilan.forEach((m, t) => { if (!hatalar.has(t)) { hatalar.add(t); sira.push([Math.round(sn / 1e3), 'hata', m || t]); } });
    if (sayfa === 'yazi' && en >= 92 && sn > 2e4) olay('son', '');
    const v = G.vitals(), oda = window.__oda && window.__oda.lit, m = { k, y: yol, s: Math.round(sn / 1e3), o: en, l: Math.round(sayfa === 'giris' ? oda || 0 : v.lcp || 0), i: Math.round(v.inp || 0), c: cikis ? 1 : 0 };
    if (ilk) Object.assign(m, { r: nereden(), b: kod, e: screen.width + '×' + screen.height, d: navigator.language || '', t: matchMedia('(prefers-color-scheme: light)').matches ? 'açık' : 'koyu', m: navigator.maxTouchPoints > 1 ? 1 : 0, n: navigator.webdriver ? 1 : 0 });
    const ozet = m.s + '|' + m.o + '|' + m.c; if (!sira.length && !ilk && ozet === giden) return; giden = ozet; if (sira.length) m.x = sira.splice(0, 12);
    const g = JSON.stringify(m); ilk = false;
    if (cikis && navigator.sendBeacon) navigator.sendBeacon(U, g); else fetch(U, { method: 'POST', body: g, mode: 'no-cors', credentials: 'omit', keepalive: true }).catch(() => { /* çevrimdışı ya da engellendi: site bundan etkilenmez */ });
  }
  function olay(tur, deger) { const a = tur + '|' + deger; if (oldu.has(a) || sira.length > 30) return; oldu.add(a); sira.push([Math.round(sn / 1e3), tur, String(deger).slice(0, 140)]); if (!kur) kur = setTimeout(() => { kur = 0; yolla(0); }, 1200); }

  // Sitenin kendi sayaçlarından (Kontrol Odası'nın kullandıkları) yalnız bunlar kayda geçer
  const DINLE = { garage_lessons_read_total: (e) => ['ders', e.ders], garage_lab_runs_total: (e) => ['lab', e.lab + ':' + e.deney], garage_sim_http_requests_total: () => ['lab', 'sema:istek'], garage_api_requests_total: () => ['lab', 'api:istek'], garage_db_queries_total: () => (sayfa === 'veri-odasi' ? ['lab', 'veri:sql'] : null), garage_terminal_commands_total: () => ['kom', 'terminal'], garage_lang_switches_total: (e) => ['dil', e.to], garage_js_errors_total: () => { if (!kur) kur = setTimeout(() => { kur = 0; yolla(0); }, 1200); return null; } };
  const M = G.metrics.inc; G.metrics.inc = function (ad, e, v) { M.call(G.metrics, ad, e, v); const f = DINLE[ad], a = navigator.userActivation; if (f && (ad === 'garage_js_errors_total' || !a || a.hasBeenActive)) { const r = f(e || {}); if (r) { sure(); olay(r[0], r[1]); } } };
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]'); if (!a) return; let u; try { u = new URL(a.href); } catch (x) { return; } if (u.origin === location.origin) return; sure();
    if (u.protocol === 'mailto:') olay('git', 'E-posta'); else if (/^https?:$/.test(u.protocol)) olay('git', /linkedin\.com$/.test(u.hostname) ? (u.pathname.startsWith('/sharing') ? 'LinkedIn paylaşımı' : 'LinkedIn') : u.hostname === 'github.com' ? (/^\/[^/]+\/?$/.test(u.pathname) ? 'GitHub' : 'GitHub deposu') : u.hostname.replace(/^www\./, ''));
  }, true);
  if (sayfa === 'cv') addEventListener('beforeprint', () => olay('cv', ''));
  if (sayfa === '404') olay('yok', location.pathname);

  let kay = 0; addEventListener('scroll', () => { hareket = performance.now(); if (!kay) kay = setTimeout(() => { kay = 0; derinlik(); }, 400); }, { passive: true });
  ['pointermove', 'pointerdown', 'keydown'].forEach((o) => addEventListener(o, () => { const n = performance.now(); if (n - hareket > BEKLE) sure(); hareket = n; }, { passive: true }));
  document.addEventListener('visibilitychange', () => { sure(); acik = document.visibilityState === 'visible'; if (acik) hareket = performance.now(); else yolla(1); });
  addEventListener('pagehide', () => { sure(); acik = false; yolla(1); });
  addEventListener('pageshow', (e) => { if (!e.persisted) return; k = yeniK(); ilk = true; sn = 0; en = 0; son = hareket = performance.now(); acik = true; giden = ''; oldu.clear(); yolla(0); });   // geri tuşuyla dönülen sayfa yeni bir açılıştır
  if (kod) { soru.delete('b'); const q = soru.toString(); history.replaceState(history.state, '', location.pathname + (q ? '?' + q : '') + location.hash); }   // adres paylaşılırsa kod başkasına gitmesin
  yolla(0); setTimeout(() => yolla(0), 6e3); setInterval(() => { if (acik) yolla(0); }, 15e3);
})();
