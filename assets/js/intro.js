// Garage by Emre Çuhadar — gerçekçi giriş sahnesi
// Açılışta ışıklar yanar, kavisli ekran açılır; fare ile kamera hafifçe kayar (derinlik),
// monitöre tıklayınca kamera ekrana dalar ve siteye geçer.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const body = document.body;
  const wrap = $('sceneWrap'), scene = $('scene'), zoom = $('zoom');
  const curved = $('screen'), hit = $('enter'), btn = $('enterBtn'), blackout = $('blackout');
  const TARGET = 'garaj.html';
  const reduce = window.GarageFX ? window.GarageFX.reduce : false;
  const W = 1408, H = 768, MONITOR_W = 790;

  // ======================================================================
  //  KAVİSLİ EKRAN (tuval)
  //  Görseldeki monitör içe kavisli: ekran kenarlarda ortadan ~%4 daha uzun, doku kenara doğru sıkışır.
  //  Ekran görüntüsü bir tuvale (canvas) ekranın gerçek piksel çözünürlüğünde, 1-2 piksellik sütunlar hâlinde
  //  çizilir: kavis pürüzsüz, şerit çizgisi yok, her ekran yoğunluğunda (retina dahil) keskin.
  //  İki tuval (A altta, B üstte opaklıkla gelir) kareler arasında yumuşak geçiş sağlar; üçüncüsü fare
  //  üzerindeyken ekranı hafifçe aydınlatır. Tuvaller kare değişince ve boyut değişince yeniden çizilir; hareket sırasında değil.
  // ======================================================================
  const S = { cx: 703.5, hw: 374.5, cy: 333.5, hh: 205.5, edge: 1.0414 }; // görselden ölçülen ekran
  const THETA = 22 * Math.PI / 180;                                        // kavis açısı (kenar)
  const fOf = (nx) => 1 + (S.edge - 1) * nx * nx;                          // kenara doğru büyüme
  const uOf = (nx) => 0.5 + 0.5 * Math.asin(nx * Math.sin(THETA)) / THETA;  // yay uzunluğuna göre doku
  const glareOf = (n) => 0.075 * Math.exp(-Math.pow((n + 0.62) / 0.12, 2)) + 0.035 * Math.exp(-Math.pow((n - 0.66) / 0.16, 2));
  const BOX = { x: S.cx - S.hw, y: S.cy - S.hh * S.edge, w: 2 * S.hw, h: 2 * S.hh * S.edge };
  function makeCanvas(cls) {
    const c = document.createElement('canvas');
    c.className = 'scr-c ' + cls;
    c.style.cssText = 'left:' + BOX.x + 'px;top:' + BOX.y + 'px;width:' + BOX.w + 'px;height:' + BOX.h + 'px';
    curved.appendChild(c);
    return c;
  }
  const cA = makeCanvas('a'), cB = makeCanvas('b'), cH = makeCanvas('h');
  const shot = new WeakMap();   // tuval → üzerinde çizili görsel (boyut değişince yeniden çizmek için)
  let K = 0;                    // tuval çözünürlüğü: sahne ölçeği × ekran yoğunluğu (0 = henüz çizilmedi)
  // Ekranın kavisli dış çizgisi; köşeler 6 px yuvarlak
  function shape(k) {
    const p = new Path2D(), M = 64, r = 6 * k, w = BOX.w * k;
    const X = (nx) => (nx + 1) / 2 * w, T = (nx) => (S.cy - S.hh * fOf(nx) - BOX.y) * k, B = (nx) => (S.cy + S.hh * fOf(nx) - BOX.y) * k;
    p.moveTo(X(-1), T(-1) + r);
    p.arcTo(X(-1), T(-1), X(-1 + 2 / M), T(-1 + 2 / M), r);
    for (let i = 1; i < M; i++) { const nx = -1 + 2 * i / M; p.lineTo(X(nx), T(nx)); }
    p.arcTo(X(1), T(1), X(1), B(1), r);
    p.arcTo(X(1), B(1), X(1 - 2 / M), B(1 - 2 / M), r);
    for (let i = M - 1; i > 0; i--) { const nx = -1 + 2 * i / M; p.lineTo(X(nx), B(nx)); }
    p.arcTo(X(-1), B(-1), X(-1), T(-1), r);
    p.closePath();
    return p;
  }
  // Kaynak görüntünün istenen boyutta, yüksek kaliteli küçültülmüş kopyası (görüntü ve boyut başına bir kez)
  const scaledCache = new WeakMap();
  function scaled(img, w, h) {
    let c = scaledCache.get(img);
    if (c && c.width === w && c.height === h) return c;
    let cur = img, cw = img.naturalWidth, ch = img.naturalHeight;
    // çok büyük küçültmede yarıya inerek ilerle (tek adımda 2 kattan fazla küçültme ayrıntıyı bulanıklaştırır ya da kırpar)
    while (cw / 2 >= w * 1.2 && ch / 2 >= h * 1.2) {
      const t = document.createElement('canvas'); t.width = Math.round(cw / 2); t.height = Math.round(ch / 2);
      const tc = t.getContext('2d'); tc.imageSmoothingEnabled = true; tc.imageSmoothingQuality = 'high'; tc.drawImage(cur, 0, 0, t.width, t.height);
      cur = t; cw = t.width; ch = t.height;
    }
    c = document.createElement('canvas'); c.width = w; c.height = h;
    const cx = c.getContext('2d'); cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high'; cx.drawImage(cur, 0, 0, w, h);
    scaledCache.set(img, c);
    return c;
  }
  function paint(cv, img) {
    const k = K, w = Math.round(BOX.w * k), h = Math.round(BOX.h * k);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.clip(shape(k));
    if (cv === cH) { ctx.fillStyle = 'rgba(255,255,255,.06)'; ctx.fillRect(0, 0, w, h); ctx.restore(); return; }
    ctx.fillStyle = '#08090b'; ctx.fillRect(0, 0, w, h);
    if (img && img.naturalWidth) {
      // Önce görüntü tek seferde, yüksek kaliteyle ekrandaki boyutuna küçültülür; sütunlar bu ara kopyadan ~1:1 alınır.
      // (Her ince sütunu büyük kaynaktan ayrı ayrı küçültmek görüntüyü yumuşatıyordu.)
      const src = scaled(img, Math.round(w * 1.04), Math.round(2 * S.hh * k * 1.02));
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      const iw = src.width, ih = src.height, step = Math.max(1, Math.round(k));   // ~1 CSS pikseli genişliğinde sütunlar
      for (let x0 = 0; x0 < w; x0 += step) {
        const x1 = Math.min(w, x0 + step), n0 = x0 / w * 2 - 1, n1 = x1 / w * 2 - 1, f = fOf((n0 + n1) / 2);
        const u0 = uOf(n0), u1 = uOf(n1);
        ctx.drawImage(src, u0 * iw, 0, (u1 - u0) * iw, ih, x0, (S.cy - S.hh * f - BOX.y) * k, x1 - x0, 2 * S.hh * f * k);
      }
    }
    // camın gölgesi (kenarlara doğru koyulaşır) ve iki parlama şeridi
    const sh = ctx.createLinearGradient(0, 0, w, 0), gl = ctx.createLinearGradient(0, 0, w, 0);
    for (let i = 0; i <= 40; i++) {
      const t = i / 40, n = t * 2 - 1;
      sh.addColorStop(t, 'rgba(0,0,0,' + (0.16 * n * n).toFixed(3) + ')');
      gl.addColorStop(t, 'rgba(255,255,255,' + glareOf(n).toFixed(3) + ')');
    }
    ctx.fillStyle = sh; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = gl; ctx.fillRect(0, 0, w, h);
    const v = ctx.createLinearGradient(0, 0, 0, h);   // üstte hafif ışık, altta koyulaşma
    v.addColorStop(0, 'rgba(255,255,255,.05)'); v.addColorStop(0.3, 'rgba(255,255,255,0)'); v.addColorStop(0.7, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.30)');
    ctx.fillStyle = v; ctx.fillRect(0, 0, w, h);
    ctx.restore();
    shot.set(cv, img);
  }
  // Sahne ölçeği ya da ekran yoğunluğu değişince (pencere boyutu, tarayıcı yakınlaştırma, başka monitöre taşıma) yeniden çiz
  function setScale(s) {
    const k = Math.min(3, Math.max(0.5, s * (window.devicePixelRatio || 1)));
    if (Math.abs(k - K) < 0.01) return;
    K = k;
    [cA, cB].forEach((c) => paint(c, shot.get(c)));
    paint(cH);
  }

  // Ekran görüntüleri: açılış + her bölmenin açık hali; iki tuval arasında yumuşak geçiş
  const G = window.GARAGE;
  const framesFor = (l) => [1, 2, 3, 4].map((n) => 'assets/screen/' + (l === 'en' ? 'en/' : '') + 'bay' + n + '.webp');
  let FRAMES = framesFor(G.lang());
  // Ekranda sadece yüklenmiş ve çözülmüş (decode) kareler döner: yavaş bağlantıda ya da çevrimdışıyken monitör
  // açılış ekranında bekler; çözme önceden yapıldığı için kare değişirken takılma olmaz
  const imgs = new Map();
  let screenIsOn = false;
  const load = (src, then) => {
    if (imgs.has(src)) { if (then) then(imgs.get(src)); return; }
    const im = new Image(); im.src = src;
    (im.decode ? im.decode() : new Promise((r, j) => { im.onload = r; im.onerror = j; })).then(() => {
      imgs.set(src, im);
      if (then) then(im);
      // hareket azaltılmışsa kareler dönmez: ilk kare hazır olunca bir kez göster (açılış ekranında kalmasın)
      if (reduce && screenIsOn && fi < 0 && FRAMES.includes(src)) nextFrame();
    }, () => {});
  };
  const preload = (list) => list.forEach((src) => load(src));
  preload(FRAMES);
  document.addEventListener('garage:lang', (e) => { FRAMES = framesFor(e.detail); preload(FRAMES); clock(); renderPhaseChip(); });
  const abs = (p) => new URL(p, document.baseURI).href;
  const cssUrl = (p) => 'url("' + abs(p) + '")';
  let curShot = 'assets/screen/boot.webp';
  load(curShot, (im) => { if (!shot.get(cA)) paint(cA, im); });
  let showingB = false, fi = -1, frameTimer = 0;
  function nextFrame() {
    const list = FRAMES.filter((f) => imgs.has(f));
    if (!list.length) return;
    fi = (fi + 1) % list.length;
    curShot = list[fi];
    if (showingB) { paint(cA, imgs.get(curShot)); cB.classList.remove('on'); }
    else { paint(cB, imgs.get(curShot)); cB.classList.add('on'); }
    showingB = !showingB;
  }
  function screenOn() {
    screenIsOn = true;
    nextFrame();
    if (!reduce) frameTimer = setInterval(nextFrame, 2600);
  }

  // ---- Ölçek: ekranı kapla ama telefonda monitör sığsın.
  // Üst bar, köşe düğmeleri ve alt düğmeler sahnedeki tabelanın ya da monitörün üstüne binecekse
  // sahne biraz küçülür ve iki arayüz şeridinin arasına ortalanır (tablet, yatay telefon, dar pencere).
  const BANNER = { l: 355, r: 1050, t: 36 }, MON_B = 550;
  function fit() {
    const vw = window.innerWidth, vh = window.innerHeight;
    const cover = Math.max(vw / W, vh / H) * 1.03;
    const monitorFit = (vw * 0.95) / MONITOR_W;
    let s = Math.min(cover, Math.max(monitorFit, vw / W)), oy = 0;
    const topBar = document.querySelector('.intro-ui.top'), corner = document.querySelector('.intro-ui.corner'), bottomUi = document.querySelector('.intro-ui.bottom');
    if (topBar && bottomUi) {
      let top = topBar.getBoundingClientRect().bottom, bottom = vh;
      const cr = corner && corner.getBoundingClientRect();
      const cornerTop = !!(cr && cr.height && cr.top < vh / 2);
      if (cornerTop) top = Math.max(top, cr.bottom);
      bottomUi.querySelectorAll(':scope > *, .quick').forEach((el) => { const r = el.getBoundingClientRect(); if (r.height && r.top > vh / 2) bottom = Math.min(bottom, r.top); });
      top += 6; bottom -= 6;
      const brand = topBar.querySelector('.brand'), skip = topBar.querySelector('.skip');
      const bl = vw / 2 + (BANNER.l - 704) * s, br = vw / 2 + (BANNER.r - 704) * s;
      const hitsTop = cornerTop || (brand && bl < brand.getBoundingClientRect().right + 12) || (skip && br > skip.getBoundingClientRect().left - 12);
      const bTop = vh / 2 + (BANNER.t - 384) * s, mBot = vh / 2 + (MON_B - 384) * s;
      // tabela üst arayüzle çakışmıyor ama ekranın üstünden taşıyorsa (yatay telefon) sahne biraz aşağı kayar
      const clipTop = !hitsTop && bTop < 6;
      if ((hitsTop && bTop < top) || clipTop || mBot > bottom) {
        const t0 = hitsTop ? top : 6;
        s = Math.min(s, Math.max(0.3, (bottom - t0) / (MON_B - BANNER.t)));
        oy = (t0 + bottom) / 2 - (vh / 2 + ((BANNER.t + MON_B) / 2 - 384) * s);
      }
    }
    wrap.style.setProperty('--s', s.toFixed(4));
    wrap.style.setProperty('--oy', oy.toFixed(1) + 'px');
    setScale(s);
    // Sahne ekranı kaplamıyorsa (telefon, tablet) kenarları arkadaki bulanık görsele yumuşakça karışsın (maske);
    // kaplıyorsa kenarlar zaten ekran dışında: ucuz koyu geçiş yeterli
    body.classList.toggle('scene-fit', s < cover - 0.001);
  }
  fit();
  document.addEventListener('DOMContentLoaded', fit);
  // Pencere başka yoğunlukta bir ekrana taşınırsa (ör. dizüstü ↔ harici monitör) tuval o çözünürlükte yeniden çizilir
  (function watchDpr() {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)');
    const ch = () => { if (mq.removeEventListener) mq.removeEventListener('change', ch); fit(); watchDpr(); };
    if (mq.addEventListener) mq.addEventListener('change', ch);
  })();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  let rt = 0;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(fit, 120); });

  // ---- Toz
  const dust = window.GarageFX ? window.GarageFX.dust($('dust'), { count: window.innerWidth < 700 ? 40 : 90 }) : null;

  // ---- Paralaks kamera (doğrudan transform: kare başına stil yeniden hesaplaması yok)
  let tx = 0, ty = 0, cx = 0, cy = 0, lastMove = -1e9, entering = false, hovering = false, push = 0, running = false;
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    tx = e.clientX / window.innerWidth - 0.5;
    ty = e.clientY / window.innerHeight - 0.5;
    lastMove = performance.now();
  }, { passive: true });
  function tick(t) {
    if (entering || !running) return;
    if (performance.now() - lastMove > 5000 && !document.documentElement.classList.contains('lite')) {
      tx = Math.sin(t / 5200) * 0.22;
      ty = Math.cos(t / 6800) * 0.12;
    }
    cx += (tx - cx) * 0.06;
    cy += (ty - cy) * 0.06;
    push += ((hovering ? 1 : 0) - push) * 0.07;
    scene.style.transform =
      'translate3d(' + (-cx * 26).toFixed(2) + 'px,' + (-cy * 16).toFixed(2) + 'px,' + (push * 40).toFixed(2) + 'px) ' +
      'rotateY(' + (cx * 3.4).toFixed(3) + 'deg) rotateX(' + (-cy * 2.2).toFixed(3) + 'deg)';
    if (dust) dust.setOffset(-cx, -cy);
    requestAnimationFrame(tick);
  }
  function startCam() { if (!running && !reduce && !entering && !document.documentElement.classList.contains('idle')) { running = true; requestAnimationFrame(tick); } }
  function stopCam() { running = false; }
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopCam(); else startCam(); });
  document.addEventListener('garage:idle', (e) => { if (e.detail) stopCam(); else startCam(); });   // uzun süre boşta: kamera durur
  startCam();

  // ---- Açılış: ışıklar yanar, ekran açılır, tabela yazılır
  function typeLine() {
    const el = $('typeline');
    const text = el.textContent;
    if (reduce) return;
    el.textContent = ''; el.classList.add('typing');
    let i = 0;
    const iv = setInterval(() => {
      el.textContent = text.slice(0, ++i);
      if (i >= text.length) { clearInterval(iv); setTimeout(() => el.classList.remove('typing'), 1200); }
    }, 38);
  }
  let booted = false;
  function boot() {
    if (booted) return; booted = true;
    setTimeout(() => body.classList.remove('booting'), reduce ? 0 : 250);
    setTimeout(screenOn, reduce ? 0 : 1500);
    setTimeout(typeLine, reduce ? 0 : 1100);
  }
  const plate = scene.querySelector('.plate');
  if (plate.complete) boot(); else { plate.addEventListener('load', boot); plate.addEventListener('error', boot); setTimeout(boot, 2500); }

  // ---- Tabela: atölye durumu + Kocaeli saati
  function clock() {
    const w = G.workshopStatus();
    $('clock').textContent = w.text + ' · ' + G.city + ' ' + G.localTime();
    $('wsDot').classList.toggle('closed', !w.open);
  }
  clock(); setInterval(clock, 20000);

  // ---- Gün döngüsü: zaman düğmesi (tıklayınca dilimleri önizler) + dilime özel görsel
  const PH_ICON = {
    morning: '<path d="M4 18h16M7 18a5 5 0 0 1 10 0M12 6v3M5.6 10.6l1.8 1.4M18.4 10.6l-1.8 1.4"/>',
    day: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4"/>',
    evening: '<path d="M4 18h16M7 18a5 5 0 0 1 10 0M12 9V6M9.5 7.5L12 5l2.5 2.5"/>',
    night: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'
  };
  const chip = $('phaseChip');
  function renderPhaseChip() {
    const ph = G.phase(), pv = !!G.phaseOverride();
    chip.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + PH_ICON[ph] + '</svg>' +
      '<span class="lbl">' + G.phaseName(ph) + '</span>' + (pv ? '<span class="pv">' + G.t('önizleme', 'preview') + '</span>' : '');
    chip.setAttribute('aria-label', G.t('Garajın zamanı: ', 'Garage time: ') + G.phaseName(ph) + (pv ? G.t(' (önizleme). Tıkla: sonraki dilim.', ' (preview). Click for the next one.') : G.t(' (Kocaeli saatine göre). Tıkla: diğer dilimleri önizle.', ' (Kocaeli time). Click to preview the others.')));
    chip.title = chip.getAttribute('aria-label');
  }
  function applyPhaseImage() {
    const src = (G.sceneImages || {})[G.phase()];
    const plateEl = scene.querySelector('.plate');
    document.documentElement.classList.toggle('has-phase-image', !!src);
    const want = src || 'assets/img/garage-scene.jpg';
    // <picture> içindeki AVIF/WebP kaynakları sadece ana görsel içindir; dilim görseli varsa devre dışı kalır
    const pic = plateEl.parentElement && plateEl.parentElement.tagName === 'PICTURE' ? plateEl.parentElement : null;
    if (pic) pic.querySelectorAll('source').forEach((so) => {
      if (!so.dataset.srcset) so.dataset.srcset = so.getAttribute('srcset') || '';
      if (src) so.removeAttribute('srcset'); else if (so.getAttribute('srcset') !== so.dataset.srcset) so.setAttribute('srcset', so.dataset.srcset);
    });
    if (!plateEl.getAttribute('src').endsWith(want)) plateEl.setAttribute('src', want);
  }
  function nextPhase() {
    const ov = G.cyclePhase(); G.sfx('click');
    G.toast(G.t('Garaj zamanı: ', 'Garage time: ') + G.phaseName(G.phase()) + (ov ? G.t(' (önizleme)', ' (preview)') : G.t(' (Kocaeli saati)', ' (Kocaeli time)')), { morning: 'sunrise', day: 'sun', evening: 'sunset', night: 'moon' }[G.phase()]);
  }
  const bulbTitle = $('bulbTitle');
  const renderBulb = () => { if (bulbTitle) bulbTitle.textContent = G.t('ZAMAN: ', 'TIME: ') + G.phaseName(G.phase()).toLocaleUpperCase(G.lang() === 'en' ? 'en' : 'tr'); };
  chip.addEventListener('click', nextPhase);
  document.addEventListener('garage:phase', () => { renderPhaseChip(); applyPhaseImage(); renderBulb(); });
  document.addEventListener('garage:lang', renderBulb);
  renderPhaseChip(); applyPhaseImage(); renderBulb();

  // ---- Sahnedeki nesneler: üzerine gelince etrafı bulanıklaşır (odak), etiket belirir; tıklayınca o nesneye dalınır
  const HS = {   // sahne koordinatlarında odak merkezi ve yarıçapı
    sema: { c: [323, 698], r: [270, 100] },
    canta: { c: [178, 635], r: [175, 105] },
    kontrol: { c: [1255, 360], r: [120, 125] },
    klavye: { c: [703, 700], r: [280, 75] },
    ampul: { c: [118, 190], r: [120, 105] },
    veri: { c: [1147, 362], r: [95, 110] },
    api: { c: [242, 370], r: [125, 95] },
    defter: { c: [202, 520], r: [78, 66] },
    isik: { c: [233, 285], r: [110, 48] }
  };
  // Floresan: garajın ışıkları (garaj sayfasıyla aynı tercih, bu sekme boyunca)
  const lightsOff = () => G.store.sget('garage-lights') === 'off';
  function applyLights() { body.classList.toggle('lights-off', lightsOff()); }
  function toggleLights() {
    G.store.sset('garage-lights', lightsOff() ? null : 'off');
    applyLights(); G.sfx('click');
    G.metrics.inc('garage_light_switch_total', { page: 'giris' });
    G.toast(lightsOff() ? G.t('Işıklar kapandı: ekran tek ışık kaynağı', 'Lights off: the screen is the only light') : G.t('Işıklar açıldı', 'Lights on'), 'bulb');
  }
  applyLights();
  const blurEl = $('focusBlur');
  const labels = {};
  document.querySelectorAll('.hs-label').forEach((l) => { labels[l.dataset.for] = l; });
  let unfocusT = 0;
  function focusOn(id) {
    const h = HS[id]; if (!h || entering) return;
    clearTimeout(unfocusT);
    blurEl.style.setProperty('--cx', h.c[0] + 'px'); blurEl.style.setProperty('--cy', h.c[1] + 'px');
    blurEl.style.setProperty('--rx', h.r[0] + 'px'); blurEl.style.setProperty('--ry', h.r[1] + 'px');
    body.classList.add('focusing');
    Object.keys(labels).forEach((k) => labels[k].classList.toggle('on', k === id));
  }
  function unfocus() {
    clearTimeout(unfocusT);
    unfocusT = setTimeout(() => { body.classList.remove('focusing'); Object.keys(labels).forEach((k) => labels[k].classList.remove('on')); }, 80);
  }
  function diveTo(el, href) {   // nesneye doğru kısa kamera hareketi, sonra sayfa
    if (entering) return;
    entering = true; clearInterval(frameTimer);
    body.classList.add('entering', 'diving');
    G.sfx('dive');
    // Sahne en fazla 2 kat büyür (daha büyüğü ekran kartını boğuyordu); karartma erken başlar
    const r = el.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
    const s = Math.max(1.5, Math.min(2, Math.min(vw / r.width, vh / r.height) * 0.5));
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    zoom.style.transition = 'transform .8s cubic-bezier(.6, 0, .2, 1)';
    zoom.style.transform = 'translate(' + (vw / 2 - s * cx).toFixed(1) + 'px,' + (vh / 2 - s * cy).toFixed(1) + 'px) scale(' + s.toFixed(3) + ')';
    setTimeout(() => blackout.classList.add('on'), 480);
    setTimeout(() => { location.href = href; }, 800);
  }
  document.querySelectorAll('.hs').forEach((a) => {
    const id = a.dataset.hs;
    a.addEventListener('mouseenter', () => focusOn(id));
    a.addEventListener('mouseleave', unfocus);
    a.addEventListener('focus', () => focusOn(id));
    a.addEventListener('blur', unfocus);
    a.addEventListener('click', (e) => {
      if (id === 'ampul') { e.preventDefault(); nextPhase(); return; }
      if (id === 'isik') { e.preventDefault(); toggleLights(); return; }
      if (a.hasAttribute('data-terminal')) { unfocus(); return; }       // ui.js terminali açar
      if (reduce || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
      e.preventDefault();
      diveTo(a, a.getAttribute('href'));
    });
    a.addEventListener('keydown', (e) => {
      if (e.key !== ' ' && e.key !== 'Spacebar') return;
      if (id === 'ampul') { e.preventDefault(); nextPhase(); }
      else if (id === 'isik') { e.preventDefault(); toggleLights(); }
    });
  });

  // ---- Keşif ipucu: fare bir süre dolaşıp hiçbir nesneye gelmediyse nesneler sırayla kısa bir an parlar (oturumda bir kez)
  const hsSvg = document.querySelector('.hotspots');
  if (hsSvg && !reduce && !G.touch && !G.store.sget('garage-discovered')) {
    let touched = false, t = 0;
    const arm = () => { clearTimeout(t); t = setTimeout(() => {
      if (touched || entering || body.classList.contains('focusing') || G.topLayer()) return arm();
      G.store.sset('garage-discovered', '1');
      hsSvg.querySelectorAll('.hs').forEach((a, k) => a.style.setProperty('--k', k));
      hsSvg.classList.add('discover');
      setTimeout(() => hsSvg.classList.remove('discover'), 4200);
    }, 6500); };
    document.querySelectorAll('.hs').forEach((a) => a.addEventListener('mouseenter', () => { touched = true; G.store.sset('garage-discovered', '1'); }, { once: true }));
    arm();
  }

  // ---- Monitör üzerine gelme: ekran hafifçe aydınlanır, kamera yaklaşır
  const on = () => { hovering = true; body.classList.add('hovering'); curved.classList.add('hov'); };
  const off = () => { hovering = false; body.classList.remove('hovering'); curved.classList.remove('hov'); };
  hit.addEventListener('mouseenter', on);
  hit.addEventListener('mouseleave', off);
  hit.addEventListener('focus', on);
  hit.addEventListener('blur', off);

  // ---- İçeri gir: ekran büyüyüp görüntüyü kaplar, sonra siteye geçilir.
  // Eskiden bütün 3B sahne ~3 kat büyütülüyordu: ekran kartı her şeyi o büyüklükte yeniden çizmek zorunda
  // kaldığı için tıklamadan sonra 1-2 sn donma oluyordu. Şimdi sadece ekranın düz bir kopyası büyür (tek katman).
  const takeover = $('takeover');
  function enter(e) {
    if (entering) return;
    try { sessionStorage.setItem('garage-from-intro', '1'); } catch (err) { /* önemli değil */ }
    if (reduce || !takeover || !takeover.animate) { window.location.href = TARGET; return; }
    entering = true;
    clearInterval(frameTimer);
    G.sfx('dive');
    // Katman en baştan son (tam ekran) boyutunda kurulur ve küçültülmüş hâlden açılır: tarayıcı onu son boyutta
    // çizer, büyürken bulanıklaşmaz (küçük çizilip büyütülseydi sonda bulanık görünürdü).
    const r = hit.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight;
    const hasPoint = e && e.clientX && e.target === hit;
    const k = Math.min(Math.max(vw / r.width, vh / r.height) * 1.06, 3);   // dik telefonda 3 kattan fazla değil: sonda zaten kararıyor
    const fw = r.width * k, fh = r.height * k;
    takeover.style.cssText = 'left:' + ((vw - fw) / 2).toFixed(1) + 'px;top:' + ((vh - fh) / 2).toFixed(1) + 'px;width:' + fw.toFixed(1) + 'px;height:' + fh.toFixed(1) + 'px;' +
      'border-radius:' + (10 * k).toFixed(1) + 'px;background-image:' + cssUrl(curShot) + ';' +
      '--cx:' + (hasPoint ? ((e.clientX - r.left) / r.width * 100).toFixed(1) : 50) + '%;--cy:' + (hasPoint ? ((e.clientY - r.top) / r.height * 100).toFixed(1) : 50) + '%';
    const dx = r.left + r.width / 2 - vw / 2, dy = r.top + r.height / 2 - vh / 2;
    takeover.classList.add('on');
    body.classList.add('entering');
    off();
    const anim = takeover.animate([{ transform: 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(' + (1 / k).toFixed(4) + ')' }, { transform: 'none' }],
      { duration: 720, easing: 'cubic-bezier(.65, 0, .25, 1)', fill: 'forwards' });
    anim.onfinish = () => {
      takeover.classList.add('dark');
      setTimeout(() => { window.location.href = TARGET; }, 230);
    };
  }
  hit.addEventListener('click', enter);
  btn.addEventListener('click', enter);

  // ---- Geri tuşuyla dönülürse sahneyi sıfırla
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    entering = false;
    body.classList.remove('entering', 'diving', 'focusing');
    Object.keys(labels).forEach((k) => labels[k].classList.remove('on'));
    blackout.classList.remove('on');
    if (takeover) { takeover.getAnimations().forEach((a) => a.cancel()); takeover.className = 'takeover'; takeover.style.cssText = ''; }
    zoom.style.transition = 'none'; zoom.style.transform = '';
    scene.style.transition = '';
    requestAnimationFrame(() => { zoom.style.transition = ''; startCam(); if (!reduce) frameTimer = setInterval(nextFrame, 2600); });
  });
})();
