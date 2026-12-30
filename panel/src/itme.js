// Tarayıcı bildirimi (Web Push): şifreleme RFC 8291 + RFC 8188, kimlik RFC 8292 (VAPID). Arada başka bir hizmete üyelik yok;
// mesaj tarayıcının kendi bildirim sunucusuna şifreli gider, içeriğini yalnız abone olan tarayıcı açar.
import { b64, b64c, rastgele, bayt, ekle, mac } from './gecis.js';
const hkdf = async (tuz, ikm, bilgi, n) => { const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']); return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: tuz, info: bayt(bilgi) }, k, n * 8)); };
export async function vapidUret() { const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']); return { ozel: await crypto.subtle.exportKey('jwk', k.privateKey), acik: b64(await crypto.subtle.exportKey('raw', k.publicKey)) }; }
export async function sifrele(metin, { p256, auth }, deneme) {   // deneme: { cift, tuz } yalnız testte, RFC'deki örneği doğrulamak için
  const ua = b64c(p256), gizli = b64c(auth), cift = (deneme && deneme.cift) || await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']), as = new Uint8Array(await crypto.subtle.exportKey('raw', cift.publicKey)), tuz = (deneme && deneme.tuz) || rastgele(16);
  const ortak = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, cift.privateKey, 256));
  const ikm = await hkdf(gizli, ortak, ekle(bayt('WebPush: info\0'), ua, as), 32), cek = await hkdf(tuz, ikm, 'Content-Encoding: aes128gcm\0', 16), nonce = await hkdf(tuz, ikm, 'Content-Encoding: nonce\0', 12);
  const s = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']), ekle(bayt(metin), new Uint8Array([2]))));
  return ekle(tuz, new Uint8Array([0, 0, 16, 0, 65]), as, s);   // kayıt boyu 4096, anahtar 65 bayt
}
export async function kimlik(uc, vapid, site) {
  const bas = b64(bayt(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))) + '.' + b64(bayt(JSON.stringify({ aud: new URL(uc).origin, exp: Math.floor(Date.now() / 1e3) + 12 * 3600, sub: site })));
  const k = await crypto.subtle.importKey('jwk', vapid.ozel, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  return 'vapid t=' + bas + '.' + b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, bayt(bas))) + ', k=' + vapid.acik;
}
// Yalnız bilinen bildirim sunucularına gidilir: abonelik adresi istemciden geldiği için sunucuyu başka yere istek attırmaya yarayamasın
export const ucUygun = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && /(^|\.)(googleapis\.com|mozilla\.com|mozaws\.net|windows\.com|apple\.com)$/.test(x.hostname); } catch (e) { return false; } };
export async function it(abone, veri, vapid, site, getir) {
  const r = await (getir || fetch)(abone.uc, { method: 'POST', headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high', Authorization: await kimlik(abone.uc, vapid, site) }, body: await sifrele(JSON.stringify(veri), abone) });
  return r.status;   // 404 ve 410: abonelik bitmiş
}
