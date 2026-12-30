// Arka Ofis — Cloudflare tarafı. Üç kapısı var: /t (siteden gelen kayıt), /api/… (panelin istekleri), gerisi public/ içindeki dosyalar.
// Asıl mantık src/ofis.js'te; burada yalnız kapı görevlisi (adres, boyut, hız sınırı) ve veritabanını taşıyan Durable Object var.
import { DurableObject } from 'cloudflare:workers';
import { Ofis } from './ofis.js';

export class Kasa extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); const sql = ctx.storage.sql;
    this.ofis = new Ofis({
      env, arka: (p) => ctx.waitUntil(p), dinleyen: () => ctx.getWebSockets().length,
      yayinla: (m) => { for (const w of ctx.getWebSockets()) { try { if (w.deserializeAttachment().biter < Date.now()) w.close(4001, 'süre doldu'); else w.send(m); } catch (e) { /* kapanmakta olan bağlantı */ } } },
      kapat: (h) => { for (const w of ctx.getWebSockets()) { try { if (!h || w.deserializeAttachment().h === h) w.close(4001, 'çıkış'); } catch (e) { /* kapanmakta olan bağlantı */ } } },
      db: { hepsi: (q, ...b) => sql.exec(q, ...b).toArray(), calistir: (q, ...b) => { sql.exec(q, ...b); return q.startsWith('INSERT INTO') ? sql.exec('SELECT last_insert_rowid() AS i').one().i : 0; }, betik: (q) => { sql.exec(q); }, islem: (f) => ctx.storage.transactionSync(f) }
    });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('p', 'p'));   // canlı bağlantının nabzı: veritabanını uyandırmaz
  }
  topla(x) { return this.ofis.topla(x); }
  istek(x) { return this.ofis.istek(x); }
  zaman() { return this.ofis.zaman(); }
  async fetch(req) {   // canlı akış (WebSocket)
    const o = await this.ofis.oturum(req.headers.get('Cookie')); if (!o) return new Response(null, { status: 401 });
    const [ist, sun] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(sun); sun.serializeAttachment({ h: o.h, biter: o.biter });
    return new Response(null, { status: 101, webSocket: ist });
  }
  webSocketMessage() { /* panel yalnız dinler */ }
  webSocketClose(w) { try { w.close(); } catch (e) { /* zaten kapalı */ } }
}

const kasa = (env) => env.KASA.get(env.KASA.idFromName('tek'), { locationHint: 'eeur' });
const YER = ['country', 'regionCode', 'city', 'latitude', 'longitude', 'asn', 'asOrganization'];
const yer = (req) => Object.fromEntries(YER.map((k) => [k, (req.cf && req.cf[k]) || '']));
const ip = (req) => req.headers.get('CF-Connecting-IP') || '';
const API = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
const yanit = (d, m) => new Response(JSON.stringify({ hata: m }), { status: d, headers: API });
async function oku(req, en) { if (+(req.headers.get('Content-Length') || 0) > en) return null; const s = await req.text(); return s.length > en ? null : s; }
const asti = async (s, k) => (s ? !(await s.limit({ key: k })).success : false);

export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url), p = u.pathname;
    if (p === '/t') {   // siteden gelen kayıt: kimse cevabı beklemez, bu yüzden hemen dönülür
      const site = String(env.SITE).replace(/\/+$/, ''), h = { 'Access-Control-Allow-Origin': site, Vary: 'Origin', 'Cache-Control': 'no-store' };
      if (req.method !== 'POST') return new Response(null, { status: 405, headers: h }); if (req.headers.get('Origin') !== site) return new Response(null, { status: 403, headers: h });
      if (await asti(env.KAYIT_SINIRI, ip(req))) return new Response(null, { status: 429, headers: h });
      let g; try { g = JSON.parse(await oku(req, 4096)); } catch (e) { return new Response(null, { status: 400, headers: h }); }
      ctx.waitUntil(kasa(env).topla({ g, ua: (req.headers.get('User-Agent') || '').slice(0, 400), ip: ip(req), cf: yer(req) })); return new Response(null, { status: 204, headers: h });
    }
    if (p.startsWith('/api/')) {
      const y = p.slice(5); if (req.method !== 'GET' && req.method !== 'POST') return yanit(405, 'Olmaz.');
      if (/^(giris|cihaz)\//.test(y) && await asti(env.GIRIS_SINIRI, ip(req))) return yanit(429, 'Çok hızlı. Bir dakika sonra yeniden dene.');
      if (y === 'canli') { if (req.headers.get('Upgrade') !== 'websocket') return yanit(426, 'WebSocket bekleniyor.'); if (req.headers.get('Origin') !== u.origin) return yanit(403, 'Olmaz.'); return kasa(env).fetch(req); }
      const g = req.method === 'POST' ? await oku(req, 16384) : ''; if (g === null) return yanit(413, 'Çok büyük.');
      const r = await kasa(env).istek({ yol: y, yontem: req.method, govde: g, cerez: req.headers.get('Cookie') || '', kaynak: req.headers.get('Origin') || '', kok: u.origin, ip: ip(req), ua: (req.headers.get('User-Agent') || '').slice(0, 400), cf: yer(req), sorgu: Object.fromEntries(u.searchParams) });
      return new Response(r.govde, { status: r.durum, headers: { ...API, ...r.basliklar } });
    }
    return new Response('Burada bir şey yok.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' } });
  },
  async scheduled(o, env, ctx) { ctx.waitUntil(kasa(env).zaman()); }
};
