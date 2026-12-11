// Garage — canlı veriler (scripts/canli.mjs). Yayında, build.mjs'ten sonra çalışır:  node scripts/canli.mjs _site
//
// 1) GitHub'daki son çalışmalar → _site/api/activity.json
//    Son commit'ler (birleştirme commit'leri hariç), son 28 günün günlük commit sayısı ve son güncellenen projeler.
//    Garaj sayfasındaki "son çalışmalar" şeridi ve giriş odasındaki sunucu dolabının LED'leri bunu okur.
// 2) Ziyaretçilerin gerçek hız ölçümleri → _site/api/vitals.json
//    site.js her sayfa kapanırken açılış (LCP), tıklama tepkisi (INP) ve giriş odasının hazır olma süresini kaba
//    aralıklar (kovalar) hâlinde GoatCounter'a kimliksiz olay olarak gönderir ('hiz-lcp-250' gibi). Burada son 30
//    günün sayıları GoatCounter'ın herkese açık sayaç uçlarından okunur, dağılım ve p75 hesaplanır; Kontrol Odası
//    bunu grafik olarak gösterir. GoatCounter ayarlarında "Allow adding visitor counts on your website" açık olmalı.
//
// Ağ yoksa, kota dolduysa ya da ayar kapalıysa yayını durdurmaz: dosya "veri yok" durumuyla yazılır.
// Yerelde denemek için:  GITHUB_TOKEN=$(gh auth token) node scripts/canli.mjs .
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const OUT = process.argv[2] || '_site';
const NOW = new Date();
const log = (...a) => console.log('  canlı ·', ...a);

let cfg = {};
try {
  const ctx = { window: { GARAGE_ICERIK: {} } };
  vm.runInNewContext(readFileSync('config.js', 'utf8'), ctx, { filename: 'config.js', timeout: 1000 });
  cfg = ctx.window.GARAGE || {};
} catch (e) { log('config.js okunamadı: ' + e.message); }
const TZ = cfg.timeZone || 'Europe/Istanbul';
const OWNER = process.env.GITHUB_REPOSITORY_OWNER || ((cfg.github || '').match(/github\.com\/([^/?#]+)/) || [])[1] || '';

async function get(url, headers = {}) {
  const r = await fetch(url, { headers: { 'User-Agent': 'garage-canli', ...headers }, signal: AbortSignal.timeout(12000) });
  return r;
}
const write = (name, data) => {
  mkdirSync(join(OUT, 'api'), { recursive: true });
  writeFileSync(join(OUT, 'api', name), JSON.stringify(data, null, 2) + '\n');
};
const day = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));

// ------------------------------------------------------------------ 1) GitHub: son çalışmalar
async function activity() {
  const base = { updated: NOW.toISOString(), user: OWNER || null, profile: OWNER ? 'https://github.com/' + OWNER : null, timeZone: TZ };
  if (!OWNER) { write('activity.json', { ...base, status: 'off', recent: [], daily: [], repos: [] }); log('activity: GitHub kullanıcısı yok'); return; }
  const H = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (process.env.GITHUB_TOKEN) H.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
  const since = new Date(NOW.getTime() - 28 * 864e5);
  try {
    const rr = await get('https://api.github.com/users/' + OWNER + '/repos?type=owner&sort=pushed&per_page=30', H);
    if (!rr.ok) throw new Error('repos ' + rr.status);
    const all = (await rr.json()).filter((r) => !r.fork && !r.archived && !r.private);
    const active = all.filter((r) => new Date(r.pushed_at) >= since).slice(0, 6);
    const commits = [];
    for (const r of active) {
      const cr = await get('https://api.github.com/repos/' + OWNER + '/' + r.name + '/commits?per_page=100&since=' + since.toISOString(), H);
      if (!cr.ok) { log('commits ' + r.name + ' ' + cr.status); continue; }
      for (const c of await cr.json()) {
        const msg = ((c.commit && c.commit.message) || '').split('\n')[0].trim();
        if (!msg || (c.parents && c.parents.length > 1) || /^Merge (pull request|branch|remote)/i.test(msg)) continue;
        commits.push({ repo: r.name, message: msg.length > 110 ? msg.slice(0, 107) + '…' : msg, sha: c.sha.slice(0, 7), date: (c.commit.committer || c.commit.author).date, url: c.html_url });
      }
    }
    commits.sort((a, b) => (a.date < b.date ? 1 : -1));
    const counts = {};
    for (const c of commits) counts[day(c.date)] = (counts[day(c.date)] || 0) + 1;
    const daily = [];
    for (let i = 27; i >= 0; i--) { const d = day(NOW.getTime() - i * 864e5); daily.push({ date: d, count: counts[d] || 0 }); }
    const per = {}; for (const c of commits) per[c.repo] = (per[c.repo] || 0) + 1;
    const repos = all.slice(0, 6).map((r) => ({ name: r.name, description: r.description || '', language: r.language || null, stars: r.stargazers_count || 0, pushed: r.pushed_at, url: r.html_url, commits28: per[r.name] || 0 }));
    write('activity.json', { ...base, status: 'ok', recent: commits.slice(0, 10), daily, repos });
    log('activity.json: ' + commits.length + ' commit (28 gün), ' + repos.length + ' proje');
  } catch (e) {
    write('activity.json', { ...base, status: 'error', recent: [], daily: [], repos: [] });
    log('activity: ' + e.message);
  }
}

// ------------------------------------------------------------------ 2) GoatCounter: gerçek hız ölçümleri
// Kovalar site.js'teki G.KOVA ile aynı olmalı (ms; her kova kendi alt sınırıyla adlandırılır)
const KOVA = { lcp: [0, 250, 500, 1000, 2500, 4000], inp: [0, 50, 100, 200, 500], oda: [0, 500, 1000, 2000, 4000] };
function p75(buckets) {
  const n = buckets.reduce((a, b) => a + b.count, 0); if (!n) return null;
  let cum = 0;
  for (const b of buckets) {
    if (cum + b.count >= 0.75 * n) {
      if (b.to == null) return b.from;                          // son (açık) kova: en az bu kadar
      return Math.round(b.from + (b.to - b.from) * ((0.75 * n - cum) / b.count));
    }
    cum += b.count;
  }
  return null;
}
async function vitals() {
  const code = cfg.analytics && cfg.analytics.goatcounter;
  const base = { updated: NOW.toISOString(), period: '30d', source: 'GoatCounter' };
  if (!code) { write('vitals.json', { ...base, status: 'off', metrics: {}, navigation: null }); log('vitals: sayaç kapalı'); return; }
  const count = async (path) => {
    const r = await get('https://' + code + '.goatcounter.com/counter/' + encodeURIComponent(path) + '.json?start=month');
    if (r.status === 404) return 0;                              // bu kovaya henüz ölçüm düşmemiş
    if (r.status === 403) throw Object.assign(new Error('sayaç ayarı kapalı'), { off: true });
    if (!r.ok) throw new Error(path + ' ' + r.status);
    const j = await r.json();
    return parseInt(String(j.count || '0').replace(/\D/g, ''), 10) || 0;
  };
  try {
    const metrics = {};
    for (const [m, ks] of Object.entries(KOVA)) {
      const buckets = [];
      for (let i = 0; i < ks.length; i++) buckets.push({ from: ks[i], to: ks[i + 1] == null ? null : ks[i + 1], count: await count('hiz-' + m + '-' + ks[i]) });
      metrics[m] = { unit: 'ms', n: buckets.reduce((a, b) => a + b.count, 0), p75: p75(buckets), buckets };
    }
    const navigation = { instant: await count('hiz-gecis-anlik'), normal: await count('hiz-gecis-normal') };
    write('vitals.json', { ...base, status: 'ok', metrics, navigation });
    log('vitals.json: ' + Object.entries(metrics).map(([m, x]) => m + ' n=' + x.n + (x.p75 != null ? ' p75=' + x.p75 + 'ms' : '')).join(', '));
  } catch (e) {
    write('vitals.json', { ...base, status: e.off ? 'counter-off' : 'error', metrics: {}, navigation: null });
    log('vitals: ' + e.message + (e.off ? ' (GoatCounter → Settings → "Allow adding visitor counts on your website")' : ''));
  }
}

await activity();
await vitals();
