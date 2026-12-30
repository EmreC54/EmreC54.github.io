// Arka Ofis'i Cloudflare olmadan, bu bilgisayarda çalıştırır:  node panel/deneme/sunucu.mjs   → http://localhost:8787
// src/index.js'in işini Node ile yapar: aynı Ofis sınıfı, Node'un kendi SQLite'ı, elle yazılmış WebSocket. Kayıtlar bellektedir, kapanınca gider.
// Yayında kullanılmaz. Gerçek Cloudflare çalışma ortamıyla denemek için: cd panel && npx wrangler dev
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ofis } from '../src/ofis.js';
import { vt } from '../test/yardim.mjs';

const KOK = join(dirname(fileURLToPath(import.meta.url)), '..', 'public'), TIP = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const API = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const oku = (q) => new Promise((ok) => { let s = ''; q.setEncoding('utf8'); q.on('data', (p) => { s += p; }); q.on('end', () => ok(s)); });
const cerceve = (s) => { const b = Buffer.from(s), n = b.length, h = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255]) : Buffer.concat([Buffer.from([0x81, 127]), (() => { const x = Buffer.alloc(8); x.writeBigUInt64BE(BigInt(n)); return x; })()]); return Buffer.concat([h, b]); };
const kapanis = (kod) => Buffer.from([0x88, 2, kod >> 8, kod & 255]);

export async function baslat({ kapi = 8787, env = {}, yer, getir } = {}) {
  const E = { SITE: 'https://emrec54.github.io', DEPO: 'EmreC54/EmreC54.github.io', SAAT_DILIMI: 'Europe/Istanbul', KURULUM_KODU: 'deneme-kodu', ...env }, db = vt(), bagli = new Set();
  const ofis = new Ofis({ db, env: E, getir, arka: (p) => { p.catch((e) => console.error(e)); }, dinleyen: () => bagli.size, yayinla: (m) => { for (const s of bagli) s.write(cerceve(m)); }, kapat: (h) => { for (const s of bagli) if (!h || s.h === h) s.end(kapanis(4001)); } });
  const CF = yer || (() => ({ country: 'TR', regionCode: '41', city: 'Izmit', latitude: '40.76', longitude: '29.94', asn: 9121, asOrganization: 'Turk Telekom' }));
  const baslik = Object.fromEntries(readFileSync(join(KOK, '_headers'), 'utf8').split('\n').filter((x) => /^ {2}\S/.test(x) && !/Strict-Transport/.test(x)).map((x) => { const k = x.indexOf(':'); return [x.slice(0, k).trim(), x.slice(k + 1).trim().replace('https://emrec54.github.io', E.SITE)]; }));
  const s = createServer(async (q, r) => {
    const kok = 'http://' + q.headers.host, u = new URL(q.url, kok), p = u.pathname, i = { ip: '198.51.100.' + (q.headers['x-deneme-ip'] || '4'), ua: q.headers['user-agent'] || '', cf: CF(q) };
    if (p === '/t') { const h = { 'Access-Control-Allow-Origin': E.SITE }; if (q.method !== 'POST' || q.headers.origin !== E.SITE) { r.writeHead(q.method === 'POST' ? 403 : 405, h).end(); return; } const g = await oku(q); r.writeHead(204, h).end(); try { await ofis.topla({ g: JSON.parse(g), ...i }); } catch (e) { console.error(e); } return; }
    if (p.startsWith('/api/')) { const y = await ofis.istek({ yol: p.slice(5), yontem: q.method, govde: q.method === 'POST' ? await oku(q) : '', cerez: q.headers.cookie || '', kaynak: q.headers.origin || '', kok, sorgu: Object.fromEntries(u.searchParams), ...i }); r.writeHead(y.durum, { ...API, ...y.basliklar }).end(y.govde); return; }
    const f = join(KOK, p === '/' ? 'index.html' : decodeURIComponent(p)); if (!f.startsWith(KOK) || !extname(f) || !existsSync(f)) { r.writeHead(404).end('yok'); return; } r.writeHead(200, { 'Content-Type': TIP[extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...baslik }).end(readFileSync(f));
  });
  s.on('upgrade', async (q, k) => {
    const o = q.url === '/api/canli' && q.headers.origin === 'http://' + q.headers.host ? await ofis.oturum(q.headers.cookie) : null; if (!o) { k.end('HTTP/1.1 401 Unauthorized\r\n\r\n'); return; }
    k.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + createHash('sha1').update(q.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n'); k.h = o.h; bagli.add(k);
    k.on('data', (b) => { const n = b[1] & 127; if ((b[0] & 15) === 8) { k.end(kapanis(1000)); return; } if ((b[0] & 15) === 1 && n < 126 && (b[6] ^ b[2]) === 112) k.write(cerceve('p')); }); k.on('close', () => bagli.delete(k)); k.on('error', () => bagli.delete(k));
  });
  await new Promise((ok) => { s.listen(kapi, 'localhost', ok); });
  return { ofis, db, env: E, adres: 'http://localhost:' + s.address().port, kapat: () => { for (const k of bagli) k.destroy(); s.closeAllConnections(); s.close(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) { const d = await baslat({ kapi: +process.argv[2] || 8787 }); console.log('Arka Ofis: ' + d.adres + '\nKurulum kodu: ' + d.env.KURULUM_KODU + '\nKapatmak için Ctrl+C'); }
