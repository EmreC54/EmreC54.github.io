// Garage — bekçi: bir değişikliği birleştirmeden önce dört şeye bakar.
//   1) Görünüm: her sayfanın tam boy ekran görüntüsünü ana dalınkiyle karşılaştırır, değişen bölgeyi önce/sonra olarak çıkarır.
//   2) Bütçe: sayfa başına sıkıştırılmış boyut (toplam, JS, CSS), istek sayısı; ayrıca açılış (LCP) ve kayma (CLS) — scripts/butce.json.
//   3) Erişilebilirlik: axe-core taraması (WCAG 2.1 A/AA); ana dalda olmayan ciddi bir sorun PR'ı kırmızı yapar.
//   4) Gizlilik: sayfa kendiliğinden başka bir siteye istek atıyor mu? DISARI listesinde yoksa PR kırmızı olur (gizlilik.html'in sözü).
//
//   node scripts/bekci.mjs                          → _site'ı ölçer, rapor .bekci/ altında
//   node scripts/bekci.mjs --ana _ana/_site         → ayrıca ana dalın derlemesiyle karşılaştırır
//   --axe yol/axe.min.js   erişilebilirlik taraması (yoksa atlanır)        --cikti klasör   rapor yeri (varsayılan .bekci)
//   --sayfa garaj.html,cv.html   yalnızca bu sayfalar                       --pr _site      ölçülecek derleme
//
// Çıktı: <cikti>/rapor.md (PR yorumu; resimler {{IMG}}/ad.jpg), rapor.json, img/*.jpg (değişen bölgeler), ss/ (tam görüntüler).
// Çıkış kodu 1: bütçe aşıldı, yeni ciddi erişilebilirlik sorunu var ya da bir sayfa izinsiz dışarı bağlanıyor. Görsel fark tek başına kırmızı yapmaz: değişiklik
// çoğu zaman bilerek yapılır; amaç birleştirmeden önce görmek.
//
// Ölçümler sabit koşullarda yapılır ki iki derleme arasındaki fark sadece kodun farkı olsun: her sayfa temiz bir tarayıcı
// profilinde, 1440×900, hareket azaltılmış, saat 15 Haziran 12:00 (İstanbul), rastgele sayılar sabit tohumlu, dış ağ kapalı
// (dışarı atılan istek yerine ulaşmaz, yalnız kaydedilir), canlı değerler (ölçülen süreler, sayaçlar) gizli.
// Bağımlılık yok: Chrome'u DevTools protokolüyle yönetir (Node 22'deki yerleşik WebSocket), PNG'yi kendisi çözer ve yazar.
import { spawn, execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, readdirSync, statSync } from 'node:fs';
import { join, extname, resolve, dirname, normalize, sep, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { gzipSync, inflateSync, deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const PR = resolve(opt('pr', join(ROOT, '_site')));
const ANA = opt('ana', '') ? resolve(opt('ana')) : null;
const OUT = resolve(opt('cikti', join(ROOT, '.bekci')));
const AXE = opt('axe', '') ? resolve(opt('axe')) : null;
const ONLY = opt('sayfa', '') ? opt('sayfa').split(',').map((s) => s.trim()).filter(Boolean) : null;
const W = 1440, H = 900, MAXH = 9000;
const log = (m) => console.log(m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const chrome = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].find((b) => { try { execSync('command -v ' + b, { stdio: 'ignore' }); return true; } catch (e) { return false; } });
if (!chrome) { console.error('✗ Chrome bulunamadı'); process.exit(2); }
if (typeof WebSocket === 'undefined') { console.error('✗ Node 22+ gerekli (yerleşik WebSocket)'); process.exit(2); }
for (const d of [PR, ANA].filter(Boolean)) if (!existsSync(join(d, 'garaj.html'))) { console.error('✗ ' + d + '/garaj.html yok — önce node scripts/build.mjs'); process.exit(2); }

// Canlı değerler: her ölçümde değişir, karşılaştırmada gizlenir (yerlerini korurlar, sadece görünmezler)
const GIZLE = {
  '*': ['[data-build]', '#loadMs', '.odo', '.visit-count', '[data-canli]', '.toast', '.toasts'],
  'garaj.html': ['#benchGrid', '.bench-v', '#wxText', '.wx'],
  'kontrol-odasi.html': ['.dgrid.stats', '.dp-b:has(#resBody)', '#stLoad', '#stLoadSub', '#stLcp', '#stLcpSub', '#stInp', '#stInpSub', '#stCls', '#stClsSub', '#stNet', '#stNetSub', '#stFps', '#stFpsSub',
    '#fpsChart', '#loadsChart', '#wfChart', '#wfNote', '#wfView', '#resBody', '#counters', '#alerts', '#alertsInfo', '#logHist', '#logInfo', '#logChip', '#logList', '#ghRuns', '#ghFoot',
    '#env', '#prom', '#sessAge'],
  'sema.html': ['.node-stat', '.node-badge', '#gAgo', '#gChart', '#gErr', '#gHit', '#gReq', '#glList', '#redisList', '#traceMeta'],
  'rapor.html': ['#odGrafik', '#odSonuc', '#rpGuncel'],
  'durum.html': ['#durumOzet', '#durumBilesen', '#durumGun', '#durumOlay', '#durumGuncel'],
  'csharp.html': ['#csDurum'],
};
// Gizlilik: ziyaretçi hiçbir şeye basmadan sayfanın bağlanabileceği adresler. Buraya eklenen her satır gizlilik.html'e de yazılmalı.
const DISARI = { 'kontrol-odasi.html': ['api.github.com'], 'durum.html': ['api.github.com'] };
// Boyu ölçüme göre değişen kutular (ör. o anki oturumun kayıt listesi): sabit yükseklikte tutulur ki alttakiler kaymasın
const SABIT = {
  'kontrol-odasi.html': '#wfWrap{height:420px!important;overflow:hidden!important}#logList{height:120px!important;overflow:hidden!important}#ghRuns{height:160px!important;overflow:hidden!important}#env{height:160px!important;overflow:hidden!important}',
  'sema.html': '#glList,#redisList{height:200px!important;overflow:hidden!important}',
};
// Kısa süreli durum sınıfları (ör. Şema'da kazıma anında yanıp sönen düğüm): çekimden önce kaldırılır
const GECICI = ['ping'];
// Kaydırınca yüklenen bölümler: açılış ölçüldükten SONRA yüklenir, yani boyuta ve istek sayısına karışmaz ama görüntüde
// ve erişilebilirlik taramasında yer alır. sekmeler: her biri açılıp ayrıca taranır (axe gizli paneli atlar), sonra ilkine dönülür.
// baslat: önce basılacak düğme (C# Laboratuvarı .NET'i ancak o zaman indirir); inen: o sırada inenlerin adresi, bütçesi ayrı (dotnet_kb).
const TEMBEL = {
  'sema.html': { bolum: '#onbellekLab', hazir: '#onbellekLab.hazir #lab-yazma .lab-t', sekmeler: ['#labT-tahliye', '#labT-bayat', '#labT-dalga'], ilk: '#labT-yazma' },
  'api.html': { bolum: '#dayanikLab', hazir: '#dayanikLab.hazir #lab-deneme .lab-t', sekmeler: ['#labT-devre', '#labT-bekleme', '#labT-bolme', '#labT-boru'], ilk: '#labT-deneme' },
  'kontrol-odasi.html': { bolum: '#kuyrukLab', hazir: '#kuyrukLab.hazir #lab-yuk .lab-t', sekmeler: ['#labT-doluluk', '#labT-teslim', '#labT-zehir', '#labT-sira'], ilk: '#labT-yuk' },
  'csharp.html': { bolum: '#csharpLab', baslat: '[data-baslat]', inen: 'assets/csharp/', hazir: '#csharpLab[data-durum="acik"] #cs-di .cs-t', sekmeler: ['#labT-async', '#labT-boru', '#labT-linq', '#labT-bellek'], ilk: '#labT-di' },
};
// Sunum modu bir pencere: bu sayfada açılır, her slaydı (soruda cevabıyla) erişilebilirlik için taranır, sonra kapanır
const SUNUM = { 'ogren.html': 'izdiham' };
// Yalnız yayında üretilen veriler PR derlemesinde yoktur; sayfa boş görünmesin diye sabit bir örnek sunulur (gerçek veri değil)
const ORNEK = { 'api/haftalik.json': 'scripts/ornek/haftalik.json' };
// Sayfa başına tarayıcıda ölçülen istek: kaç sayfa seçilecek
const postsOf = (root) => (existsSync(join(root, 'yazi')) ? readdirSync(join(root, 'yazi')).filter((f) => f.endsWith('.html')).sort().map((f) => 'yazi/' + f) : []);
function pages(root, other) {
  const top = readdirSync(root).filter((f) => f.endsWith('.html') && f !== 'offline.html').sort();
  // Yazı sayfalarının hepsi aynı kalıp: biri yeter. İki derlemede de olan ilk yazı karşılaştırılır; bu derlemede
  // olup ötekinde olmayanlar da eklenir (yeni yazı "yeni", silinen yazı "kaldırıldı" görünsün).
  const mine = postsOf(root), theirs = other ? new Set(postsOf(other)) : null;
  const posts = (theirs ? mine.filter((p) => theirs.has(p)) : mine).slice(0, 1).concat(theirs ? mine.filter((p) => !theirs.has(p)) : []);
  const all = [...top, ...posts, ...(existsSync(join(root, 'admin/index.html')) ? ['admin/index.html'] : [])];   // yazı paneli de: programı düğmeye basılmadan inmemeli
  return ONLY ? all.filter((p) => ONLY.includes(p)) : all;
}

// ------------------------------------------------------------------------------------------------- PNG (çöz / yaz)
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function pngDecode(buf) {
  let p = 8, w = 0, h = 0, ct = 0, idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; if (data[8] !== 8 || data[12] !== 0 || (ct !== 2 && ct !== 6)) throw new Error('desteklenmeyen PNG'); }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  const bpp = ct === 6 ? 4 : 3, stride = w * bpp, raw = inflateSync(Buffer.concat(idat)), out = new Uint8Array(w * h * 4);
  let prev = new Uint8Array(stride), cur = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = row[i];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      cur[i] = v & 0xff;
    }
    for (let x = 0; x < w; x++) { const o = (y * w + x) * 4, s = x * bpp; out[o] = cur[s]; out[o + 1] = cur[s + 1]; out[o + 2] = cur[s + 2]; out[o + 3] = bpp === 4 ? cur[s + 3] : 255; }
    [prev, cur] = [cur, prev];
  }
  return { w, h, px: out };
}
function pngEncode(w, h, px) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 4 + 1)] = 0; Buffer.from(px.buffer, px.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1); }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type, 'ascii'), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6; ih[10] = 0; ih[11] = 0; ih[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}
const crop = (img, y0, y1) => ({ w: img.w, h: y1 - y0, px: img.px.slice(y0 * img.w * 4, y1 * img.w * 4) });

// ------------------------------------------------------------------------------------------------- görsel karşılaştırma
// Satır satır: baştan ve sondan aynı kalan satırlar atılır, aradaki bölge "değişen bölge"dir. Böylece araya eklenen bir
// bölüm sayfanın geri kalanını "değişmiş" göstermez. Satır eşitliğinde küçük bir tolerans var (yazı kenarı yumuşatması).
const TOL = 10;
function rowEq(a, ya, b, yb) {
  const w = a.w, oa = ya * w * 4, ob = yb * w * 4; let bad = 0;
  for (let i = 0; i < w * 4; i += 4) {
    if (Math.abs(a.px[oa + i] - b.px[ob + i]) > TOL || Math.abs(a.px[oa + i + 1] - b.px[ob + i + 1]) > TOL || Math.abs(a.px[oa + i + 2] - b.px[ob + i + 2]) > TOL) { if (++bad > 2) return false; }
  }
  return true;
}
function compare(a, b) {
  if (a.w !== b.w) return { same: false, top: 0, botA: a.h, botB: b.h, changed: a.w * Math.max(a.h, b.h) };
  let top = 0; const n = Math.min(a.h, b.h);
  while (top < n && rowEq(a, top, b, top)) top++;
  if (top === n && a.h === b.h) return { same: true };
  let s = 0;
  while (s < n - top && rowEq(a, a.h - 1 - s, b, b.h - 1 - s)) s++;
  const botA = a.h - s, botB = b.h - s;
  let changed = 0;   // bölge içinde belirgin farklı piksel sayısı (yükseklikler eşitse)
  if (botA - top === botB - top) {
    for (let y = top; y < botA; y++) for (let x = 0; x < a.w; x++) { const o = (y * a.w + x) * 4; if (Math.abs(a.px[o] - b.px[o]) + Math.abs(a.px[o + 1] - b.px[o + 1]) + Math.abs(a.px[o + 2] - b.px[o + 2]) > 48) changed++; }
  } else changed = a.w * Math.max(botA - top, botB - top);
  // Birkaç dağınık piksel (alt piksel yumuşatma farkı) değişiklik sayılmaz
  if (changed < 30 && a.h === b.h) return { same: true, noise: changed };
  return { same: false, top, botA, botB, changed };
}
// "Sonra" görüntüsünde değişen pikselleri kırmızıyla işaretle (yükseklikler eşitse); değilse bölgeyi çerçevele
function highlight(after, before, eq) {
  const o = { w: after.w, h: after.h, px: new Uint8Array(after.px) };
  if (eq) {
    for (let i = 0; i < o.px.length; i += 4) {
      if (Math.abs(after.px[i] - before.px[i]) + Math.abs(after.px[i + 1] - before.px[i + 1]) + Math.abs(after.px[i + 2] - before.px[i + 2]) > 48) {
        o.px[i] = Math.min(255, o.px[i] * 0.35 + 255 * 0.65); o.px[i + 1] = o.px[i + 1] * 0.35 + 40 * 0.65; o.px[i + 2] = o.px[i + 2] * 0.35 + 40 * 0.65;
      }
    }
  }
  return o;
}

// ------------------------------------------------------------------------------------------------- yerel sunucu (derleme başına)
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.xml': 'application/xml',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.md': 'text/markdown; charset=utf-8', '.pdf': 'application/pdf', '.wasm': 'application/wasm' };
const KIND = (f) => { const e = extname(f); return e === '.js' || e === '.mjs' ? 'js' : e === '.css' ? 'css' : e === '.woff2' || e === '.woff' ? 'font' : ['.png', '.jpg', '.webp', '.avif', '.svg', '.ico'].includes(e) ? 'img' : e === '.html' ? 'html' : 'diger'; };
const GZ = new Map();   // dosya → sıkıştırılmış boyut (GitHub Pages metinleri gzip ile gönderir; görseller ve fontlar zaten sıkışık)
const gz = (f, buf) => { if (!GZ.has(f)) GZ.set(f, ['js', 'css', 'html', 'diger'].includes(KIND(f)) || extname(f) === '.svg' ? gzipSync(buf, { level: 9 }).length : buf.length); return GZ.get(f); };
function serve() {
  const st = { root: PR, inflight: 0, last: Date.now(), reqs: [] };   // tek sunucu, kök değiştirilir: iki derleme aynı adreste açılır
  const srv = createServer((req, res) => {
    st.inflight++; st.last = Date.now();
    const done = () => { st.inflight--; st.last = Date.now(); };
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const root = st.root, ornek = ORNEK[p.slice(1)];
    let f = normalize(join(root, p));
    if (ornek && !existsSync(f) && existsSync(join(ROOT, ornek))) { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(readFileSync(join(ROOT, ornek))); done(); return; }
    if (!f.startsWith(root + sep) || !existsSync(f) || statSync(f).isDirectory()) {
      const nf = join(root, '404.html'); res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' }); res.end(existsSync(nf) ? readFileSync(nf) : ''); done(); return;
    }
    const buf = readFileSync(f);
    st.reqs.push({ path: relative(root, f).split(sep).join('/'), kind: KIND(f), bytes: buf.length, gz: gz(f, buf) });
    res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(buf); done();
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, st, base: 'http://127.0.0.1:' + srv.address().port + '/' })));
}

// ------------------------------------------------------------------------------------------------- Chrome + DevTools
const prof = mkdtempSync(join(tmpdir(), 'garage-bekci-'));
const proc = spawn(chrome, ['--headless=new', '--no-sandbox', '--hide-scrollbars', '--mute-audio', '--no-first-run', '--no-default-browser-check',
  '--remote-debugging-port=0', '--user-data-dir=' + prof, '--window-size=' + W + ',' + H, '--force-color-profile=srgb', '--font-render-hinting=none',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
  '--disable-features=Translate,MediaRouter,OptimizationHints,PaintHolding',
  '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-domain-reliability', '--safebrowsing-disable-auto-update',
  // Dış ağ kapalı: hiçbir dış adres çözülmez, ölü bir vekil sunucu da yedek (yerel adresler vekilsiz gider)
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--proxy-server=127.0.0.1:9', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((ok, no) => {
  let buf = ''; const t = setTimeout(() => no(new Error('Chrome açılmadı')), 30000);
  proc.stderr.on('data', (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) { clearTimeout(t); ok(m[1]); } });
});
const ws = new WebSocket(wsUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 0; const waiting = new Map(), listeners = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && waiting.has(m.id)) { const { ok, no } = waiting.get(m.id); waiting.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); }
  else if (m.method) listeners.forEach((l) => l(m));
};
const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++seq; waiting.set(id, { ok, no }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const once = (method, sessionId, ms = 30000) => new Promise((ok) => {
  const f = (m) => { if (m.method === method && m.sessionId === sessionId) { clearTimeout(t); listeners.splice(listeners.indexOf(f), 1); ok(m.params); } };
  const t = setTimeout(() => { listeners.splice(listeners.indexOf(f), 1); ok(null); }, ms);
  listeners.push(f);
});

// Her sayfadan önce çalışan sabitleme betiği (sayfanın kendi betiklerinden önce)
const INIT = `(() => {
  const T = Date.UTC(2026, 5, 15, 9, 0, 0), R = Date, off = T - R.now();
  class D extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } }
  window.Date = D;
  let s = 0x2f6b6e1;
  Math.random = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  try { localStorage.setItem('garage-lang', 'tr'); } catch (e) {}
  // Çekimden hemen önce sayfanın zamanlayıcıları durdurulabilsin (__bekciDur): durum değiştiren periyodik işler (ör. Şema'daki
  // kazıma) tam çekim anına denk gelip farklı bir kare göstermesin. Bekçinin kendisi asıl requestAnimationFrame'i kullanır.
  const _st = window.setTimeout, _si = window.setInterval, _raf = window.requestAnimationFrame;
  window.__bekciRAF = _raf.bind(window); window.__bekciDur = false;
  const wrap = (f) => (typeof f === 'function' ? function (...b) { if (!window.__bekciDur) return f.apply(this, b); } : f);
  window.setTimeout = function (f, ...a) { return _st.call(window, wrap(f), ...a); };
  window.setInterval = function (f, ...a) { return _si.call(window, wrap(f), ...a); };
  window.requestAnimationFrame = function (f) { return _raf.call(window, wrap(f)); };
  const B = window.__bekci = { lcp: 0, cls: 0, lt: 0, errors: [], disari: [] };
  addEventListener('securitypolicyviolation', (e) => { if (/^https?:/.test(e.blockedURI)) B.disari.push(e.blockedURI); });   // CSP'nin kestiği istek de bir denemedir
  try { new PerformanceObserver((l) => { const e = l.getEntries(); if (e.length) B.lcp = e[e.length - 1].startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); } catch (e) {}
  try { new PerformanceObserver((l) => { l.getEntries().forEach((x) => { if (!x.hadRecentInput) B.cls += x.value; }); }).observe({ type: 'layout-shift', buffered: true }); } catch (e) {}
  try { new PerformanceObserver((l) => { l.getEntries().forEach((x) => { B.lt += Math.max(0, x.duration - 50); }); }).observe({ type: 'longtask', buffered: true }); } catch (e) {}
  addEventListener('error', (e) => { if (!e.target || e.target === window) B.errors.push(String(e.message).slice(0, 200)); });
  addEventListener('unhandledrejection', (e) => B.errors.push('promise: ' + String(e.reason && e.reason.message || e.reason).slice(0, 200)));
})();`;
const axeSrc = AXE && existsSync(AXE) ? readFileSync(AXE, 'utf8') : null;

async function measure(base, st, page, root) {
  st.root = root;
  const { browserContextId } = await send('Target.createBrowserContext', { disposeOnDetach: true });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId: S } = await send('Target.attachToTarget', { targetId, flatten: true });
  const disari = new Set(), dinle = (m) => { if (m.sessionId === S && m.method === 'Network.requestWillBeSent') { const u = m.params.request.url; if (/^(https?|wss?):/.test(u) && !u.startsWith(base)) disari.add(new URL(u).hostname); } };
  const ev = (expression, ms = 20000) => Promise.race([send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, S).then((r) => r.result && r.result.value), sleep(ms).then(() => undefined)]);
  try {
    await send('Page.enable', {}, S);
    await send('Runtime.enable', {}, S);
    listeners.push(dinle); await send('Network.enable', {}, S);
    await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false }, S);
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: 'dark' }] }, S);
    await send('Emulation.setTimezoneOverride', { timezoneId: 'Europe/Istanbul' }, S);
    try { await send('Emulation.setLocaleOverride', { locale: 'tr-TR' }, S); } catch (e) { /* eski Chrome */ }
    await send('Page.addScriptToEvaluateOnNewDocument', { source: INIT }, S);
    st.reqs = [];
    const loaded = once('Page.loadEventFired', S, 45000);
    const t0 = Date.now();
    await send('Page.navigate', { url: base + page }, S);
    await loaded;
    const loadMs = Date.now() - t0;
    await ev('document.fonts.ready.then(() => true)');
    if (page === 'index.html') {   // giriş odası: WebGL sahnesi hazır olana kadar
      for (let i = 0; i < 120; i++) { if (await ev('!!(window.__oda && window.__oda.ready) || document.body.classList.contains("oda-yok")', 3000)) break; await sleep(500); }
      await sleep(1700);   // açılış pozlaması 1,1 sn'de tamamlanır
      // Ekran kartı yok: kareler yavaş, son kare pozlama rampasının ortasında kalmış olabilir (eski sürümlerde).
      // Bir kare daha çizdir, en az bir karenin çizildiğini ve karelerin durulduğunu gör.
      if (await ev('!!(window.__odaDebug && window.__odaDebug.invalidate)')) {
        const fr = () => ev('window.__odaDebug.frames');
        const f0 = await fr();
        await ev('(window.__odaDebug.invalidate(), true)');
        for (let i = 0; i < 40 && (await fr()) === f0; i++) await sleep(250);
        let f = await fr();
        for (let i = 0, ayni = 0; i < 40 && ayni < 2; i++) { await sleep(400); const g = await fr(); ayni = g === f ? ayni + 1 : 0; f = g; }
      }
    }
    // Ağ sakinleşsin (tembel yüklenen parçalar, veri dosyaları), sonra tembel görselleri de yükle
    const settle = async (min) => { const s = Date.now(); while (Date.now() - s < 12000) { if (st.inflight === 0 && Date.now() - st.last > 700 && Date.now() - s > min) return; await sleep(100); } };
    await settle(1200);
    await ev(`Promise.all([...document.images].map((i) => { i.loading = 'eager'; return i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 5000); }); })).then(() => true)`);
    await settle(300);
    const m = await ev('({ lcp: Math.round(__bekci.lcp), cls: +__bekci.cls.toFixed(3), lt: Math.round(__bekci.lt), errors: __bekci.errors })');
    const acilis = st.reqs.slice();   // boyut ve istek sayısı: yalnız açılışta inenler
    const tembel = TEMBEL[page], J = JSON.stringify;
    const tembelVar = !!tembel && await ev(`!!document.querySelector(${J(tembel.bolum)})`);
    if (tembelVar) {
      await ev(`(document.querySelector(${J(tembel.bolum)}).scrollIntoView({ block: 'start', behavior: 'instant' }), true)`);
      if (tembel.baslat) await ev(`(document.querySelector(${J(tembel.bolum + ' ' + tembel.baslat)}).click(), true)`);
      let hazir = false;
      for (let i = 0; i < 60 && !hazir; i++) { hazir = await ev(`!!document.querySelector(${J(tembel.hazir)})`, 3000); if (!hazir) await sleep(250); }
      if (!hazir && m) m.errors.push('Tembel bölüm hazır olmadı: ' + tembel.bolum);
      await settle(400);
      if (m) m.errors.push(...(await ev('__bekci.errors') || []).filter((e) => !m.errors.includes(e)));
    }
    // Sabitle: animasyonları bitir ya da başa al, kısa süreli durumları kaldır, canlı değerleri gizle, yazı imlecini kapat.
    // Hem taramadan önce hem çekimden hemen önce (sayfanın kendi zamanlayıcıları arada yeni bir durum açmış olabilir).
    const hide = [...(GIZLE['*'] || []), ...(GIZLE[page] || [])].join(',');
    const freeze = (dur) => ev(`(() => {
      if (${dur ? 'true' : 'false'}) window.__bekciDur = true;
      document.dispatchEvent(new CustomEvent('garage:idle', { detail: true }));
      ${JSON.stringify(GECICI)}.forEach((c) => document.querySelectorAll('.' + c).forEach((e) => e.classList.remove(c)));
      if (!document.getElementById('__bekci')) {
        const st = document.createElement('style'); st.id = '__bekci';
        st.textContent = '*,*::before,*::after{caret-color:transparent!important;transition:none!important}${hide.replace(/'/g, "\\'")}{visibility:hidden!important}${(SABIT[page] || '').replace(/'/g, "\\'")}';
        document.head.appendChild(st);
      }
      document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) { try { a.pause(); a.currentTime = 0; } catch (e2) {} } });
      window.scrollTo(0, 0);
      const raf = window.__bekciRAF || requestAnimationFrame;
      return new Promise((r) => raf(() => raf(() => r(true))));
    })()`);
    await freeze(false);
    // Erişilebilirlik (axe): sabitlenmiş hâl üzerinde (yarım kalmış bir geçiş renk karşıtlığını yanıltmasın)
    let a11y = null;
    if (axeSrc) {
      await send('Runtime.evaluate', { expression: axeSrc, returnByValue: true }, S);
      const tara = (kok) => ev(`axe.run(${kok}, { resultTypes: ['violations'], runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } })
        .then((r) => r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, url: v.helpUrl, n: v.nodes.length, targets: v.nodes.slice(0, 3).map((x) => String(x.target.join(' ')).slice(0, 120)) })))`, 60000);
      a11y = await tara('document') || [];
      // aynı kural başka sekmede ya da slaytta da çıkarsa öğeleri aynı bulguya eklenir
      const ekle = (l) => { for (const v of l || []) { const eski = a11y.find((x) => x.id === v.id), yeni = eski ? v.targets.filter((t) => !eski.targets.includes(t)) : []; if (!eski) a11y.push(v); else if (yeni.length) { eski.n += yeni.length; eski.targets.push(...yeni); } } };
      if (tembelVar && tembel.sekmeler) {
        for (const sekme of tembel.sekmeler) {
          await ev(`(document.querySelector(${J(sekme)}).click(), true)`); await sleep(900);
          for (let i = 0; i < 40 && await ev(`!!document.querySelector(${J(tembel.bolum + ' [aria-busy="true"]')})`); i++) await sleep(250);   // hesap sürerken panel soluk: bitmesini bekle
          await freeze(false);
          ekle(await tara(`document.querySelector(${J(tembel.bolum)})`));
        }
        await ev(`(document.querySelector(${J(tembel.ilk)}).click(), document.activeElement && document.activeElement.blur(), true)`); await sleep(300);
      }
      if (SUNUM[page] && await ev('!!(window.GARAGE && GARAGE.openSunum)')) {
        await ev(`GARAGE.openSunum(${J(SUNUM[page])}).then(() => true)`);
        for (let i = 0; i < 40 && !(await ev(`!!document.querySelector('.sunum.show .slayt')`)); i++) await sleep(250);
        if (!(await ev('!!(window.GarageSunum && GarageSunum.acik())')) && m) m.errors.push('Sunum açılmadı: ' + SUNUM[page]);
        for (let i = 0; i < 40; i++) {
          await sleep(120); await freeze(false);
          ekle(await tara(`document.querySelector('.sunum')`));
          const ilerledi = await ev(`(() => { const o = () => location.hash + document.querySelectorAll('.sunum .acildi').length, a = o(); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })); return o() !== a; })()`);
          if (!ilerledi) break;
        }
        await ev('(window.GarageSunum && GarageSunum.kapat(), true)'); await sleep(350);
      }
    }
    await freeze(true);   // bundan sonra sayfanın kendi zamanlayıcıları çalışmaz
    const lm = await send('Page.getLayoutMetrics', {}, S);
    const fullH = Math.min(MAXH, Math.ceil((lm.cssContentSize || lm.contentSize).height));
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: W, height: Math.max(H, fullH), scale: 1 } }, S);
    for (const u of await ev('__bekci.disari') || []) if (!u.startsWith(base)) disari.add(new URL(u).hostname);
    const sum = (k) => acilis.filter((r) => !k || r.kind === k).reduce((a, r) => a + r.gz, 0);
    const istege = tembelVar && tembel.inen ? st.reqs.slice(acilis.length).filter((r) => r.path.startsWith(tembel.inen)).reduce((a, r) => a + r.gz, 0) : 0;
    return { page, loadMs, istege, lcp: m ? m.lcp : 0, cls: m ? m.cls : 0, lt: m ? m.lt : 0, errors: m ? m.errors : [], a11y, disari: [...disari].sort(),
      bytes: { toplam: sum(), js: sum('js'), css: sum('css'), font: sum('font'), img: sum('img'), html: sum('html') }, istek: acilis.length,
      png: Buffer.from(shot.data, 'base64') };
  } finally {
    listeners.splice(listeners.indexOf(dinle) >>> 0, 1);
    try { await send('Target.closeTarget', { targetId }); } catch (e) {}
    try { await send('Target.disposeBrowserContext', { browserContextId }); } catch (e) {}
  }
}

// ------------------------------------------------------------------------------------------------- birleştirilmiş görsel (JPEG)
// Önce / sonra kırpıntılarını yan yana, başlıklarıyla tek bir JPEG'e dök (tarayıcıyla: Node'da JPEG kodlayıcı yok)
async function composite(base, dir, name, left, right, note) {
  writeFileSync(join(dir, name + '-a.png'), pngEncode(left.w, left.h, left.px));
  writeFileSync(join(dir, name + '-b.png'), pngEncode(right.w, right.h, right.px));
  const colW = 800, sc = colW / W, hh = Math.round(Math.max(left.h, right.h) * sc), totalH = hh + 46 + (note ? 30 : 0);
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#0e0f12;color:#e8e6e1;font:600 15px system-ui,sans-serif}
  .r{display:flex;gap:16px;padding:0 0 0 0}.c{width:${colW}px}.c b{display:block;height:34px;line-height:34px;padding:0 10px;color:#a9aeb6}.c b i{font-style:normal;color:#f2b33d}
  img{display:block;width:${colW}px;outline:1px solid #2a2d33}.n{height:30px;line-height:30px;padding:0 10px;color:#a9aeb6;font-weight:400}</style></head><body>
  <div class="r"><div class="c"><b>ÖNCE <i>· ana dal</i></b><img src="${name}-a.png"></div><div class="c"><b>SONRA <i>· bu PR</i></b><img src="${name}-b.png"></div></div>${note ? '<div class="n">' + note + '</div>' : ''}</body></html>`;
  writeFileSync(join(dir, name + '.html'), html);
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId: S } = await send('Target.attachToTarget', { targetId, flatten: true });
  try {
    await send('Page.enable', {}, S);
    await send('Emulation.setDeviceMetricsOverride', { width: colW * 2 + 16, height: Math.min(totalH, 4000), deviceScaleFactor: 1, mobile: false }, S);
    const l = once('Page.loadEventFired', S); await send('Page.navigate', { url: base + name + '.html' }, S); await l;
    const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80, captureBeyondViewport: true, clip: { x: 0, y: 0, width: colW * 2 + 16, height: totalH, scale: 1 } }, S);
    return Buffer.from(r.data, 'base64');
  } finally { try { await send('Target.closeTarget', { targetId }); } catch (e) {} }
}

// ------------------------------------------------------------------------------------------------- çalıştır
const kb = (b) => (b / 1024).toLocaleString('tr-TR', { maximumFractionDigits: 1 });
const dkb = (b) => (b === 0 ? '±0' : (b > 0 ? '+' : '−') + kb(Math.abs(b)));
let exit = 0;
try {
  rmSync(OUT, { recursive: true, force: true });
  for (const d of ['img', 'ss/pr', 'ss/ana', 'tmp']) mkdirSync(join(OUT, d), { recursive: true });
  const list = pages(PR, ANA);
  const anaList = ANA ? new Set(pages(ANA, PR)) : new Set();
  const sv = await serve(), stmp = await serve();
  stmp.st.root = join(OUT, 'tmp');
  const res = [];
  for (const page of list) {
    const t = Date.now();
    const pr = await measure(sv.base, sv.st, page, PR);
    writeFileSync(join(OUT, 'ss/pr', page.replace(/\//g, '_') + '.png'), pr.png);
    let ana = null;
    if (ANA && anaList.has(page)) { ana = await measure(sv.base, sv.st, page, ANA); writeFileSync(join(OUT, 'ss/ana', page.replace(/\//g, '_') + '.png'), ana.png); }
    res.push({ page, pr, ana });
    log('· ' + page.padEnd(22) + ' ' + kb(pr.bytes.toplam).padStart(7) + ' KB  ' + String(pr.istek).padStart(3) + ' istek  LCP ' + pr.lcp + ' ms  ' + ((Date.now() - t) / 1000).toFixed(1) + ' sn');
  }
  if (ANA) for (const p of anaList) if (!list.includes(p)) res.push({ page: p, pr: null, ana: { removed: true } });

  // ---- görsel fark
  for (const r of res) {
    if (!r.pr) { r.gorsel = { durum: 'kaldırıldı' }; continue; }
    if (!r.ana) { r.gorsel = { durum: ANA ? 'yeni' : 'ölçüldü' }; if (ANA) { const b = pngDecode(r.pr.png), c = crop(b, 0, Math.min(b.h, H)); r.gorsel.img = await composite(stmp.base, join(OUT, 'tmp'), r.page.replace(/\W/g, '_'), { w: c.w, h: 40, px: new Uint8Array(c.w * 40 * 4).fill(18) }, c, 'Yeni sayfa: ilk ekran'); } continue; }
    const a = pngDecode(r.ana.png), b = pngDecode(r.pr.png), cmp = compare(a, b);
    if (cmp.same) { r.gorsel = { durum: 'aynı' }; continue; }
    const M = 60, y0 = Math.max(0, cmp.top - M), lim = 1500;
    const yA = Math.min(a.h, cmp.botA + M), yB = Math.min(b.h, cmp.botB + M);
    const cutA = Math.min(yA, y0 + lim), cutB = Math.min(yB, y0 + lim);
    const eq = cmp.botA === cmp.botB && a.h === b.h;
    const left = crop(a, y0, cutA), right = highlight(crop(b, y0, cutB), crop(a, y0, cutB <= a.h ? cutB : cutA), eq && cutA === cutB);
    const pct = cmp.changed / (b.w * Math.max(a.h, b.h)) * 100;   // sayfa kısaldıysa eski boyuna göre: %100'ü aşmasın
    const note = (eq ? 'Kırmızı: değişen pikseller. ' : 'Sayfa boyu değişti (' + a.h + ' → ' + b.h + ' px). ') + 'Bölge: ' + cmp.top + '–' + Math.max(cmp.botA, cmp.botB) + ' px' + ((yA > cutA || yB > cutB) ? ' (ilk ' + lim + ' px gösteriliyor)' : '');
    r.gorsel = { durum: 'değişti', yuzde: +pct.toFixed(2), bolge: [cmp.top, Math.max(cmp.botA, cmp.botB)], boy: [a.h, b.h] };
    r.gorsel.img = await composite(stmp.base, join(OUT, 'tmp'), r.page.replace(/\W/g, '_'), left, right, note);
  }
  for (const r of res) if (r.gorsel && r.gorsel.img) { r.gorsel.dosya = r.page.replace(/\//g, '_').replace(/\.html$/, '') + '.jpg'; writeFileSync(join(OUT, 'img', r.gorsel.dosya), r.gorsel.img); delete r.gorsel.img; }

  // ---- bütçe
  const BF = join(ROOT, 'scripts/butce.json');
  const butce = existsSync(BF) ? JSON.parse(readFileSync(BF, 'utf8')) : { varsayilan: {}, sayfalar: {} };
  const asim = [], uyari = [];
  const butceOf = (page) => ({ ...(butce.varsayilan || {}), ...((butce.sayfalar || {})[page] || {}) });
  for (const r of res) {
    if (!r.pr) continue;
    const b = butceOf(r.page);
    const chk = (ad, val, lim, birim, sert) => { if (lim != null && val > lim) (sert ? asim : uyari).push({ page: r.page, ad, val, lim, birim }); };
    chk('toplam', r.pr.bytes.toplam / 1024, b.toplam_kb, 'KB', true);
    chk('JS', r.pr.bytes.js / 1024, b.js_kb, 'KB', true);
    chk('CSS', r.pr.bytes.css / 1024, b.css_kb, 'KB', true);
    chk('istek', r.pr.istek, b.istek, '', true);
    chk('.NET (istek üzerine)', r.pr.istege / 1024, b.dotnet_kb, 'KB', true);
    chk('LCP', r.pr.lcp, b.lcp_ms, 'ms', false);
    chk('CLS', r.pr.cls, b.cls, '', false);
    chk('uzun görev', r.pr.lt, b.uzun_gorev_ms, 'ms', false);
  }
  if (asim.length) exit = 1;

  // ---- erişilebilirlik
  const SERT = new Set(['serious', 'critical']);
  const yeniA11y = [], tumA11y = [];
  for (const r of res) {
    if (!r.pr || !r.pr.a11y) continue;
    const anaIds = new Set(((r.ana && r.ana.a11y) || []).map((v) => v.id));
    for (const v of r.pr.a11y) { tumA11y.push({ page: r.page, ...v }); if (SERT.has(v.impact) && (!ANA || !anaIds.has(v.id))) yeniA11y.push({ page: r.page, ...v }); }
  }
  if (yeniA11y.length) exit = 1;

  // ---- gizlilik: izinli olmayan dış adresler
  const izinsiz = res.filter((r) => r.pr).map((r) => ({ page: r.page, l: r.pr.disari.filter((h) => !(DISARI[r.page] || []).includes(h)) })).filter((x) => x.l.length);
  if (izinsiz.length) exit = 1;

  // ---- rapor
  const degisen = res.filter((r) => r.gorsel && ['değişti', 'yeni', 'kaldırıldı'].includes(r.gorsel.durum));
  const jsErr = res.filter((r) => r.pr && r.pr.errors && r.pr.errors.length);
  const L = [];
  L.push('<!-- garage-bekci -->');
  L.push('## Bekçi raporu');
  L.push('');
  L.push('| | Sonuç |');
  L.push('|---|---|');
  L.push('| **Görünüm** | ' + (!ANA ? 'karşılaştırma yok (ana dal derlemesi verilmedi)' : degisen.length ? degisen.length + ' sayfada değişiklik var, ' + (res.length - degisen.length) + ' sayfa aynı' : 'hiçbir sayfada görünür değişiklik yok ✓') + ' |');
  L.push('| **Bütçe** | ' + (asim.length ? '✗ ' + asim.length + ' sınır aşıldı' : '✓ hepsi sınırın altında') + (uyari.length ? ' · ' + uyari.length + ' uyarı' : '') + ' |');
  L.push('| **Erişilebilirlik** | ' + (!axeSrc ? 'taranmadı' : yeniA11y.length ? '✗ ' + yeniA11y.length + ' yeni ciddi sorun' : '✓ yeni ciddi sorun yok') + (axeSrc && tumA11y.length ? ' · toplam ' + tumA11y.length + ' bulgu' : '') + ' |');
  L.push('| **Gizlilik** | ' + (izinsiz.length ? '✗ ' + izinsiz.length + ' sayfa kendiliğinden dışarı bağlanıyor' : '✓ hiçbir sayfa izinsiz dışarı bağlanmıyor') + ' |');
  L.push('| **Betik hataları** | ' + (jsErr.length ? '✗ ' + jsErr.map((r) => r.page).join(', ') : '✓ yok') + ' |');
  L.push('');
  if (asim.length || uyari.length) {
    L.push('### Bütçe');
    for (const x of [...asim, ...uyari]) L.push('- ' + (asim.includes(x) ? '✗' : '⚠') + ' `' + x.page + '` ' + x.ad + ': **' + (x.birim === 'KB' ? kb(x.val * 1024) : x.val) + ' ' + x.birim + '** (sınır ' + x.lim + ' ' + x.birim + ')');
    L.push('');
  }
  if (yeniA11y.length) {
    L.push('### Yeni erişilebilirlik sorunları');
    for (const v of yeniA11y) L.push('- `' + v.page + '` **' + v.id + '** (' + v.impact + ', ' + v.n + ' öğe): ' + v.help + ' — örnek: `' + (v.targets[0] || '') + '` · [açıklama](' + v.url + ')');
    L.push('');
  }
  if (izinsiz.length) {
    L.push('### İzinsiz dış bağlantılar');
    for (const x of izinsiz) L.push('- ✗ `' + x.page + '`: ' + x.l.map((h) => '`' + h + '`').join(', ') + ' (ziyaretçi bir şeye basmadan)');
    L.push('');
  }
  if (jsErr.length) {
    L.push('### Betik hataları');
    for (const r of jsErr) for (const e of r.pr.errors) L.push('- `' + r.page + '`: ' + e.replace(/\|/g, '\\|'));
    L.push('');
  }
  L.push('<details><summary>Sayfa sayfa ölçümler</summary>');
  L.push('');
  L.push('| Sayfa | Görünüm | Toplam (gz) | JS (gz) | CSS (gz) | İstek | LCP* | CLS |');
  L.push('|---|---|--:|--:|--:|--:|--:|--:|');
  for (const r of res) {
    if (!r.pr) { L.push('| `' + r.page + '` | kaldırıldı | | | | | | |'); continue; }
    const d = (k) => (r.ana && r.ana.bytes ? ' (' + dkb(r.pr.bytes[k] - r.ana.bytes[k]) + ')' : '');
    L.push('| `' + r.page + '` | ' + r.gorsel.durum + (r.gorsel.yuzde != null ? ' (%' + r.gorsel.yuzde.toLocaleString('tr-TR') + ')' : '') + ' | ' + kb(r.pr.bytes.toplam) + ' KB' + d('toplam') + ' | ' + kb(r.pr.bytes.js) + d('js') + ' | ' + kb(r.pr.bytes.css) + d('css') + ' | ' + r.pr.istek + ' | ' + (butceOf(r.page).lcp_ms === null ? '—' : r.pr.lcp + ' ms') + ' | ' + r.pr.cls + ' |');
  }
  L.push('');
  for (const r of res) if (r.pr && r.pr.istege) { L.push('`' + r.page + '`: “Başlat” deyince ayrıca **' + kb(r.pr.istege) + ' KB** .NET iner (sınır ' + butceOf(r.page).dotnet_kb + ' KB); yukarıdaki toplama dahil değil.'); L.push(''); }
  L.push('*LCP bu makinede ölçülür (ekran kartı yok); karşılaştırma için bilgi amaçlı. Giriş odasının 3B sahnesi burada işlemcide çizildiği için orada ölçülmez (—).');
  L.push('</details>');
  L.push('');
  if (ANA && degisen.length) {
    L.push('### Değişen sayfalar');
    for (const r of degisen) {
      L.push('<details' + (degisen.length <= 3 ? ' open' : '') + '><summary><b>' + r.page + '</b> — ' + r.gorsel.durum + (r.gorsel.bolge ? ', ' + r.gorsel.bolge[0] + '–' + r.gorsel.bolge[1] + ' px arası' : '') + '</summary>');
      L.push('');
      if (r.gorsel.dosya) L.push('![' + r.page + '](' + '{{IMG}}/' + r.gorsel.dosya + ')');
      L.push('');
      L.push('</details>');
    }
    L.push('');
  }
  if (axeSrc && tumA11y.length) {
    L.push('<details><summary>Tüm erişilebilirlik bulguları (' + tumA11y.length + ')</summary>');
    L.push('');
    for (const v of tumA11y) L.push('- `' + v.page + '` ' + v.id + ' (' + v.impact + ', ' + v.n + '): ' + v.help);
    L.push('</details>');
    L.push('');
  }
  L.push('<sub>Bekçi: 1440×900, hareket azaltılmış, saat sabit, dış ağ kapalı. Görsel fark PR’ı kırmızı yapmaz; bütçe, yeni ciddi erişilebilirlik sorunu ve izinsiz dış bağlantı yapar. Sınırlar: <code>scripts/butce.json</code>.</sub>');
  writeFileSync(join(OUT, 'rapor.md'), L.join('\n') + '\n');
  writeFileSync(join(OUT, 'rapor.json'), JSON.stringify({ ana: !!ANA, asim, uyari, yeniA11y, izinsiz, sayfalar: res.map((r) => ({ page: r.page, gorsel: r.gorsel, pr: r.pr && { ...r.pr, png: undefined }, ana: r.ana && r.ana.bytes ? { bytes: r.ana.bytes, istek: r.ana.istek, lcp: r.ana.lcp, cls: r.ana.cls } : null })) }, null, 1));
  if (process.env.GITHUB_STEP_SUMMARY) { try { writeFileSync(process.env.GITHUB_STEP_SUMMARY, L.join('\n').replace(/\{\{IMG\}\}\/\S+\)/g, ')') + '\n', { flag: 'a' }); } catch (e) {} }
  rmSync(join(OUT, 'tmp'), { recursive: true, force: true });
  log((exit ? '✗' : '✓') + ' bekçi: ' + res.length + ' sayfa · görünüm ' + (ANA ? degisen.length + ' değişti' : '—') + ' · bütçe ' + (asim.length ? asim.length + ' aşım' : 'tamam') + ' · erişilebilirlik ' + (axeSrc ? (yeniA11y.length ? yeniA11y.length + ' yeni sorun' : 'tamam') : 'atlandı') + ' → ' + relative(process.cwd(), join(OUT, 'rapor.md')));
  for (const s of [sv, stmp]) s.srv.close();
} catch (e) {
  console.error('✗ bekçi çalışamadı: ' + (e && e.stack || e));
  exit = 2;
} finally {
  try { ws.close(); } catch (e) {}
  proc.kill('SIGKILL');
  try { rmSync(prof, { recursive: true, force: true }); } catch (e) {}
}
process.exit(exit);
