// Garage — şablon üretici: bu sitenin kaynağından KİŞİSEL OLMAYAN bir kopya çıkarır.
//   node scripts/sablon.mjs <çıkış-klasörü>
// build.mjs bunu her yayında _site/kur/sablon/ altına üretir ("Garajını kur" sihirbazı oradan okur).
// Ne yapar:
//   · Emre'nin kimliğini (ad, kullanıcı adı, e-posta, şehir, şirket, okul…) örnek bir kişiyle değiştirir (assets/js/kisilik.js)
//   · Yazıları, kişisel metinleri, üretilen dosyaları ve Emre'ye ait ekran görüntülerini çıkarır; yerine örnek içerik koyar
//   · Ziyaretçi defteri ve ziyaret sayacı ayarlarını boşaltır (kurulan site Emre'nin hesaplarına yazmasın)
//   · Altbilgiye küçük bir "Garage şablonu · Emre Çuhadar" bağlantısı ekler (lisans gereği değil, rica)
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, readdirSync, statSync, copyFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname, relative, sep, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const K = require(join(ROOT, 'assets/js/kisilik.js'));

// Şablondaki örnek kişi. Sihirbaz ve scripts/kisisellestir.mjs bu değerleri kurulan kişinin bilgileriyle değiştirir.
export const ORNEK = {
  _nasil: 'Sitedeki kişisel metinlerin hepsi bu dosyada. Önce "kisi" bölümünü kendi bilgilerinle doldur ve kaydet: GitHub Actions bütün sayfalardaki adı, e-postayı ve bağlantıları senin bilgilerinle değiştirir (Kişiselleştir iş akışı). Her metin iki dilli: tr = Türkçe, en = İngilizce. Sadece tırnak içindeki yazıları değiştir.',
  kisi: { ad: 'Deniz Örnek', ilk_ad: 'Deniz', kisa: 'deniz', github: 'kullanici-adi', eposta: 'ad@ornek.dev',
    linkedin: 'https://www.linkedin.com/in/kullanici-adi', site: 'kullanici-adi.github.io', sehir: 'İstanbul', enlem: 41.0082, boylam: 28.9784 },
  profile: { role: { tr: 'Yazılım Geliştirici', en: 'Software Developer' }, team: { tr: 'Ürün Ekibi', en: 'Product Team' }, company: 'Örnek Şirket', since: '2025-01',
    location: { tr: 'İstanbul, Türkiye', en: 'İstanbul, Türkiye' } },
  texts: {
    garage_hello_title: { tr: 'Merhaba, ben Deniz.', en: 'Hi, I’m Deniz.' },
    garage_hello_text: { tr: 'Örnek Şirket’te yazılım geliştiriyorum. Bu garaj benim köşem: içeri gir, kurcala.', en: 'I build software at Örnek Şirket. This garage is my corner: come in and poke around.' },
    about_title: { tr: 'Merhaba, işim yazılım.', en: 'Hi, I build software.' },
    about_text: { tr: 'Kendini birkaç cümleyle anlat: ne yapıyorsun, neyi seviyorsun, şu an neyle uğraşıyorsun.', en: 'Describe yourself in a few sentences: what you do, what you love, what you are working on now.' },
    logbook_intro: { tr: 'Öğrendiklerimi kısa notlar olarak burada tutuyorum.', en: 'Short notes on what I learn.' },
    cv_profile: { tr: 'Kısa bir özgeçmiş özeti: alanın, deneyimin ve güçlü yanların.', en: 'A short résumé summary: your field, experience and strengths.' },
    cv_updated: { tr: 'güncelleme: 2026', en: 'updated: 2026' }
  },
  experience: [{ company: 'Örnek Şirket', role: { tr: 'Yazılım Geliştirici', en: 'Software Developer' }, team: { tr: 'Ürün Ekibi', en: 'Product Team' }, start: '2025-01', end: null,
    highlights: [{ tr: 'Yaptığın işi bir cümleyle anlat.', en: 'Describe your work in one sentence.' }] }],
  education: [{ school: { tr: 'Örnek Üniversitesi', en: 'Example University' }, field: { tr: 'Bilgisayar Mühendisliği', en: 'Computer Engineering' } }],
  languages: [{ tr: 'Türkçe — ana dil', en: 'Turkish — native' }, { tr: 'İngilizce', en: 'English' }],
  toolbox: [
    { id: 'lang', drawer: { tr: 'Diller', en: 'Languages' }, tools: [{ name: 'JavaScript', note: { tr: 'Web için.', en: 'For the web.' } }, { name: 'Python', note: { tr: 'Betikler ve veri.', en: 'Scripts and data.' } }] },
    { id: 'data', drawer: { tr: 'Veri', en: 'Data' }, tools: [{ name: 'PostgreSQL', note: { tr: 'İlişkisel veri.', en: 'Relational data.' } }] },
    { id: 'tools', drawer: { tr: 'Araçlar', en: 'Tools' }, tools: [{ name: 'Git', note: { tr: 'Sürüm kontrolü.', en: 'Version control.' } }] }
  ]
};

const ORNEK_YAZI = `---
title: "İlk kayıt"
date: 2026-01-01
summary: "Garaj açıldı. Bu ilk yazıyı silip kendi yazılarını ekleyebilirsin."
tags:
  - garaj
---

Bu, şablonla gelen örnek bir yazı. Yönetim panelinden (\`/admin\`) silip kendi yazılarını ekleyebilirsin.

## Nasıl yazarım?

Panelde **Seyir Defteri → Yeni**: başlık, tarih, özet, etiketler ve metin. Kaydedince yazı 1-2 dakikada yayında olur.

\`\`\`js
console.log('garaj açık');
\`\`\`
`;

// Şablona girmeyenler: üretilen dosyalar, kişisel içerik, Emre'ye ait ekran görüntüleri ve iş akışları
const SKIP = [/^\.git(\/|$)/, /^_site\//, /^node_modules\//, /^\.og-tmp\//, /^api\//, /^yazi\//, /^posts\//, /^assets\/img\/og\//,
  /^assets\/screen\//, /^assets\/img\/og\.jpg$/, /^assets\/img\/yazi\/(?!\.gitkeep$)/, /^assets\/js\/icerik\.js$/, /^(feed|sitemap)\.xml$/, /^robots\.txt$/, /^build\.json$/, /^\.github\/workflows\/sablon\.yml$/, /^README\.md$/,
  /^assets\/csharp(\/|$)/, /^csharp\/(.*\/)?(bin|obj|\.yayin)(\/|$)/, /\.g\.cs$/,   // C# Laboratuvarı'nın derlenmiş hâli: kurulan site kendisi derler
  /^panel\//, /^assets\/js\/iz\.js$/, /^\.github\/workflows\/ofis\.yml$/,   // Arka Ofis ve ona kayıt gönderen betik yalnız bu sitede
  /^scripts\/sablon(\.mjs|-README\.md)$/, /^kur\.html$/, /^assets\/(js|css)\/kur\.(js|css)$/, /^\.kisi-son\.json$/];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name), rel = relative(ROOT, abs).split(sep).join('/');
    if (SKIP.some((re) => re.test(rel))) continue;
    if (statSync(abs).isDirectory()) walk(abs, out); else out.push(rel);
  }
  return out;
}

const KISISELLESTIR_YML = `# Kişiselleştir: icerik.json'daki "kisi" bölümünü değiştirince sayfalardaki ad, kullanıcı adı, e-posta, şehir
# ve bağlantıları bütün dosyalarda senin bilgilerinle değiştirir, sonucu kaydeder (commit). Sonra Yayınla iş akışı siteyi yayınlar.
name: Kişiselleştir

on:
  push:
    branches: [main]
    paths: [icerik.json]
  workflow_dispatch:

permissions:
  contents: write

jobs:
  kisisellestir:
    if: github.repository != 'EmreC54/garage-sablon'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - name: Kimliği dosyalara uygula
        run: node scripts/kisisellestir.mjs
      - name: Değişiklik varsa kaydet
        run: |
          if [ -n "$(git status --porcelain)" ]; then
            git config user.name "garage-bot"
            git config user.email "garage-bot@users.noreply.github.com"
            git add -A
            git commit -m "Kişiselleştir: kimlik bilgileri güncellendi"
            git push
          fi
`;

const ATIF = '<a class="sablon-atif" href="https://emrec54.github.io/kur.html" target="_blank" rel="noopener">Garage şablonu · Emre Çuhadar</a>';

// Şablonu bellekte üretir: { metin: {yol: içerik}, ikili: [yol…] } — ikili dosyalar (görsel, yazı tipi) değişmeden kopyalanır
export function templateFiles() {
  const icerik = JSON.parse(readFileSync(join(ROOT, 'icerik.json'), 'utf8'));
  const map = K.mapping(icerik, ORNEK);
  const metin = {}, ikili = [];
  for (const f of walk(ROOT)) {
    if (!K.TEXT_EXT.test(f) && f !== 'LICENSE') { ikili.push(f); continue; }
    let t = readFileSync(join(ROOT, f), 'utf8');
    if (f !== 'LICENSE') t = K.apply(t, map);
    else t = t   // şablonda: kapsam dışı içerik Emre'nin değil, sitenin sahibinin
      .replace(/Bu lisans şunları KAPSAMAZ;[^\n]*\n[^\n]*\n/, 'Bu lisans şunları KAPSAMAZ; hakları sitenin sahibine aittir:\nThis license does NOT cover the following; they belong to the site owner:\n')
      .replace(/Emre'ye ait görüntüler\n\s*\(Emre's own post images and screenshots\)/, "sitenin sahibine ait görüntüler\n    (the site owner's own images and screenshots)");
    if (f === 'icerik.json') t = JSON.stringify(ORNEK, null, 2) + '\n';
    if (f === 'config.js') t = t.replace(/repoId: '[^']*'/, "repoId: ''").replace(/categoryId: '[^']*'/, "categoryId: ''").replace(/goatcounter: '[^']*'/, "goatcounter: ''")
      .replace(/latitude: [\d.-]+, longitude: [\d.-]+/, 'latitude: ' + ORNEK.kisi.enlem + ', longitude: ' + ORNEK.kisi.boylam)
      .replace(/\n *\/\/ ofis:[^\n]*(\n *\/\/[^\n]*)*/, '').replace(/, ofis: '[^']*'/, '');
    if (f === 'assets/js/site.js') t = t.replace(/\n {2}\/\/ =+ ZİYARET KAYDI[^\n]*\n[\s\S]*?(?=\n {2}\/\/ =====)/, '').replace(/ Dışarı yalnız sayılı birkaç olay gider[^\n]*\n[^\n]*iz\.js, DINLE\./, ' Hiçbir sunucuya gönderilmez.');
    if (f === 'gizlilik.html') t = t.replace(/<!-- ofis:yok -->([\s\S]*?)<!-- \/ofis:yok -->/g, '$1').replace(/<!-- ofis:var\n[\s\S]*?\n-->/g, '');
    if (f === '.github/workflows/deploy.yml') t = t
      .replace(/(\n  workflow_dispatch:)/, '\n  workflow_run:\n    workflows: [Kişiselleştir]\n    types: [completed]$1')
      .replace(/(\n  build:\n    runs-on: ubuntu-latest)/, "\n  build:\n    if: github.repository != 'EmreC54/garage-sablon'\n    runs-on: ubuntu-latest");
    if (f === '.github/dependabot.yml') t = t.replace(/\n {2}- package-ecosystem: npm\n(?: {4}[^\n]*\n)*/, '\n').replace(/, Arka Ofis'in yayın aracı \(wrangler\) ayda bir/, '');
    if (f === 'assets/js/ui.js') t = t.replace(/\n\s*\{ id: 'kur', href: 'kur\.html'[^\n]*/, '');
    if (f === '.github/workflows/smoke.yml') t = t.replace("    if: github.event_name != 'workflow_run'", "    if: github.repository != 'EmreC54/garage-sablon' && (github.event_name != 'workflow_run'").replace("conclusion == 'success'\n", "conclusion == 'success')\n");
    if (f.endsWith('.html')) {
      t = t.replace(/\s*<a href="kur\.html"[^>]*>[^<]*<\/a>/g, '');   // sihirbaz sadece bu sitede
      t = t.replace(/\s*<!-- kur -->[\s\S]*?<!-- \/kur -->/g, '');
      t = t.replace(/\s*<a [^>]*href="https:\/\/zehrabetulcuhadar\.github\.io\/"[^>]*>[\s\S]*?<\/a>/g, '');   // Emre'nin komşu garaj bağlantısı
      // Şablon bağlantısı telifle aynı satırda (altbilginin sol bloğu: telif + şablon üstte, sürüm bilgisi altta)
      t = t.replace(/(<div class="foot-l">)(<span>[^<]*<\/span>)/, (m, a, c) => a + '<span class="foot-satir">' + c + ATIF + '</span>');
    }
    metin[f] = t;
  }
  metin['posts/ilk-kayit.md'] = ORNEK_YAZI;
  if (existsSync(join(ROOT, 'scripts/sablon-README.md'))) metin['README.md'] = readFileSync(join(ROOT, 'scripts/sablon-README.md'), 'utf8');
  // Kişiselleştir: kisi bölümü değişince bütün dosyalardaki kimliği güncelleyen iş akışı + şu an dosyalarda yazılı olan kimlik
  metin['.kisi-son.json'] = JSON.stringify({ kisi: ORNEK.kisi, profile: ORNEK.profile, education: ORNEK.education, experience: ORNEK.experience }, null, 2) + '\n';
  metin['.github/workflows/kisisellestir.yml'] = KISISELLESTIR_YML;
  // Sayfalardaki kişisel metinleri (data-icerik öğeleri, zaman çizelgesi, özgeçmiş blokları) örnek içerikle yeniden yaz:
  // şablonu geçici bir klasöre koyup orada build.mjs --write çalıştırılır, sonra metin dosyaları geri okunur.
  const tmp = mkdtempSync(join(tmpdir(), 'garage-sablon-'));
  try {
    for (const [f, t] of Object.entries(metin)) { mkdirSync(dirname(join(tmp, f)), { recursive: true }); writeFileSync(join(tmp, f), t); }
    for (const f of ikili) { mkdirSync(dirname(join(tmp, f)), { recursive: true }); copyFileSync(join(ROOT, f), join(tmp, f)); }
    execFileSync(process.execPath, ['scripts/build.mjs', '--write'], { cwd: tmp, env: { ...process.env, OG: '0', GITHUB_SHA: '' }, stdio: 'pipe' });
    for (const f of Object.keys(metin)) if (f.endsWith('.html')) metin[f] = readFileSync(join(tmp, f), 'utf8');
  } catch (e) { throw new Error('şablon içinde build başarısız: ' + String((e.stdout || '') + (e.stderr || '') || e.message).slice(-600)); }
  finally { rmSync(tmp, { recursive: true, force: true }); }
  return { ornek: ORNEK, metin, ikili: ikili.sort() };
}

// Klasöre yazar (garage-sablon deposunu güncellemek için)
export function makeTemplate(outDir) {
  const { metin, ikili } = templateFiles();
  if (existsSync(outDir)) rmSync(outDir, { recursive: true, force: true });
  for (const [f, t] of Object.entries(metin)) { mkdirSync(dirname(join(outDir, f)), { recursive: true }); writeFileSync(join(outDir, f), t); }
  for (const f of ikili) { mkdirSync(dirname(join(outDir, f)), { recursive: true }); copyFileSync(join(ROOT, f), join(outDir, f)); }
  return Object.keys(metin).length + ikili.length;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(process.argv[2] || '_sablon');
  const n = makeTemplate(out);
  console.log('✓ şablon hazır: ' + relative(process.cwd(), out) + ' (' + n + ' dosya)');
}
