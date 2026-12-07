// Garage — kişiselleştir: icerik.json'daki kimliği (kisi, unvan, şirket, okul…) bütün dosyalara uygular.
//   node scripts/kisisellestir.mjs
// Dosyalarda şu an hangi kimliğin yazılı olduğu .kisi-son.json'da tutulur; icerik.json farklıysa her metin dosyasında
// eski ad/kullanıcı adı/e-posta/şehir… yenisiyle değiştirilir ve .kisi-son.json güncellenir. Fark yoksa hiçbir şey yapmaz.
// Şablondan kurulan garajlarda .github/workflows/kisisellestir.yml bunu otomatik çalıştırır.
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep, resolve, dirname } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const K = createRequire(import.meta.url)(join(ROOT, 'assets/js/kisilik.js'));
const STATE = join(ROOT, '.kisi-son.json');
if (!existsSync(STATE)) { console.log('· .kisi-son.json yok — kişiselleştirilecek bir şablon değil, atlandı.'); process.exit(0); }

const prev = JSON.parse(readFileSync(STATE, 'utf8'));
const icerik = JSON.parse(readFileSync(join(ROOT, 'icerik.json'), 'utf8'));
const next = { kisi: icerik.kisi, profile: icerik.profile, education: icerik.education, experience: icerik.experience };
const map = K.mapping(prev, next);
if (!map.length && !(map.words || []).length) { console.log('✓ kimlik zaten güncel.'); process.exit(0); }

const SKIP = /^(\.git|_site|node_modules)(\/|$)|^icerik\.json$|^LICENSE$|^\.kisi-son\.json$/;
let changed = 0;
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name), rel = relative(ROOT, abs).split(sep).join('/');
    if (SKIP.test(rel)) continue;
    if (statSync(abs).isDirectory()) { walk(abs); continue; }
    if (!K.TEXT_EXT.test(rel)) continue;
    const t = readFileSync(abs, 'utf8'), n = K.apply(t, map);
    if (n !== t) { writeFileSync(abs, n); changed++; }
  }
})(ROOT);
// hava durumu konumu
if (icerik.kisi && icerik.kisi.enlem != null && icerik.kisi.boylam != null) {
  const cfg = join(ROOT, 'config.js'), t = readFileSync(cfg, 'utf8');
  const n = t.replace(/latitude: [\d.-]+, longitude: [\d.-]+/, 'latitude: ' + icerik.kisi.enlem + ', longitude: ' + icerik.kisi.boylam);
  if (n !== t) { writeFileSync(cfg, n); changed++; }
}
writeFileSync(STATE, JSON.stringify(next, null, 2) + '\n');
console.log('✓ kimlik ' + changed + ' dosyada güncellendi.');
