// Testlerin ortak parçaları: Node'un SQLite'ı üstünde sahte Cloudflare veritabanı ve yazılımdan bir "parmak izi" cihazı
import { DatabaseSync } from 'node:sqlite';
import { Ofis } from '../src/ofis.js';
import { b64, ozet, ekle, rastgele } from '../src/gecis.js';

export const KOK = 'https://garaj-ofis.ornek.workers.dev', KOD = 'uzun bir kurulum kodu';
export function vt() {
  const d = new DatabaseSync(':memory:'), h = new Map(), hz = (q) => { let s = h.get(q); if (!s) h.set(q, s = d.prepare(q)); return s; };
  return { hepsi: (q, ...b) => hz(q).all(...b).map((r) => ({ ...r })), calistir: (q, ...b) => Number(hz(q).run(...b).lastInsertRowid), betik: (q) => d.exec(q), islem: (f) => { d.exec('BEGIN'); try { f(); d.exec('COMMIT'); } catch (e) { d.exec('ROLLBACK'); throw e; } } };
}
export function kur(env, ek) {
  const giden = [], yayin = [], bekleyen = [], db = vt();
  const o = new Ofis({ db, env: { SITE: 'https://emrec54.github.io', DEPO: 'EmreC54/EmreC54.github.io', KURULUM_KODU: KOD, ...env }, yayinla: (m) => yayin.push(JSON.parse(m)), dinleyen: () => 1, arka: (p) => bekleyen.push(p), getir: async (u, a) => { giden.push([String(u), a || {}]); return new Response('<title>x</title>', { status: 200 }); }, ...ek });
  return { o, db, giden, yayin, bitsin: async () => { while (bekleyen.length) await bekleyen.shift(); } };
}
export const TR = { country: 'TR', regionCode: '41', city: 'Izmit', latitude: '40.76540', longitude: '29.94080', asn: 9121, asOrganization: 'Turk Telekom' };
export const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', TEL = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
let sira = 0; export const kk = () => 'sayfa' + String(++sira).padStart(8, '0');
export const gonder = (o, g, ek) => o.topla({ g: { k: kk(), y: '/', e: '1920×1080', d: 'tr-TR', t: 'koyu', ...g }, ua: UA, ip: '203.0.113.7', cf: TR, ...ek });
export const satirlar = (o) => JSON.parse(o.veri({})).z.map((r) => ({ id: r[0], t: r[1], uk: r[4], il: r[5], sehir: r[6], b: r[7], l: r[8], ag: r[9], ref: r[10], bag: r[11], cihaz: r[12], sis: r[13], tar: r[14], bot: r[18], ben: r[19], adim: r[20].map((a) => ({ p: a[0], s: a[1], d: a[2], o: a[3], lcp: a[4], inp: a[5], e: a[6] })) }));

const bas = (tur, n) => (n < 24 ? [tur << 5 | n] : n < 256 ? [tur << 5 | 24, n] : [tur << 5 | 25, n >> 8, n & 255]);
export function cborYaz(v) {
  if (typeof v === 'number') return new Uint8Array(v >= 0 ? bas(0, v) : bas(1, -1 - v)); if (v instanceof Uint8Array) return ekle(new Uint8Array(bas(2, v.length)), v);
  if (typeof v === 'string') { const b = new TextEncoder().encode(v); return ekle(new Uint8Array(bas(3, b.length)), b); } const l = [...v]; return ekle(new Uint8Array(bas(5, l.length)), ...l.flatMap(([k, x]) => [cborYaz(k), cborYaz(x)]));
}
const u8 = (s) => new Uint8Array(Buffer.from(s, 'base64url')), hamDer = (s) => { const t = (b) => { let i = 0; while (i < 31 && b[i] === 0) i++; b = b.subarray(i); return b[0] & 128 ? ekle(new Uint8Array([0]), b) : b; }, r = t(s.subarray(0, 32)), q = t(s.subarray(32)); return ekle(new Uint8Array([0x30, r.length + q.length + 4, 2, r.length]), r, new Uint8Array([2, q.length]), q); };
export async function parmak(rsa) {   // WebAuthn cihazı: kayıt ve giriş yanıtlarını gerçek bir cihaz gibi üretir
  const k = await crypto.subtle.generateKey(rsa ? { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' } : { name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']), j = await crypto.subtle.exportKey('jwk', k.publicKey), id = rastgele(32); let sayac = 0;
  const cose = cborYaz(new Map(rsa ? [[1, 3], [3, -257], [-1, u8(j.n)], [-2, u8(j.e)]] : [[1, 2], [3, -7], [-1, 1], [-2, u8(j.x)], [-3, u8(j.y)]]));
  const cd = (type, challenge, kok, ek) => new TextEncoder().encode(JSON.stringify({ type, challenge, origin: kok || KOK, crossOrigin: false, ...ek }));
  const yetki = async (bayrak, alan) => ekle(await ozet(alan || new URL(KOK).hostname), new Uint8Array([bayrak, 0, 0, 0, sayac]));
  return {
    id: b64(id), geri: () => { sayac = 0; },
    kayit: async (m, a = {}) => { const ad = ekle(await yetki(a.bayrak ?? 0x45, a.alan), new Uint8Array(16), new Uint8Array([0, id.length]), id, cose); return { clientDataJSON: b64(cd('webauthn.create', m, a.kok)), attestationObject: b64(cborYaz(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', ad]]))) }; },
    giris: async (m, a = {}) => { sayac++; const c = cd(a.tur || 'webauthn.get', m, a.kok, a.ek), ad = await yetki(a.bayrak ?? 5, a.alan), im = new Uint8Array(await crypto.subtle.sign(rsa ? 'RSASSA-PKCS1-v1_5' : { name: 'ECDSA', hash: 'SHA-256' }, k.privateKey, ekle(ad, await ozet(c)))); return { id: b64(id), clientDataJSON: b64(c), authenticatorData: b64(ad), signature: b64(rsa ? im : hamDer(im)) }; }
  };
}
export const iste = async (o, yol, g, ek) => { const r = await o.istek({ yol, yontem: g === undefined ? 'GET' : 'POST', govde: g === undefined ? '' : JSON.stringify(g), kaynak: KOK, kok: KOK, ip: '198.51.100.4', ua: UA, cf: TR, sorgu: {}, cerez: '', ...ek }); return { d: r.durum, g: JSON.parse(r.govde), c: (r.basliklar['Set-Cookie'] || '').split(';')[0] }; };
export async function tanit(o, p, ek) { const b = await iste(o, 'cihaz/basla', { kod: KOD }, ek); if (b.d !== 200) return b; return iste(o, 'cihaz/bitir', { kod: KOD, ...(await p.kayit(b.g.challenge)) }, ek); }
export async function gir(o, p, a, ek) { const b = await iste(o, 'giris/basla', {}, ek); return iste(o, 'giris/bitir', await p.giris(b.g.challenge, a), ek); }
