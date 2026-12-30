// Arka Ofis'i Cloudflare olmadan, bu bilgisayarda çalıştırır:  node panel/deneme/sunucu.mjs   → http://localhost:8787
// src/index.js'in işini Node ile yapar: aynı Ofis sınıfı, Node'un kendi SQLite'ı. Veriler bellektedir, kapanınca gider.
// Yayında kullanılmaz. Gerçek Cloudflare çalışma ortamıyla denemek için: cd panel && npx wrangler dev
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ofis } from '../src/ofis.js';
import { vt } from '../test/yardim.mjs';

const KOK = join(dirname(fileURLToPath(import.meta.url)), '..', 'public'), TIP = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const API = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const oku = (q) => new Promise((ok) => { let s = ''; q.setEncoding('utf8'); q.on('data', (p) => { s += p; }); q.on('end', () => ok(s)); });

export async function baslat({ kapi = 8787, env = {}, getir } = {}) {
  const E = { SITE: 'https://emrec54.github.io', DEPO: 'EmreC54/EmreC54.github.io', SAAT_DILIMI: 'Europe/Istanbul', KURULUM_KODU: 'deneme-kodu', ...env }, db = vt(), ofis = new Ofis({ db, env: E, getir, arka: (p) => { p.catch((e) => console.error(e)); } });
  const baslik = Object.fromEntries(readFileSync(join(KOK, '_headers'), 'utf8').split('\n').filter((x) => /^ {2}\S/.test(x) && !/Strict-Transport/.test(x)).map((x) => { const k = x.indexOf(':'); return [x.slice(0, k).trim(), x.slice(k + 1).trim().replace('https://emrec54.github.io', E.SITE)]; }));
  const s = createServer(async (q, r) => {
    const kok = 'http://' + q.headers.host, u = new URL(q.url, kok), p = u.pathname;
    if (p.startsWith('/api/')) { const y = await ofis.istek({ yol: p.slice(5), yontem: q.method, govde: q.method === 'POST' ? await oku(q) : '', cerez: q.headers.cookie || '', kaynak: q.headers.origin || '', kok, sorgu: Object.fromEntries(u.searchParams), ua: q.headers['user-agent'] || '', cf: { country: 'TR', city: 'Izmit' } }); r.writeHead(y.durum, { ...API, ...y.basliklar }).end(y.govde); return; }
    const f = join(KOK, p === '/' ? 'index.html' : decodeURIComponent(p)); if (!f.startsWith(KOK) || !extname(f) || !existsSync(f)) { r.writeHead(404).end('yok'); return; } r.writeHead(200, { 'Content-Type': TIP[extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...baslik }).end(readFileSync(f));
  });
  await new Promise((ok) => { s.listen(kapi, 'localhost', ok); });
  return { ofis, db, env: E, adres: 'http://localhost:' + s.address().port, kapat: () => { s.closeAllConnections(); s.close(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) { const d = await baslat({ kapi: +process.argv[2] || 8787 }); console.log('Arka Ofis: ' + d.adres + '\nKurulum kodu: ' + d.env.KURULUM_KODU + '\nKapatmak için Ctrl+C'); }
