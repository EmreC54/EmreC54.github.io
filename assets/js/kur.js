// Garage — "Garajını kur" sihirbazı (kur.html)
// Form → icerik.json biçiminde bir kişi; önizleme çerçevesinde garaj sayfası anında o kişiye dönüşür.
// Çıktı: (1) GitHub şablonu + kopyalanan icerik.json, (2) kişiselleştirilmiş bütün dosyalar tek zip.
// Hiçbir bilgi sunucuya gitmez: şablon paketi (kur/sablon.json) bu siteden indirilir, her şey tarayıcıda olur.
(function () {
  'use strict';
  const G = window.GARAGE, K = window.GarageKisilik;
  const form = document.getElementById('kurForm');
  if (!form || !K) return;
  const $ = (id) => document.getElementById(id);
  const t = (tr, en) => (G && G.t ? G.t(tr, en) : tr);
  const KEY = 'garage-kur';
  const store = { get: () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } },
    set: (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* gizli sekme */ } }, clear: () => { try { localStorage.removeItem(KEY); } catch (e) { /* */ } } };

  // ------------------------------------------------------------ form ↔ değerler
  let geo = {};   // { enlem, boylam, ulke, yer } — şehir bulununca
  const read = () => { const v = {}; new FormData(form).forEach((val, k) => { v[k] = String(val).trim(); }); return v; };
  (function restore() {
    const s = store.get();
    for (const [k, val] of Object.entries(s.v || {})) { const el = form.elements[k]; if (el && typeof val === 'string') el.value = val; }
    geo = s.geo || {};
    if (geo.yer) $('kurGeoOut').textContent = '✓ ' + geo.yer;
  })();

  const trMap = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };
  const slug = (s) => s.toLocaleLowerCase('tr').replace(/[çğıöşüâîû]/g, (c) => trMap[c]).replace(/[^a-z0-9]/g, '');
  const MON_TR = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const MON_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  // Değerlerden icerik.json (şablonun örnek içeriği iskelet olarak kullanılır; boş bırakılan alan örnekte kalır)
  function person(v, ornek) {
    const bi = (tr, en, fb) => (tr || en ? { tr: tr || en, en: en || tr } : fb);
    const O = JSON.parse(JSON.stringify(ornek));
    // boş alan → şablonun örnek kişisi (önizleme boş formda da tutarlı görünür)
    const ad = (v.ad || '').replace(/\s+/g, ' ') || O.kisi.ad || '', ilk = ad.split(' ')[0] || '';
    const gh = (v.github || '').replace(/^@/, '') || O.kisi.github || '';
    const now = new Date();
    O.kisi = { ad, ilk_ad: ilk, kisa: slug(ilk) || 'ben', github: gh, eposta: v.eposta || O.kisi.eposta || '', linkedin: v.linkedin || O.kisi.linkedin || '',
      site: gh ? gh.toLowerCase() + '.github.io' : '', sehir: v.sehir || O.kisi.sehir || '', enlem: geo.enlem != null ? geo.enlem : O.kisi.enlem, boylam: geo.boylam != null ? geo.boylam : O.kisi.boylam };
    const role = bi(v.role_tr, v.role_en, O.profile.role), company = v.company || O.profile.company;
    const team = bi(v.team_tr, v.team_en, { tr: company, en: company });
    const yer = v.sehir ? v.sehir + (geo.ulke ? ', ' + geo.ulke : '') : '';
    O.profile = { role, team, company, since: v.since || O.profile.since, location: yer ? { tr: yer, en: yer } : O.profile.location };
    if (ilk) O.texts.garage_hello_title = { tr: 'Merhaba, ben ' + ilk + '.', en: 'Hi, I’m ' + ilk + '.' };
    O.texts.garage_hello_text = bi(v.hello_tr, v.hello_en, O.texts.garage_hello_text);
    O.texts.about_text = bi(v.about_tr, v.about_en, O.texts.about_text);
    O.texts.cv_updated = { tr: 'güncelleme: ' + MON_TR[now.getMonth()] + ' ' + now.getFullYear(), en: 'updated: ' + MON_EN[now.getMonth()] + ' ' + now.getFullYear() };
    O.experience = [{ company, role, team, start: v.since || O.profile.since, end: null, highlights: [bi(v.is_tr, v.is_en, O.experience[0].highlights[0])] }];
    if (v.school_tr || v.school_en) O.education = [{ school: bi(v.school_tr, v.school_en), field: bi(v.field_tr, v.field_en, { tr: '', en: '' }) }];
    const drawers = [['lang', 't_lang', 'Diller', 'Languages'], ['data', 't_data', 'Veri', 'Data'], ['tools', 't_tools', 'Araçlar', 'Tools']];
    const tb = drawers.map(([id, k, tr, en]) => ({ id, drawer: { tr, en }, tools: (v[k] || '').split(',').map((s) => s.trim()).filter(Boolean).slice(0, 12).map((name) => ({ name })) }))
      .filter((d) => d.tools.length);
    if (tb.length) O.toolbox = tb;
    return O;
  }
  const ident = (o) => ({ kisi: o.kisi, profile: o.profile, education: o.education, experience: o.experience });

  // ------------------------------------------------------------ eksikler
  const REQ = [['ad', 'Ad soyad', 'Full name'], ['github', 'GitHub kullanıcı adı', 'GitHub username'], ['eposta', 'E-posta', 'Email'], ['role_tr', 'Unvan', 'Title'], ['company', 'Şirket', 'Company']];
  function missing(v, mark) {
    const bad = REQ.filter(([k]) => !v[k] || !form.elements[k].checkValidity());
    if (v.github && !/^[A-Za-z0-9-]{1,39}$/.test(v.github)) { if (!bad.some(([k]) => k === 'github')) bad.push(REQ[1]); }
    if (mark) {
      REQ.forEach(([k]) => form.elements[k].removeAttribute('aria-invalid'));
      bad.forEach(([k]) => form.elements[k].setAttribute('aria-invalid', 'true'));
      const m = $('kurMissing');
      m.hidden = !bad.length;
      m.textContent = bad.length ? t('Önce şunları doldur: ', 'Fill these in first: ') + bad.map(([, tr, en]) => t(tr, en)).join(', ') : '';
      if (bad.length) form.elements[bad[0][0]].focus({ preventScroll: false });
    }
    return bad.length;
  }

  // ------------------------------------------------------------ önizleme: çerçevedeki garaj sayfasında kimliği değiştir
  const frame = $('kurFrame');
  const ATTRS = ['data-en', 'data-tr', 'aria-label', 'data-en-label', 'data-tr-label', 'title', 'data-en-title', 'data-tr-title', 'href', 'alt', 'data-label', 'data-label-en', 'content'];
  const orig = new WeakMap();      // düğüm → ilk metni (her güncellemede ilk hâlden yeniden çevrilir)
  function remap(doc, map) {
    const w = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!orig.has(n)) orig.set(n, n.nodeValue);
      const nv = K.apply(orig.get(n), map);
      if (nv !== n.nodeValue) n.nodeValue = nv;
    }
    doc.body.querySelectorAll('*').forEach((el) => {
      let o = orig.get(el);
      for (const a of ATTRS) {
        if (!el.hasAttribute(a)) continue;
        if (!o) { o = {}; orig.set(el, o); }
        if (!(a in o)) o[a] = el.getAttribute(a);
        const nv = K.apply(o[a], map);
        if (nv !== el.getAttribute(a)) el.setAttribute(a, nv);
      }
    });
  }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function preview() {
    let win, doc;
    try { win = frame.contentWindow; doc = frame.contentDocument; } catch (e) { return; }
    if (!doc || !doc.body || !win.GARAGE_ICERIK || !win.GARAGE_ICERIK.kisi) return;
    const me = person(read(), ORNEK_FALLBACK());
    const map = K.mapping(ident(win.GARAGE_ICERIK), ident(me));
    doc.querySelectorAll('.nav-kur, .route-tape.kur').forEach((el) => el.remove());   // önizlenen garajda sihirbaz bağlantısı olmaz
    remap(doc, map);
    const lang = win.GARAGE && win.GARAGE.lang ? win.GARAGE.lang() : 'tr';
    doc.querySelectorAll('[data-icerik]').forEach((el) => {
      const v = me.texts[el.getAttribute('data-icerik')];
      if (!v) return;
      el.dataset.tr = esc(v.tr); el.dataset.en = esc(v.en);
      el.innerHTML = lang === 'en' ? el.dataset.en : el.dataset.tr;
    });
  }
  // Önizleme için şablonun örnek kişisi (paket inene kadar bu yeterli)
  let bundle = null;
  const ORNEK_FALLBACK = () => (bundle && bundle.ornek) || FALLBACK;
  const FALLBACK = { kisi: { ad: '', enlem: 41.0082, boylam: 28.9784 }, profile: { role: { tr: '', en: '' }, team: { tr: '', en: '' }, company: '', since: '2025-01', location: { tr: '', en: '' } },
    texts: { garage_hello_title: { tr: '', en: '' }, garage_hello_text: { tr: '', en: '' }, about_text: { tr: '', en: '' }, cv_updated: { tr: '', en: '' } },
    experience: [{ highlights: [{ tr: '', en: '' }] }], education: [], languages: [], toolbox: [] };
  frame.addEventListener('load', () => { preview(); setTimeout(preview, 600); setTimeout(preview, 1800); });

  // Çerçeve masaüstü genişliğinde çizilir, kutuya sığacak kadar küçültülür
  const box = frame.parentElement;
  const fit = () => { const s = box.clientWidth / 1440; frame.style.transform = 'scale(' + s + ')'; box.style.height = Math.round(900 * s) + 'px'; };
  if (window.ResizeObserver) new ResizeObserver(fit).observe(box); fit();

  // ------------------------------------------------------------ canlı güncelleme
  function outputs() {
    const v = read(), site = v.github ? v.github.toLowerCase() + '.github.io' : t('kullanici-adi.github.io', 'username.github.io');
    document.querySelectorAll('[data-out="site"]').forEach((el) => { el.textContent = site; });
    $('kurTpl').href = 'https://github.com/new?template_name=garage-sablon&template_owner=EmreC54' + (v.github ? '&name=' + encodeURIComponent(site) : '');
  }
  let timer = 0;
  form.addEventListener('input', (e) => {
    if (e.target.name === 'sehir') { geo = {}; $('kurGeoOut').textContent = t('“Bul”a bas ya da boş bırak.', 'Press “Find” or leave it empty.'); }
    if (e.target.getAttribute('aria-invalid')) e.target.removeAttribute('aria-invalid');
    outputs();
    clearTimeout(timer);
    timer = setTimeout(() => { store.set({ v: read(), geo }); preview(); }, 250);
  });
  document.addEventListener('garage:lang', () => { outputs(); setTimeout(preview, 50); });
  outputs();

  $('kurReset').addEventListener('click', () => {
    form.reset(); geo = {}; store.clear(); $('kurGeoOut').textContent = '';
    outputs(); preview();
  });

  // ------------------------------------------------------------ şehir → enlem/boylam (Open-Meteo geocoding, anahtar gerekmez)
  async function findCity(quiet) {
    const city = read().sehir;
    if (!city) return;
    const out = $('kurGeoOut');
    if (!quiet) out.textContent = t('Aranıyor…', 'Searching…');
    try {
      const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&format=json&language=' + (G && G.lang ? G.lang() : 'tr') + '&name=' + encodeURIComponent(city));
      const j = await r.json(), x = j.results && j.results[0];
      if (!x) { out.textContent = t('Bulunamadı — hava durumu örnek konumu kullanır.', 'Not found — the weather uses the sample location.'); return; }
      geo = { enlem: Math.round(x.latitude * 1e4) / 1e4, boylam: Math.round(x.longitude * 1e4) / 1e4, ulke: x.country || '', yer: x.name + (x.country ? ', ' + x.country : '') };
      out.textContent = '✓ ' + geo.yer;
      store.set({ v: read(), geo }); preview();
    } catch (e) { if (!quiet) out.textContent = t('Bağlantı yok — sonra tekrar dene.', 'No connection — try again later.'); }
  }
  $('kurGeo').addEventListener('click', () => findCity(false));

  // ------------------------------------------------------------ şablon paketi
  // Önizleme ve kopyalama için sadece örnek kişi gerekir (kur/ornek.json, birkaç KB); bütün dosyaları içeren
  // tam paket (kur/sablon.json, ~1 MB) yalnızca zip indirilirken çekilir.
  let ornekP = null;
  const getOrnek = () => ornekP || (ornekP = fetch('kur/ornek.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error('kur/ornek.json ' + r.status); return r.json(); })
    .then((j) => { bundle = bundle || { ornek: j.ornek }; return j.ornek; }).catch((e) => { ornekP = null; throw e; }));
  async function getBundle() {
    if (bundle && bundle.metin) return bundle;
    const r = await fetch('kur/sablon.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error('kur/sablon.json ' + r.status);
    bundle = await r.json();
    return bundle;
  }
  getOrnek().then(preview).catch(() => {});

  // ------------------------------------------------------------ 1) icerik.json'u kopyala
  const flash = (btn, tr, en) => { const s = btn.querySelector('span'); const old = s.innerHTML; s.textContent = t(tr, en); btn.disabled = true; setTimeout(() => { s.innerHTML = old; btn.disabled = false; }, 1800); };
  $('kurCopy').addEventListener('click', async (e) => {
    const btn = e.currentTarget, v = read();
    if (missing(v, true)) return;
    try {
      if (v.sehir && geo.enlem == null) await findCity(true);
      const ornek = await getOrnek();
      const text = JSON.stringify(person(read(), ornek), null, 2) + '\n';
      await navigator.clipboard.writeText(text);
      flash(btn, 'Kopyalandı ✓', 'Copied ✓');
    } catch (err) { flash(btn, 'Kopyalanamadı', 'Could not copy'); }
  });

  // ------------------------------------------------------------ 2) zip
  const CRC = (() => { const tb = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; tb[n] = c >>> 0; } return tb; })();
  const crc32 = (b) => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  // Sıkıştırmasız (STORE) zip: bağımlılık yok, her işletim sistemi açar; görseller zaten sıkıştırılmış
  function zip(entries) {
    const enc = new TextEncoder(), parts = [], central = [], d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    let off = 0, cdSize = 0;
    for (const e of entries) {
      const name = enc.encode(e.name), data = e.data, crc = crc32(data), size = data.length;
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, time, true); h.setUint16(12, date, true); h.setUint32(14, crc, true); h.setUint32(18, size, true); h.setUint32(22, size, true);
      h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
      parts.push(h, name, data);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, time, true); c.setUint16(14, date, true); c.setUint32(16, crc, true); c.setUint32(20, size, true); c.setUint32(24, size, true);
      c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      central.push(c, name);
      off += 30 + name.length + size; cdSize += 46 + name.length;
    }
    const z = new DataView(new ArrayBuffer(22));
    z.setUint32(0, 0x06054b50, true); z.setUint16(8, entries.length, true); z.setUint16(10, entries.length, true); z.setUint32(12, cdSize, true); z.setUint32(16, off, true);
    return new Blob(parts.concat(central, [z]), { type: 'application/zip' });
  }

  // Kişiselleştirilmiş dosya listesi: { yol: metin | Uint8Array }
  async function personalized(progress) {
    const b = await getBundle(), me = person(read(), b.ornek), map = K.mapping(ident(b.ornek), ident(me));
    const enc = new TextEncoder(), out = [];
    for (const [p, text] of Object.entries(b.metin)) {
      let s = text;
      if (p === 'icerik.json') s = JSON.stringify(me, null, 2) + '\n';
      else if (p === '.kisi-son.json') s = JSON.stringify(ident(me), null, 2) + '\n';
      else if (p !== 'LICENSE') s = K.apply(text, map);
      if (p === 'config.js') s = s.replace(/latitude: [\d.-]+, longitude: [\d.-]+/, 'latitude: ' + me.kisi.enlem + ', longitude: ' + me.kisi.boylam);
      out.push({ name: p, data: enc.encode(s) });
    }
    let i = 0;
    for (const p of b.ikili) {
      const r = await fetch(p);
      if (!r.ok) throw new Error(p + ' ' + r.status);
      out.push({ name: p, data: new Uint8Array(await r.arrayBuffer()) });
      progress(++i, b.ikili.length);
    }
    return { files: out, me };
  }

  $('kurZip').addEventListener('click', async (e) => {
    const btn = e.currentTarget, prog = $('kurProg'), v = read();
    if (missing(v, true)) return;
    btn.disabled = true;
    try {
      if (v.sehir && geo.enlem == null) await findCity(true);
      prog.textContent = t('Hazırlanıyor…', 'Preparing…');
      const { files, me } = await personalized((i, n) => { prog.textContent = t('Görseller: ', 'Images: ') + i + '/' + n; });
      const root = me.kisi.site + '/';
      const blob = zip(files.sort((a, b2) => (a.name < b2.name ? -1 : 1)).map((f) => ({ name: root + f.name, data: f.data })));
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = me.kisi.site + '.zip';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      prog.textContent = t('İndirildi ✓ ', 'Downloaded ✓ ') + (blob.size / 1048576).toFixed(1) + ' MB · ' + files.length + t(' dosya', ' files');
      if (G && G.log) G.log('info', 'garage zip built', { files: files.length });
    } catch (err) {
      prog.textContent = t('Zip hazırlanamadı: ', 'Could not build the zip: ') + err.message;
    } finally { btn.disabled = false; }
  });
})();
