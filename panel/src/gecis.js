// Giriş kilidi: WebAuthn (parmak izi, yüz, bilgisayarın PIN'i). Paket kullanılmaz; imzayı tarayıcı üretir, burada doğrulanır.
// Belge: https://www.w3.org/TR/webauthn-3/ (7.1 kayıt, 7.2 giriş)
const M = new TextEncoder(), C = new TextDecoder();
export const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function b64c(s) { if (typeof s !== 'string' || !/^[\w-]*$/.test(s)) throw new Error('b64'); const h = atob(s.replace(/-/g, '+').replace(/_/g, '/')), u = new Uint8Array(h.length); for (let i = 0; i < h.length; i++) u[i] = h.charCodeAt(i); return u; }
export const rastgele = (n) => crypto.getRandomValues(new Uint8Array(n));
export const bayt = (s) => (typeof s === 'string' ? M.encode(s) : s);
export const ozet = async (s) => new Uint8Array(await crypto.subtle.digest('SHA-256', bayt(s)));
export const esit = (a, b) => { if (a.length !== b.length) return false; let f = 0; for (let i = 0; i < a.length; i++) f |= a[i] ^ b[i]; return f === 0; };   // süreden ipucu vermeyen karşılaştırma
const ekle = (...l) => { const u = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { u.set(x, i); i += x.length; } return u; };

// CBOR'un WebAuthn'ın kullandığı kadarı
export function cbor(u8) {
  let i = 0; const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), al = (n) => { if (i + n > u8.length) throw new Error('cbor: kısa'); i += n; return i - n; };
  function oku(derin) {
    if (derin > 8) throw new Error('cbor: derin');
    const b = u8[al(1)], tur = b >> 5, ek = b & 31; let n = ek;
    if (ek === 24) n = u8[al(1)]; else if (ek === 25) n = dv.getUint16(al(2)); else if (ek === 26) n = dv.getUint32(al(4)); else if (ek > 26) throw new Error('cbor: uzunluk');
    if (tur === 0) return n; if (tur === 1) return -1 - n;
    if (tur === 2) { const k = al(n); return u8.slice(k, k + n); } if (tur === 3) { const k = al(n); return C.decode(u8.subarray(k, k + n)); }
    if (tur === 4) { const l = []; while (n--) l.push(oku(derin + 1)); return l; }
    if (tur === 5) { const m = new Map(); while (n--) { const k = oku(derin + 1); m.set(k, oku(derin + 1)); } return m; }
    if (tur === 7 && ek >= 20 && ek <= 23) return [false, true, null, undefined][ek - 20];
    throw new Error('cbor: tür');
  }
  const d = oku(0); return { d, son: i };
}

function istemci(json, tur, kok) {   // tarayıcının imzaladığı bağlam: tür, meydan okuma, adres
  const c = JSON.parse(C.decode(json));
  if (c.type !== tur) throw new Error('tür'); if (c.origin !== kok) throw new Error('adres'); if (c.crossOrigin === true) throw new Error('çerçeve');
  return c.challenge;
}
async function yetki(a, alan) {   // authenticator data: hangi site, kullanıcı doğrulandı mı, sayaç
  if (a.length < 37) throw new Error('yetki: kısa'); if (!esit(a.subarray(0, 32), await ozet(alan))) throw new Error('site');
  const b = a[32]; if (!(b & 1) || !(b & 4)) throw new Error('kullanıcı doğrulanmadı');
  return { bayrak: b, sayac: new DataView(a.buffer, a.byteOffset + 33, 4).getUint32(0) };
}
export async function kayitDogrula({ clientDataJSON, attestationObject }, { alan, kok, meydan }) {
  const cd = b64c(clientDataJSON); if (!(await meydan(istemci(cd, 'webauthn.create', kok)))) throw new Error('meydan');
  const a = cbor(b64c(attestationObject)).d.get('authData'), y = await yetki(a, alan); if (!(y.bayrak & 64)) throw new Error('anahtar yok');
  const n = new DataView(a.buffer, a.byteOffset + 53, 2).getUint16(0), id = a.slice(55, 55 + n); if (!n || id.length !== n) throw new Error('kimlik');
  const k = cbor(a.slice(55 + n)).d; let jwk;
  if (k.get(1) === 2 && k.get(3) === -7 && k.get(-1) === 1) jwk = { kty: 'EC', crv: 'P-256', x: b64(k.get(-2)), y: b64(k.get(-3)) };
  else if (k.get(1) === 3 && k.get(3) === -257) jwk = { kty: 'RSA', n: b64(k.get(-1)), e: b64(k.get(-2)) };
  else throw new Error('anahtar türü');
  await anahtar(jwk); return { id: b64(id), jwk, sayac: y.sayac };
}
const anahtar = (j) => crypto.subtle.importKey('jwk', j, j.kty === 'EC' ? { name: 'ECDSA', namedCurve: 'P-256' } : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
function derHam(d) {   // ECDSA imzası DER biçiminde gelir; WebCrypto r|s ister
  let i = 0; const o = () => d[i++]; if (o() !== 0x30) throw new Error('imza'); if (o() & 0x80) i++; const c = new Uint8Array(64);
  for (const y of [0, 32]) { if (o() !== 2) throw new Error('imza'); const n = o(); let s = d.subarray(i, i + n); i += n; while (s.length > 32 && s[0] === 0) s = s.subarray(1); if (s.length > 32) throw new Error('imza'); c.set(s, y + 32 - s.length); }
  return c;
}
export async function girisDogrula({ clientDataJSON, authenticatorData, signature }, { alan, kok, meydan, jwk, sayac }) {
  const cd = b64c(clientDataJSON), a = b64c(authenticatorData), im = b64c(signature); if (!(await meydan(istemci(cd, 'webauthn.get', kok)))) throw new Error('meydan');
  const y = await yetki(a, alan), k = await anahtar(jwk), veri = ekle(a, await ozet(cd));
  const ok = jwk.kty === 'EC' ? await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, derHam(im), veri) : await crypto.subtle.verify('RSASSA-PKCS1-v1_5', k, im, veri);
  if (!ok) throw new Error('imza tutmadı'); if (sayac > 0 && y.sayac <= sayac) throw new Error('sayaç geri gitti');   // kopyalanmış anahtar belirtisi; eşitlenen anahtarlarda sayaç hep 0
  return y.sayac;
}
// Meydan okuma: rastgele + son kullanma + imza. Giriş yapmamış birinin istekleri veritabanına hiçbir şey yazdırmaz.
export async function meydanUret(gizli, sn) { const g = ekle(rastgele(16), new Uint8Array(new BigUint64Array([BigInt(Date.now() + (sn || 300) * 1e3)]).buffer)); return b64(ekle(g, (await mac(gizli, g)).slice(0, 16))); }
export async function meydanGecerli(gizli, m) { let u; try { u = b64c(m); } catch (e) { return false; } if (u.length !== 40 || !esit(u.subarray(24), (await mac(gizli, u.subarray(0, 24))).subarray(0, 16))) return false; return Number(new BigUint64Array(u.slice(16, 24).buffer)[0]) > Date.now(); }
export async function mac(gizli, veri) { const k = await crypto.subtle.importKey('raw', bayt(gizli), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return new Uint8Array(await crypto.subtle.sign('HMAC', k, bayt(veri))); }
export { ekle };
