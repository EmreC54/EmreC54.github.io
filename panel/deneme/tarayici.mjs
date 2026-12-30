// Uçtan uca deneme: gerçek sitede bir ziyaretçi gibi gezilir; kaydın Arka Ofis'e düştüğüne, kilidin yalnız tanıtılmış cihaza açıldığına
// ve panelin dokuz ekranının hatasız çalıştığına bakılır. Bağımlılık yok: Chrome, DevTools protokolüyle yönetilir (Node 22+).
//
//   config.js → analytics.ofis: 'http://localhost:8787' yazılıp site derlenir (OG=0 node scripts/build.mjs), sonra:
//   node panel/deneme/tarayici.mjs                                  → deneme/sunucu.mjs ile
//   node panel/deneme/tarayici.mjs --panel http://localhost:8787    → çalışan bir sunucuyla (GitHub'daki Kontrol işinde: wrangler dev)
// Başka seçenekler: --site _site klasörü, --resim klasör (ekran görüntüleri)
import { spawn, execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { join, extname, resolve, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const KOK = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), arg = process.argv.slice(2), sec = (k, d) => { const i = arg.indexOf('--' + k); return i >= 0 ? arg[i + 1] : d; };
const SITEDIR = resolve(sec('site', join(KOK, '_site'))), RESIM = sec('resim', ''), KAPI = 8788, SITE = 'http://localhost:' + KAPI, KOD = 'deneme-kodu', uyu = (ms) => new Promise((r) => setTimeout(r, ms));
if (!existsSync(join(SITEDIR, 'cv.html'))) { console.error('✗ ' + SITEDIR + ' yok: önce node scripts/build.mjs'); process.exit(2); }
const PANEL = sec('panel', ''); if (!readFileSync(join(SITEDIR, 'config.js'), 'utf8').includes("ofis: '" + (PANEL || 'http://localhost:8787') + "'")) { console.error('✗ Site, analytics.ofis bu panelin adresi olacak biçimde derlenmemiş'); process.exit(2); }

// ---- site (GitHub Pages gibi: /api herkese açık) ve panel
const TIP = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.xml': 'application/xml', '.wasm': 'application/wasm' };
const site = createServer((q, r) => { let p = decodeURIComponent(new URL(q.url, SITE).pathname); if (p.endsWith('/')) p += 'index.html'; let f = join(SITEDIR, p); if (!extname(f) && existsSync(f + '.html')) f += '.html'; if (!f.startsWith(SITEDIR) || !extname(f) || !existsSync(f)) { r.writeHead(404, { 'Content-Type': 'text/html' }).end(readFileSync(join(SITEDIR, '404.html'))); return; } r.writeHead(200, { 'Content-Type': TIP[extname(f)] || 'application/octet-stream', 'Access-Control-Allow-Origin': '*' }).end(readFileSync(f)); });
await new Promise((ok) => { site.listen(KAPI, 'localhost', ok); });
let yerel = null; if (!PANEL) { const { baslat } = await import('./sunucu.mjs'); yerel = await baslat({ kapi: 8787, env: { SITE, KURULUM_KODU: KOD } }); } const P = PANEL || yerel.adres;

// ---- Chrome
const krom = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].find((b) => { try { execSync('command -v ' + b, { stdio: 'ignore' }); return true; } catch (e) { return false; } }); if (!krom) { console.error('✗ Chrome bulunamadı'); process.exit(2); }
const prof = mkdtempSync(join(tmpdir(), 'ofis-')), is = spawn(krom, ['--headless=new', '--no-sandbox', '--no-first-run', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--window-size=1440,900', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const ws = new WebSocket(await new Promise((ok, no) => { let s = ''; setTimeout(() => no(new Error('Chrome açılmadı')), 3e4).unref(); is.stderr.on('data', (d) => { s += d; const m = /DevTools listening on (ws:\S+)/.exec(s); if (m) ok(m[1]); }); })); await new Promise((r) => { ws.onopen = r; });
let no = 0; const bek = new Map(), din = []; ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { const b = bek.get(m.id); bek.delete(m.id); if (m.error) b[1](new Error(b[2] + ': ' + m.error.message)); else b[0](m.result); } else din.forEach((f) => f(m)); };
const cdp = (y, p, s) => new Promise((ok, red) => { bek.set(++no, [ok, red, y]); ws.send(JSON.stringify({ id: no, method: y, params: p || {}, sessionId: s })); });
const sorunlar = [];
async function sekme(ad, { ua, ziyaretci, izinli = [] } = {}) {
  const { browserContextId } = await cdp('Target.createBrowserContext'), { targetId } = await cdp('Target.createTarget', { url: 'about:blank', browserContextId }), { sessionId: S } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  din.push((m) => { if (m.sessionId !== S) return; const t = m.method === 'Runtime.exceptionThrown' ? (m.params.exceptionDetails.exception || {}).description || m.params.exceptionDetails.text : m.method === 'Log.entryAdded' && m.params.entry.level === 'error' ? m.params.entry.text + ' ' + (m.params.entry.url || '') : ''; if (t && !izinli.some((r) => r.test(t))) sorunlar.push(ad + ': ' + t.slice(0, 300)); });
  for (const y of ['Page.enable', 'Runtime.enable', 'Log.enable']) await cdp(y, {}, S); await cdp('Emulation.setTimezoneOverride', { timezoneId: 'Europe/Istanbul' }, S); if (ua) await cdp('Emulation.setUserAgentOverride', { userAgent: ua, acceptLanguage: 'tr-TR' }, S);
  if (ziyaretci) await cdp('Page.addScriptToEvaluateOnNewDocument', { source: "Object.defineProperty(Navigator.prototype,'webdriver',{get:()=>false})" }, S);   // yoksa kayıt robot sayılır
  const ev = async (k) => { const r = await cdp('Runtime.evaluate', { expression: k, awaitPromise: true, returnByValue: true, userGesture: true }, S); if (r.exceptionDetails) throw new Error(ad + ': ' + k.slice(0, 120) + ' → ' + ((r.exceptionDetails.exception || {}).description || '').slice(0, 300)); return r.result.value; };
  const ol = async (k, ne, ms = 8e3) => { const b = Date.now(); for (;;) { let v; try { v = await ev(k); } catch (e) { v = 0; } if (v) return v; if (Date.now() - b > ms) throw new Error(ad + ': ' + (ne || k) + ' olmadı'); await uyu(60); } };
  const tikla = async (s) => { const r = await ol('(()=>{const e=' + (s.startsWith('(') ? s : 'document.querySelector(' + JSON.stringify(s) + ')') + ';if(!e)return 0;e.scrollIntoView({block:"center",behavior:"instant"});const q=e.getBoundingClientRect();return q.width?[q.left+q.width/2,q.top+q.height/2]:0})()', s + ' bulunamadı'); for (const type of ['mousePressed', 'mouseReleased']) await cdp('Input.dispatchMouseEvent', { type, x: r[0], y: r[1], button: 'left', clickCount: 1 }, S); };
  return { S, ev, ol, tikla, kapat: () => cdp('Target.closeTarget', { targetId }), git: async (u) => { await cdp('Page.navigate', { url: u }, S); await ol('document.readyState==="complete"&&location.href.startsWith(' + JSON.stringify(u.split('?')[0]) + ')', u + ' yüklenmedi', 2e4); }, yaz: async (s, m) => { await ol('!!document.querySelector(' + JSON.stringify(s) + ')', s); await ev('document.querySelector(' + JSON.stringify(s) + ').focus()'); await cdp('Input.insertText', { text: m }, S); }, tus: async (key) => { for (const type of ['keyDown', 'keyUp']) await cdp('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: { Enter: 13, Escape: 27 }[key], text: type === 'keyDown' && key === 'Enter' ? '\r' : undefined }, S); }, resim: async (f) => { if (!RESIM) return; mkdirSync(RESIM, { recursive: true }); writeFileSync(join(RESIM, f + '.png'), Buffer.from((await cdp('Page.captureScreenshot', {}, S)).data, 'base64')); } };
}
let sayac = 0; const tamam = (m) => { sayac++; console.log('  ✓ ' + m); }, bekle = (v, m) => { if (!v) throw new Error(m); };
const http = async (y, o) => { const r = await fetch(P + y, o); return { d: r.status, h: r.headers, g: await r.text() }; };

let sonuc = 0, p;
try {
  console.log('Kapı (tarayıcısız)');
  bekle((await http('/api/durum')).g.includes('"girdi":false'), 'durum'); for (const y of ['veri', 'ayar', 'guvenlik', 'push/anahtar', 'canli']) { const d = (await http('/api/' + y)).d; bekle(d === 401 || (y === 'canli' && d >= 400), y + ' oturumsuz ' + d); } tamam('oturumsuz istek veri alamıyor');
  bekle((await http('/api/cikis', { method: 'POST', headers: { Origin: 'https://kotu.example' }, body: '{}' })).d === 403, 'yabancı kaynak'); tamam('başka siteden gelen istek reddediliyor');
  bekle((await http('/t')).d === 405, '/t GET'); bekle((await http('/t', { method: 'POST', headers: { Origin: 'https://kotu.example' }, body: '{}' })).d === 403, '/t yabancı'); tamam('kayıt kapısı yalnız siteye açık');
  const ana = await http('/'); bekle(/default-src 'none'/.test(ana.h.get('content-security-policy') || '') && /noindex/.test(ana.h.get('x-robots-tag') || ''), 'güvenlik başlıkları'); bekle((await http('/src/ofis.js')).d === 404 && (await http('/wrangler.jsonc')).d === 404, 'kaynak dosyaları'); tamam('güvenlik başlıkları var, sunucu dosyaları görünmüyor');

  console.log('Kurulum ve giriş'); const DIS = [/ERR_NAME_NOT_RESOLVED|ERR_INTERNET_DISCONNECTED|ERR_FAILED|gunluk\.json/];
  p = await sekme('panel', { izinli: [...DIS, /status of 401/] }); await cdp('WebAuthn.enable', {}, p.S); const kilit = { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }, { authenticatorId: A } = await cdp('WebAuthn.addVirtualAuthenticator', { options: kilit }, p.S);
  const icerde = () => p.ol('document.querySelector("#kepenk").classList.contains("acik")', 'kepenk açılmadı');
  await p.git(P + '/'); await p.yaz('#kodG', 'yanlis-kod'); await p.tikla('#kapi .ana'); await p.ol('/Kod doğru değil/.test(document.querySelector("#kapi").textContent)', 'yanlış kod uyarısı'); tamam('yanlış kurulum kodu kabul edilmiyor');
  await p.yaz('#kodG', KOD); await p.tikla('#kapi .ana'); await icerde(); await uyu(700); await p.resim('1-bos'); tamam('doğru kodla cihaz tanıtılıyor ve kepenk açılıyor');

  console.log('Başvuru bağlantısı'); const ekran = (e) => p.tikla('[data-ekran="' + e + '"]');
  await ekran('baglantilar'); await p.yaz('#bagAd', 'Deneme başvurusu'); await p.tikla('#bagForm .ana'); const adres = await p.ol('(document.querySelector(".yeni code")||{}).textContent', 'bağlantı'); bekle(new RegExp('^' + SITE + '/cv\\.html\\?b=[a-z0-9]{5}$').test(adres), 'bağlantı biçimi: ' + adres); tamam('bağlantı oluşturuluyor: ' + adres.slice(SITE.length));

  console.log('Sitede bir ziyaret'); await ekran('canli');
  const z = await sekme('site', { ziyaretci: 1, ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0', izinli: [...DIS, /open-meteo|status of 404/] });
  await z.git(adres); await z.ol('!location.search', 'kod adres çubuğundan silinmedi'); tamam('kod adres çubuğunda kalmıyor');
  await p.ol('/CV<\\/b> sayfasını açtı/.test(document.querySelector("#akisL").innerHTML)', 'CV açılışı canlı akışa düşmedi'); await p.ol('document.querySelector("#kacKisi").textContent==="1"', 'canlı sayaç'); await uyu(500); await p.resim('2-canli'); tamam('CV açılır açılmaz canlı ekrana düşüyor');
  await z.git(SITE + '/kontrol-odasi.html'); await z.ev('document.querySelector("#kuyrukLab").scrollIntoView({behavior:"instant"})'); await z.ol('document.querySelector("#kuyrukLab [role=tabpanel]:not([hidden]) [data-alan=ozet]").textContent', 'laboratuvar açılmadı'); await z.tikla('#labT-zehir'); await z.tikla('([...document.querySelectorAll("#lab-zehir [data-ayar] [data-v]")].find((b)=>b.getAttribute("aria-pressed")!=="true"&&b.getAttribute("aria-checked")!=="true"))');
  await p.ol('/“Kuyruk: Zehirli mesaj” deneyini çalıştırdı/.test(document.querySelector("#akisL").textContent)', 'deney olayı', 1e4); tamam('çalıştırılan deney akışta'); await z.ev('GARAGE.okundu(document.querySelector("details.ders").dataset.ders)');
  await p.ol('/dersini bitirdi/.test(document.querySelector("#akisL").textContent)', 'ders olayı', 1e4); tamam('okunan ders akışta');
  await z.git(SITE + '/yok-boyle-sayfa'); await p.ol('/Olmayan bir adrese geldi/.test(document.querySelector("#akisL").textContent)', '404 olayı', 1e4); tamam('olmayan sayfa kaydediliyor');
  await uyu(1500); await z.kapat(); await p.ol('/siteden ayrıldı/.test(document.querySelector("#akisL").textContent)&&document.querySelector("#kacKisi").textContent==="0"', 'çıkış', 2e4); await p.resim('2-cikis'); tamam('sekmeyi kapatınca canlı listeden düşüyor');

  console.log('Ekranlar'); await ekran('ziyaretler'); await p.ol('document.querySelectorAll(".zr[data-ziyaret]").length===1', 'ziyaret listesinde tek satır'); await p.tikla('.zr[data-ziyaret]'); const c = await p.ol('!document.querySelector("#cekmece").hidden&&document.querySelector("#cekmece").textContent', 'çekmece');
  for (const m of ['Deneme başvurusu', 'CV', 'Kontrol Odası', 'Olmayan bir adrese geldi: /yok-boyle-sayfa', 'Edge', 'Windows']) bekle(c.includes(m), 'çekmecede yok: ' + m); await uyu(300); await p.resim('3-ziyaret'); tamam('ziyaretin yolu, bağlantısı ve cihazı doğru'); await p.tus('Escape');
  for (const [e, m] of [['genel', '1 ziyaret'], ['baglantilar', 'açıldı'], ['icerik', 'Kontrol Odası'], ['hiz', 'Sayfa sayfa'], ['yayin', 'Yayın geçmişi'], ['uyarilar', 'Tarayıcı bildirimi'], ['guvenlik', 'cihaz tanıtıldı'], ['canli', 'Akış']]) { await ekran(e); await p.ol('document.querySelector("#ekran").textContent.includes(' + JSON.stringify(m) + ')', e + ' ekranında "' + m + '"'); bekle(await p.ev('document.documentElement.scrollWidth<=innerWidth'), e + ' yatay taşıyor'); await p.resim('4-' + e); } tamam('sekiz ekran da doluyor ve taşmıyor');
  await ekran('genel'); await p.tikla('.hrt [data-suz]'); await p.ol('document.querySelectorAll("#suzgec .cip").length===1', 'haritadan süzgeç'); await p.tikla('#suzgec .cip'); await p.ol('!document.querySelector("#suzgec .cip")', 'süzgeç kalkmadı'); tamam('haritaya tıklayınca her şey süzülüyor');
  await p.tikla('#araAc'); await p.yaz('#araGir', 'gizli'); await p.tus('Enter'); await p.ol('document.querySelector("#baslik").textContent==="Güvenlik ve gizlilik"', 'arama'); tamam('Ctrl K araması götürüyor');

  console.log('Ayarlar, kilit, silme'); await ekran('uyarilar'); await p.tikla('[data-anahtar="u|ozet"]'); await p.ol('document.querySelector("[data-anahtar=\\"u|ozet\\"]").getAttribute("aria-checked")==="true"', 'anahtar'); await uyu(300); await p.git(P + '/#uyarilar'); await icerde(); await p.ol('document.querySelector("[data-anahtar=\\"u|ozet\\"]")?.getAttribute("aria-checked")==="true"', 'ayar kalıcı değil'); tamam('ayar yenilemeden sonra duruyor');
  await p.tikla('[data-is2="kilitle"]'); await p.ol('!document.querySelector("#kepenk").classList.contains("acik")&&!!document.querySelector("#ac")', 'kilitlenmedi'); bekle(await p.ev('fetch("/api/veri").then(r=>r.status)') === 401, 'kilitliyken veri geldi'); await uyu(1100); bekle(await p.ev('!document.querySelector("#ekran").innerHTML'), 'kilitlenince kayıtlar ekranda kaldı'); tamam('kilitleyince oturum kapanıyor, kayıtlar sayfadan siliniyor');
  await cdp('WebAuthn.removeVirtualAuthenticator', { authenticatorId: A }, p.S); const y2 = await cdp('WebAuthn.addVirtualAuthenticator', { options: kilit }, p.S); await p.ev('(async()=>{const b=await(await fetch("/api/giris/basla",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"})).json();window.__m=b.challenge;return 1})()');
  bekle((await p.ev('fetch("/api/giris/bitir",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:"AAAAAAAAAAAAAAAAAAAAAA",clientDataJSON:btoa(JSON.stringify({type:"webauthn.get",challenge:window.__m,origin:location.origin})),authenticatorData:"AAAA",signature:"AAAA"})}).then(r=>r.status)')) === 401, 'uydurma imza geçti'); tamam('tanıtılmamış cihaz giremiyor'); void y2;
  if (yerel) {   // sunucunun içine elimiz uzandığı için yalnız yerelde: bütün cihazlarını kaybetmek, tazeleme, süresi dolan oturum
    yerel.env.KURULUM_KODU = 'ikinci-deneme-kodu'; await p.git(P + '/?yeni#ziyaretler'); await p.tikla('#kodla'); await p.yaz('#kodG', 'ikinci-deneme-kodu'); await p.tikla('#kapi .ana'); await icerde(); bekle(yerel.db.hepsi('SELECT count(*) AS n FROM cihaz')[0].n === 2, 'ikinci cihaz'); tamam('bütün cihazlar kaybolunca yeni kurulum koduyla girilebiliyor');
    yerel.db.calistir('UPDATE oturum SET taze=1'); await p.tikla('.zr[data-ziyaret]'); await p.tikla('[data-is="ziyaretSil"]'); await p.tikla('#onayT'); await p.ol('!document.querySelector(".zr[data-ziyaret]")', 'silinmedi'); bekle(yerel.db.hepsi('SELECT count(*) AS n FROM ziyaret')[0].n === 0 && yerel.db.hepsi('SELECT count(*) AS n FROM oturum WHERE taze>1')[0].n === 1, 'tazeleme'); tamam('silmeden önce parmak izi yeniden isteniyor, ziyaret gerçekten siliniyor');
    yerel.db.calistir('UPDATE oturum SET biter=1'); await p.tikla('[data-ekran="guvenlik"]'); await p.ol('!!document.querySelector("#ac")', 'süresi dolunca kilitlenmedi'); tamam('süresi dolan oturum kendiliğinden kilitleniyor');
  }
  if (PANEL) { bekle((await http('/__scheduled?cron=*/15+*+*+*+*')).d === 200, 'zamanlanmış iş'); tamam('15 dakikada bir çalışan iş hatasız'); }
} catch (e) { sonuc = 1; console.error('  ✗ ' + e.message); if (p) try { await p.resim('hata'); console.error('    panel saati ' + await p.ev('Date.now()+" gizli:"+document.hidden') + ', kayıt: ' + String(await p.ev('fetch("/api/veri?adet=3").then((r)=>r.text())')).slice(0, 1200) + '\n    akış: ' + await p.ev('(document.querySelector("#akisL")||{}).textContent||""')); } catch (x) { console.error('    panel cevap vermiyor: ' + x.message); } }
if (sorunlar.length) { sonuc = 1; console.error('Tarayıcıda hata:\n  ' + [...new Set(sorunlar)].join('\n  ')); }
console.log(sonuc ? '✗ Deneme başarısız' : '✓ ' + sayac + ' adım geçti');
ws.close(); is.kill(); site.close(); site.closeAllConnections(); if (yerel) yerel.kapat(); await uyu(300); try { rmSync(prof, { recursive: true, force: true }); } catch (e) { /* Chrome hâlâ kapanıyor */ } process.exit(sonuc);
