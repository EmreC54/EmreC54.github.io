// Arka Ofis — Cloudflare tarafı. İki kapısı var: /api/… (panelin istekleri) ve gerisi, public/ içindeki dosyalar. Siteden kayıt almaz.
// Asıl mantık src/ofis.js'te; burada yalnız kapı görevlisi (boyut, hız sınırı) ve veritabanını taşıyan Durable Object var.
import { DurableObject } from 'cloudflare:workers';
import { Ofis } from './ofis.js';

export class Kasa extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); const sql = ctx.storage.sql;
    this.ofis = new Ofis({ env, arka: (p) => ctx.waitUntil(p), db: { hepsi: (q, ...b) => sql.exec(q, ...b).toArray(), calistir: (q, ...b) => { sql.exec(q, ...b); }, betik: (q) => { sql.exec(q); }, islem: (f) => ctx.storage.transactionSync(f) } });
  }
  istek(x) { return this.ofis.istek(x); }
  zaman() { return this.ofis.zaman(); }
}

const kasa = (env) => env.KASA.get(env.KASA.idFromName('tek'), { locationHint: 'eeur' });
const API = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow', 'Referrer-Policy': 'no-referrer' };
const yanit = (d, m) => new Response(JSON.stringify({ hata: m }), { status: d, headers: API });
async function oku(req, en) { if (+(req.headers.get('Content-Length') || 0) > en) return null; const s = await req.text(); return s.length > en ? null : s; }

export default {
  async fetch(req, env) {
    const u = new URL(req.url), p = u.pathname; if (!p.startsWith('/api/')) return new Response('Burada bir şey yok.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex' } });
    const y = p.slice(5); if (req.method !== 'GET' && req.method !== 'POST') return yanit(405, 'Olmaz.');
    if (/^(giris|cihaz)\//.test(y) && env.GIRIS_SINIRI && !(await env.GIRIS_SINIRI.limit({ key: req.headers.get('CF-Connecting-IP') || '' })).success) return yanit(429, 'Çok hızlı. Bir dakika sonra yeniden dene.');   // adres yalnız sayaçta, bir dakikalığına
    const g = req.method === 'POST' ? await oku(req, 16384) : ''; if (g === null) return yanit(413, 'Çok büyük.');
    const r = await kasa(env).istek({ yol: y, yontem: req.method, govde: g, cerez: req.headers.get('Cookie') || '', kaynak: req.headers.get('Origin') || '', kok: u.origin, ua: (req.headers.get('User-Agent') || '').slice(0, 400), cf: { country: (req.cf && req.cf.country) || '', city: (req.cf && req.cf.city) || '' }, sorgu: Object.fromEntries(u.searchParams) });
    return new Response(r.govde, { status: r.durum, headers: { ...API, ...r.basliklar } });
  },
  async scheduled(o, env, ctx) { ctx.waitUntil(kasa(env).zaman()); }
};
