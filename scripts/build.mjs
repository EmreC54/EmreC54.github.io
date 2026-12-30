// Garage — kontrol ve yayın betiği. GitHub Actions her push'ta çalıştırır; yerelde de çalışır:
//   node scripts/build.mjs           → kontrol et + _site/ klasörüne yayın kopyasını hazırla
//   node scripts/build.mjs --check   → sadece kontrol et (hiçbir dosya yazmaz)
//   node scripts/build.mjs --write   → ayrıca feed.xml, sitemap.xml, robots.txt, api/, yazi/<slug>.html ve assets/js/icerik.js'i
//                                     kök klasöre yaz; sayfalardaki metinleri icerik.json'a göre güncelle
// Yaptıkları: posts/index.json'u doğrular, sayfalardaki iç bağlantıları kontrol eder, RSS beslemesi ve
// site haritası üretir, build.json (commit, çalıştırma no, zaman) yazar, sw.js önbellek sürümünü günceller.
// Bir hata bulursa çıkış kodu 1 ile durur: bozuk bir sürüm yayına çıkmaz.
// Sadece Node.js'in kendi modüllerini kullanır (npm install gerekmez).
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, cpSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import vm from 'node:vm';
import { kodYerlestir } from './csharp-kod.mjs';

const ROOT = process.cwd();
const OUT = join(ROOT, '_site');
const SITE = 'https://emrec54.github.io';
const flags = new Set(process.argv.slice(2));
const errors = [], warnings = [];
const err = (m) => errors.push(m);
const warn = (m) => warnings.push(m);
const xml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const EXCLUDE = new Set(['_site', '.git', '.github', 'scripts', 'node_modules', '.bekci', '_ana', 'README.md', 'docs', '.og-tmp', 'LICENSE', 'posts/_sablon.md', 'posts/README.md', '.DS_Store', '.kisi-son.json',
  'csharp',     // csharp/ (C# kaynağı) yayına çıkmaz; derlenmiş hâli assets/csharp/ ayrıca kopyalanır (bkz. 3c)
  'panel']);    // panel/ (Arka Ofis) siteyle değil, Cloudflare'de yayınlanır

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name), rel = relative(ROOT, abs).split(sep).join('/');
    if (EXCLUDE.has(rel) || EXCLUDE.has(name)) continue;
    if (statSync(abs).isDirectory()) walk(abs, out); else out.push(rel);
  }
  return out;
}

// ------------------------------------------------------------------ 1. Seyir Defteri
// Her yazı posts/<slug>.md: en üstte YAML başlığı (--- … ---) — başlık, tarih, özet, etiketler — altında Markdown metin.
// Yönetim paneli (admin/) de bu biçimde yazar. posts/index.json buradan üretilir (elle değiştirme).
const FM_RE = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;
function yamlScalar(v) {
  v = v.trim();
  if (v === '' || v === '~' || v === 'null') return null;
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^'.*'$/s.test(v)) return v.slice(1, -1).replace(/''/g, "'");
  if (/^".*"$/s.test(v)) { try { return JSON.parse(v); } catch (e) { return v.slice(1, -1); } }
  if (/^\[.*\]$/s.test(v)) return v.slice(1, -1).split(',').map((x) => yamlScalar(x)).filter((x) => x !== null && x !== '');
  return v.replace(/\s+#.*$/, '');
}
// Küçük, bağımlılıksız YAML okuyucu: düz anahtar: değer, tırnaklı metin, katlanmış satırlar, >- / | blokları, [a, b] ve "- madde" listeleri
function parseFrontmatter(text) {
  const m = text.match(FM_RE);
  if (!m) return { data: null, body: text };
  const data = {}, lines = m[1].split(/\r?\n/);
  let key = null, mode = null, buf = [];
  const flush = () => {
    if (!key) return;
    if (mode === 'list') data[key] = buf.map((x) => yamlScalar(x));
    else if (mode === 'block>') data[key] = buf.map((x) => x.trim()).join(' ').trim();
    else if (mode === 'block|') data[key] = buf.map((x) => x.replace(/^ {2}/, '')).join('\n').replace(/\s+$/, '');
    else data[key] = yamlScalar(buf.join(' '));
    key = null; mode = null; buf = [];
  };
  for (const line of lines) {
    if (!line.trim() || /^\s*#/.test(line)) { if (mode && mode.startsWith('block')) buf.push(''); continue; }
    const top = line.match(/^([A-Za-z_][\w-]*):(?:\s+(.*))?$/);
    if (top && !/^\s/.test(line)) {
      flush();
      key = top[1];
      const rest = (top[2] || '').trim();
      if (rest === '') mode = 'list?';
      else if (/^[>|][-+]?$/.test(rest)) mode = rest[0] === '>' ? 'block>' : 'block|';
      else { mode = 'scalar'; buf.push(rest); }
      continue;
    }
    const item = line.match(/^\s*-\s+(.*)$/);
    if (key && (mode === 'list?' || mode === 'list') && item) { mode = 'list'; buf.push(item[1]); continue; }
    if (key) { if (mode === 'list?') mode = 'scalar'; buf.push(mode === 'block|' ? line : line.trim()); }
  }
  flush();
  Object.keys(data).forEach((k) => { if (data[k] === undefined || (Array.isArray(data[k]) && !data[k].length && k !== 'tags')) delete data[k]; });
  return { data, body: text.slice(m[0].length) };
}
const postBodies = {};
let posts = [];
const saat = {};   // isteğe bağlı saat: "11:30" — aynı gün yazılan iki kaydın sırasını belirler (yalnız sıralamada kullanılır)
const mdFiles = existsSync('posts') ? readdirSync('posts').filter((f) => f.endsWith('.md') && !f.startsWith('_') && f !== 'README.md') : [];
for (const f of mdFiles) {
  const slug = f.replace(/\.md$/, '');
  const { data, body } = parseFrontmatter(readFileSync(join('posts', f), 'utf8'));
  if (!data) { err(`posts/${f}: en üstte --- ile başlayan başlık bölümü yok (title, date, summary, tags) — örnek: docs/yazi-sablonu.md`); continue; }
  const d = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v == null ? v : String(v).slice(0, 10));
  posts.push({ slug, title: data.title != null ? String(data.title) : '', date: d(data.date), summary: data.summary != null ? String(data.summary) : '',
    tags: Array.isArray(data.tags) ? data.tags.map(String) : (data.tags ? [String(data.tags)] : []), ...(data.updated ? { updated: d(data.updated) } : {}), ...(data.draft ? { draft: true } : {}) });
  postBodies[slug] = body; saat[slug] = data.saat != null ? String(data.saat) : '';
}
const slugs = new Set();
posts.forEach((p) => {
  const at = `posts/${p.slug}.md`;
  if (!/^[a-z0-9çğıöşü]+(-[a-z0-9çğıöşü]+)*$/.test(p.slug)) err(`${at}: dosya adı sadece küçük harf, rakam ve tire içermeli (boşluk yok)`);
  slugs.add(p.slug);
  if (!p.title) err(`${at}: title (başlık) eksik`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.date || '') || Number.isNaN(Date.parse(p.date))) err(`${at}: date YYYY-AA-GG biçiminde olmalı (ör. 2026-12-01)`);
  if (p.updated != null && (!/^\d{4}-\d{2}-\d{2}$/.test(p.updated) || Number.isNaN(Date.parse(p.updated)))) err(`${at}: updated YYYY-AA-GG biçiminde olmalı`);
  if (!p.summary) warn(`${at}: summary yok — listede ve RSS'te özet görünmez`);
});
const yeniOnce = (a, b) => String(b.date || '').localeCompare(String(a.date || '')) || saat[b.slug].localeCompare(saat[a.slug]);
posts.sort(yeniOnce);
const postsIndex = () => JSON.stringify({ _not: 'Bu dosya scripts/build.mjs tarafından posts/*.md başlıklarından üretilir — elle değiştirme.', posts }, null, 2) + '\n';   // okuma süresi (dk) yazı sayfaları çizilirken eklenir
const live = posts.filter((p) => !p.draft && p.slug && p.date);

// ------------------------------------------------------------------ 2. İç bağlantılar
const files = walk(ROOT);
const fileSet = new Set(files);
const exists = (p) => fileSet.has(p) || existsSync(join(ROOT, p));
const pages = files.filter((f) => f.endsWith('.html'));
const API_FILES = ['index', 'emre', 'stack', 'experience', 'posts', 'cv', 'health'].flatMap((n) => ['api/' + n + '.json', 'api/en/' + n + '.json']).concat(['api/openapi.json']);
const POST_FILES = live.map((p) => 'yazi/' + p.slug + '.html');   // her yazının statik sayfası (bkz. 5)
const GENERATED = new Set(['feed.xml', 'sitemap.xml', 'robots.txt', 'assets/js/icerik.js', 'posts/index.json', ...API_FILES, ...POST_FILES]);   // build.json: depodaki yer tutucu, CI'da gerçek bilgiyle değişir
for (const f of pages) {
  const html = readFileSync(f, 'utf8');
  for (const m of html.matchAll(/\s(href|src)=(?!["']|&quot;)([^\s>]*)/g)) err(`${f}: tırnaksız ${m[1]} → ${m[2] || '(boş)'}`);
  for (const m of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    const raw = m[1];
    if (/^(https?:|mailto:|tel:|data:|javascript:|#)/i.test(raw)) continue;
    const path = decodeURIComponent(raw.split('#')[0].split('?')[0]).replace(/^\//, '');
    if (!path || GENERATED.has(path)) continue;
    if (!exists(path)) err(`${f}: kırık bağlantı → ${raw}`);
  }
}
for (const f of files.filter((x) => x.startsWith('assets/css/') && x.endsWith('.css'))) {
  const css = readFileSync(f, 'utf8');
  for (const m of css.matchAll(/url\((?!["']?data:)["']?([^"')]+)["']?\)/g)) {
    if (/^(https?:|#|%23)/i.test(m[1])) continue;
    const target = join(dirname(f), m[1]).split(sep).join('/');
    if (!exists(target)) err(`${f}: bulunamayan dosya → ${m[1]}`);
  }
}
for (const f of files.filter((x) => x.startsWith('assets/js/') && x.endsWith('.js'))) {   // menü ve terminaldeki sayfa adları
  const js = readFileSync(f, 'utf8');
  for (const m of js.matchAll(/'([a-z0-9-]+\.html)(?:#[^']*)?'/g)) if (!exists(m[1])) err(`${f}: bulunamayan sayfa → ${m[1]}`);
}

// ------------------------------------------------------------------ 3. Üretilen dosyalar
const rfc822 = (d) => new Date(d + 'T09:00:00+03:00').toUTCString();
const feed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Seyir Defteri — Emre Çuhadar</title>
    <link>${SITE}/seyir-defteri.html</link>
    <atom:link href="${SITE}/feed.xml" rel="self" type="application/rss+xml"/>
    <description>Backend, önbellekleme, loglama ve izleme üzerine notlar.</description>
    <language>tr</language>
${live.length ? `    <lastBuildDate>${rfc822(live[0].date)}</lastBuildDate>\n` : ''}${live.map((p) => `    <item>
      <title>${xml(p.title)}</title>
      <link>${SITE}/yazi/${encodeURIComponent(p.slug)}.html</link>
      <guid isPermaLink="false">${SITE}/posts/${p.slug}</guid>
      <pubDate>${rfc822(p.date)}</pubDate>
${(p.tags || []).map((t) => `      <category>${xml(t)}</category>\n`).join('')}      <description>${xml(p.summary || '')}</description>
    </item>
`).join('')}  </channel>
</rss>
`;
const gitDate = (f) => { try { return execSync(`git log -1 --format=%cs -- "${f}"`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch (e) { return ''; } };
const today = new Date().toISOString().slice(0, 10);
const listed = pages.filter((f) => !/^(404|offline|yazi)\.html$/.test(f) && !f.startsWith('yazi/') && !f.startsWith('admin/')).sort((a, b) => (a === 'index.html' ? -1 : b === 'index.html' ? 1 : a.localeCompare(b)));
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${listed.map((f) => `  <url><loc>${SITE}/${f === 'index.html' ? '' : f}</loc><lastmod>${gitDate(f) || today}</lastmod><priority>${f === 'index.html' ? '1.0' : f === 'garaj.html' ? '0.9' : '0.7'}</priority></url>`).join('\n')}
${live.map((p) => `  <url><loc>${SITE}/yazi/${encodeURIComponent(p.slug)}.html</loc><lastmod>${p.updated || gitDate('posts/' + p.slug + '.md') || p.date}</lastmod><priority>0.6</priority></url>`).join('\n')}
</urlset>
`;
const robots = `User-agent: *\nAllow: /\nDisallow: /admin/\n\nSitemap: ${SITE}/sitemap.xml\n`;

// ------------------------------------------------------------------ 3b. İçerik: icerik.json → sayfalar
// Kişisel metinler tek dosyada (icerik.json). Yayında:
//  · assets/js/icerik.js üretilir (terminal, Veri Odası, takım çantası bu veriyi kullanır),
//  · sayfalardaki data-icerik="anahtar" öğelerinin metni ve <!-- icerik:liste --> blokları doldurulur.
// --write ile kök klasördeki sayfalar da güncellenir (yerel önizleme aynı görünsün diye).
let ICERIK = null;
const ce = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
(() => {
  if (!existsSync('icerik.json')) { err('icerik.json yok — kişisel metinler bu dosyada olmalı'); return; }
  try { ICERIK = JSON.parse(readFileSync('icerik.json', 'utf8')); }
  catch (e) {
    const pos = Number((e.message.match(/position (\d+)/) || [])[1]);
    const line = Number.isFinite(pos) ? readFileSync('icerik.json', 'utf8').slice(0, pos).split('\n').length : null;
    err('icerik.json okunamadı' + (line ? ` (satır ${line} civarı)` : '') + ': ' + e.message + ' — çoğu zaman eksik/fazla virgül ya da tırnaktır');
    ICERIK = null; return;
  }
  if (ICERIK.kisi != null) {   // kimlik: şablon/kişiselleştirme bunu kullanır
    const k = ICERIK.kisi;
    if (typeof k !== 'object') err('icerik.json → kisi bir nesne olmalı');
    else for (const f of ['ad', 'github', 'eposta']) if (!k[f] || typeof k[f] !== 'string') err('icerik.json → kisi.' + f + ' eksik');
  }
  const bi = (v, at) => { if (!v || typeof v !== 'object' || typeof v.tr !== 'string' || typeof v.en !== 'string') err(`icerik.json → ${at}: { "tr": "…", "en": "…" } olmalı`); };
  const ym = (v, at) => { if (v != null && v !== '' && !/^\d{4}(-\d{2})?$/.test(v)) err(`icerik.json → ${at}: "2026" ya da "2026-10" biçiminde olmalı`); };
  const P = ICERIK.profile || {};
  ['role', 'team', 'location'].forEach((k) => bi(P[k], 'profile.' + k));
  Object.entries(ICERIK.texts || {}).forEach(([k, v]) => bi(v, 'texts.' + k));
  (ICERIK.experience || []).forEach((e, i) => {
    const at = `experience[${i + 1}]`;
    if (!e.company) err(`icerik.json → ${at}.company eksik`);
    bi(e.role, at + '.role'); bi(e.team, at + '.team'); ym(e.start, at + '.start'); ym(e.end, at + '.end');
    if (!e.start) err(`icerik.json → ${at}.start eksik`);
    if (e.note && (e.note.tr || e.note.en)) bi(e.note, at + '.note');
    (e.highlights || []).forEach((h, j) => bi(h, `${at}.highlights[${j + 1}]`));
  });
  (ICERIK.education || []).forEach((e, i) => { bi(e.school, `education[${i + 1}].school`); bi(e.field, `education[${i + 1}].field`); });
  (ICERIK.languages || []).forEach((l, i) => bi(l, `languages[${i + 1}]`));
  (ICERIK.toolbox || []).forEach((d, i) => {
    bi(d.drawer, `toolbox[${i + 1}].drawer`);
    if (!Array.isArray(d.tools) || !d.tools.length) err(`icerik.json → toolbox[${i + 1}].tools boş olamaz`);
    (d.tools || []).forEach((t, j) => { if (!t.name) err(`icerik.json → toolbox[${i + 1}].tools[${j + 1}].name eksik`); if (t.note) bi(t.note, `toolbox[${i + 1}].tools[${j + 1}].note`); });
  });
})();
const icerikJs = ICERIK ? '// Bu dosya scripts/build.mjs tarafından icerik.json\'dan üretilir — elle değiştirme.\nwindow.GARAGE_ICERIK = ' +
  JSON.stringify(Object.fromEntries(Object.entries(ICERIK).filter(([k]) => !k.startsWith('_')))) + ';\n' : '';

const MON = { tr: ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'],
  trs: ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] };
const ymText = (v, l, short) => { const [y, m] = String(v).split('-'); return m ? (l === 'en' ? MON.en : short ? MON.trs : MON.tr)[+m - 1] + ' ' + y : y; };
const period = (e, l, cv) => ymText(e.start, l, cv) + ' – ' + (e.end ? ymText(e.end, l, cv) : (l === 'en' ? (cv ? 'present' : 'now') : (cv ? 'günümüz' : 'şimdi'))) + (e.note && e.note[l] ? ' · ' + e.note[l] : '');
const two = (tag, tr, en, attrs = '') => `<${tag}${attrs} data-en="${ce(en)}">${ce(tr)}</${tag}>`;
const lower = (s, l) => s.toLocaleLowerCase(l === 'en' ? 'en' : 'tr');
const BLOCKS = {
  about_timeline: (I) => [
    ...(I.education || []).map((e) => `<li class="tile">${two('span', 'eğitim', 'education', ' class="when"')}${two('strong', e.school.tr, e.school.en)}${two('span', e.field.tr + '.', e.field.en + '.', ' class="desc"')}</li>`),
    ...[...(I.experience || [])].reverse().map((e) => `<li class="tile${e.end ? '' : ' now'}">${two('span', period(e, 'tr'), period(e, 'en'), ' class="when"')}${two('strong', e.company + ' — ' + e.role.tr, e.company + ' — ' + e.role.en)}${two('span', e.team.tr + ' ekibi.', e.team.en + ' team.', ' class="desc"')}</li>`)
  ].join('\n        '),
  about_bench: (I) => (I.toolbox || []).map((d) => `<div class="tile now">${two('span', lower(d.drawer.tr, 'tr'), lower(d.drawer.en, 'en'), ' class="when"')}<ul class="chips">${d.tools.map((t) => '<li>' + ce(t.name) + '</li>').join('')}</ul></div>`).join('\n        '),
  about_api: (I) => {
    const P = I.profile || {}, prev = (I.experience || []).find((e) => e.end), ed = (I.education || [])[0];
    const json = (l) => '{\n' + [['role', P.role && P.role[l]], ['team', P.team && P.team[l]], ['company', P.company], ['since', P.since], ['location', P.location && P.location[l]],
      ['previously', prev && prev.role[l]], ['education', ed && (ed.school[l] + ' · ' + ed.field[l])]].filter((r) => r[1])
      .map((r) => '  <span class="k">"' + r[0] + '"</span>: "' + ce(r[1]) + '"').join(',\n') + '\n}';
    return `<pre data-en="${ce(json('en'))}">${json('tr')}</pre>`;
  },
  cv_jobs: (I) => (I.experience || []).map((e) => `<div class="job"><div class="job-top">${two('b', e.role.tr, e.role.en)}${two('span', period(e, 'tr', true), period(e, 'en', true))}</div>${two('div', e.company + ' · ' + e.team.tr, e.company + ' · ' + e.team.en, ' class="org"')}` +
    ((e.highlights || []).length ? '<ul>' + e.highlights.map((h) => two('li', h.tr, h.en)).join('') + '</ul>' : '') + '</div>').join('\n          '),
  cv_education: (I) => (I.education || []).map((e) => `<div class="job"><div class="job-top">${two('b', e.school.tr, e.school.en)}</div>${two('div', e.field.tr, e.field.en, ' class="org"')}</div>`).join('\n          '),
  cv_skills: (I) => (I.toolbox || []).map((d) => `<div class="skill-group">${two('small', d.drawer.tr, d.drawer.en)}${d.tools.map((t) => '<span>' + ce(t.name) + '</span>').join('')}</div>`).join('\n          '),
  cv_languages: (I) => (I.languages || []).map((l) => two('p', l.tr, l.en)).join('\n          '),
  // Seyir Defteri'nin etiket çubuğu sayfayla birlikte gelsin: page.js aynı düğmeleri yeniden çizer, boy değişmez, liste kaymaz (CLS)
  etiketler: () => {
    const tags = Array.from(new Set(live.flatMap((p) => p.tags || []))).sort((a, b) => a.localeCompare(b, 'tr'));
    return tags.length ? '<button type="button" class="tag" data-tag="" aria-pressed="true" data-en="all">tümü</button>' +
      tags.map((t) => '<button type="button" class="tag" data-tag="' + ce(t) + '" aria-pressed="false">#' + ce(t) + '</button>').join('') : '';
  },
  // Kayıtlar gelene kadar listenin yeri ayrılsın: alttaki "Garaj günlüğü" önce görünüp sonra aşağı kaçmasın (CLS)
  liste_yeri: () => '<i class="post-yer" style="--n:' + Math.max(1, live.length) + '" aria-hidden="true"></i>'
};
function applyContent(html, file) {
  html = kodYerlestir(html, file, err, warn);
  if (!ICERIK) return html;
  html = html.replace(/<(h1|h2|h3|p|span|strong|b|small|li)\b([^>]*?)\sdata-icerik="([a-z0-9_]+)"([^>]*)>([\s\S]*?)<\/\1>/g, (all, tag, pre, key, post) => {
    const v = (ICERIK.texts || {})[key];
    if (!v) { err(`${file}: icerik.json → texts.${key} yok`); return all; }
    const attrs = (pre + post).replace(/\sdata-en="[^"]*"/, '');
    return `<${tag}${attrs} data-icerik="${key}" data-en="${ce(v.en)}">${ce(v.tr)}</${tag}>`;
  });
  return html.replace(/(<!-- icerik:([a-z_]+) -->)[\s\S]*?(<!-- \/icerik:\2 -->)/g, (all, open, name, close) => {
    if (!BLOCKS[name]) { err(`${file}: bilinmeyen içerik bloğu "${name}"`); return all; }
    return open + BLOCKS[name](ICERIK) + close;
  });
}

// ------------------------------------------------------------------ 3c. C# Laboratuvarı: scripts/csharp.mjs'in derlediği .NET dosyaları
// Yayında klasörün adı içeriğinin özetidir: _site/assets/csharp/<özet>/_framework/. Hangi klasörün açılacağını assets/csharp/bilgi.json
// söyler. Derlenmemişse (yerelde .NET yoksa) site yine çıkar; sayfa bunu kendisi söyler.
const CS = existsSync('assets/csharp/bilgi.json') ? JSON.parse(readFileSync('assets/csharp/bilgi.json', 'utf8')) : null;
if (!CS && existsSync('csharp')) warn('C# Laboratuvarı derlenmemiş (node scripts/csharp.mjs) — csharp.html açılır ama deneyler başlamaz');
for (const f of pages) kodYerlestir(readFileSync(f, 'utf8'), f, err, warn);   // kod kutularının her #region'ı yerinde mi, satırlar sığıyor mu?
const csDamga = (html) => (CS ? html.replace('<section class="lab cs" id="csharpLab"', (m) => m + ' data-gz="' + CS.gz + '"') : html);   // başlatma kartında inecek boyut

// ------------------------------------------------------------------ 4. API: icerik.json, config.js ve yazılardan statik JSON uçları
// /api/*.json (Türkçe) ve /api/en/*.json (İngilizce) + /api/openapi.json (OpenAPI 3.0.3). GitHub Pages bunları
// application/json ve "Access-Control-Allow-Origin: *" ile sunar; api.html sayfası bu belgeden çizilir.
let cfg = null;
try {
  const ctx = { window: { GARAGE_ICERIK: ICERIK || {} } };
  vm.runInNewContext(readFileSync('config.js', 'utf8'), ctx, { filename: 'config.js', timeout: 1000 });
  cfg = ctx.window.GARAGE || null;
  if (!cfg) err('config.js: window.GARAGE bulunamadı');
} catch (e) { err('config.js çalıştırılamadı: ' + e.message); }
const api = {};
const health = (version) => ({ status: 'Healthy', version, commit: process.env.GITHUB_SHA || null, run: Number(process.env.GITHUB_RUN_NUMBER) || null, built: new Date().toISOString(), checks: { pages: 'Healthy', posts: live.length ? 'Healthy' : 'Empty', config: cfg ? 'Healthy' : 'Unhealthy' } });
if (cfg) {
  const L = (o, l) => (o && typeof o === 'object' ? (o[l] || o.tr) : o);
  const need = (v, what) => { if ((v == null || v === '') && ICERIK) err('icerik.json/config.js: ' + what + ' eksik (API için gerekli)'); return v; };
  need(cfg.name, 'name'); need(cfg.profile && cfg.profile.company, 'profile.company');
  for (const l of ['tr', 'en']) {
    const base = l === 'tr' ? 'api/' : 'api/en/', url = (n) => SITE + '/' + base + n + '.json';
    const p = cfg.profile || {};
    const stack = (cfg.toolbox || []).map((d) => ({ id: d.id || null, name: L(d.drawer, l), tools: (d.tools || []).map((t) => ({ name: t.name, note: L(t.note, l) || null })) }));
    const tools = stack.flatMap((d) => d.tools.map((t) => t.name));
    const jobs = (cfg.experience || []).map((e) => ({ role: L(e.role, l), company: e.company, team: L(e.team, l) || null, start: e.start, end: e.end || null, current: !e.end, note: e.note ? L(e.note, l) : null }));
    const schools = (cfg.education || []).map((e) => ({ school: L(e.school, l), field: L(e.field, l) }));
    const links = { site: cfg.site || SITE, github: cfg.github || null, linkedin: cfg.linkedin || null, email: cfg.email ? 'mailto:' + cfg.email : null };
    const role = L(p.role, l), team = L(p.team, l);
    const summary = l === 'tr'
      ? `${role} · ${p.company}${team ? ' (' + team + ')' : ''}. Araçlar: ${tools.join(', ')}.`
      : `${role} at ${p.company}${team ? ' (' + team + ')' : ''}. Tools: ${tools.join(', ')}.`;
    const nav = { self: null, profile: url('emre'), stack: url('stack'), experience: url('experience'), posts: url('posts'), cv: url('cv'), health: url('health'), openapi: SITE + '/api/openapi.json', docs: SITE + '/api.html' };
    const withLinks = (name, body) => Object.assign(body, { _links: Object.assign({}, nav, { self: url(name) }) });
    api[base + 'emre.json'] = withLinks('emre', { name: cfg.name, role, company: p.company || null, team: team || null, since: p.since || null, location: L(p.location, l) || cfg.city || null, timeZone: cfg.timeZone || null, summary, stack: tools, links });
    api[base + 'stack.json'] = withLinks('stack', { count: tools.length, drawers: stack });
    api[base + 'experience.json'] = withLinks('experience', { experience: jobs, education: schools });
    api[base + 'posts.json'] = withLinks('posts', { count: live.length, posts: live.map((x) => ({ slug: x.slug, title: x.title, date: x.date, tags: x.tags || [], summary: x.summary || '', url: SITE + '/yazi/' + encodeURIComponent(x.slug) + '.html', markdown: SITE + '/posts/' + x.slug + '.md' })) });
    api[base + 'cv.json'] = {
      $schema: 'https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json',
      basics: { name: cfg.name, label: role, email: cfg.email || undefined, url: cfg.site || SITE, summary,
        location: { city: cfg.city || undefined, countryCode: 'TR' },
        profiles: [cfg.github && { network: 'GitHub', username: cfg.github.split('/').pop(), url: cfg.github }, cfg.linkedin && { network: 'LinkedIn', url: cfg.linkedin }].filter(Boolean) },
      work: jobs.map((j) => ({ name: j.company, position: j.role, startDate: j.start, endDate: j.end || undefined, summary: [j.team, j.note].filter(Boolean).join(' · ') || undefined })),
      education: schools.map((s) => ({ institution: s.school, area: s.field })),
      skills: stack.map((d) => ({ name: d.name, keywords: d.tools.map((t) => t.name) })),
      meta: { canonical: url('cv'), version: 'v1.0.0', lastModified: today }
    };
    api[base + 'index.json'] = withLinks('index', { name: 'Emre API', version: '1.0.0', language: l, endpoints: ['emre', 'stack', 'experience', 'posts', 'cv', 'health'].map((n) => ({ path: '/' + base + n + '.json', url: url(n) })) });
  }
  // OpenAPI 3.0.3 — örnekler gerçek cevaplardan alınır; Türkçe metinler x-*-tr alanlarında
  const ex = (n) => (n === 'health' ? Object.assign(health('garage-3f9c0a1b2d4e'), { commit: '9b1e2c7d4a…', run: 42, built: '2026-11-23T09:41:00.000Z' }) : api['api/' + n + '.json']);
  const op = (n, tag, sum, sumTr, desc, descTr, schema) => ({ get: { tags: [tag], operationId: 'get' + n[0].toUpperCase() + n.slice(1), summary: sum, 'x-summary-tr': sumTr, description: desc, 'x-description-tr': descTr,
    responses: { 200: { description: 'OK', 'x-description-tr': 'Başarılı', headers: { 'Access-Control-Allow-Origin': { schema: { type: 'string', example: '*' } } }, content: { 'application/json': { schema: { $ref: '#/components/schemas/' + schema }, example: ex(n) } } },
      404: { description: 'Not found (GitHub Pages returns its HTML 404 page)', 'x-description-tr': 'Bulunamadı (GitHub Pages HTML 404 sayfasını döner)' } } } });
  const str = { type: 'string' }, strN = { type: 'string', nullable: true }, links = { type: 'object', additionalProperties: { type: 'string', format: 'uri', nullable: true } };
  api['api/openapi.json'] = {
    openapi: '3.0.3',
    info: { title: 'Emre API', version: '1.0.0', description: 'Read-only JSON endpoints for Emre Çuhadar’s site, generated from icerik.json on every deploy. No authentication; CORS enabled.', 'x-description-tr': 'Emre Çuhadar’ın sitesinin salt okunur JSON uçları; her yayında icerik.json’dan üretilir. Kimlik doğrulama yok; CORS açık.', contact: { name: cfg.name, email: cfg.email, url: cfg.site || SITE } },
    servers: [{ url: SITE + '/api', description: 'Türkçe' }, { url: SITE + '/api/en', description: 'English' }],
    tags: [{ name: 'profile', description: 'Who I am', 'x-description-tr': 'Ben kimim' }, { name: 'content', description: 'Posts', 'x-description-tr': 'Yazılar' }, { name: 'system', description: 'Index and health', 'x-description-tr': 'Dizin ve sağlık' }],
    paths: {
      '/index.json': op('index', 'system', 'API index', 'API dizini', 'Lists every endpoint with its absolute URL.', 'Tüm uçları tam adresleriyle listeler.', 'Index'),
      '/emre.json': op('emre', 'profile', 'Profile', 'Profil', 'Name, role, company, location, stack and links.', 'Ad, rol, şirket, konum, araçlar ve bağlantılar.', 'Profile'),
      '/stack.json': op('stack', 'profile', 'Toolbox', 'Takım çantası', 'Technologies grouped by drawer, each with a short note.', 'Çekmecelere göre teknolojiler ve kısa notları.', 'Stack'),
      '/experience.json': op('experience', 'profile', 'Experience and education', 'Deneyim ve eğitim', 'Jobs (newest first; end: null means current) and education.', 'İşler (en yeni en üstte; end: null hâlâ devam ediyor demek) ve eğitim.', 'Experience'),
      '/posts.json': op('posts', 'content', 'Logbook posts', 'Seyir Defteri yazıları', 'Published posts, newest first, with links to the page and the Markdown source.', 'Yayımlanmış yazılar, en yeni en üstte; sayfa ve Markdown kaynağı bağlantılarıyla.', 'PostList'),
      '/cv.json': op('cv', 'profile', 'Résumé (JSON Resume)', 'Özgeçmiş (JSON Resume)', 'The CV in the open JSON Resume v1.0.0 format; any JSON Resume theme can render it.', 'Açık JSON Resume v1.0.0 biçiminde özgeçmiş; herhangi bir JSON Resume temasıyla çizilebilir.', 'Resume'),
      '/health.json': op('health', 'system', 'Health', 'Sağlık', 'Build status: version, commit and build time of the deployed site.', 'Yayındaki sitenin sürümü, commit’i ve derlenme zamanı.', 'Health')
    },
    components: { schemas: {
      Links: links,
      Index: { type: 'object', required: ['name', 'version', 'endpoints'], properties: { name: str, version: str, language: { type: 'string', enum: ['tr', 'en'] }, endpoints: { type: 'array', items: { type: 'object', properties: { path: str, url: { type: 'string', format: 'uri' } } } }, _links: { $ref: '#/components/schemas/Links' } } },
      Profile: { type: 'object', required: ['name', 'role', 'company'], properties: { name: str, role: str, company: str, team: strN, since: { type: 'string', example: '2026-10', nullable: true }, location: strN, timeZone: strN, summary: str, stack: { type: 'array', items: str }, links: links, _links: { $ref: '#/components/schemas/Links' } } },
      Tool: { type: 'object', required: ['name'], properties: { name: str, note: strN } },
      Drawer: { type: 'object', required: ['name', 'tools'], properties: { id: strN, name: str, tools: { type: 'array', items: { $ref: '#/components/schemas/Tool' } } } },
      Stack: { type: 'object', required: ['count', 'drawers'], properties: { count: { type: 'integer' }, drawers: { type: 'array', items: { $ref: '#/components/schemas/Drawer' } }, _links: { $ref: '#/components/schemas/Links' } } },
      Job: { type: 'object', required: ['role', 'company', 'start'], properties: { role: str, company: str, team: strN, start: str, end: strN, current: { type: 'boolean' }, note: strN } },
      School: { type: 'object', required: ['school'], properties: { school: str, field: str } },
      Experience: { type: 'object', properties: { experience: { type: 'array', items: { $ref: '#/components/schemas/Job' } }, education: { type: 'array', items: { $ref: '#/components/schemas/School' } }, _links: { $ref: '#/components/schemas/Links' } } },
      Post: { type: 'object', required: ['slug', 'title', 'date'], properties: { slug: str, title: str, date: { type: 'string', format: 'date' }, tags: { type: 'array', items: str }, summary: str, url: { type: 'string', format: 'uri' }, markdown: { type: 'string', format: 'uri' } } },
      PostList: { type: 'object', properties: { count: { type: 'integer' }, posts: { type: 'array', items: { $ref: '#/components/schemas/Post' } }, _links: { $ref: '#/components/schemas/Links' } } },
      Resume: { type: 'object', description: 'JSON Resume v1.0.0 (https://jsonresume.org/schema)', 'x-description-tr': 'JSON Resume v1.0.0 (https://jsonresume.org/schema)', properties: { basics: { type: 'object' }, work: { type: 'array', items: { type: 'object' } }, education: { type: 'array', items: { type: 'object' } }, skills: { type: 'array', items: { type: 'object' } }, meta: { type: 'object' } } },
      Health: { type: 'object', required: ['status', 'version'], properties: { status: { type: 'string', enum: ['Healthy'] }, version: str, commit: strN, run: { type: 'integer', nullable: true }, built: { type: 'string', format: 'date-time' }, checks: { type: 'object', additionalProperties: str } } }
    } }
  };
}
// Arka Ofis (panel/) adresleri ve kısa adları okunur ada bununla çevirir: hangi sayfa, hangi ders, hangi deney
const ofisAdlari = () => {
  const ad = (f) => (/<title[^>]*>([^<]*)/.exec(readFileSync(f, 'utf8')) || ['', f])[1].split(/ [—·] |: /)[0].trim(), tur = { g: ['index', 'garaj'], c: ['hakkimda', 'cv', 'takim-cantasi', 'iletisim'], o: ['seyir-defteri', 'ogren', 'sozluk'], l: ['veri-odasi', 'sema', 'api', 'kontrol-odasi', 'csharp'] }, elle = { index: 'Giriş', cv: 'CV', 404: 'Olmayan sayfa' };
  const sayfalar = {}, deneyler = { 'sema:istek': 'Bir isteğin yolculuğu', 'api:istek': 'API konsolu', 'veri:sql': 'SQL konsolu', 'veri:dizin': 'Dizin laboratuvarı' }, lab = { csharp: 'C#', kuyruk: 'Kuyruk', onbellek: 'Önbellek', dayaniklilik: 'Dayanıklılık' };
  for (const f of readdirSync(ROOT).filter((x) => x.endsWith('.html') && !/^(offline|yazi)\.html$/.test(x))) {
    const k = f.slice(0, -5), h = readFileSync(f, 'utf8'); sayfalar[k === 'index' ? '/' : '/' + f] = [elle[k] || ad(f), Object.keys(tur).find((t) => tur[t].includes(k)) || 'd'];
    for (const l of h.matchAll(/<section[^>]*\sdata-lab="([a-z]+)"[\s\S]*?<\/section>/g)) for (const m of l[0].matchAll(/data-deney="([a-z]+)"[^>]*>\s*<b[^>]*>([^<]+)/g)) deneyler[l[1] + ':' + m[1]] = (lab[l[1]] || l[1]) + ': ' + m[2].trim();
  }
  for (const p of live) sayfalar['/yazi/' + p.slug + '.html'] = [p.title, 'o', p.date];
  const o = existsSync('assets/data/ogren.json') ? JSON.parse(readFileSync('assets/data/ogren.json', 'utf8')) : { dersler: [] };
  return { sayfalar, dersler: Object.fromEntries(o.dersler.map((d) => [d.id, d.t[0]])), deneyler };
};
const writeApi = (dir, version) => {
  const h = health(version);
  const all = Object.assign({}, api, { 'api/health.json': Object.assign(h, { _links: api['api/emre.json'] ? Object.assign({}, api['api/emre.json']._links, { self: SITE + '/api/health.json' }) : undefined }), 'api/en/health.json': Object.assign({}, h, { _links: api['api/en/emre.json'] ? Object.assign({}, api['api/en/emre.json']._links, { self: SITE + '/api/en/health.json' }) : undefined }) });
  if (dir === OUT && existsSync('panel')) all['api/adlar.json'] = ofisAdlari();
  for (const [f, body] of Object.entries(all)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), JSON.stringify(body, null, 2) + '\n'); }
  return Object.keys(all).length;
};
// openapi.json'daki her yol için iki dilde de dosya üretildi mi?
if (cfg) for (const path of Object.keys(api['api/openapi.json'].paths)) for (const b of ['api', 'api/en']) if (path !== '/health.json' && !api[b + path]) err('API: ' + b + path + ' üretilemedi');

// ------------------------------------------------------------------ 4b. Yazı başına paylaşım görseli (og)
// Makinede Chrome varsa (GitHub Actions'ta hep var) her yazı için 1200×630 bir kart çizilir: LinkedIn'de yazının kendi başlığı görünür.
// Chrome yoksa sitenin genel paylaşım görseli kullanılır; yayın durmaz.
const ogImages = {};
function renderOgCards(outDir) {
  const chrome = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].find((b) => { try { execSync('command -v ' + b, { stdio: 'ignore' }); return true; } catch (e) { return false; } });
  if (!chrome || process.env.OG === '0' || !live.length) { if (!chrome && live.length) warn('Chrome bulunamadı — yazılar genel paylaşım görselini kullanacak'); return; }
  const tmp = join(ROOT, '.og-tmp'); mkdirSync(tmp, { recursive: true });
  const font = (f) => 'file://' + join(ROOT, 'assets/fonts', f).split(sep).join('/');
  const fmt = (d) => { const [y, m, g] = d.split('-'); return +g + ' ' + MON.tr[+m - 1] + ' ' + y; };
  mkdirSync(join(outDir, 'assets/img/og'), { recursive: true });
  for (const p of live) {
    const html = `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><style>
@font-face{font-family:B;src:url(${font('BigShoulders-Bold.woff')})}@font-face{font-family:M;src:url(${font('JetBrainsMono-Regular.woff')})}@font-face{font-family:I;src:url(${font('Inter-Regular.woff')})}
html,body{margin:0;width:1200px;height:630px;overflow:hidden;background:#0d0e11}
.bg{position:absolute;inset:0;background:radial-gradient(70% 90% at 15% 0%,rgba(242,179,61,.16),transparent 60%),repeating-linear-gradient(0deg,rgba(255,255,255,.025) 0 1px,transparent 1px 32px),repeating-linear-gradient(90deg,rgba(255,255,255,.025) 0 1px,transparent 1px 32px),linear-gradient(#15171b,#0b0c0f)}
.k{position:absolute;left:72px;top:70px;font:20px M;color:#f2b33d;letter-spacing:.08em}
h1{position:absolute;left:72px;right:72px;top:118px;margin:0;font:700 ${p.title.length > 48 ? 70 : 84}px/1 B;color:#f3f1ea;text-transform:uppercase;letter-spacing:.01em;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
.m{position:absolute;left:72px;bottom:70px;font:22px I;color:#c8cbd0}.m b{color:#f2b33d;font-weight:400}
.u{position:absolute;right:72px;bottom:70px;font:20px M;color:#4fd18b}
.t{position:absolute;left:0;right:0;bottom:0;height:16px;background:repeating-linear-gradient(135deg,#f2b33d 0 18px,#121316 18px 36px)}
</style></head><body><div class="bg"></div><div class="k">// SEYİR DEFTERİ · EMRE ÇUHADAR</div><h1>${htmlEsc(p.title)}</h1>
<div class="m">${fmt(p.date)}${(p.tags || []).slice(0, 4).map((t) => ' &nbsp;<b>#' + htmlEsc(t) + '</b>').join('')}</div><div class="u">emrec54.github.io</div><div class="t"></div></body></html>`;
    const src = join(tmp, p.slug + '.html'), out = join(outDir, 'assets/img/og', p.slug + '.png');
    writeFileSync(src, html);
    try {
      execSync(`${chrome} --headless=new --no-sandbox --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=1200,630 --screenshot="${out}" "file://${src}"`, { stdio: 'ignore', timeout: 30000 });
      if (existsSync(out)) ogImages[p.slug] = 'assets/img/og/' + p.slug + '.png';
    } catch (e) { warn('paylaşım görseli çizilemedi: ' + p.slug); }
  }
  rmSync(tmp, { recursive: true, force: true });
}

// ------------------------------------------------------------------ 5. Yazı sayfaları: yazi/<slug>.html
// Her yazı için arama motorlarının okuyabileceği, paylaşılınca başlığı ve özeti görünen statik bir sayfa.
// Şablon yazi.html; içerik blog.js'in kendi Markdown çeviricisiyle (Node'da, vm içinde) önceden çizilir.
// Sayfa bir alt klasörde olduğu için <base href="../"> kullanılır: tüm göreli adresler köke göre çözülür.
const htmlEsc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const postPages = {};
(() => {
  if (!existsSync('yazi.html') || !existsSync('assets/js/blog.js')) { if (live.length) err('yazi.html ya da assets/js/blog.js yok — yazı sayfaları üretilemedi'); return; }
  const box = { window: {}, document: { addEventListener() {} }, navigator: {}, console };
  box.window.GARAGE = { lang: () => 'tr', t: (tr) => tr };
  try { vm.createContext(box); vm.runInContext(readFileSync('assets/js/blog.js', 'utf8'), box, { filename: 'assets/js/blog.js', timeout: 2000 }); }
  catch (e) { err('blog.js Node içinde çalıştırılamadı: ' + e.message); return; }
  const blog = box.window.GARAGE.blog;
  const siteJs = existsSync('assets/js/site.js') ? readFileSync('assets/js/site.js', 'utf8') : '';
  const icon = (n) => { const m = siteJs.match(new RegExp('^\\s*' + n + ":\\s*'([^']*)'", 'm')); return '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (m ? m[1] : '') + '</svg>'; };
  const tpl = readFileSync('yazi.html', 'utf8');
  const replaceOnce = (html, re, to, what) => { if (!re.test(html)) { err('yazi.html şablonunda bulunamadı: ' + what); return html; } return html.replace(re, to); };
  live.forEach((p, i) => {
    let md = '';
    md = postBodies[p.slug]; if (md == null) return;
    const url = `${SITE}/yazi/${encodeURIComponent(p.slug)}.html`, self = `yazi/${p.slug}.html`;
    const r = blog.render(md);
    p.dk = blog.minutes(md);   // liste süreyi buradan okur: Seyir Defteri bütün yazıları indirmek zorunda kalmaz
    const desc = p.summary || (r.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 155));
    const toc = r.toc.length >= 3 ? '<nav class="toc mono" aria-label="İçindekiler"><span>içindekiler</span>' + r.toc.map((t) => '<a href="#' + t.id + '">' + t.text + '</a>').join('') + '</nav>' : '';
    const article =
      '<header class="post-head">' +
        '<p class="kicker">$ cat ' + htmlEsc(p.slug) + '.md</p>' +
        '<h1>' + htmlEsc(p.title) + '</h1>' +
        '<p class="post-meta mono"><span>' + blog.fmtDate(p.date) + '</span><span>· ' + blog.minutes(md) + ' dk okuma</span>' +
        (p.tags || []).map((t) => '<a class="t" href="seyir-defteri.html?tag=' + encodeURIComponent(t) + '">#' + htmlEsc(t) + '</a>').join('') + '</p>' +
        '<div class="share">' +
          '<button type="button" class="btn btn-sm" data-copy="url">' + icon('link') + 'Bağlantıyı kopyala</button>' +
          '<a class="btn btn-sm" href="https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(url) + '" target="_blank" rel="noopener">' + icon('linkedin') + 'LinkedIn’de paylaş</a>' +
          '<button type="button" class="btn btn-sm" data-print>' + icon('printer') + 'Yazdır</button>' +
        '</div>' +
      '</header>' + toc + '<div class="prose">' + r.html + '</div>';
    const prev = live[i + 1], next = live[i - 1];
    const nav = (prev ? '<a href="yazi/' + encodeURIComponent(prev.slug) + '.html"><small class="mono">← önceki</small><b>' + htmlEsc(prev.title) + '</b></a>' : '<span></span>') +
      (next ? '<a href="yazi/' + encodeURIComponent(next.slug) + '.html"><small class="mono">sonraki →</small><b>' + htmlEsc(next.title) + '</b></a>' : '<span></span>');
    const ld = { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, description: desc, datePublished: p.date, dateModified: p.updated || p.date,
      inLanguage: 'tr', url, mainEntityOfPage: url, image: SITE + '/assets/img/og.jpg', keywords: (p.tags || []).join(', ') || undefined,
      author: { '@type': 'Person', name: 'Emre Çuhadar', url: SITE + '/' }, publisher: { '@type': 'Person', name: 'Emre Çuhadar', url: SITE + '/' } };
    let h = tpl;
    h = replaceOnce(h, /<meta charset="utf-8">/, '<meta charset="utf-8">\n  <base href="../">', 'charset');
    h = replaceOnce(h, /<title[^>]*>[\s\S]*?<\/title>/, '<title>' + htmlEsc(p.title) + ' — Seyir Defteri · Emre Çuhadar</title>', '<title>');
    h = replaceOnce(h, /<meta name="description"[^>]*>/, '<meta name="description" content="' + htmlEsc(desc) + '">', 'description');
    h = replaceOnce(h, /<meta name="robots"[^>]*>/, '<meta name="robots" content="index, follow">\n  <link rel="canonical" href="' + url + '">', 'robots');
    h = replaceOnce(h, /<meta property="og:title"[^>]*>/, '<meta property="og:title" content="' + htmlEsc(p.title) + '">', 'og:title');
    h = replaceOnce(h, /<meta property="og:description"[^>]*>/, '<meta property="og:description" content="' + htmlEsc(desc) + '">', 'og:description');
    h = replaceOnce(h, /<meta property="og:url"[^>]*>/, '<meta property="og:url" content="' + url + '">\n  <meta property="article:published_time" content="' + p.date + '">' +
      (p.tags || []).map((t) => '\n  <meta property="article:tag" content="' + htmlEsc(t) + '">').join(''), 'og:url');
    h = replaceOnce(h, /<\/head>/, '  <script type="application/ld+json">' + JSON.stringify(ld).replace(/</g, '\\u003c') + '</script>\n</head>', '</head>');
    h = replaceOnce(h, /<body([^>]*)data-page="yazi"/, '<body$1data-page="yazi" data-slug="' + p.slug + '"', 'body data-page');
    h = h.replace(/href="#([^"]*)"/g, 'href="' + encodeURI(self) + '#$1"');      // sayfa içi bağlantılar <base> yüzünden köke gitmesin
    h = replaceOnce(h, /<article class="post" id="post">[\s\S]*?<\/article>/, '<article class="post" id="post" data-lang="tr">' + article + '</article>', '#post');
    h = replaceOnce(h, /(<nav class="post-nav" id="postNav"[^>]*>)<\/nav>/, '$1' + nav + '</nav>', '#postNav');
    postPages[self] = applyContent(h, self);
  });
})();

// ------------------------------------------------------------------ Sonuç
warnings.forEach((w) => console.log('uyarı: ' + w));
if (errors.length) {
  errors.forEach((e) => console.error('HATA:  ' + e));
  console.error(`\n${errors.length} hata bulundu — yayın durduruldu.`);
  process.exit(1);
}
console.log(`✓ ${posts.length} kayıt, ${pages.length} sayfa ve ${files.length} dosya kontrol edildi; kırık bağlantı yok.`);
if (flags.has('--check')) process.exit(0);

if (flags.has('--write')) {
  writeFileSync('feed.xml', feed); writeFileSync('sitemap.xml', sitemap); writeFileSync('robots.txt', robots); writeFileSync('posts/index.json', postsIndex());
  const n = writeApi(ROOT, 'local');
  if (icerikJs) { mkdirSync('assets/js', { recursive: true }); writeFileSync('assets/js/icerik.js', icerikJs); }
  let changed = 0;
  for (const f of pages) { if (/^yazi\//.test(f)) continue; const h = readFileSync(f, 'utf8'), n2 = applyContent(h, f); if (n2 !== h) { writeFileSync(f, n2); changed++; } }
  if (changed) console.log('✓ icerik.json → ' + changed + ' sayfanın metni güncellendi.');
  mkdirSync('yazi', { recursive: true });
  for (const f of readdirSync('yazi')) if (f.endsWith('.html') && !postPages['yazi/' + f]) rmSync(join('yazi', f));   // silinen/taslağa alınan yazılar
  for (const [f, h] of Object.entries(postPages)) writeFileSync(f, h);
  console.log('✓ feed.xml, sitemap.xml, robots.txt, ' + n + ' API dosyası (api/) ve ' + Object.keys(postPages).length + ' yazı sayfası (yazi/) kök klasöre yazıldı.');
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const hash = createHash('sha256');
const htmlOut = [];
for (const f of files.sort()) {
  if (GENERATED.has(f) || /^yazi\/[^/]+\.html$/.test(f)) continue;   // yazı sayfaları her yayında yeniden üretilir (taslağa alınan yazının eski sayfası yayına çıkmaz)
  mkdirSync(dirname(join(OUT, f)), { recursive: true });
  if (f.endsWith('.html')) htmlOut.push(f); else cpSync(join(ROOT, f), join(OUT, f));
  if (f !== 'sw.js') hash.update(f).update(readFileSync(f));
}
writeFileSync(join(OUT, 'feed.xml'), feed);
writeFileSync(join(OUT, 'sitemap.xml'), sitemap);
writeFileSync(join(OUT, 'robots.txt'), robots);
mkdirSync(join(OUT, 'posts'), { recursive: true }); writeFileSync(join(OUT, 'posts/index.json'), postsIndex());
writeFileSync(join(OUT, '.nojekyll'), '');
if (icerikJs) { mkdirSync(join(OUT, 'assets/js'), { recursive: true }); writeFileSync(join(OUT, 'assets/js/icerik.js'), icerikJs); }
for (const [f, h] of Object.entries(postPages)) { mkdirSync(dirname(join(OUT, f)), { recursive: true }); writeFileSync(join(OUT, f), h); }
if (CS) {
  hash.update(CS.ozet);
  cpSync(join(ROOT, 'assets/csharp/_framework'), join(OUT, 'assets/csharp', CS.ozet, '_framework'), { recursive: true });
  writeFileSync(join(OUT, 'assets/csharp/bilgi.json'), JSON.stringify({ ...CS, yol: CS.ozet + '/' }));
}
const version = 'garage-' + hash.digest('hex').slice(0, 12);
// Sürüm etiketi: CSS/JS adreslerine ?v=… eklenir; yeni yayında tarayıcı eski dosyayı önbellekten getiremez
const vTag = version.slice(7);
const stamp = (html) => html.replace(/(\s(?:href|src)=")((?:\.\.\/)?(?:assets\/(?:css|js)\/[\w.-]+\.(?:css|js)|config\.js))"/g, '$1$2?v=' + vTag + '"');
// Güvenlik: her sayfaya içerik güvenlik politikası (CSP). Sayfa sadece kendi dosyalarını ve izin verilen birkaç hizmeti yükleyebilir;
// satır içi betikler parmak iziyle (sha256) tek tek izinlidir. Yönetim paneli (admin/) kendi kurallarıyla çalışır, dokunulmaz.
// Ziyaret kaydı açıksa (config.js → analytics.ofis) kayıt sunucusuna istek atılabilir ve Gizlilik sayfasının o hâle göre yazılmış metni yayınlanır
const OFIS = String((cfg && cfg.analytics && cfg.analytics.ofis) || '').trim();
if (OFIS && !/^https?:\/\/[a-z0-9.-]+(:\d+)?$/.test(OFIS)) err("config.js: analytics.ofis yalnız adres olmalı, ör. 'https://garaj-ofis.adin.workers.dev' (sonunda / olmadan)");
const ofisMetni = (html) => (OFIS ? html.replace(/<!-- ofis:yok -->[\s\S]*?<!-- \/ofis:yok -->/g, '').replace(/<!-- ofis:var\n([\s\S]*?)\n-->/g, '$1') : html.replace(/<!-- ofis:yok -->([\s\S]*?)<!-- \/ofis:yok -->/g, '$1').replace(/<!-- ofis:var\n[\s\S]*?\n-->/g, ''));
const CSP_BASE = {
  'default-src': ["'self'"],
  'script-src': ["'self'", 'https://gc.zgo.at', 'https://giscus.app'],
  'style-src': ["'self'", "'unsafe-inline'"],
  'img-src': ["'self'", 'data:', 'blob:', 'https://*.goatcounter.com', 'https://gc.zgo.at', 'https://avatars.githubusercontent.com'],
  'font-src': ["'self'"],
  'connect-src': ["'self'", 'https://api.open-meteo.com', 'https://geocoding-api.open-meteo.com', 'https://api.github.com', 'https://*.goatcounter.com', ...(OFIS ? [OFIS] : [])],
  'frame-src': ["'self'", 'https://giscus.app'],
  'worker-src': ["'self'"], 'manifest-src': ["'self'"], 'media-src': ["'self'"],
  'object-src': ["'none'"], 'base-uri': ["'self'"], 'form-action': ["'self'"]
};
function secure(html, f) {
  if (f.startsWith('admin/')) return html;
  const hashes = [];
  for (const m of html.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*type="application\/ld\+json")[^>]*>([\s\S]*?)<\/script>/g)) hashes.push("'sha256-" + createHash('sha256').update(m[1], 'utf8').digest('base64') + "'");
  // WebAssembly çalıştıran iki sayfada 'wasm-unsafe-eval' (yalnız WebAssembly derlemesine izin verir; eval'e değil): C# Laboratuvarı
  // (.NET) ve Veri Odası. İkincisinde SQLite bir Web Worker'da derlenir; tarayıcı belgenin kuralını işçiye de uygularsa diye orada da var.
  const extra = f === 'veri-odasi.html' || f === 'csharp.html' ? ["'wasm-unsafe-eval'"] : [];
  const pol = Object.entries(CSP_BASE).map(([k, v]) => k + ' ' + (k === 'script-src' ? v.concat(extra, hashes) : v).join(' ')).join('; ');
  return html.replace(/<meta charset="utf-8">(\s*<base [^>]*>)?/, (m0) => m0 + '\n  <meta http-equiv="Content-Security-Policy" content="' + pol + '">\n  <meta name="referrer" content="strict-origin-when-cross-origin">');
}
for (const f of htmlOut) writeFileSync(join(OUT, f), secure(stamp(csDamga(ofisMetni(applyContent(readFileSync(join(ROOT, f), 'utf8'), f)))), f));
renderOgCards(OUT);
const withOg = (h, f) => { const slug = f.replace(/^yazi\//, '').replace(/\.html$/, ''); const img = ogImages[slug]; if (!img) return h;
  return h.replace(/(<meta property="og:image" content=")[^"]*"/, '$1' + SITE + '/' + img + '"').replace(SITE + '/assets/img/og.jpg', SITE + '/' + img)
    .replace(/<meta name="twitter:image" content="[^"]*">/, '<meta name="twitter:image" content="' + SITE + '/' + img + '">'); };
for (const f of Object.keys(postPages)) writeFileSync(join(OUT, f), secure(stamp(withOg(postPages[f], f)), f));
writeApi(OUT, version);
if (existsSync(join(OUT, 'sw.js'))) writeFileSync(join(OUT, 'sw.js'), readFileSync(join(OUT, 'sw.js'), 'utf8').replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`));
// "Garajını kur" sihirbazı için kişisel olmayan şablon paketi (sadece bu sitede; şablondan kurulan sitelerde sablon.mjs yok)
if (existsSync('scripts/sablon.mjs')) {
  try {
    const { templateFiles } = await import('./sablon.mjs');
    const t = templateFiles();
    mkdirSync(join(OUT, 'kur'), { recursive: true });
    writeFileSync(join(OUT, 'kur/sablon.json'), JSON.stringify({ surum: version, ...t }));
    writeFileSync(join(OUT, 'kur/ornek.json'), JSON.stringify({ surum: version, ornek: t.ornek }));   // sihirbazın önizlemesi için küçük parça (tam paket sadece zip'te)
  } catch (e) { err('şablon paketi üretilemedi: ' + e.message); }
}
if (process.env.GITHUB_SHA) {
  writeFileSync(join(OUT, 'build.json'), JSON.stringify({ sha: process.env.GITHUB_SHA, run: Number(process.env.GITHUB_RUN_NUMBER) || null, ref: process.env.GITHUB_REF_NAME || null, time: new Date().toISOString(), cache: version }, null, 2));
}
console.log(`✓ _site/ hazır (${files.length} dosya, önbellek sürümü ${version}).`);
