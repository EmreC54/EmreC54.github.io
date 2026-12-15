// Garage by Emre Çuhadar — Lit Garaj: giriş sahnesi (intro.js)
// WebGL2 ile çizilen bir garaj odası. Duvardaki monitörde sitenin kendisi görünür: garaj sayfasının ekran
// görüntüleri (scripts/ekran.mjs her yayında yeniden çeker, TR ve EN). Monitöre tıklayınca kamera ekrana
// dalar ve garaj sayfasına geçilir. Odadaki nesneler sitenin bölümlerine götürür; ampuller garajın zamanını,
// floresan ışıkları değiştirir. Oda ışığı sitenin zaman dilimini (Kocaeli saati) izler.
// Monitör gerçek HTML'dir (img): 3B ekranın dört köşesine izdüşümle (matrix3d) oturur, yazılar keskin kalır.
// Performans: sahne yalnızca bir şey değişince çizilir (boşta 0 kare); gölgeler ve ortam kapanması (AO)
// açılışta bir kez hesaplanır; kareler uzarsa çözünürlük kendiliğinden düşer. Monitördeki slayt geçişi
// yalnızca opaklıktır (ekran kartı birleştirir, sahne yeniden çizilmez).
// WebGL2 yoksa düz bir monitör görünümü çıkar: tıklayınca yine siteye girilir.
(function () {
  'use strict';
  const G = window.GARAGE;
  const $ = (id) => document.getElementById(id);
  const body = document.body;
  const RM = G.reduce;
  const TARGET = 'garaj.html';
  const now = () => performance.now();
  const T0 = now();
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const cvs = $('gl'), scrEl = $('scr'), hit = $('enter'), btn = $('enterBtn'), blackout = $('blackout');
  const tip = $('hsTip'), bar = $('odaBar');
  // Son çalışmalar (yayında scripts/canli.mjs üretir): sunucu dolabının üst ünitesi son 28 günün commit ısı haritası
  // olur, dolabın ipucunda son commit görünür. Açılışı bekletmez: sahne kurulana kadar gelmezse dolap eskisi gibi kalır.
  const ACTP = fetch('api/activity.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  let ACT = null;

  // ======================================================================= MATEMATİK
  const v3 = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    len: (a) => Math.hypot(a[0], a[1], a[2]),
    norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
    lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
  };
  function persp(fy, asp, n, f) { const t = 1 / Math.tan(fy / 2), nf = 1 / (n - f); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * nf, -1, 0, 0, 2 * f * n * nf, 0]); }
  function lookAt(e, c, up) {
    const z = v3.norm(v3.sub(e, c)), x = v3.norm(v3.cross(up, z)), y = v3.cross(z, x);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -v3.dot(x, e), -v3.dot(y, e), -v3.dot(z, e), 1]);
  }
  function mul4(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
  function xf4(m, x, y, z) { return [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14], m[3] * x + m[7] * y + m[11] * z + m[15]]; }
  const lin = (v) => Math.pow(v / 255, 2.2);
  function hex2lin(h) { const n = parseInt(h.slice(1), 16); return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)]; }
  function kelvin(k) {
    const t = k / 100; let r, g, b;
    if (t <= 66) { r = 255; g = 99.4708 * Math.log(t) - 161.1196; b = t <= 19 ? 0 : 138.5177 * Math.log(t - 10) - 305.0448; }
    else { r = 329.6987 * Math.pow(t - 60, -0.1332); g = 288.1222 * Math.pow(t - 60, -0.0755); b = 255; }
    const c = [r, g, b].map((x) => lin(clamp(x, 0, 255))); const m = Math.max(...c); return c.map((x) => x / m);
  }

  // ======================================================================= GEOMETRİ
  // Köşe biçimi: konum3 normal3 uv2 ao1 renk3 pürüz metal desen nesne (16 sayı). Bütün oda tek çizim çağrısı.
  const STR = 16;
  class Mesh { constructor() { this.v = []; this.i = []; this.n = 0; } }
  const S = new Mesh();         // sabit, ışık alan, gölgeli
  const OCC = [];               // ortam kapanması için kutular (AABB)
  const EM = {};                // kendinden ışıklı parçalar
  const em = (k) => EM[k] || (EM[k] = new Mesh());
  let OBJ = 0;                  // çizilen nesnenin kimliği: üzerine gelince o nesne parlar
  function vtx(m, p, n, uv, mt) { m.v.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], 1, mt.c[0], mt.c[1], mt.c[2], mt.r == null ? 0.6 : mt.r, mt.m || 0, mt.p || 0, OBJ); return m.n++; }
  function grid(m, o, du, dv, nr, nu, nv, mt) {
    const b = m.n;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const s = i / nu, t = j / nv; vtx(m, [o[0] + du[0] * s + dv[0] * t, o[1] + du[1] * s + dv[1] * t, o[2] + du[2] * s + dv[2] * t], nr, [s, t], mt); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = b + j * (nu + 1) + i, c = a + nu + 1; m.i.push(a, a + 1, c + 1, a, c + 1, c); }
  }
  const seg = (l, c) => Math.max(1, Math.min(48, Math.ceil(l / c - 1e-6)));
  function box(m, x0, y0, z0, x1, y1, z1, mt, o = {}) {
    const c = o.cell == null ? 0.4 : o.cell, k = o.skip || '', sx = x1 - x0, sy = y1 - y0, sz = z1 - z0;
    if (!k.includes('+x')) grid(m, [x1, y0, z1], [0, 0, -sz], [0, sy, 0], [1, 0, 0], seg(sz, c), seg(sy, c), mt);
    if (!k.includes('-x')) grid(m, [x0, y0, z0], [0, 0, sz], [0, sy, 0], [-1, 0, 0], seg(sz, c), seg(sy, c), mt);
    if (!k.includes('+y')) grid(m, [x0, y1, z1], [sx, 0, 0], [0, 0, -sz], [0, 1, 0], seg(sx, c), seg(sz, c), mt);
    if (!k.includes('-y')) grid(m, [x0, y0, z0], [sx, 0, 0], [0, 0, sz], [0, -1, 0], seg(sx, c), seg(sz, c), mt);
    if (!k.includes('+z')) grid(m, [x0, y0, z1], [sx, 0, 0], [0, sy, 0], [0, 0, 1], seg(sx, c), seg(sy, c), mt);
    if (!k.includes('-z')) grid(m, [x1, y0, z0], [-sx, 0, 0], [0, sy, 0], [0, 0, -1], seg(sx, c), seg(sy, c), mt);
    if (!o.noOcc && m === S) OCC.push(x0, y0, z0, x1, y1, z1);
  }
  function basis(ax) { const a = v3.norm(ax), t = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], u = v3.norm(v3.cross(t, a)); return [a, u, v3.cross(a, u)]; }
  function tube(m, a, b, r0, r1, sg, mt, o = {}) {
    const ax = v3.sub(b, a), h = v3.len(ax), [d, u, v] = basis(ax), slope = (r0 - r1) / h, base = m.n;
    for (let j = 0; j <= 1; j++) {
      const c = j ? b : a, r = j ? r1 : r0;
      for (let i = 0; i <= sg; i++) {
        const t = i / sg * Math.PI * 2, rd = v3.add(v3.mul(u, Math.cos(t)), v3.mul(v, Math.sin(t)));
        let nr = v3.norm(v3.add(rd, v3.mul(d, slope))); if (o.inner) nr = v3.mul(nr, -1);
        vtx(m, v3.add(c, v3.mul(rd, r)), nr, [i / sg, j], mt);
      }
    }
    for (let i = 0; i < sg; i++) { const p = base + i, q = base + sg + 1 + i; m.i.push(p, p + 1, q + 1, p, q + 1, q); }
    if (o.caps) for (const [c, r, s] of [[a, r0, -1], [b, r1, 1]]) {
      if (r <= 0) continue;
      const cb = m.n; vtx(m, c, v3.mul(d, s), [0.5, 0.5], mt);
      for (let i = 0; i <= sg; i++) { const t = i / sg * Math.PI * 2; vtx(m, v3.add(c, v3.add(v3.mul(u, Math.cos(t) * r), v3.mul(v, Math.sin(t) * r))), v3.mul(d, s), [0, 0], mt); }
      for (let i = 0; i < sg; i++) m.i.push(cb, cb + 1 + i, cb + 2 + i);
    }
    if (o.occ && m === S) { const R = Math.max(r0, r1); OCC.push(Math.min(a[0], b[0]) - R, Math.min(a[1], b[1]) - R, Math.min(a[2], b[2]) - R, Math.max(a[0], b[0]) + R, Math.max(a[1], b[1]) + R, Math.max(a[2], b[2]) + R); }
  }
  function sphere(m, c, r, sg, rg, mt) {
    const base = m.n;
    for (let j = 0; j <= rg; j++) { const ph = j / rg * Math.PI; for (let i = 0; i <= sg; i++) { const th = i / sg * Math.PI * 2, n = [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)]; vtx(m, v3.add(c, v3.mul(n, r)), n, [i / sg, j / rg], mt); } }
    for (let j = 0; j < rg; j++) for (let i = 0; i < sg; i++) { const a = base + j * (sg + 1) + i, b = a + sg + 1; m.i.push(a, a + 1, b + 1, a, b + 1, b); }
  }

  // Malzemeler: doğrusal renk, pürüzlülük, metallik, desen (1 beton, 2 blok duvar, 3 ahşap, 4 delikli pano,
  // 5 kepenk, 6 klavye, 7 fırçalanmış metal, 8 karton, 9 mavi çizim)
  const M = {
    floor: { c: [0.30, 0.29, 0.27], r: 0.45, p: 1 }, wall: { c: [0.50, 0.49, 0.46], r: 0.85, p: 2 }, ceil: { c: [0.08, 0.08, 0.085], r: 0.9 },
    beam: { c: [0.14, 0.14, 0.15], r: 0.55, m: 0.6 }, bezel: { c: [0.012, 0.012, 0.014], r: 0.32 }, wood: { c: [0.40, 0.25, 0.13], r: 0.55, p: 3 },
    steel: { c: [0.13, 0.14, 0.15], r: 0.45, m: 0.75 }, steelD: { c: [0.07, 0.075, 0.08], r: 0.5, m: 0.6 }, brushed: { c: [0.55, 0.56, 0.58], r: 0.3, m: 0.95, p: 7 },
    red: { c: [0.50, 0.045, 0.035], r: 0.3 }, peg: { c: [0.52, 0.38, 0.24], r: 0.8, p: 4 }, card: { c: [0.46, 0.32, 0.17], r: 0.9, p: 8 },
    binB: { c: [0.06, 0.14, 0.30], r: 0.5 }, binG: { c: [0.18, 0.19, 0.2], r: 0.55 }, door: { c: [0.40, 0.42, 0.43], r: 0.45, m: 0.55, p: 5 },
    rubber: { c: [0.025, 0.025, 0.025], r: 0.8 }, black: { c: [0.015, 0.015, 0.016], r: 0.45 }, shade: { c: [0.05, 0.07, 0.06], r: 0.35, m: 0.4 },
    shadeIn: { c: [0.80, 0.78, 0.72], r: 0.6 }, white: { c: [0.78, 0.78, 0.76], r: 0.3 }, book: { c: [0.05, 0.14, 0.10], r: 0.6 },
    alu: { c: [0.62, 0.64, 0.66], r: 0.3, m: 0.9 }, key: { c: [0.05, 0.05, 0.055], r: 0.5, p: 6 }, tool: { c: [0.58, 0.59, 0.61], r: 0.32, m: 0.9 },
    hR: { c: [0.6, 0.07, 0.04], r: 0.4 }, hY: { c: [0.7, 0.48, 0.04], r: 0.4 }, hB: { c: [0.07, 0.18, 0.55], r: 0.4 }, hW: { c: [0.42, 0.27, 0.12], r: 0.5 },
    paintG: { c: [0.12, 0.2, 0.14], r: 0.5 }, paintW: { c: [0.62, 0.6, 0.55], r: 0.55 },
    rack: { c: [0.035, 0.037, 0.04], r: 0.5, m: 0.3 }, unit: { c: [0.11, 0.115, 0.125], r: 0.42, m: 0.55 }, unitL: { c: [0.2, 0.205, 0.215], r: 0.38, m: 0.6 },
    vise: { c: [0.06, 0.12, 0.2], r: 0.42, m: 0.35 }, jaw: { c: [0.42, 0.43, 0.45], r: 0.35, m: 0.85 },
    print: { c: [0.04, 0.12, 0.30], r: 0.85, p: 9 }, pin: { c: [0.55, 0.05, 0.04], r: 0.3 }
  };

  // ---- Oda (metre). Kamera x=0 ekseninde kalır ve yalnız z boyunca ilerler: kamerayla ekran arasında hiçbir
  // şey yoktur, bu yüzden HTML monitör her açıdan doğru görünür (masa lambası ve tezgâhtakiler bilerek alçak/yanda).
  const RX0 = -4.2, RX1 = 4.2, RZ0 = -3.0, RZ1 = 3.4, RH = 3.1;
  const SCR = { c: [0, 1.78, RZ0 + 0.0705], w: 2.56, h: 1.44 };   // 16:9, ekran görüntüleriyle aynı oran
  const SW = 1440, SH = 810;                                       // HTML monitörün CSS boyutu (ekran.mjs ile aynı)
  const ZONES = []; for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) ZONES.push([(c - 1) * 0.853, SCR.c[1] + (r ? -0.36 : 0.36), SCR.c[2] + 0.03]);

  // ---- Tıklanabilir nesneler: kimlik, kutular (ışın seçimi için), eylem
  const HS = {
    ekran: { o: 1, t: ['MONİTÖR', 'MONITOR'], s: ['tıkla: siteye gir', 'click: enter the site'] },
    sema: { o: 2, href: 'sema.html', t: ['ŞEMA', 'BLUEPRINT'], s: ['bir isteğin yolculuğu', 'a request’s journey'] },
    canta: { o: 3, href: 'takim-cantasi.html', t: ['TAKIM ÇANTASI', 'TOOLBOX'], s: ['C# · .NET · Redis · MSSQL', 'C# · .NET · Redis · MSSQL'] },
    kontrol: { o: 4, href: 'kontrol-odasi.html', t: ['KONTROL ODASI', 'CONTROL ROOM'], s: ['canlı metrikler ve loglar', 'live metrics and logs'] },
    veri: { o: 5, href: 'veri-odasi.html', t: ['VERİ ODASI', 'DATA ROOM'], s: ['SQL · MongoDB konsolu', 'SQL · MongoDB console'] },
    api: { o: 6, href: 'api.html', t: ['API', 'API'], s: ['istek gir, JSON çıksın', 'request in, JSON out'] },
    defter: { o: 7, href: 'seyir-defteri.html', t: ['SEYİR DEFTERİ', 'LOGBOOK'], s: ['notlar ve yazılar', 'notes and posts'] },
    klavye: { o: 8, t: ['TERMİNAL', 'TERMINAL'], s: ['curl · redis-cli · sqlcmd', 'curl · redis-cli · sqlcmd'] },
    asansor: { o: 9, href: 'garaj.html#kat-1', t: ['ASANSÖR', 'LIFT'], s: ['atölye katına in (−1)', 'down to the workshop (−1)'] },
    ampul: { o: 10, t: ['ZAMAN', 'TIME'], s: ['tıkla: sonraki dilim', 'click: next time of day'] },
    isik: { o: 11, t: ['IŞIK', 'LIGHTS'], s: ['tıkla: aç / kapat', 'click: on / off'] },
    masa: { o: 12, t: ['MASA LAMBASI', 'DESK LAMP'], s: ['aç / kapat', 'on / off'] },
    neon: { o: 13, t: ['NEON', 'NEON'], s: ['aç / kapat', 'on / off'] },
    kepenk: { o: 14, t: ['KEPENK', 'ROLLER DOOR'], s: ['sokak ışığı: aç / kapat', 'street light: on / off'] }
  };
  const HOT = [];               // { id, b: [x0,y0,z0,x1,y1,z1] }
  const hot = (id, b) => HOT.push({ id, b });
  const as = (id, fn) => { const p = OBJ; OBJ = HS[id].o; fn(); OBJ = p; };

  function buildScene() {
    // ---- kabuk
    grid(S, [RX0, 0, RZ1], [RX1 - RX0, 0, 0], [0, 0, RZ0 - RZ1], [0, 1, 0], 34, 26, M.floor); OCC.push(RX0, -0.3, RZ0, RX1, 0, RZ1);
    grid(S, [RX0, 0, RZ0], [RX1 - RX0, 0, 0], [0, RH, 0], [0, 0, 1], 34, 13, M.wall); OCC.push(RX0, 0, RZ0 - 0.3, RX1, RH, RZ0);
    grid(S, [RX0, 0, RZ1], [0, 0, RZ0 - RZ1], [0, RH, 0], [1, 0, 0], 26, 13, M.wall); OCC.push(RX0 - 0.3, 0, RZ0, RX0, RH, RZ1);
    grid(S, [RX0, RH, RZ0], [RX1 - RX0, 0, 0], [0, 0, RZ1 - RZ0], [0, -1, 0], 17, 13, M.ceil); OCC.push(RX0, RH, RZ0, RX1, RH + 0.3, RZ1);
    // sağ duvar ve kepenk boşluğu (z −1,5..1,5, y 0..2,5)
    grid(S, [RX1, 0, -1.5], [0, 0, RZ0 + 1.5], [0, RH, 0], [-1, 0, 0], 6, 13, M.wall); OCC.push(RX1, 0, RZ0, RX1 + 0.3, RH, -1.5);
    grid(S, [RX1, 0, RZ1], [0, 0, 1.5 - RZ1], [0, RH, 0], [-1, 0, 0], 8, 13, M.wall); OCC.push(RX1, 0, 1.5, RX1 + 0.3, RH, RZ1);
    grid(S, [RX1, 2.5, 1.5], [0, 0, -3], [0, RH - 2.5, 0], [-1, 0, 0], 12, 3, M.wall); OCC.push(RX1, 2.5, -1.5, RX1 + 0.3, RH, 1.5);
    grid(S, [RX1, 0, -1.5], [0.14, 0, 0], [0, 2.5, 0], [0, 0, 1], 1, 8, M.wall);
    grid(S, [RX1, 0, 1.5], [0.14, 0, 0], [0, 2.5, 0], [0, 0, -1], 1, 8, M.wall);
    grid(S, [RX1, 2.5, -1.5], [0.14, 0, 0], [0, 0, 3], [0, -1, 0], 1, 10, M.wall);
    as('kepenk', () => {
      grid(S, [RX1 + 0.13, 0.03, 1.5], [0, 0, -3], [0, 2.47, 0], [-1, 0, 0], 16, 20, M.door); OCC.push(RX1 + 0.13, 0, -1.5, RX1 + 0.4, 2.5, 1.5);
      box(S, RX1 + 0.02, 2.3, -1.45, RX1 + 0.13, 2.5, 1.45, M.steelD, { cell: 0.5 });
    });
    hot('kepenk', [RX1 - 0.05, 0, -1.5, RX1 + 0.2, 2.5, 1.5]);
    grid(em('door'), [RX1 + 0.125, 0.002, 1.5], [0, 0, -3], [0, 0.028, 0], [-1, 0, 0], 1, 1, M.white);
    // kirişler + kepenk motoru rayı
    for (const z of [-2.35, -0.75, 0.85, 2.45]) box(S, RX0, RH - 0.24, z - 0.06, RX1, RH, z + 0.06, M.beam, { cell: 1, skip: '+y' });
    box(S, 1.2, 2.93, -0.04, RX1, 2.98, 0.04, M.steelD, { cell: 1, skip: '+y' });
    box(S, 0.55, 2.82, -0.22, 1.2, 3.05, 0.22, M.binG, { cell: 0.5 });
    tube(S, [0.87, 2.98, 0], [0.87, RH - 0.24, 0], 0.02, 0.02, 8, M.steelD);
    // kepenk yanında elektrik borusu + şalter kutusu
    tube(S, [RX1 - 0.04, RH, -2.05], [RX1 - 0.04, 1.36, -2.05], 0.016, 0.016, 8, M.steel);
    box(S, RX1 - 0.07, 1.18, -2.12, RX1, 1.36, -1.98, M.steel, { cell: 0.5 });

    // ---- arka duvar: monitör + tezgâh
    as('ekran', () => box(S, -1.31, 1.03, RZ0 + 0.005, 1.31, 2.53, RZ0 + 0.07, M.bezel, { cell: 0.45, skip: '-z' }));
    grid(em('scr'), [-1.25, 2.47, SCR.c[2] - 0.002], [2.5, 0, 0], [0, -1.38, 0], [0, 0, 1], 1, 1, M.white);   // HTML ekranın altında ışıyan yüzey
    box(S, -1.75, 0.88, -2.98, 1.75, 0.93, -2.2, M.wood, { cell: 0.25 });
    for (const x of [-1.69, 1.63]) for (const z of [-2.94, -2.29]) box(S, x, 0, z, x + 0.055, 0.88, z + 0.055, M.steel, { cell: 0.5, skip: '-y' });
    box(S, -1.7, 0.79, -2.27, 1.7, 0.88, -2.24, M.steel, { cell: 0.5 });
    box(S, -1.7, 0.18, -2.93, 1.7, 0.21, -2.27, M.wood, { cell: 0.35 });
    box(S, 0.85, 0.22, -2.93, 1.62, 0.79, -2.3, M.steelD, { cell: 0.3 });
    for (const y of [0.33, 0.52, 0.71]) { box(S, 1.0, y, -2.3, 1.47, y + 0.018, -2.28, M.alu, { cell: 1, noOcc: true }); box(S, 0.86, y - 0.085, -2.3, 1.61, y - 0.08, -2.295, M.black, { cell: 1, noOcc: true }); }
    // tezgâhın üstü: klavye, fare, kupa, seyir defteri, alüminyum tepsi
    as('klavye', () => box(S, -0.26, 0.93, -2.64, 0.24, 0.952, -2.49, M.key, { cell: 0.1 }));
    hot('klavye', [-0.3, 0.92, -2.68, 0.28, 1.0, -2.45]);
    box(S, 0.36, 0.93, -2.6, 0.44, 0.945, -2.52, M.black, { cell: 1 });
    tube(S, [0.62, 0.93, -2.56], [0.62, 1.03, -2.56], 0.045, 0.047, 20, M.white, { caps: true, occ: true });
    as('defter', () => {
      box(S, -0.98, 0.93, -2.66, -0.7, 0.956, -2.4, M.book, { cell: 0.2 });
      box(S, -0.745, 0.929, -2.661, -0.73, 0.957, -2.399, M.black, { cell: 1, noOcc: true });
    });
    hot('defter', [-1.0, 0.92, -2.68, -0.68, 1.0, -2.38]);
    box(S, 0.82, 0.93, -2.78, 1.2, 0.948, -2.5, M.alu, { cell: 0.2 });
    // mengene (tezgâhın sağ ucu, ön kenar): API
    as('api', () => {
      box(S, 1.4, 0.93, -2.5, 1.6, 0.962, -2.3, M.vise, { cell: 0.2 });
      box(S, 1.42, 0.962, -2.5, 1.58, 1.055, -2.405, M.vise, { cell: 0.2 });
      box(S, 1.47, 0.97, -2.405, 1.53, 1.01, -2.33, M.steel, { cell: 1 });
      box(S, 1.42, 0.962, -2.33, 1.58, 1.045, -2.27, M.vise, { cell: 0.2 });
      box(S, 1.425, 0.995, -2.4065, 1.575, 1.05, -2.401, M.jaw, { cell: 1, noOcc: true });
      box(S, 1.425, 0.995, -2.334, 1.575, 1.04, -2.3285, M.jaw, { cell: 1, noOcc: true });
      tube(S, [1.5, 1.0, -2.27], [1.5, 1.0, -2.15], 0.011, 0.011, 12, M.jaw);
      tube(S, [1.41, 1.0, -2.16], [1.59, 1.0, -2.16], 0.007, 0.007, 10, M.jaw, { caps: true });
      sphere(S, [1.405, 1.0, -2.16], 0.014, 10, 6, M.jaw); sphere(S, [1.595, 1.0, -2.16], 0.014, 10, 6, M.jaw);
    });
    hot('api', [1.38, 0.92, -2.52, 1.62, 1.08, -2.12]);
    // masa lambası (sol uç, ekranın görüş konisinin dışında)
    as('masa', () => {
      tube(S, [-1.6, 0.93, -2.62], [-1.6, 0.95, -2.62], 0.085, 0.085, 24, M.steelD, { caps: true, occ: true });
      tube(S, [-1.6, 0.95, -2.62], [-1.66, 1.34, -2.74], 0.011, 0.011, 10, M.steelD);
      tube(S, [-1.66, 1.34, -2.74], [-1.46, 1.42, -2.62], 0.011, 0.011, 10, M.steelD);
      sphere(S, [-1.66, 1.34, -2.74], 0.022, 12, 8, M.steelD);
    });
    const dA = [-1.46, 1.42, -2.62], dDir = v3.norm([0.42, -0.86, 0.2]);
    as('masa', () => {
      tube(S, v3.add(dA, v3.mul(dDir, -0.02)), v3.add(dA, v3.mul(dDir, 0.13)), 0.035, 0.105, 24, M.shade, { occ: false });
      tube(S, v3.add(dA, v3.mul(dDir, -0.018)), v3.add(dA, v3.mul(dDir, 0.128)), 0.032, 0.102, 24, M.shadeIn, { inner: true });
    });
    sphere(em('bdesk'), v3.add(dA, v3.mul(dDir, 0.07)), 0.028, 12, 8, M.white);
    hot('masa', [-1.72, 0.93, -2.8, -1.32, 1.5, -2.45]);

    // ---- delikli pano + aletler + neon (arka duvar, sol)
    box(S, -3.78, 1.0, RZ0, -1.88, 2.3, RZ0 + 0.02, M.peg, { cell: 0.25, skip: '-z' });
    tube(S, [-3.5, 1.22, RZ0 + 0.05], [-3.5, 1.6, RZ0 + 0.05], 0.014, 0.016, 10, M.hW, { caps: true });
    box(S, -3.58, 1.6, RZ0 + 0.03, -3.42, 1.655, RZ0 + 0.07, M.steelD, { cell: 1, noOcc: true });
    [0.17, 0.21, 0.25, 0.3].forEach((l, k) => { const x = -3.24 + k * 0.085; box(S, x - 0.011, 1.86 - l, RZ0 + 0.028, x + 0.011, 1.86, RZ0 + 0.036, M.tool, { cell: 1, noOcc: true }); box(S, x - 0.024, 1.86 - 0.035, RZ0 + 0.028, x + 0.024, 1.86, RZ0 + 0.038, M.tool, { cell: 1, noOcc: true }); box(S, x - 0.02, 1.86 - l, RZ0 + 0.028, x + 0.02, 1.86 - l + 0.03, RZ0 + 0.036, M.tool, { cell: 1, noOcc: true }); });
    [M.hR, M.hY, M.hB, M.hR].forEach((hm, k) => { const x = -2.82 + k * 0.075; tube(S, [x, 1.38, RZ0 + 0.045], [x, 1.5, RZ0 + 0.045], 0.004, 0.004, 6, M.tool); tube(S, [x, 1.5, RZ0 + 0.045], [x, 1.61, RZ0 + 0.045], 0.015, 0.015, 10, hm, { caps: true }); });
    box(S, -2.38, 1.18, RZ0 + 0.03, -1.98, 1.36, RZ0 + 0.034, M.tool, { cell: 1, noOcc: true });
    box(S, -2.0, 1.22, RZ0 + 0.025, -1.92, 1.36, RZ0 + 0.05, M.hW, { cell: 1, noOcc: true });
    tube(S, [-3.0, 2.04, RZ0 + 0.06], [-2.2, 2.04, RZ0 + 0.06], 0.012, 0.012, 8, M.steelD);
    grid(em('neon'), [-3.45, 2.84, RZ0 + 0.045], [1.32, 0, 0], [0, -0.38, 0], [0, 0, 1], 1, 1, M.white);
    hot('neon', [-3.5, 2.42, RZ0, -2.08, 2.88, RZ0 + 0.12]);

    // ---- mavi çizim (ekranın sağında, takım dolabının üstünde duvara iğneli): ŞEMA
    as('sema', () => {
      grid(S, [1.6, 2.1, RZ0 + 0.006], [0.98, 0, 0], [0, -0.68, 0], [0, 0, 1], 6, 4, M.print);
      for (const [x, y] of [[1.64, 2.06], [2.54, 2.06], [1.64, 1.46], [2.54, 1.46]]) sphere(S, [x, y, RZ0 + 0.014], 0.011, 10, 6, M.pin);
    });
    hot('sema', [1.56, 1.38, RZ0, 2.62, 2.14, RZ0 + 0.08]);

    // ---- kırmızı takım dolabı (tezgâhın sağı): TAKIM ÇANTASI
    const cx0 = 1.84, cx1 = 2.5;
    as('canta', () => {
      box(S, cx0, 0.09, -2.96, cx1, 1.06, -2.42, M.red, { cell: 0.25, skip: '-y' });
      box(S, cx0 - 0.02, 1.06, -2.98, cx1 + 0.02, 1.09, -2.4, M.red, { cell: 0.3 });
      for (const y of [0.18, 0.32, 0.46, 0.6, 0.74, 0.88]) {
        box(S, cx0 + 0.02, y - 0.012, -2.42, cx1 - 0.02, y - 0.006, -2.416, M.black, { cell: 1, noOcc: true });
        box(S, cx0 + 0.14, y + 0.04, -2.42, cx1 - 0.14, y + 0.055, -2.4, M.steel, { cell: 1, noOcc: true });
      }
      for (const x of [cx0 + 0.05, cx1 - 0.05]) for (const z of [-2.9, -2.48]) tube(S, [x, 0.045, z - 0.03], [x, 0.045, z + 0.03], 0.042, 0.042, 14, M.rubber, { caps: true });
      box(S, cx0 + 0.08, 1.09, -2.85, cx1 - 0.16, 1.22, -2.6, M.black, { cell: 0.3 });
    });
    hot('canta', [cx0 - 0.03, 0, -2.99, cx1 + 0.03, 1.24, -2.38]);

    // ---- sunucu dolabı (sağ arka köşe): üstü KONTROL ODASI, altı VERİ ODASI
    const rx0 = 2.62, rx1 = 3.14, rz0 = -2.96, rz1 = -2.36;
    const units = [[1.64, 1.84, 'kontrol', 2], [1.52, 1.6, 'kontrol', 1], [1.3, 1.48, 'kontrol', 2], [1.08, 1.26, 'kontrol', 2],
                   [0.76, 1.02, 'veri', 3], [0.5, 0.72, 'veri', 2], [0.1, 0.42, 'veri', 0]];
    as('kontrol', () => box(S, rx0, 0.98, rz0, rx1, 1.98, rz1, M.rack, { cell: 0.35 }));
    as('veri', () => box(S, rx0, 0.02, rz0, rx1, 0.98, rz1, M.rack, { cell: 0.35 }));
    for (const x of [rx0 + 0.02, rx1 - 0.05]) box(S, x, 0.04, rz1, x + 0.03, 1.94, rz1 + 0.012, M.steel, { cell: 1, noOcc: true });
    let led = 0;
    const days = ACT ? ACT.daily : null, dmax = days ? Math.max(1, ...days.map((d) => d.count)) : 1;
    for (const [y0, y1, id, n] of units) as(id, () => {
      box(S, rx0 + 0.055, y0, rz1, rx1 - 0.055, y1, rz1 + 0.018, n ? M.unit : M.unitL, { cell: 0.3, noOcc: true });
      if (n === 0) return;
      if (days && y1 === 1.84) {   // üst ünite: 14×2 LED, soldan sağa ve yukarıdan aşağı eskiden bugüne; parlaklık = o günün commit sayısı
        box(S, rx0 + 0.2, y0 + 0.045, rz1 + 0.018, rx1 - 0.08, y0 + 0.057, rz1 + 0.021, M.black, { cell: 1, noOcc: true });
        days.forEach((d, i) => {
          const lv = !d.count ? 0 : d.count >= dmax * 0.66 ? 3 : d.count >= dmax * 0.33 ? 2 : 1;
          const x = rx0 + 0.09 + (i % 14) * 0.022, y = y1 - 0.03 - Math.floor(i / 14) * 0.024;
          grid(em('hm' + lv), [x, y, rz1 + 0.0195], [0.013, 0, 0], [0, -0.011, 0], [0, 0, 1], 1, 1, M.white);
        });
        return;
      }
      // ön yüz: havalandırma çizgileri ve LED'ler
      box(S, rx0 + 0.2, (y0 + y1) / 2 - 0.006, rz1 + 0.018, rx1 - 0.08, (y0 + y1) / 2 + 0.006, rz1 + 0.021, M.black, { cell: 1, noOcc: true });
      for (let k = 0; k < n + 1; k++) {
        const col = ['ledG', 'ledG', 'ledB', 'ledA'][(led++ * 7 + k) % 4], x = rx0 + 0.085 + k * 0.03, y = y1 - 0.035;
        grid(em(col), [x, y + 0.008, rz1 + 0.0195], [0.012, 0, 0], [0, -0.008, 0], [0, 0, 1], 1, 1, M.white);
      }
    });
    hot('kontrol', [rx0 - 0.02, 0.98, rz0, rx1 + 0.02, 2.0, rz1 + 0.06]);
    hot('veri', [rx0 - 0.02, 0, rz0, rx1 + 0.02, 0.98, rz1 + 0.06]);
    // yangın tüpü
    tube(S, [RX1 - 0.12, 0.55, -2.62], [RX1 - 0.12, 1.05, -2.62], 0.075, 0.075, 18, M.red, { caps: true, occ: true });
    tube(S, [RX1 - 0.12, 1.05, -2.62], [RX1 - 0.12, 1.13, -2.62], 0.03, 0.02, 10, M.black, { caps: true });

    // ---- raflar (sol duvar, arka)
    const sx0 = RX0 + 0.03, sx1 = RX0 + 0.6, sz0 = -2.95, sz1 = -1.3;
    for (const x of [sx0, sx1 - 0.04]) for (const z of [sz0, sz1 - 0.04]) box(S, x, 0, z, x + 0.04, 2.2, z + 0.04, M.steelD, { cell: 0.6, skip: '-y' });
    const sh = [0.12, 0.64, 1.16, 1.68, 2.18];
    for (const y of sh) box(S, sx0, y, sz0, sx1, y + 0.025, sz1, M.steel, { cell: 0.4 });
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let s = 0; s < 4; s++) {
      let z = sz0 + 0.06; const y = sh[s] + 0.025;
      while (z < sz1 - 0.2) {
        const w = 0.26 + rnd() * 0.22, kind = rnd(); if (z + w > sz1 - 0.05) break;
        if (kind < 0.45) { const h = 0.2 + rnd() * 0.22; box(S, sx0 + 0.04 + rnd() * 0.04, y, z, sx1 - 0.05, y + h, z + w, M.card, { cell: 0.3 }); }
        else if (kind < 0.75) { const h = 0.18 + rnd() * 0.12; box(S, sx0 + 0.06, y, z, sx1 - 0.06, y + h, z + w, kind < 0.6 ? M.binB : M.binG, { cell: 0.3 }); }
        else { const r = 0.08 + rnd() * 0.03; for (let q = 0; q < 2; q++) tube(S, [sx0 + 0.2 + q * 0.2, y, z + r], [sx0 + 0.2 + q * 0.2, y + 0.19, z + r], r, r, 16, q ? M.paintG : M.paintW, { caps: true, occ: true }); }
        z += w + 0.03 + rnd() * 0.05;
      }
    }

    // ---- asansör (sol duvar, orta): atölye katına iner
    const ez0 = -0.4, ez1 = 1.0;
    as('asansor', () => {
      box(S, RX0, 0, ez0 - 0.1, RX0 + 0.07, 2.36, ez0, M.brushed, { cell: 0.5, skip: '-x' });
      box(S, RX0, 0, ez1, RX0 + 0.07, 2.36, ez1 + 0.1, M.brushed, { cell: 0.5, skip: '-x' });
      box(S, RX0, 2.25, ez0 - 0.1, RX0 + 0.07, 2.36, ez1 + 0.1, M.brushed, { cell: 0.5, skip: '-x' });
      box(S, RX0, 0, ez0, RX0 + 0.035, 2.25, 0.295, M.brushed, { cell: 0.35, skip: '-x' });
      box(S, RX0, 0, 0.305, RX0 + 0.035, 2.25, ez1, M.brushed, { cell: 0.35, skip: '-x' });
      box(S, RX0, 0, 0.295, RX0 + 0.02, 2.25, 0.305, M.black, { cell: 1, noOcc: true, skip: '-x' });
      box(S, RX0, 1.05, 1.18, RX0 + 0.025, 1.37, 1.31, M.brushed, { cell: 1 });
      box(S, RX0, 2.4, 0.02, RX0 + 0.03, 2.62, 0.58, M.black, { cell: 1 });
    });
    grid(em('btn'), [RX0 + 0.026, 1.28, 1.27], [0, 0, -0.05], [0, -0.05, 0], [1, 0, 0], 1, 1, M.white);
    grid(em('btn'), [RX0 + 0.026, 1.17, 1.27], [0, 0, -0.05], [0, -0.05, 0], [1, 0, 0], 1, 1, M.white);
    grid(em('ind'), [RX0 + 0.032, 2.6, 0.56], [0, 0, -0.52], [0, -0.18, 0], [1, 0, 0], 1, 1, M.white);
    hot('asansor', [RX0, 0, ez0 - 0.1, RX0 + 0.2, 2.65, 1.32]);

    // ---- sarkıt lambalar: garajın zamanı
    [-1.15, 0, 1.15].forEach((x, k) => {
      const z = -2.12;
      tube(S, [x, RH, z], [x, 2.97, z], 0.005, 0.005, 6, M.black);
      as('ampul', () => {
        tube(S, [x, 2.98, z], [x, 2.8, z], 0.035, 0.165, 28, M.shade);
        tube(S, [x, 2.978, z], [x, 2.802, z], 0.032, 0.161, 28, M.shadeIn, { inner: true });
        tube(S, [x, 3.0, z], [x, 2.965, z], 0.022, 0.022, 12, M.black, { caps: true });
      });
      sphere(em('b' + k), [x, 2.845, z], 0.042, 16, 10, M.white);
      hot('ampul', [x - 0.18, 2.78, z - 0.18, x + 0.18, RH, z + 0.18]);
    });
    // ---- tavan floresanı: ışıklar
    as('isik', () => box(S, -1.0, 3.0, -1.16, 1.0, RH, -0.84, M.paintW, { cell: 0.5, skip: '+y' }));
    tube(em('fluo'), [-0.92, 2.985, -1.06], [0.92, 2.985, -1.06], 0.016, 0.016, 10, M.white);
    tube(em('fluo'), [-0.92, 2.985, -0.94], [0.92, 2.985, -0.94], 0.016, 0.016, 10, M.white);
    hot('isik', [-1.0, 2.9, -1.2, 1.0, RH, -0.8]);
  }
  // Nesnenin ekrandaki merkezi için kutularının ortası (klavyeyle odaklanma, dalış)
  function hsCenter(id) {
    const bs = HOT.filter((h) => h.id === id); if (!bs.length) return null;
    const b = bs[Math.floor(bs.length / 2)].b;
    return [(b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2];
  }

  // ======================================================================= ORTAM KAPANMASI (açılışta, parça parça)
  async function bakeAO(F, n, onP) {
    const occ = new Float32Array(OCC), nb = occ.length / 6, K = 10, MAXD = 0.85, M2 = MAXD * MAXD;
    const dirs = []; for (let k = 0; k < K; k++) { const u1 = (k + 0.5) / K, u2 = (k * 0.618034) % 1, r = Math.sqrt(u1), th = 2 * Math.PI * u2; dirs.push([r * Math.cos(th), r * Math.sin(th), Math.sqrt(1 - u1)]); }
    const cand = new Int32Array(nb), CH = 2500;
    for (let s = 0; s < n; s += CH) {
      const e = Math.min(n, s + CH);
      for (let vi = s; vi < e; vi++) {
        const o = vi * STR, px = F[o], py = F[o + 1], pz = F[o + 2], nx = F[o + 3], ny = F[o + 4], nz = F[o + 5];
        let nc = 0;
        for (let b = 0; b < nb; b++) { const q = b * 6; const dx = Math.max(occ[q] - px, 0, px - occ[q + 3]), dy = Math.max(occ[q + 1] - py, 0, py - occ[q + 4]), dz = Math.max(occ[q + 2] - pz, 0, pz - occ[q + 5]); if (dx * dx + dy * dy + dz * dz < M2) cand[nc++] = q; }
        if (!nc) continue;
        const tx = Math.abs(ny) < 0.9 ? 0 : 1, ty = 1 - tx;
        let ux = ty * nz, uy = -tx * nz, uz = tx * ny - ty * nx; const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
        const wx = ny * uz - nz * uy, wy = nz * ux - nx * uz, wz = nx * uy - ny * ux;
        const rot = ((vi * 0.754877666) % 1) * Math.PI * 2, cr = Math.cos(rot), sr = Math.sin(rot);
        const ox = px + nx * 0.012, oy = py + ny * 0.012, oz = pz + nz * 0.012;
        let acc = 0;
        for (let k = 0; k < K; k++) {
          const d = dirs[k], a = d[0] * cr - d[1] * sr, b = d[0] * sr + d[1] * cr, c = d[2];
          const dx = ux * a + wx * b + nx * c || 1e-9, dy = uy * a + wy * b + ny * c || 1e-9, dz = uz * a + wz * b + nz * c || 1e-9;
          const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz; let best = MAXD;
          for (let ci = 0; ci < nc; ci++) {
            const q = cand[ci];
            let t1 = (occ[q] - ox) * ix, t2 = (occ[q + 3] - ox) * ix, tn = Math.min(t1, t2), tf = Math.max(t1, t2);
            t1 = (occ[q + 1] - oy) * iy; t2 = (occ[q + 4] - oy) * iy; tn = Math.max(tn, Math.min(t1, t2)); tf = Math.min(tf, Math.max(t1, t2));
            t1 = (occ[q + 2] - oz) * iz; t2 = (occ[q + 5] - oz) * iz; tn = Math.max(tn, Math.min(t1, t2)); tf = Math.min(tf, Math.max(t1, t2));
            if (tf >= tn && tn > 0 && tn < best) best = tn;
          }
          if (best < MAXD) acc += 1 - best / MAXD;
        }
        F[o + 8] = Math.max(0.16, 1 - acc / K * 1.4);
      }
      onP(e / n); await nextFrame();
    }
  }

  // ======================================================================= GÖLGELENDİRİCİLER
  const VS_SCENE = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aUV; layout(location=3) in float aAO; layout(location=4) in vec3 aC; layout(location=5) in vec3 aM; layout(location=6) in float aO;
uniform mat4 uVP;
out vec3 vP; out vec3 vN; out vec2 vUV; out float vAO; out vec3 vC; out vec3 vM; out float vO;
void main(){ vP=aP; vN=aN; vUV=aUV; vAO=aAO; vC=aC; vM=aM; vO=aO; gl_Position=uVP*vec4(aP,1.0); }`;

  const FS_SCENE = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArrayShadow;
in vec3 vP; in vec3 vN; in vec2 vUV; in float vAO; in vec3 vC; in vec3 vM; in float vO;
uniform vec3 uCam; uniform int uNL;
uniform vec4 uLP[12]; uniform vec4 uLC[12]; uniform vec4 uLD[12]; uniform vec4 uLX[12];
uniform mat4 uSM[4]; uniform sampler2DArrayShadow uSh;
uniform vec3 uZP[6]; uniform vec3 uZC[6]; uniform vec3 uZN;
uniform vec3 uAmbT; uniform vec3 uAmbB; uniform vec4 uScr; uniform float uScrZ; uniform float uRefl;
uniform float uHot; uniform float uHotK; uniform float uDisc;
out vec4 oC;
const float PI=3.14159265;
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p),u=f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+vec2(1,0)),u.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),u.x),u.y); }
float fbm(vec2 p){ float s=0.0,a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.07+vec2(13.1,7.7); a*=.5; } return s; }
float PX=.002;
float ln(float d,float w){ float h=w*.5; return (1.0-smoothstep(h,h+PX,abs(d)))*clamp(w/PX,.3,1.0); }
float rect(vec2 q,vec2 c,vec2 h,float w){ vec2 d=abs(q-c)-h; return ln(max(d.x,d.y),w); }
float seg(vec2 q,vec2 a,vec2 b,float w){ vec2 pa=q-a, ba=b-a; float t=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); return ln(length(pa-ba*t),w); }
const vec2 PD[8]=vec2[8](vec2(-.613,.617),vec2(.17,-.04),vec2(-.299,-.79),vec2(.645,.493),vec2(-.651,-.152),vec2(.42,-.53),vec2(.072,.86),vec2(.94,-.02));
float shadowF(int L, vec3 p, vec3 n){
  vec4 q=uSM[L]*vec4(p+n*.02,1.0); if(q.w<=0.0) return 1.0;
  vec3 c=q.xyz/q.w*.5+.5;
  if(c.x<0.0||c.x>1.0||c.y<0.0||c.y>1.0||c.z>1.0) return 1.0;
  float s=0.0; vec2 r=vec2(2.4/1024.0);
  for(int k=0;k<8;k++) s+=texture(uSh,vec4(c.xy+PD[k]*r,float(L),c.z-.0004));
  return s*.125;
}
float Dg(float NoH,float a){ float a2=a*a, f=(NoH*a2-NoH)*NoH+1.0; return a2/(PI*f*f+1e-7); }
float Vs(float NoV,float NoL,float a){ float a2=a*a; float gv=NoL*sqrt(NoV*NoV*(1.0-a2)+a2), gl=NoV*sqrt(NoL*NoL*(1.0-a2)+a2); return .5/(gv+gl+1e-5); }
void main(){
  vec3 alb=vC; float rough=vM.x, metal=vM.y; int pat=int(vM.z+.5);
  vec3 N=normalize(vN); vec3 p=vP;
  vec2 duv=fwidth(vUV); PX=max(max(duv.x*1.44,duv.y),1e-4);   // bir pikselin desen ölçüsündeki boyu
  if(pat==1){
    vec2 q=p.xz; float f=fbm(q*2.3), g=fbm(q*.45+5.3), s=vn(q*38.0);
    alb*=.8+.32*f+.07*(s-.5); float st=smoothstep(.58,.8,g); alb*=1.0-.3*st;
    rough=clamp(.2+.4*f+.25*st,.08,.95);
    vec2 fr=fract(q/1.6), e2=min(fr,1.0-fr)*1.6; float joint=1.0-smoothstep(.002,.007,min(e2.x,e2.y));
    alb*=1.0-.55*joint; rough=mix(rough,.95,joint);
  } else if(pat==2){
    vec2 q=abs(N.z)>.5?p.xy:p.zy; float row=floor(q.y/.2);
    vec2 c=vec2((q.x+mod(row,2.0)*.2)/.4,q.y/.2), fr=fract(c), id=floor(c), e2=min(fr,1.0-fr)*vec2(.4,.2);
    float mortar=1.0-smoothstep(.003,.008,min(e2.x,e2.y)), band=1.0-step(1.0,p.y);
    alb=mix(alb,alb*vec3(.36,.42,.5),band);
    alb*=(.92+.16*h21(id+vec2(row*.37,0.0)))*(.9+.2*fbm(q*7.0));
    alb*=1.0-.32*mortar; rough=mix(.88,.62,band);
    alb*=1.0-.45*(1.0-smoothstep(.003,.008,abs(p.y-1.0)));
    alb*=mix(.7,1.0,smoothstep(0.0,.3,p.y));
  } else if(pat==3){
    float gr=fbm(vec2(p.x*1.4,p.z*34.0)); alb*=.72+.38*gr+.08*sin(p.z*70.0+gr*9.0); rough=.6-.15*gr;
  } else if(pat==4){
    vec2 q=p.xy/.0254, fr=fract(q)-.5; float hole=1.0-smoothstep(.11,.17,length(fr));
    alb*=(.88+.18*fbm(p.xy*5.0))*(1.0-.92*hole); rough=.82;
  } else if(pat==5){
    float ph=p.y/.085*6.2832; N=normalize(N+vec3(0.0,.38*cos(ph),0.0));
    alb*=(.86+.14*sin(ph))*(.85+.25*fbm(p.zy*2.5))*mix(.6,1.0,smoothstep(0.0,.7,p.y)); rough=.38+.25*fbm(p.zy*4.0);
  } else if(pat==6){
    if(N.y>.5){ vec2 fr=fract(p.xz/.0195); float e=min(min(fr.x,1.0-fr.x),min(fr.y,1.0-fr.y)); alb*=mix(.35,1.8,smoothstep(.07,.16,e)); }
  } else if(pat==7){
    float b=vn(vec2(p.y*3.0,(p.z+p.x)*520.0)); alb*=.86+.24*b; rough=.24+.14*b;
  } else if(pat==8){
    alb*=.86+.22*fbm((p.xy+p.zy)*14.0);
  } else if(pat==9){
    // mavi çizim: ızgara, çerçeve ve bir isteğin yolu (telefon → api → redis → veritabanı)
    vec2 q=vec2(vUV.x*1.44, (1.0-vUV.y));
    float g=max(ln(abs(fract(q.x*24.0+.5)-.5)/24.0,.0025),ln(abs(fract(q.y*16.0+.5)-.5)/16.0,.0025))*.22;
    float d=rect(q,vec2(.72,.5),vec2(.69,.47),.006);
    d=max(d,rect(q,vec2(.17,.6),vec2(.08,.13),.007)); d=max(d,rect(q,vec2(.17,.52),vec2(.03,.008),.006));
    d=max(d,rect(q,vec2(.55,.6),vec2(.11,.08),.007)); d=max(d,rect(q,vec2(.92,.7),vec2(.09,.06),.007));
    d=max(d,rect(q,vec2(.92,.4),vec2(.09,.06),.007)); d=max(d,rect(q,vec2(1.25,.55),vec2(.1,.12),.007));
    d=max(d,seg(q,vec2(.25,.6),vec2(.44,.6),.006)); d=max(d,seg(q,vec2(.66,.62),vec2(.83,.7),.006));
    d=max(d,seg(q,vec2(.66,.58),vec2(.83,.4),.006)); d=max(d,seg(q,vec2(1.01,.7),vec2(1.15,.6),.006)); d=max(d,seg(q,vec2(1.01,.4),vec2(1.15,.5),.006));
    d=max(d,rect(q,vec2(1.2,.14),vec2(.18,.06),.005)); d=max(d,seg(q,vec2(1.06,.14),vec2(1.3,.14),.004)*.8);
    for(int i=0;i<4;i++){ float y=.86-float(i)*.035; d=max(d,seg(q,vec2(.08,y),vec2(.08+.22-float(i)*.04,y),.004)*.7); }
    alb=mix(alb*(.9+.15*fbm(q*9.0)),vec3(.62,.72,.86),clamp(max(g,d),0.0,1.0)); rough=.88;
  }
  vec3 V=normalize(uCam-p); float NoV=max(dot(N,V),1e-3), a=max(rough*rough,.003);
  vec3 f0=mix(vec3(.04),alb,metal), dc=alb*(1.0-metal), col=vec3(0.0);
  for(int i=0;i<12;i++){
    if(i>=uNL) break;
    vec3 Lv=uLP[i].xyz-p; float d2=dot(Lv,Lv), d=sqrt(d2); vec3 L=Lv/d;
    float NoL=dot(N,L); if(NoL<=0.0) continue;
    float x=d/uLP[i].w, w=clamp(1.0-x*x*x*x,0.0,1.0), att=w*w/(d2+.04);
    if(uLD[i].w>-1.5) att*=smoothstep(uLD[i].w,uLX[i].x,dot(-L,uLD[i].xyz));
    if(att<=1e-6) continue;
    int sl=int(uLC[i].w+.5)-1; if(sl>=0) att*=shadowF(sl,p,N);
    vec3 H=normalize(L+V); float NoH=max(dot(N,H),0.0), VoH=max(dot(V,H),0.0), aa=clamp(a+uLX[i].y/(3.0*d),0.0,1.0);
    vec3 F=f0+(1.0-f0)*pow(1.0-VoH,5.0);
    col+=((1.0-F)*dc/PI+Dg(NoH,aa)*Vs(NoV,NoL,aa)*F)*uLC[i].rgb*(NoL*att);
  }
  for(int i=0;i<6;i++){
    vec3 Lv=uZP[i]-p; float d2=dot(Lv,Lv), d=sqrt(d2); vec3 L=Lv/d;
    float NoL=dot(N,L), e=dot(uZN,-L); if(NoL<=0.0||e<=0.0) continue;
    vec3 H=normalize(L+V); float NoH=max(dot(N,H),0.0), VoH=max(dot(V,H),0.0), aa=clamp(a+.3/d,0.0,1.0);
    vec3 F=f0+(1.0-f0)*pow(1.0-VoH,5.0);
    col+=((1.0-F)*dc/PI+Dg(NoH,aa)*Vs(NoV,NoL,aa)*F)*uZC[i]*(NoL*e/(d2+.3));
  }
  vec3 R=reflect(-V,N);
  if(R.z<-.02&&uRefl>0.0){
    float t=(uScrZ-p.z)/R.z; vec3 hp=p+R*t; vec2 sz=uScr.zw-uScr.xy, uv=(hp.xy-uScr.xy)/sz;
    float blur=rough*rough*t*.9+.015; vec2 ed=min(uv,1.0-uv)*sz; float m=smoothstep(-blur,blur,min(ed.x,ed.y));
    if(m>.001){
      float fx=clamp((uv.x-.1667)*3.0,0.0,2.0), fy=clamp((uv.y-.25)*2.0,0.0,1.0); int i0=int(floor(min(fx,1.999))); float wx=fx-float(i0);
      vec3 top=mix(uZC[i0],uZC[i0+1],wx), bot=mix(uZC[3+i0],uZC[4+i0],wx);
      vec3 Fr=f0+(1.0-f0)*pow(1.0-NoV,5.0); float gl=(1.0-rough)*(1.0-rough);
      col+=mix(bot,top,fy)*Fr*gl*m*uRefl/(1.0+t*.25);
    }
  }
  float ao=vAO;
  col*=mix(1.0,ao,.45);
  col+=mix(uAmbB,uAmbT,N.y*.5+.5)*dc*ao;
  // üzerine gelinen nesne: kenarlarda sıcak bir ışıltı (keşif ipucunda hepsi birden, kısa bir an)
  float hl=vO>.5?max(uDisc,(1.0-step(.5,abs(vO-uHot)))*uHotK):0.0;
  if(hl>0.0){ float fr=pow(1.0-NoV,2.2); col+=(dc*.16+vec3(1.0,.64,.24)*(.018+.3*fr))*hl; }
  oC=vec4(col,1.0);
}`;

  const VS_DEPTH = `#version 300 es
layout(location=0) in vec3 aP; uniform mat4 uM; void main(){ gl_Position=uM*vec4(aP,1.0); }`;
  const FS_DEPTH = `#version 300 es
precision mediump float; void main(){}`;
  const VS_EMIT = `#version 300 es
layout(location=0) in vec3 aP; layout(location=2) in vec2 aUV; uniform mat4 uVP; out vec2 vUV;
void main(){ vUV=aUV; gl_Position=uVP*vec4(aP,1.0); }`;
  const FS_EMIT = `#version 300 es
precision highp float; in vec2 vUV; uniform vec3 uCol; uniform vec3 uOff; uniform float uOn; uniform int uMode; uniform sampler2D uTex; out vec4 o;
void main(){
  if(uMode==0){ o=vec4(mix(uOff,uCol,uOn),1.0); return; }
  vec4 t=texture(uTex,vUV); vec3 lin=pow(max(t.rgb,vec3(0.0)),vec3(2.2));
  o=vec4(mix(uOff*t.a,lin*uCol,uOn),t.a);
}`;
  const VS_FS = `#version 300 es
out vec2 vUV; void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); vUV=p; gl_Position=vec4(p*2.0-1.0,0.0,1.0); }`;
  const FS_DOWN = `#version 300 es
precision highp float; in vec2 vUV; uniform sampler2D uS; uniform vec2 uT; uniform float uClamp; out vec4 o;
vec3 s(vec2 d){ return min(texture(uS,vUV+uT*d).rgb,vec3(uClamp)); }
void main(){
  vec3 r=s(vec2(0))*.125+(s(vec2(-2,2))+s(vec2(2,2))+s(vec2(-2,-2))+s(vec2(2,-2)))*.03125+(s(vec2(0,2))+s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2)))*.0625+(s(vec2(-1,1))+s(vec2(1,1))+s(vec2(-1,-1))+s(vec2(1,-1)))*.125;
  o=vec4(r,1.0);
}`;
  const FS_UP = `#version 300 es
precision highp float; in vec2 vUV; uniform sampler2D uS; uniform vec2 uT; out vec4 o;
vec3 s(vec2 d){ return texture(uS,vUV+uT*d).rgb; }
void main(){ o=vec4((s(vec2(-1,1))+s(vec2(1,1))+s(vec2(-1,-1))+s(vec2(1,-1))+2.0*(s(vec2(0,1))+s(vec2(-1,0))+s(vec2(1,0))+s(vec2(0,-1)))+4.0*s(vec2(0)))/16.0,1.0); }`;
  const FS_COMP = `#version 300 es
precision highp float; in vec2 vUV; uniform sampler2D uS; uniform sampler2D uB; uniform float uExp; uniform float uBK; uniform vec2 uRes; uniform float uSeed; uniform float uVig; out vec4 o;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.0,1.0); }
void main(){
  vec3 c=texture(uS,vUV).rgb+texture(uB,vUV).rgb*uBK;
  c=aces(c*uExp);
  vec2 q=vUV-.5; q.x*=uRes.x/uRes.y; c*=mix(1.0,mix(.5,1.0,1.0-smoothstep(.25,1.1,length(q))),uVig);
  c=pow(c,vec3(1.0/2.2));
  float n=fract(sin(dot(floor(vUV*uRes)+uSeed,vec2(12.9898,78.233)))*43758.5453);
  o=vec4(c+(n-.5)*.016*uVig,1.0);
}`;

  // ======================================================================= WEBGL
  let gl = null;
  try { gl = cvs.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' }); } catch (e) { gl = null; }
  const P = {}, U = {};
  function compile(name, vs, fs) {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); p['_' + t] = s; }
    gl.linkProgram(p); P[name] = p; return p;
  }
  function finishProgram(name) {
    const p = P[name];
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = [gl.getProgramInfoLog(p), gl.getShaderInfoLog(p['_' + gl.VERTEX_SHADER]), gl.getShaderInfoLog(p['_' + gl.FRAGMENT_SHADER])].join('\n');
      throw new Error(name + ': ' + log);
    }
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name.replace(/\[0\]$/, ''); u[nm] = gl.getUniformLocation(p, nm); }
    U[name] = u;
  }
  function vao(mesh, F) {
    const va = gl.createVertexArray(); gl.bindVertexArray(va);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, F || new Float32Array(mesh.v), gl.STATIC_DRAW);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(mesh.i), gl.STATIC_DRAW);
    const st = STR * 4, at = (l, n, off) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, st, off * 4); };
    at(0, 3, 0); at(1, 3, 3); at(2, 2, 6); at(3, 1, 8); at(4, 3, 9); at(5, 3, 12); at(6, 1, 15);
    gl.bindVertexArray(null); return { va, n: mesh.i.length };
  }

  // ---- çizim hedefleri: HDR (yarım duyarlıklı) + çoklu örnekleme, 5 katlı ışıma (bloom)
  let HDR = false, CF, SAMPLES = 0, SAMPLES_MAX = 0, BW = 0, BH = 0, quality = 1;
  let fbMS = null, rbC = null, rbD = null, texScene = null, fbScene = null, mips = [];
  const NMIP = 5;
  function mkTex(w, h) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, CF, w, h); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; }
  function mkFB(t) { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; }
  function msaa() { try { const s = gl.getInternalformatParameter(gl.RENDERBUFFER, CF, gl.SAMPLES); let b = 0; for (const v of s || []) if (v <= 4 && v > b) b = v; return b; } catch (e) { return 0; } }
  function targets() {
    // en fazla 1,5 kat yoğunluk ve 3,2 milyon piksel; kareler uzarsa (quality) daha da düşer
    let dpr = Math.min(window.devicePixelRatio || 1, 1.5); const px = innerWidth * innerHeight; if (px * dpr * dpr > 3.2e6) dpr = Math.sqrt(3.2e6 / px); dpr *= quality;
    const w = Math.max(2, Math.round(innerWidth * dpr)), h = Math.max(2, Math.round(innerHeight * dpr));
    SAMPLES = Math.min(SAMPLES_MAX, w * h > 2.4e6 ? 2 : 4);
    if (w === BW && h === BH && texScene) return;
    BW = cvs.width = w; BH = cvs.height = h;
    for (const x of [fbMS, fbScene, ...mips.map((m) => m.fb)]) if (x) gl.deleteFramebuffer(x);
    for (const x of [rbC, rbD]) if (x) gl.deleteRenderbuffer(x);
    for (const x of [texScene, ...mips.map((m) => m.t)]) if (x) gl.deleteTexture(x);
    fbMS = rbC = rbD = null;
    texScene = mkTex(w, h); fbScene = mkFB(texScene);
    if (SAMPLES > 1) {
      fbMS = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbMS);
      rbC = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rbC); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, SAMPLES, CF, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rbC);
      rbD = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rbD); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, SAMPLES, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rbD);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { SAMPLES_MAX = 0; BW = 0; targets(); return; }
    } else {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbScene);
      rbD = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rbD); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rbD);
    }
    mips = [];
    for (let i = 0; i < NMIP; i++) { const mw = Math.max(1, w >> (i + 1)), mh = Math.max(1, h >> (i + 1)), t = mkTex(mw, mh); mips.push({ t, fb: mkFB(t), w: mw, h: mh }); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // ---- gölge haritaları: dört gölgeli spot için, bir kez (oda ve lambalar kıpırdamaz)
  const SHR = 1024; let shTex = null, shFB = null;
  function initShadows() {
    shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, shTex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.DEPTH_COMPONENT24, SHR, SHR, 4);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    shFB = gl.createFramebuffer();
  }
  function renderShadows() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, shFB); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.viewport(0, 0, SHR, SHR); gl.useProgram(P.depth); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 3.0);
    gl.bindVertexArray(R.stat.va);
    for (const L of LIGHTS) if (L.layer >= 0) {
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, shTex, 0, L.layer);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(U.depth.uM, false, L.mat);
      gl.drawElements(gl.TRIANGLES, R.stat.n, gl.UNSIGNED_INT, 0);
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // ---- tuval dokuları: neon tabela, asansörün kat göstergesi, düğme ışığı
  function canvasTex(cv) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function neonCanvas() {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 296; const c = cv.getContext('2d', { willReadFrequently: true });
    c.font = '800 250px "Big Shoulders", "Arial Narrow", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    c.lineWidth = 18; c.strokeStyle = '#ff4f8f'; c.strokeText('GARAJ', 512, 160);
    c.lineWidth = 7; c.strokeStyle = '#ffd4e4'; c.strokeText('GARAJ', 512, 160);
    return cv;
  }
  let indText = '0';
  function indCanvas(txt) {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 180; const c = cv.getContext('2d', { willReadFrequently: true });
    c.fillStyle = '#070708'; c.fillRect(0, 0, 512, 180);
    c.font = '700 132px "JetBrains Mono", monospace'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffb02e'; c.fillText(txt, 280, 96);
    c.beginPath(); if (txt === '0') { c.moveTo(84, 60); c.lineTo(124, 60); c.lineTo(104, 30); } else { c.moveTo(84, 120); c.lineTo(124, 120); c.lineTo(104, 150); } c.closePath(); c.fill();
    return cv;
  }
  function btnCanvas() { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d', { willReadFrequently: true }); c.fillStyle = '#ffffff'; c.beginPath(); c.arc(32, 32, 26, 0, Math.PI * 2); c.fill(); return cv; }

  // ======================================================================= IŞIKLAR
  const W27 = kelvin(2700);
  const LIGHTS = [
    { id: 'pend0', col: W27, I: 11, pos: [-1.15, 2.83, -2.12], dir: [0, -1, 0], outer: 66, inner: 28, range: 7.5, size: 0.06, layer: 0 },
    { id: 'pend1', col: W27, I: 11, pos: [0, 2.83, -2.12], dir: [0, -1, 0], outer: 66, inner: 28, range: 7.5, size: 0.06, layer: 1 },
    { id: 'pend2', col: W27, I: 11, pos: [1.15, 2.83, -2.12], dir: [0, -1, 0], outer: 66, inner: 28, range: 7.5, size: 0.06, layer: 2 },
    { id: 'desk', col: kelvin(3400), I: 3.2, pos: [-1.43, 1.36, -2.61], dir: v3.norm([0.42, -0.86, 0.2]), outer: 48, inner: 22, range: 4, size: 0.03, layer: 3 },
    { id: 'neon', col: hex2lin('#ff3d84'), I: 1.5, pts: [[-3.15, 2.65, -2.8], [-2.4, 2.65, -2.8]], range: 4.5, size: 0.3, layer: -1 },
    { id: 'fluo', col: [0.86, 0.94, 1], I: 7, pts: [[-0.55, 2.94, -1.0], [0.55, 2.94, -1.0]], range: 10, size: 0.5, layer: -1 },
    { id: 'door', col: hex2lin('#7fa8ff'), I: 0.9, pts: [[4.12, 0.05, -0.8], [4.12, 0.05, 0.8]], range: 3.8, size: 0.4, layer: -1 }
  ];
  const LBY = {}; LIGHTS.forEach((L) => { L.on = 0; L.cur = 0; L.flick = 0; LBY[L.id] = L; });
  function lightMats() {
    for (const L of LIGHTS) if (L.layer >= 0) {
      const up = Math.abs(L.dir[1]) > 0.9 ? [0, 0, -1] : [0, 1, 0];
      L.mat = mul4(persp((L.outer * 2 + 8) * Math.PI / 180, 1, 0.05, L.range), lookAt(L.pos, v3.add(L.pos, L.dir), up));
    }
  }
  // Sitenin zaman dilimine göre oda: gece sarkıtlar + masa lambası + neon, kepenk altından sokak ışığı;
  // akşam kepenk altından turuncu gün batımı; sabah tek sarkıt ve altın rengi ışık; gündüz floresan ve beyaz gün ışığı.
  // Işıklar kapalıyken (floresan anahtarı) odayı yalnızca monitör aydınlatır.
  const PRESETS = {
    night: { on: { pend0: 1, pend1: 1, pend2: 1, desk: 1, neon: 1, fluo: 0, door: 1 }, door: ['#7fa8ff', 0.9], amb: [0.012, 0.013, 0.018], ambB: [0.009, 0.008, 0.007], exp: 1.35 },
    evening: { on: { pend0: 1, pend1: 1, pend2: 1, desk: 1, neon: 1, fluo: 0, door: 1 }, door: ['#ff8c3a', 2.4], amb: [0.02, 0.016, 0.014], ambB: [0.016, 0.011, 0.008], exp: 1.3 },
    morning: { on: { pend0: 0, pend1: 1, pend2: 0, desk: 1, neon: 0, fluo: 0, door: 1 }, door: ['#ffcf8a', 3.4], amb: [0.03, 0.03, 0.033], ambB: [0.024, 0.02, 0.016], exp: 1.22 },
    day: { on: { pend0: 0, pend1: 0, pend2: 0, desk: 0, neon: 0, fluo: 1, door: 1 }, door: ['#eef3ff', 4.2], amb: [0.04, 0.042, 0.046], ambB: [0.03, 0.029, 0.027], exp: 1.05 },
    off: { on: { pend0: 0, pend1: 0, pend2: 0, desk: 0, neon: 0, fluo: 0, door: 0 }, door: ['#7fa8ff', 0.9], amb: [0.004, 0.004, 0.006], ambB: [0.003, 0.003, 0.003], exp: 2.0 }
  };
  const ENV = { amb: [0.012, 0.013, 0.018], ambB: [0.009, 0.008, 0.007], exp: 1.35, tAmb: null, tExp: 1.35 };
  const lightsOff = () => G.store.sget('garage-lights') === 'off';
  function applyRoom(instant) {
    const p = PRESETS[lightsOff() ? 'off' : G.phase()] || PRESETS.night;
    const dc = hex2lin(p.door[0]); LBY.door.col = dc; LBY.door.I = p.door[1];
    for (const L of LIGHTS) { const v = p.on[L.id] ? 1 : 0; if (v && !L.on && L.id === 'fluo' && !RM && !instant) L.flick = now() + 60; L.on = v; }
    ENV.tAmb = { amb: p.amb.slice(), ambB: p.ambB.slice() }; ENV.tExp = p.exp;
    if (instant) { ENV.amb = p.amb.slice(); ENV.ambB = p.ambB.slice(); ENV.exp = p.exp; ENV.tAmb = null; }
    invalidate(); fxUpdate();
  }
  function toggleLight(id) {
    const L = LBY[id]; L.on = L.on ? 0 : 1;
    if (L.on && id === 'fluo' && !RM) L.flick = now() + 60;
    invalidate(); fxUpdate();
  }

  // ---- monitör ışığı: ekranın altı bölgesi, ekranda ne varsa onun renginde odayı aydınlatır
  const ZC = new Float32Array(18), ZT = new Float32Array(18);
  const BOOT_Z = [[0.05, 0.04, 0.03], [0.32, 0.2, 0.05], [0.05, 0.04, 0.03], [0.05, 0.045, 0.04], [0.18, 0.12, 0.05], [0.05, 0.045, 0.04]];
  let zones = BOOT_Z, scrOn = 0;
  function zoneTarget() {
    const g = 1.45 * scrOn;
    zones.forEach((c, i) => { for (let j = 0; j < 3; j++) ZT[i * 3 + j] = c[j] * g; });
    invalidate();
  }
  // Ekran görüntüsünden altı bölgenin ortalama rengi; koyu bir site odayı hiç aydınlatmasın diye
  // parlaklık bir tabana çekilir (renk tonu ve bölgeler arası oran korunur)
  function zonesFrom(img) {
    try {
      const cv = document.createElement('canvas'); cv.width = 96; cv.height = 54;
      const c = cv.getContext('2d', { willReadFrequently: true }); c.imageSmoothingQuality = 'high'; c.drawImage(img, 0, 0, 96, 54);
      const d = c.getImageData(0, 0, 96, 54).data, out = [];
      for (let r = 0; r < 2; r++) for (let q = 0; q < 3; q++) {
        const s = [0, 0, 0]; let n = 0;
        for (let y = r * 27; y < r * 27 + 27; y++) for (let x = q * 32; x < q * 32 + 32; x++) { const o = (y * 96 + x) * 4; s[0] += lin(d[o]); s[1] += lin(d[o + 1]); s[2] += lin(d[o + 2]); n++; }
        out.push(s.map((v) => v / n));
      }
      const Y = (c3) => 0.2126 * c3[0] + 0.7152 * c3[1] + 0.0722 * c3[2], mx = Math.max(...out.map(Y));
      const k = Math.min(14, 0.36 / Math.max(mx, 0.008));
      return out.map((c3) => c3.map((v) => Math.min(1.4, v * k + 0.025)));
    } catch (e) { return null; }
  }

  // ======================================================================= KAMERA
  const FOV0 = 48 * Math.PI / 180, ROOM_Y = 1.62, ZMIN = -0.55, ZMAX = 2.6, ZDEF = 2.15;
  let FOV = FOV0;   // dik ekranlarda (telefon) monitör sığsın diye genişler
  const fovFor = (asp) => Math.max(FOV0, 2 * Math.atan(0.29 / asp));
  const CAM = { yaw: 0, pitch: -0.015, z: ZDEF, ty: 0, tp: -0.015, tz: ZDEF, push: 0, tpush: 0 };
  // Dalış: kameranın bir hedefe (ekran ya da nesne) doğru hareketi; d 0→1
  const DIVE = { on: false, t0: 0, dur: 850, d: 0, to: null };
  let pose = null;
  function coverDist() { const asp = innerWidth / innerHeight, tv = Math.tan(FOV / 2); return Math.min((SCR.h / 2) / tv, (SCR.w / 2) / (tv * asp)) * 0.985; }
  function computePose() {
    const asp = innerWidth / innerHeight; FOV = fovFor(asp);
    let pos = [0, ROOM_Y, CAM.z - 0.14 * CAM.push], yaw = CAM.yaw, pitch = CAM.pitch;
    if (DIVE.on && DIVE.to) {
      const e = easeIO(DIVE.d), to = DIVE.to;
      pos = v3.lerp(pos, to.pos || [0, SCR.c[1], SCR.c[2] + coverDist()], e);
      yaw += ((to.yaw || 0) - yaw) * e; pitch += ((to.pitch || 0) - pitch) * e;
    }
    const fwd = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
    const proj = persp(FOV, asp, 0.05, 40), view = lookAt(pos, v3.add(pos, fwd), [0, 1, 0]);
    pose = { pos, fwd, asp, vp: mul4(proj, view) };
  }
  function project(p) {
    const c = xf4(pose.vp, p[0], p[1], p[2]);
    if (c[3] <= 0.01) return null;
    return [(c[0] / c[3] * 0.5 + 0.5) * innerWidth, (1 - (c[1] / c[3] * 0.5 + 0.5)) * innerHeight];
  }
  // HTML monitör, 3B ekranın dört köşesine izdüşümle (matrix3d) oturur
  let scrMoving = 0;
  function placeScreen() {
    const x0 = SCR.c[0] - SCR.w / 2, x1 = SCR.c[0] + SCR.w / 2, y0 = SCR.c[1] - SCR.h / 2, y1 = SCR.c[1] + SCR.h / 2, z = SCR.c[2];
    const pr = [];
    for (const [x, y] of [[x0, y1], [x1, y1], [x1, y0], [x0, y0]]) { const q = project([x, y, z]); if (!q) { scrEl.style.visibility = 'hidden'; return; } pr.push(q); }
    const [[X0, Y0], [X1, Y1], [X2, Y2], [X3, Y3]] = pr;
    const dx1 = X1 - X2, dx2 = X3 - X2, dy1 = Y1 - Y2, dy2 = Y3 - Y2, sx = X0 - X1 + X2 - X3, sy = Y0 - Y1 + Y2 - Y3, det = dx1 * dy2 - dx2 * dy1;
    const g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det;
    const a = X1 - X0 + g * X1, b = X3 - X0 + h * X3, d = Y1 - Y0 + g * Y1, e = Y3 - Y0 + h * Y3;
    const f = (v) => +v.toFixed(9);
    const m = 'matrix3d(' + f(a / SW) + ',' + f(d / SW) + ',0,' + f(g / SW) + ',' + f(b / SH) + ',' + f(e / SH) + ',0,' + f(h / SH) + ',0,0,1,0,' + f(X0) + ',' + f(Y0) + ',0,1)';
    if (m !== scrEl.style.transform) {
      scrEl.style.transform = m;
      // hareket sürerken katman yeniden taranmasın (kasmaz); durunca tarayıcı keskin hâlini yeniden çizer
      if (!scrMoving) scrEl.style.willChange = 'transform';
      clearTimeout(scrMoving); scrMoving = setTimeout(() => { scrMoving = 0; scrEl.style.willChange = ''; }, 180);
    }
    scrEl.style.visibility = 'visible';
  }
  // Klavye ve ekran okuyucu için nesnelerin üstündeki odaklanılabilir bağlantılar
  const anchors = Array.from(document.querySelectorAll('.hs3'));
  function placeAnchors() {
    for (const a of anchors) {
      const c = hsCenter(a.dataset.hs), q = c && project(c);
      // görüş alanı dışındaki nesnenin bağlantısı kenarda bekler (klavyeyle odaklanınca kamera döner)
      const x = q ? clamp(q[0], 24, innerWidth - 24) : innerWidth / 2, y = q ? clamp(q[1], 24, innerHeight - 24) : innerHeight / 2;
      a.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
    }
    if (focusA) focusTip(focusA);
  }

  // ---- Zamana göre küçük ayrıntılar: sabah kupadan buhar yükselir, gece masa lambası yanarken ışığında toz süzülür.
  // Hareketin kendisi CSS animasyonudur (transform ve opacity, ekran kartında birleşir): sahne yeniden çizilmez,
  // ana iş parçacığı boş kalır. Burada yalnızca kutunun yeri ve ölçeği ayarlanır, o da kamera oynadığında.
  const fx = $('odaFx'), fxS = fx && fx.querySelector('.fx-steam'), fxD = fx && fx.querySelector('.fx-dust');
  const FX = { steam: [0.62, 1.035, -2.56], dust: [-1.34, 1.17, -2.56] }, FX0 = 21;   // FX0: varsayılan bakışta 0,1 birim kaç piksel (efektler bu ölçekte çizildi)
  let fxMode = '';
  function fxUpdate() {
    if (!fx) return;
    const ph = G.phase(), m = !R || RM || G.lite() ? '' : ph === 'morning' ? 'steam' : ph === 'night' && LBY.desk.on ? 'dust' : '';
    if (m === fxMode) return;
    fxMode = m; fx.className = 'oda-fx' + (m ? ' ' + m : ''); placeFx();
  }
  function placeFx() {
    if (!fxMode || !pose) return;
    const el = fxMode === 'steam' ? fxS : fxD, p = FX[fxMode], a = project(p), b = project([p[0] + 0.1, p[1], p[2]]);
    if (!a || !b) { el.style.transform = 'translate(-999px,-999px)'; return; }
    el.style.transform = 'translate(' + a[0].toFixed(1) + 'px,' + a[1].toFixed(1) + 'px) scale(' + (Math.hypot(b[0] - a[0], b[1] - a[1]) / FX0).toFixed(3) + ')';
  }

  // ======================================================================= KARE DÖNGÜSÜ (yalnızca bir şey değişince)
  let R = null, dirty = true, raf = 0, lastT = 0, frames = 0, lastMs = 0, introT = 0;
  const LU = { LP: new Float32Array(48), LC: new Float32Array(48), LD: new Float32Array(48), LX: new Float32Array(48), SM: new Float32Array(64) };
  const HL = { id: 0, k: 0, tk: 0, disc: 0, discT: 0 };
  function invalidate() { dirty = true; if (!raf && R && !document.hidden) raf = requestAnimationFrame(tick); }
  function tick(t) {
    raf = 0; const dt = Math.min(0.05, (t - (lastT || t)) / 1000); lastT = t;
    const busy = update(dt, t);
    if (dirty || busy) { render(); dirty = false; }
    if (busy) { raf = requestAnimationFrame(tick); adapt(t); } else lastT = 0;
  }
  function update(dt, t) {
    let busy = false;
    const k = RM ? 1 : 1 - Math.exp(-dt * 9);
    for (const [c, tg] of [['yaw', 'ty'], ['pitch', 'tp'], ['z', 'tz'], ['push', 'tpush']]) { const d = CAM[tg] - CAM[c]; if (Math.abs(d) > 1e-4) { CAM[c] += d * k; busy = true; } else CAM[c] = CAM[tg]; }
    if (DIVE.on && DIVE.d < 1 && !DIVE.hold) { DIVE.d = RM ? 1 : clamp((t - DIVE.t0) / DIVE.dur, 0, 1); busy = true; }
    for (const L of LIGHTS) {
      let tg = L.on;
      if (L.flick && t < L.flick) { busy = true; tg = 0; }
      else if (L.flick && t < L.flick + 420) { busy = true; const u = (t - L.flick) / 420; tg = L.on * (L.id === 'fluo' ? (u < 0.25 ? (Math.sin(u * 90) > 0.2 ? 0.7 : 0) : u < 0.45 ? 0 : u < 0.6 ? 0.5 : 1) : (u < 0.18 ? 0.55 : u < 0.3 ? 0.12 : u < 0.42 ? 0.8 : 0.35 + 0.65 * u)); }
      else if (L.flick) L.flick = 0;
      const d = tg - L.cur; if (Math.abs(d) > 0.002) { L.cur += d * (RM ? 1 : 1 - Math.exp(-dt * 16)); busy = true; } else L.cur = tg;
    }
    for (let i = 0; i < 18; i++) { const d = ZT[i] - ZC[i]; if (Math.abs(d) > 0.0005) { ZC[i] += d * (RM ? 1 : 1 - Math.exp(-dt * 7)); busy = true; } else ZC[i] = ZT[i]; }
    if (ENV.tAmb) { let moving = false; for (const key of ['amb', 'ambB']) for (let j = 0; j < 3; j++) { const d = ENV.tAmb[key][j] - ENV[key][j]; if (Math.abs(d) > 1e-5) { ENV[key][j] += d * (RM ? 1 : 1 - Math.exp(-dt * 6)); moving = true; } } if (moving) busy = true; else ENV.tAmb = null; }
    { const d = ENV.tExp - ENV.exp; if (Math.abs(d) > 0.002) { ENV.exp += d * (RM ? 1 : 1 - Math.exp(-dt * 5)); busy = true; } else ENV.exp = ENV.tExp; }
    { const d = HL.tk - HL.k; if (Math.abs(d) > 0.01) { HL.k += d * (RM ? 1 : 1 - Math.exp(-dt * 14)); busy = true; } else { HL.k = HL.tk; if (!HL.k) HL.id = 0; } }
    if (HL.discT) { const u = (t - HL.discT) / 1500; if (u >= 1) { HL.disc = 0; HL.discT = 0; } else { HL.disc = Math.sin(Math.PI * Math.min(1, u * 1.1)) * 0.5; busy = true; } }
    // Açılış pozlaması 1,1 sn'de tamamlanır. Kareler yavaşsa (zayıf ekran kartı) son kare rampanın ortasında kalabilir:
    // süre dolunca pozlamayı bitir ve bir kare daha çiz, sahne loş kalmasın.
    if (introT) { busy = true; if (t - introT >= 1400) introT = 0; }
    return busy;
  }
  function render() {
    const c0 = now();
    computePose(); placeScreen(); placeAnchors(); placeFx();
    let nl = 0;
    for (const L of LIGHTS) {
      if (L.cur <= 0.001) continue;
      const pts = L.pts || [L.pos], I = L.I * L.cur / (L.pts ? L.pts.length : 1);
      for (const p of pts) {
        if (nl >= 12) break; const o = nl * 4;
        LU.LP.set([p[0], p[1], p[2], L.range], o);
        LU.LC.set([L.col[0] * I, L.col[1] * I, L.col[2] * I, L.layer + 1], o);
        if (L.pts) LU.LD.set([0, -1, 0, -2], o); else LU.LD.set([L.dir[0], L.dir[1], L.dir[2], Math.cos(L.outer * Math.PI / 180)], o);
        LU.LX.set([Math.cos(L.inner * Math.PI / 180 || 0), L.size, 0, 0], o);
        nl++;
      }
    }
    const fbDraw = SAMPLES > 1 ? fbMS : fbScene;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbDraw); gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    gl.viewport(0, 0, BW, BH); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    const u = U.scene; gl.useProgram(P.scene);
    gl.uniformMatrix4fv(u.uVP, false, pose.vp); gl.uniform3fv(u.uCam, pose.pos); gl.uniform1i(u.uNL, nl);
    gl.uniform4fv(u.uLP, LU.LP); gl.uniform4fv(u.uLC, LU.LC); gl.uniform4fv(u.uLD, LU.LD); gl.uniform4fv(u.uLX, LU.LX);
    gl.uniformMatrix4fv(u.uSM, false, LU.SM);
    gl.uniform3fv(u.uZP, R.zp); gl.uniform3fv(u.uZC, ZC); gl.uniform3fv(u.uZN, [0, 0, 1]);
    gl.uniform3fv(u.uAmbT, ENV.amb); gl.uniform3fv(u.uAmbB, ENV.ambB);
    gl.uniform4f(u.uScr, SCR.c[0] - SCR.w / 2, SCR.c[1] - SCR.h / 2, SCR.c[0] + SCR.w / 2, SCR.c[1] + SCR.h / 2); gl.uniform1f(u.uScrZ, SCR.c[2]); gl.uniform1f(u.uRefl, 1.0);
    gl.uniform1f(u.uHot, HL.id); gl.uniform1f(u.uHotK, HL.k); gl.uniform1f(u.uDisc, HL.disc);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, shTex); gl.uniform1i(u.uSh, 0);
    gl.bindVertexArray(R.stat.va); gl.drawElements(gl.TRIANGLES, R.stat.n, gl.UNSIGNED_INT, 0);
    // kendinden ışıklı parçalar
    const ue = U.emit; gl.useProgram(P.emit); gl.uniformMatrix4fv(ue.uVP, false, pose.vp); gl.uniform1i(ue.uTex, 1);
    const em1 = (k, col, off, on, tex) => { const m = R.em[k]; if (!m) return; gl.uniform3fv(ue.uCol, col); gl.uniform3fv(ue.uOff, off); gl.uniform1f(ue.uOn, on); gl.uniform1i(ue.uMode, tex ? 1 : 0); if (tex) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tex); } gl.bindVertexArray(m.va); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); };
    for (let k = 0; k < 3; k++) { const L = LBY['pend' + k]; em1('b' + k, L.col.map((c) => c * 26), [0.05, 0.045, 0.04], L.cur); }
    { const L = LBY.desk; em1('bdesk', L.col.map((c) => c * 18), [0.05, 0.05, 0.05], L.cur); }
    { const L = LBY.fluo; em1('fluo', [7.5, 8.2, 9], [0.16, 0.16, 0.17], L.cur); }
    { const L = LBY.door; em1('door', L.col.map((c) => c * 5 * Math.min(2, L.I)), [0.002, 0.002, 0.003], L.cur); }
    const avg = [0, 0, 0]; for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) avg[j] += ZC[i * 3 + j] / 6;
    em1('scr', avg.map((c) => c * 1.4), [0, 0, 0], 1);
    em1('ind', [1.4, 1.4, 1.4], [0, 0, 0], 1, R.texInd);
    em1('btn', [1.6, 0.9, 0.25], [0, 0, 0], 1, R.texBtn);
    em1('ledG', [0.25, 2.4, 0.9], [0, 0, 0], 1); em1('ledB', [0.35, 1.1, 2.8], [0, 0, 0], 1); em1('ledA', [2.6, 1.3, 0.15], [0, 0, 0], 1);
    em1('hm0', [0.03, 0.07, 0.045], [0, 0, 0], 1); em1('hm1', [0.07, 0.5, 0.2], [0, 0, 0], 1); em1('hm2', [0.14, 1.2, 0.46], [0, 0, 0], 1); em1('hm3', [0.25, 2.4, 0.9], [0, 0, 0], 1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    { const L = LBY.neon; em1('neon', [4.2, 4.2, 4.2], [0.032, 0.03, 0.033], L.cur, R.texNeon); }
    gl.depthMask(true); gl.disable(gl.BLEND);
    if (SAMPLES > 1) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbMS); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fbScene); gl.blitFramebuffer(0, 0, BW, BH, 0, 0, BW, BH, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
    // ışıma (bloom)
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(R.empty);
    gl.useProgram(P.down);
    let src = texScene, sw = BW, sh = BH;
    for (let i = 0; i < NMIP; i++) { const m = mips[i]; gl.bindFramebuffer(gl.FRAMEBUFFER, m.fb); gl.viewport(0, 0, m.w, m.h); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform1i(U.down.uS, 0); gl.uniform2f(U.down.uT, 1 / sw, 1 / sh); gl.uniform1f(U.down.uClamp, i ? 1e4 : 40); gl.drawArrays(gl.TRIANGLES, 0, 3); src = m.t; sw = m.w; sh = m.h; }
    gl.useProgram(P.up); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = NMIP - 1; i > 0; i--) { const s = mips[i], d = mips[i - 1]; gl.bindFramebuffer(gl.FRAMEBUFFER, d.fb); gl.viewport(0, 0, d.w, d.h); gl.bindTexture(gl.TEXTURE_2D, s.t); gl.uniform1i(U.up.uS, 0); gl.uniform2f(U.up.uT, 1 / s.w, 1 / s.h); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.disable(gl.BLEND);
    // birleştir: ton eşleme, kenar kararması, ince gren (dalışın sonunda ikisi de kalkar)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, BW, BH);
    gl.useProgram(P.comp);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texScene); gl.uniform1i(U.comp.uS, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, mips[0].t); gl.uniform1i(U.comp.uB, 1);
    let ex = ENV.exp; if (introT) { const q = clamp((now() - introT) / 1100, 0, 1); ex *= 0.15 + 0.85 * easeIO(q); }
    gl.uniform1f(U.comp.uExp, ex); gl.uniform1f(U.comp.uBK, HDR ? 0.055 : 0.03); gl.uniform2f(U.comp.uRes, BW, BH); gl.uniform1f(U.comp.uSeed, 0);
    gl.uniform1f(U.comp.uVig, DIVE.on ? 1 - easeIO(DIVE.d) : 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    frames++; lastMs = now() - c0;
  }
  // Kareler uzun sürüyorsa çözünürlük kendiliğinden düşer (en fazla %40)
  let slowFrames = 0, rafTimes = [];
  function adapt(t) {
    rafTimes.push(t); if (rafTimes.length > 40) rafTimes.shift();
    if (rafTimes.length < 20 || quality <= 0.62) return;
    const dt = (rafTimes[rafTimes.length - 1] - rafTimes[rafTimes.length - 20]) / 19;
    if (dt > 26) { if (++slowFrames > 25) { quality = Math.max(0.6, quality - 0.15); slowFrames = 0; rafTimes = []; targets(); invalidate(); } } else slowFrames = Math.max(0, slowFrames - 1);
  }

  // ======================================================================= FARE, DOKUNMA, KLAVYE
  let drag = null, hoverId = null, mouse = [0, 0], entering = false;
  function rayAt(mx, my) {
    const { pos, fwd, asp } = pose, right = v3.norm(v3.cross(fwd, [0, 1, 0])), up = v3.cross(right, fwd), tv = Math.tan(FOV / 2);
    const nx = mx / innerWidth * 2 - 1, ny = 1 - my / innerHeight * 2;
    return { o: pos, d: v3.norm(v3.add(fwd, v3.add(v3.mul(right, nx * tv * asp), v3.mul(up, ny * tv)))) };
  }
  function pick(mx, my) {
    const r = rayAt(mx, my); let best = null, bt = 1e9;
    for (const h of HOT) {
      const b = h.b; let tn = -1e9, tf = 1e9;
      for (let a = 0; a < 3; a++) { const inv = 1 / (r.d[a] || 1e-9), t1 = (b[a] - r.o[a]) * inv, t2 = (b[a + 3] - r.o[a]) * inv; tn = Math.max(tn, Math.min(t1, t2)); tf = Math.min(tf, Math.max(t1, t2)); }
      if (tf >= tn && tn > 0 && tn < bt) { bt = tn; best = h; }
    }
    return best ? best.id : null;
  }
  const LIGHT_OF = { masa: 'desk', neon: 'neon', kepenk: 'door' };
  function tipText(id) {
    const h = HS[id]; let t = G.t(h.t[0], h.t[1]), s = G.t(h.s[0], h.s[1]), e = '';
    if (id === 'ampul') t += ': ' + G.phaseName(G.phase()).toLocaleUpperCase(G.lang() === 'en' ? 'en' : 'tr');
    const on = id === 'isik' ? !lightsOff() : LIGHT_OF[id] ? !!LBY[LIGHT_OF[id]].on : null;
    if (on !== null) s += on ? G.t(' · açık', ' · on') : G.t(' · kapalı', ' · off');
    if (id === 'kontrol' && ACT) {
      const n = ACT.daily.reduce((a, d) => a + d.count, 0), c = ACT.recent && ACT.recent[0];
      e = G.t('LED’ler: 28 günde ' + n + ' commit', 'LEDs: ' + n + ' commits in 28 days') + (c ? G.t(' · son: ', ' · last: ') + G.ago(c.date) : '');
    }
    return [t, s, e];
  }
  const tipEl = [...tip.children], tipTx = ['', '', ''];
  let tipW = 240;
  function showTip(id, x, y) {
    if (!id) { tip.classList.remove('on'); return; }
    const tx = tipText(id);
    if (tx.some((v, i) => v !== tipTx[i])) {   // metin değişince bir kez ölç; fare hareketinde düzen hesabı yok
      tx.forEach((v, i) => { tipTx[i] = v; if (tipEl[i]) { tipEl[i].textContent = v; tipEl[i].hidden = !v; } });
      tipW = tip.offsetWidth || 240;
    }
    tip.style.transform = 'translate(' + Math.round(Math.min(x + 16, innerWidth - tipW - 12)) + 'px,' + Math.round(Math.min(y + 18, innerHeight - 70)) + 'px)';
    tip.classList.add('on');
  }
  function setHot(id) {
    const o = id ? HS[id].o : 0;
    if (o) { HL.id = o; HL.tk = 1; } else HL.tk = 0;
    invalidate();
  }
  function hoverAt(x, y) {
    const id = DIVE.on ? null : pick(x, y);
    if (id !== hoverId) { hoverId = id; setHot(id); cvs.classList.toggle('hot', !!id); if (id) { touched = true; G.store.sset('garage-discovered', '1'); } }
    showTip(id, x, y);
  }
  function dragStart(e, onScreen) {
    if (e.button !== 0 || entering || !R) return;
    try { cvs.setPointerCapture(e.pointerId); } catch (err) { /* önemli değil */ }
    drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, onScreen };
  }
  cvs.addEventListener('pointerdown', (e) => dragStart(e, false));
  hit.addEventListener('pointerdown', (e) => { if (R) { e.preventDefault(); dragStart(e, true); } });
  // hareket ve bırakma pencereden dinlenir: sürükleme monitörden de başlayabilir, imleç tuvalden çıkabilir
  window.addEventListener('pointermove', (e) => {
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
      if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) { drag.moved = true; cvs.classList.add('drag'); showTip(null); setHot(null); hoverId = null; }
      if (drag.moved) { CAM.ty = clamp(CAM.ty - dx * 0.0032, -0.68, 0.68); CAM.tp = clamp(CAM.tp + dy * 0.0028, -0.32, 0.28); invalidate(); }
      return;
    }
    mouse = [e.clientX, e.clientY];
    if (e.target === cvs) { if (pose && e.pointerType === 'mouse') hoverAt(e.clientX, e.clientY); }
    else if (hoverId) { hoverId = null; setHot(null); showTip(null); cvs.classList.remove('hot'); }
  });
  window.addEventListener('pointerup', (e) => {
    if (!drag) return; const was = drag; drag = null; cvs.classList.remove('drag');
    if (!was.moved && pose) { if (was.onScreen) { enter(); return; } const id = pick(e.clientX, e.clientY); if (id) act(id, e); }
  });
  window.addEventListener('pointercancel', () => { drag = null; cvs.classList.remove('drag'); });
  cvs.addEventListener('pointerleave', () => { if (!drag) { hoverId = null; setHot(null); showTip(null); cvs.classList.remove('hot'); } });
  window.addEventListener('wheel', (e) => {
    if (entering || !R || (G.topLayer && G.topLayer())) return;
    if (e.target.closest && e.target.closest('.intro-ui, .seo-nav, .toasts')) return;
    e.preventDefault(); showTip(null);
    CAM.tz = clamp(CAM.tz + e.deltaY * 0.0016, ZMIN, ZMAX); invalidate();
  }, { passive: false });
  let rz = 0;
  window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (R) { targets(); invalidate(); } }, 120); });

  // ---- nesnelerin eylemleri
  function act(id, e) {
    if (entering) return;
    const h = HS[id];
    if (id === 'ekran') { enter(e); return; }
    if (id === 'klavye') { G.openTerminal(); return; }
    if (id === 'ampul') { nextPhase(); refreshTip(id); return; }
    if (id === 'isik') { toggleLights(); refreshTip(id); return; }
    if (id === 'masa') { toggleLight('desk'); refreshTip(id); return; }
    if (id === 'neon') { toggleLight('neon'); refreshTip(id); return; }
    if (id === 'kepenk') { toggleLight('door'); refreshTip(id); return; }
    if (h.href) diveTo(id, h.href, e);
  }
  function refreshTip(id) {
    if (hoverId === id) showTip(id, mouse[0], mouse[1]);
    const a = anchors.find((x) => x.dataset.hs === id);
    if (a && document.activeElement === a) focusTip(a);
  }
  let focusA = null;
  function focusTip(a) {
    const r = a.getBoundingClientRect(); showTip(a.dataset.hs, r.left + 14, r.top + 22);
  }
  anchors.forEach((a) => {
    const id = a.dataset.hs;
    a.addEventListener('focus', () => {
      if (!R) return;
      // görüş alanının dışındaysa kamera o yöne döner
      const c = hsCenter(id), q = c && project(c);
      if (!q || q[0] < innerWidth * 0.06 || q[0] > innerWidth * 0.94 || q[1] < innerHeight * 0.08 || q[1] > innerHeight * 0.92) {
        const d = v3.sub(c, pose.pos), hf = Math.atan(Math.tan(FOV / 2) * pose.asp), vf = FOV / 2;
        const ay = Math.atan2(d[0], -d[2]), ap = Math.atan2(d[1], Math.hypot(d[0], d[2]));
        if (Math.abs(ay - CAM.ty) > hf * 0.8) CAM.ty = clamp(ay - Math.sign(ay - CAM.ty) * hf * 0.55, -0.68, 0.68);
        if (Math.abs(ap - CAM.tp) > vf * 0.75) CAM.tp = clamp(ap - Math.sign(ap - CAM.tp) * vf * 0.5, -0.32, 0.28);
      }
      focusA = a; setHot(id); invalidate(); focusTip(a);
    });
    a.addEventListener('blur', () => { if (focusA === a) focusA = null; setHot(hoverId); showTip(null); });
    a.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;   // yeni sekmede açmak isteyen açsın
      if (a.hasAttribute('data-terminal')) return;                          // ui.js terminali açar
      e.preventDefault(); act(id, e);
    });
  });
  // monitör: üzerine gelince hafifçe yaklaşır, parlar; garaj sayfası önceden indirilir
  let prefetched = false;
  function prefetch() {
    if (prefetched) return; prefetched = true;
    const l = document.createElement('link'); l.rel = 'prefetch'; l.href = TARGET; document.head.appendChild(l);
  }
  const scrHover = (on) => { if (entering) return; CAM.tpush = on && !RM ? 1 : 0; body.classList.toggle('hovering', on); if (on) prefetch(); setHot(on ? 'ekran' : hoverId); invalidate(); };
  hit.addEventListener('mouseenter', (e) => { scrHover(true); showTip('ekran', e.clientX, e.clientY); });
  hit.addEventListener('mousemove', (e) => showTip('ekran', e.clientX, e.clientY));
  hit.addEventListener('mouseleave', () => { scrHover(false); showTip(null); });
  hit.addEventListener('focus', () => { scrHover(true); });
  hit.addEventListener('blur', () => scrHover(false));
  // fareyle tıklama yukarıdaki sürükleme mantığından geçer; burada klavye (Enter/Boşluk) ve oda yokken (düz monitör) tıklama
  hit.addEventListener('click', (e) => { if (e.detail === 0 || !R) enter(e); });
  if (btn) btn.addEventListener('click', (e) => enter(e));

  // ======================================================================= DALIŞ
  // İçeri gir: kamera ekrana dalar, ekran görüntüyü kaplayınca kısa bir kararma ve garaj sayfası
  // (garaj.js 'from-intro' ile karanlıktan açılır). Hareket azaltılmışsa doğrudan geçilir.
  function go(href, ms) { setTimeout(() => { window.location.href = href; }, ms); }
  function enter() {
    if (entering) return;
    G.store.sset('garage-from-intro', '1');
    if (RM || !R) { entering = true; window.location.href = TARGET; return; }
    entering = true; stopSlides(); showTip(null); setHot(null);
    body.classList.add('entering', 'diving'); prefetch();
    DIVE.to = { pos: null, yaw: 0, pitch: 0 }; DIVE.dur = 850; DIVE.t0 = now(); DIVE.d = 0; DIVE.on = true;
    CAM.tpush = 0; invalidate();
    setTimeout(() => blackout.classList.add('on'), DIVE.dur);
    go(TARGET, DIVE.dur + 230);
  }
  // Nesneye dalış: kamera nesneye doğru döner ve yaklaşır, kararır, sayfa açılır
  function diveTo(id, href) {
    if (entering) return;
    if (RM || !R) { window.location.href = href; return; }
    entering = true; stopSlides(); showTip(null);
    body.classList.add('entering', 'diving');
    const c = hsCenter(id), p = pose.pos, d = v3.sub(c, p), dist = v3.len(d), dir = v3.mul(d, 1 / dist);
    const stop = Math.min(dist * 0.62, Math.max(0, dist - 0.9));
    DIVE.to = { pos: v3.add(p, v3.mul(dir, stop)), yaw: Math.atan2(dir[0], -dir[2]), pitch: Math.asin(clamp(dir[1], -0.9, 0.9)) };
    // başlangıç, o anki kameradır (sürükleme ve yakınlaştırma dahil)
    DIVE.dur = 800; DIVE.t0 = now(); DIVE.d = 0; DIVE.on = true;
    if (id === 'asansor') setTimeout(() => setInd('−1'), 260);
    setHot(id); invalidate();
    setTimeout(() => blackout.classList.add('on'), 480);
    go(href, 800);
  }
  function setInd(txt) { if (txt === indText || !R) { indText = txt; return; } indText = txt; gl.deleteTexture(R.texInd); R.texInd = canvasTex(indCanvas(txt)); invalidate(); }

  // ======================================================================= MONİTÖRDEKİ SİTE
  // Açılış ekranı (GARAGE OS), sonra garaj sayfasının dört kapısı sırayla açık ekran görüntüleri.
  const framesFor = (l) => [1, 2, 3, 4].map((n) => 'assets/screen/' + (l === 'en' ? 'en/' : '') + 'bay' + n + '.webp');
  let FRAMES = framesFor(G.lang()), fi = -1, slideTimer = 0, slidesOn = false, zonesLang = null, top = 0;
  const slots = Array.from(scrEl.querySelectorAll('.scr-f'));
  let cur = 0;
  const loaded = new Map();
  function load(src) {
    if (!loaded.has(src)) loaded.set(src, new Promise((res) => {
      const im = new Image(); im.decoding = 'async'; im.src = src;
      (im.decode ? im.decode() : new Promise((ok, no) => { im.onload = ok; im.onerror = no; })).then(() => res(im), () => res(null));
    }));
    return loaded.get(src);
  }
  async function showFrame(i) {
    const src = FRAMES[i], im = await load(src);
    if (!im) return false;
    if (zonesLang !== G.lang()) { const z = zonesFrom(im); if (z) { zones = z; zonesLang = G.lang(); zoneTarget(); } }
    const next = slots[1 - cur];
    next.src = src;
    try { await next.decode(); } catch (e) { /* önemli değil */ }
    next.style.zIndex = String(++top);
    const old = slots[cur];
    next.classList.add('on'); cur = 1 - cur;
    setTimeout(() => { if (slots[cur] !== old) old.classList.remove('on'); }, 700);
    return true;
  }
  async function nextSlide() {
    if (!slidesOn) return;
    for (let k = 1; k <= FRAMES.length; k++) { const i = (fi + k) % FRAMES.length; if (await showFrame(i)) { fi = i; break; } }
    if (slidesOn && !RM) slideTimer = setTimeout(nextSlide, 2600);
  }
  function startSlides(delay) { if (slidesOn) return; slidesOn = true; clearTimeout(slideTimer); slideTimer = setTimeout(nextSlide, delay || 0); }
  function stopSlides() { slidesOn = false; clearTimeout(slideTimer); }
  FRAMES.slice(0, 1).forEach(load);   // ilk kare hemen inmeye başlasın
  document.addEventListener('garage:lang', (e) => { FRAMES = framesFor(e.detail); if (slidesOn) { stopSlides(); startSlides(0); } renderPhaseChip(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopSlides(); else { if (scrOn && !entering) startSlides(800); if (dirty) invalidate(); } });
  document.addEventListener('garage:idle', (e) => { if (e.detail) stopSlides(); else if (scrOn && !entering) startSlides(400); });

  // ======================================================================= ZAMAN, IŞIKLAR (sitenin ortak ayarları)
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
  function nextPhase() {
    const ov = G.cyclePhase();
    G.toast(G.t('Garaj zamanı: ', 'Garage time: ') + G.phaseName(G.phase()) + (ov ? G.t(' (önizleme)', ' (preview)') : G.t(' (Kocaeli saati)', ' (Kocaeli time)')), { morning: 'sunrise', day: 'sun', evening: 'sunset', night: 'moon' }[G.phase()]);
  }
  function toggleLights() {
    G.store.sset('garage-lights', lightsOff() ? null : 'off');
    body.classList.toggle('lights-off', lightsOff());
    G.metrics.inc('garage_light_switch_total', { page: 'giris' });
    applyRoom(false);
    G.toast(lightsOff() ? G.t('Işıklar kapandı: ekran tek ışık kaynağı', 'Lights off: the screen is the only light') : G.t('Işıklar açıldı', 'Lights on'), 'bulb');
  }
  chip.addEventListener('click', nextPhase);
  document.addEventListener('garage:phase', () => { renderPhaseChip(); if (R) applyRoom(false); });
  document.addEventListener('garage:lang', () => { if (hoverId) showTip(hoverId, mouse[0], mouse[1]); });
  renderPhaseChip();
  body.classList.toggle('lights-off', lightsOff());

  // ---- keşif ipucu: fare dolaşıp hiçbir nesneye gelmediyse nesneler bir an parlar (oturumda bir kez)
  let touched = false;
  function armDiscover() {
    if (RM || G.touch || G.store.sget('garage-discovered')) return;
    let t = 0;
    const arm = () => { clearTimeout(t); t = setTimeout(() => {
      if (touched || entering) return;
      if ((G.topLayer && G.topLayer()) || document.hidden) return arm();
      G.store.sset('garage-discovered', '1'); HL.discT = now(); invalidate();
    }, 6500); };
    arm();
  }

  // ======================================================================= AÇILIŞ
  function prog(p) { if (bar) bar.style.transform = 'scaleX(' + p.toFixed(3) + ')'; }
  // WebGL2 yoksa ya da sahne kurulamazsa: düz monitör (tıklayınca yine siteye girilir)
  function fitFlat() {
    const k = Math.min(innerWidth * 0.7 / SW, innerHeight * 0.6 / SH);
    scrEl.style.transform = 'translate(' + ((innerWidth - SW * k) / 2).toFixed(1) + 'px,' + ((innerHeight - SH * k) / 2 - innerHeight * 0.04).toFixed(1) + 'px) scale(' + k.toFixed(4) + ')';
  }
  function fallback(why) {
    if (why) console.warn('Lit Garaj: ' + why);
    R = null; body.classList.add('oda-yok'); body.classList.remove('booting'); body.classList.add('lit');
    fitFlat(); window.addEventListener('resize', fitFlat);
    scrOn = 1; startSlides(RM ? 0 : 700);
  }
  async function boot() {
    if (!gl) { fallback('WebGL2 yok'); return; }
    prog(0.06);
    try { await Promise.race([Promise.all(['800 20px "Big Shoulders"', '700 20px "JetBrains Mono"'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 1500))]); } catch (e) { /* yazı tipi gelmezse yedek */ }
    const act = await Promise.race([ACTP, new Promise((r) => setTimeout(() => r(null), 250))]);
    if (act && act.status === 'ok' && Array.isArray(act.daily) && act.daily.length === 28) ACT = act;
    prog(0.14); await nextFrame();
    buildScene();
    const F = new Float32Array(S.v); S.v = null;
    prog(0.2); await nextFrame();
    await bakeAO(F, S.n, (p) => prog(0.2 + p * 0.52));
    prog(0.74); await nextFrame();
    HDR = !!gl.getExtension('EXT_color_buffer_float'); CF = HDR ? gl.RGBA16F : gl.RGBA8; SAMPLES_MAX = G.lite && G.lite() ? 0 : msaa();
    if (G.lite && G.lite()) quality = 0.75;
    const par = gl.getExtension('KHR_parallel_shader_compile');
    compile('scene', VS_SCENE, FS_SCENE); compile('depth', VS_DEPTH, FS_DEPTH); compile('emit', VS_EMIT, FS_EMIT);
    compile('down', VS_FS, FS_DOWN); compile('up', VS_FS, FS_UP); compile('comp', VS_FS, FS_COMP);
    if (par) { const t1 = now(); while (!Object.values(P).every((p) => gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR)) && now() - t1 < 8000) await nextFrame(); }
    for (const k of Object.keys(P)) finishProgram(k);
    prog(0.88); await nextFrame();
    R = { stat: vao(S, F), em: {}, empty: gl.createVertexArray(), zp: new Float32Array(18) };
    ZONES.forEach((z, i) => R.zp.set(z, i * 3));
    for (const k in EM) R.em[k] = vao(EM[k]);
    R.texNeon = canvasTex(neonCanvas()); R.texInd = canvasTex(indCanvas(indText)); R.texBtn = canvasTex(btnCanvas());
    initShadows(); lightMats(); renderShadows();
    LIGHTS.forEach((L) => { if (L.layer >= 0) LU.SM.set(L.mat, L.layer * 16); });
    targets();
    applyRoom(true); for (const L of LIGHTS) L.cur = 0; zoneTarget();
    render(); gl.finish();
    prog(1);
    const wait = 450 - (now() - T0); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    // ışıklar yanar: tuval belirir, lambalar sırayla titreyerek yanar, monitör uyanır
    body.classList.remove('booting');
    introT = now();
    // Ziyaretçinin gözünden "oda hazır" süresi (gezinmenin başından): gerçek hız ölçümüne gider (site.js, RUM)
    const lit = Math.round(introT - (G.activationStart ? G.activationStart() : 0));
    G.store.sset('garage-oda-ms', String(lit));
    const order = [['pend1', 120], ['pend0', 330], ['pend2', 470], ['desk', 640], ['neon', 760], ['door', 300], ['fluo', 200]];
    for (const [id, d] of order) if (LBY[id].on) LBY[id].flick = RM ? 0 : introT + d;
    setTimeout(() => { body.classList.add('lit'); scrOn = 1; zoneTarget(); startSlides(RM ? 0 : 1100); }, RM ? 0 : 520);
    setTimeout(() => { if (introT) { introT = 0; invalidate(); } }, 1500);
    invalidate(); armDiscover();
    fxUpdate(); document.addEventListener('garage:lite', fxUpdate);
    window.__oda = { ready: true, ms: Math.round(now() - T0), lit, verts: S.n, occ: OCC.length / 6, samples: SAMPLES, hdr: HDR };
  }
  cvs.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (raf) cancelAnimationFrame(raf); raf = 0; fallback('grafik bağlamı kayboldu'); });
  boot().catch((err) => { console.error(err); fallback('sahne kurulamadı'); });

  // ---- Geri tuşuyla dönülürse (bfcache) sahneyi sıfırla
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    entering = false; DIVE.on = false; DIVE.d = 0; CAM.tpush = 0; CAM.push = 0;
    body.classList.remove('entering', 'diving', 'hovering');
    blackout.classList.remove('on'); setInd('0'); setHot(null); showTip(null);
    if (scrOn) startSlides(600);
    invalidate();
  });

  // Testler ve ölçüm için
  window.__odaDebug = { CAM, LBY, HOT, dive: (d) => { DIVE.to = DIVE.to || { pos: null, yaw: 0, pitch: 0 }; DIVE.on = d > 0; DIVE.hold = true; DIVE.d = d; body.classList.toggle('diving', d > 0); dirty = true; render(); }, get frames() { return frames; }, get lastMs() { return lastMs; }, get quality() { return quality; }, get BW() { return BW; }, invalidate, pick: (x, y) => pick(x, y), project: (p) => project(p), hsCenter };
})();
