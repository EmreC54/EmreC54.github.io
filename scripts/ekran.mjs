// Garage — ekran görüntüleri: açılış monitöründeki kareleri ve paylaşım görselini (og.jpg) otomatik çeker.
//   node scripts/ekran.mjs [_site]            → _site/assets/screen/{,en/}bay1-4.webp ve _site/assets/img/og.jpg
//   node scripts/ekran.mjs [_site] --kaynak   → ayrıca kaynak klasöre de yazar (assets/screen/, assets/img/og.jpg)
// Yayınla iş akışında build'den sonra çalışır: site değiştikçe monitördeki kareler de güncel kalır.
// Chrome yoksa sessizce atlar (site eski/var olan karelerle çalışır; kare yoksa monitör açılış ekranında bekler).
// Bağımlılık yok: Chrome'u DevTools protokolüyle (Node 22'deki yerleşik WebSocket) yönetir.
import { spawn, execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, copyFileSync } from 'node:fs';
import { join, extname, resolve, dirname, normalize, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) || join(ROOT, '_site'));
const TO_SRC = process.argv.includes('--kaynak');
// Sayfa 1440 px genişlikte açılır (monitörde yazılar okunaklı büyüklükte) ve 1,875 kat yoğunlukta çekilir:
// 2700×1446 piksel. Büyük ve retina ekranlarda monitör ve monitöre dalış animasyonu net görünür.
const W = 1440, H = 771, DSF = 1.875;
const log = (m) => console.log(m);

const chrome = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].find((b) => { try { execSync('command -v ' + b, { stdio: 'ignore' }); return true; } catch (e) { return false; } });
if (!chrome || process.env.EKRAN === '0') { log('· ekran görüntüleri atlandı (' + (chrome ? 'EKRAN=0' : 'Chrome yok') + ')'); process.exit(0); }
if (typeof WebSocket === 'undefined') { log('· ekran görüntüleri atlandı (Node 22+ gerekli)'); process.exit(0); }
if (!existsSync(join(OUT, 'garaj.html'))) { console.error('✗ ' + OUT + '/garaj.html yok — önce node scripts/build.mjs'); process.exit(1); }

// ---- 1) _site için küçük bir sunucu (GitHub Pages gibi: klasör → index.html)
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.xml': 'application/xml', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain' };
const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = normalize(join(OUT, p));
  if (!f.startsWith(OUT + sep) || !existsSync(f)) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream', 'access-control-allow-origin': '*' });
  res.end(readFileSync(f));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = 'http://localhost:' + server.address().port + '/';

// ---- 2) Chrome + DevTools bağlantısı
const prof = mkdtempSync(join(tmpdir(), 'garage-ekran-'));
const proc = spawn(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--mute-audio', '--no-first-run', '--remote-debugging-port=0',
  '--user-data-dir=' + prof, '--window-size=' + W + ',' + H, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((ok, no) => {
  let buf = ''; const t = setTimeout(() => no(new Error('Chrome açılmadı')), 20000);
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
const once = (method, sessionId, ms = 15000) => new Promise((ok) => {
  const t = setTimeout(() => { listeners.splice(listeners.indexOf(f), 1); ok(null); }, ms);
  const f = (m) => { if (m.method === method && m.sessionId === sessionId) { clearTimeout(t); listeners.splice(listeners.indexOf(f), 1); ok(m.params); } };
  listeners.push(f);
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId: S } = await send('Target.attachToTarget', { targetId, flatten: true });
await send('Page.enable', {}, S);
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DSF, mobile: false }, S);
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: 'dark' }] }, S);
const go = async (url) => { const l = once('Page.loadEventFired', S); await send('Page.navigate', { url }, S); await l; };
const evalJs = (expression) => send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, S).then((r) => r.result && r.result.value);
const shot = async (format, quality) => Buffer.from((await send('Page.captureScreenshot', { format, quality, captureBeyondViewport: false }, S)).data, 'base64');

const write = (rel, buf) => {
  for (const dir of TO_SRC ? [OUT, ROOT] : [OUT]) { const f = join(dir, rel); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, buf); }
};

// ---- 3) Monitör kareleri: her dil için dört kapı ayrı ayrı açık
let n = 0, bay2 = null;
try {
  for (const lang of ['tr', 'en']) {
    await go(BASE + 'offline.html');
    // tek seferlik ipuçları/tanıtımlar kapalı, dil sabit; ziyaret sayacı localhost'ta zaten çalışmaz
    await evalJs(`localStorage.setItem('garage-lang', '${lang}'); localStorage.setItem('garage-notrack', '1'); true`);
    for (let i = 1; i <= 4; i++) {
      await go(BASE + 'garaj.html?ekran=' + i + '#bay-0' + i);
      await evalJs('document.fonts.ready.then(() => true)');
      await evalJs(`(() => { const b = document.getElementById('bay-0${i}'); if (b && !b.classList.contains('open')) location.hash = '#bay-0${i}'; return true; })()`);
      await sleep(1600);   // ağır görseller ve hava durumu
      await evalJs('window.scrollTo(0, 0); new Promise((r) => setTimeout(() => r(true), 250))');
      const buf = await shot('webp', 84);
      write('assets/screen/' + (lang === 'en' ? 'en/' : '') + 'bay' + i + '.webp', buf);
      if (lang === 'tr' && i === 2) bay2 = buf;
      n++;
    }
  }

  // ---- 4) Paylaşım görseli (og.jpg): sol tarafta ad ve unvan, sağda garajın ekran görüntüsü
  const K = createRequire(import.meta.url)(join(ROOT, 'assets/js/kisilik.js'));
  const ic = JSON.parse(readFileSync(join(ROOT, 'icerik.json'), 'utf8'));
  if (ic.kisi && bay2) {
    const f = new Map(Object.entries(Object.fromEntries(K.forms(ic.kisi)))), esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const name = f.get('AD’gen') || ic.kisi.ad.toLocaleUpperCase('tr');
    const role = [ic.profile && ic.profile.role && (ic.profile.role.en || ic.profile.role.tr), ic.profile && ic.profile.company].filter(Boolean).join(' · ');
    const tools = (ic.toolbox || []).flatMap((d) => (d.tools || []).map((t) => t.name)).slice(0, 6).join(' · ');
    const words = name.split(' '), last = words.pop();
    const font = (n) => 'data:font/woff;base64,' + readFileSync(join(OUT, 'assets/fonts', n)).toString('base64');
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@font-face{font-family:B;src:url(${font('BigShoulders-Bold.woff')})}@font-face{font-family:M;src:url(${font('JetBrainsMono-Regular.woff')})}@font-face{font-family:I;src:url(${font('Inter-Regular.woff')})}
html,body{margin:0;width:1200px;height:630px;overflow:hidden;background:#0d0e11;color:#f3f1ea}
.bg{position:absolute;inset:0;background:radial-gradient(60% 80% at 10% 10%,rgba(242,179,61,.12),transparent 60%),linear-gradient(#16181c,#0b0c0f)}
.l{position:absolute;left:72px;top:120px;width:560px}
.k{font:18px M;color:#f2b33d;letter-spacing:.08em;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
h1{margin:26px 0 0;font:700 ${name.length > 20 ? 78 : 96}px/.98 B;text-transform:uppercase}
h1 span{color:#f6c35a;text-shadow:0 0 28px rgba(242,179,61,.45)}
.t{margin-top:30px;font:22px I;color:#c8cbd0}
.u{position:absolute;left:72px;bottom:46px;font:20px M;color:#4fd18b}.u:before{content:'';display:inline-block;width:10px;height:10px;border-radius:50%;background:#4fd18b;margin-right:12px;vertical-align:2px}
.s{position:absolute;left:640px;top:92px;width:760px;height:407px;border-radius:12px;background:url(data:image/webp;base64,${bay2.toString('base64')}) 0 0/100% 100%;
  transform:perspective(1600px) rotateY(-14deg) rotateX(3deg);box-shadow:0 30px 80px rgba(0,0,0,.6),0 0 0 1px rgba(255,255,255,.08)}
.z{position:absolute;left:0;right:0;bottom:0;height:16px;background:repeating-linear-gradient(135deg,#f2b33d 0 18px,#121316 18px 36px)}
</style></head><body><div class="bg"></div><div class="s"></div><div class="l"><div class="k">// ${esc(role)}</div>
<h1>${esc(words.join(' '))} ${esc(last)} <span>GARAJI</span></h1><div class="t">${esc(tools)}</div></div>
<div class="u">${esc(ic.kisi.site || '')}</div><div class="z"></div></body></html>`;
    await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false }, S);
    await go('about:blank');
    await send('Page.setDocumentContent', { frameId: (await send('Page.getFrameTree', {}, S)).frameTree.frame.id, html }, S);
    await evalJs('document.fonts.ready.then(() => new Promise((r) => setTimeout(() => r(true), 300)))');
    write('assets/img/og.jpg', await shot('jpeg', 88));
    n++;
  }
  log('✓ ' + n + ' ekran görüntüsü çekildi' + (TO_SRC ? ' (kaynağa da yazıldı)' : '') + '.');
} catch (e) {
  console.error('! ekran görüntüleri çekilemedi: ' + e.message + ' — site var olan karelerle yayınlanır.');
} finally {
  try { ws.close(); } catch (e) {}
  proc.kill('SIGKILL'); server.close();
  try { rmSync(prof, { recursive: true, force: true }); } catch (e) {}
}
