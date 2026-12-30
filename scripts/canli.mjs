// Garage — canlı veriler (scripts/canli.mjs). Yayında, build.mjs'ten sonra çalışır:  node scripts/canli.mjs _site
//
// 1) GitHub'daki son çalışmalar → _site/api/activity.json
//    Son commit'ler (birleştirme commit'leri hariç), son 28 günün günlük commit sayısı ve son güncellenen projeler.
//    Garaj sayfasındaki "son çalışmalar" şeridi ve giriş odasındaki sunucu dolabının LED'leri bunu okur.
// 2) Hava durumu → _site/api/hava.json
//    Garaj tabelasındaki sıcaklık için dört günün saat saat tahmini (Open-Meteo). İstek buradan, GitHub'ın makinesinden gider;
//    ziyaretçinin tarayıcısı Open-Meteo'ya hiç bağlanmaz. Yayın her sabah yenilendiği için tahmin hep tazedir.
// 3) Garaj günlüğü → _site/api/gunluk.json
//    Bu deponun birleştirilen pull request'leri: başlık, tarih, kısa özet ve ayrıntı (PR açıklaması). PR yoksa son commit'ler.
//    Seyir Defteri'ndeki "Garaj günlüğü" bunu gösterir.
// 4) Durum → _site/api/durum.json
//    Son 30 günün duman testi ve yayın çalıştırmaları (GitHub Actions). Durum sayfası canlı olarak GitHub'dan okur;
//    GitHub'a ulaşamazsa (ör. istek sınırı) bu anlık görüntüyü kullanır.
// 5) Haftalık rapor → _site/api/haftalik.json
//    Hafta hafta: yayına çıkan değişiklikler (ilk commit'ten canlıya kadar geçen süreyle), yayınlar, canlı kontroller, takılan
//    işler ve düzelme süreleri, yazılar. Biten bir hafta bir kez hesaplanır; sonraki yayınlarda canlıdaki
//    dosyadan olduğu gibi taşınır. Yani arşiv kendiliğinden büyür ve her yayında aynı geçmiş yeniden sorulmaz.
//
// Ziyaretçiyle ilgili hiçbir veri toplanmaz: bütün kaynaklar bu deponun GitHub'daki kayıtları ve hava tahminidir.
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
const REPO = process.env.GITHUB_REPOSITORY || (cfg.giscus && cfg.giscus.repo) || (OWNER ? OWNER + '/' + OWNER + '.github.io' : '');
const GH = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
if (process.env.GITHUB_TOKEN) GH.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;

async function get(url, headers = {}) {
  const r = await fetch(url, { headers: { 'User-Agent': 'garage-canli', ...headers }, signal: AbortSignal.timeout(12000) });
  return r;
}
const write = (name, data, bosluk = 2) => {
  mkdirSync(join(OUT, 'api'), { recursive: true });
  writeFileSync(join(OUT, 'api', name), JSON.stringify(data, null, bosluk) + '\n');
};
const day = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));

// ------------------------------------------------------------------ 1) GitHub: son çalışmalar
async function activity() {
  const base = { updated: NOW.toISOString(), user: OWNER || null, profile: OWNER ? 'https://github.com/' + OWNER : null, timeZone: TZ };
  if (!OWNER) { write('activity.json', { ...base, status: 'off', recent: [], daily: [], repos: [] }); log('activity: GitHub kullanıcısı yok'); return; }
  const H = GH;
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

// ------------------------------------------------------------------ 2) Hava durumu: saat saat tahmin
async function hava() {
  const w = cfg.weather || {}, base = { updated: NOW.toISOString(), source: 'Open-Meteo' };
  if (!w.enabled) { write('hava.json', { ...base, status: 'off', saatler: [] }); return; }
  try {
    const r = await get('https://api.open-meteo.com/v1/forecast?latitude=' + w.latitude + '&longitude=' + w.longitude + '&hourly=temperature_2m,weather_code,is_day,wind_speed_10m&timeformat=unixtime&forecast_days=4');
    if (!r.ok) throw new Error('Open-Meteo ' + r.status);
    const h = (await r.json()).hourly || {}, saatler = (h.time || []).map((t, i) => [t, h.temperature_2m[i], h.weather_code[i], h.is_day[i], h.wind_speed_10m[i]]).filter((x) => typeof x[1] === 'number');
    if (!saatler.length) throw new Error('tahmin boş geldi');
    write('hava.json', { ...base, status: 'ok', alanlar: ['zaman', 'sicaklik', 'kod', 'gunduz', 'ruzgar'], saatler }, 0);
    log('hava.json: ' + saatler.length + ' saat');
  } catch (e) {
    write('hava.json', { ...base, status: 'error', saatler: [] });
    log('hava: ' + e.message);
  }
}

// ------------------------------------------------------------------ 3) GitHub: garaj günlüğü (birleştirilen PR'lar)
const strip = (s) => String(s).replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*_`~]+/g, '').replace(/\s+/g, ' ').trim();
function prParca(body) {
  const md = String(body || '').replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, '').split('\n')
    .filter((l) => !/Generated (with|by) \[Claude Code\]/i.test(l) && !/^\s*https:\/\/claude\.ai\/code\//.test(l) && !/^\s*-{3,}\s*$/.test(l))
    .join('\n').replace(/\n{3,}/g, '\n\n').trim();
  const ATLA = /^(ne değişti|neler değişti|denendi|test|testler|notlar?|senin yapman gereken.*|neden.*\?|önce .*|sonuç|diğer|genel|ek|yeni)$/i;
  const basliklar = [];
  for (const l of md.split('\n')) {
    const m = l.match(/^\s*\*\*(.+?)\*\*:?\s*$/) || l.match(/^#{2,3}\s+(.+?)\s*$/);
    if (!m) continue;
    const t = strip(m[1]).replace(/^\d+\.\s*/, '').replace(/[:.]$/, '').trim();
    if (t && t.length <= 60 && !ATLA.test(t) && !basliklar.some((b) => b.startsWith(t) || t.startsWith(b))) basliklar.push(t);
  }
  // Özet: açıklamanın başındaki düz paragraf (başlıktan ya da listeden önce); açıklama başlıkla başlıyorsa özet yok
  let ozet = '';
  for (const para of md.split(/\n{2,}/)) {
    const p = para.trim();
    if (!p) continue;
    if (/^(#|\*\*[^*]+\*\*:?\s*$|[-*] |\||\d+\. |>|```)/.test(p)) break;
    ozet = strip(p.split('\n')[0]); if (ozet.length > 220) ozet = ozet.slice(0, 217) + '…';
    break;
  }
  return { ozet, basliklar: basliklar.slice(0, 6), govde: md.length > 8000 ? md.slice(0, 8000) + '\n\n…' : md };
}
async function gunluk() {
  const base = { updated: NOW.toISOString(), repo: REPO || null };
  if (!REPO) { write('gunluk.json', { ...base, status: 'off', kayitlar: [] }); return; }
  try {
    const r = await get('https://api.github.com/repos/' + REPO + '/pulls?state=closed&sort=updated&direction=desc&per_page=100', GH);
    if (!r.ok) throw new Error('pulls ' + r.status);
    const prs = (await r.json()).filter((p) => p.merged_at).sort((a, b) => (a.merged_at < b.merged_at ? 1 : -1)).slice(0, 80);
    let kayitlar = prs.map((p) => ({ tur: 'pr', n: p.number, baslik: p.title, tarih: p.merged_at, url: p.html_url,
      bot: (p.user && (p.user.type === 'Bot' || /\[bot\]$/.test(p.user.login))) || false, ...prParca(p.body) }));
    if (!kayitlar.length) {   // PR'sız çalışılan depolar (ör. şablondan kurulan siteler): son commit'ler
      const c = await get('https://api.github.com/repos/' + REPO + '/commits?per_page=40', GH);
      if (c.ok) kayitlar = (await c.json()).filter((x) => !(x.parents && x.parents.length > 1)).map((x) => {
        const [baslik, ...rest] = String((x.commit && x.commit.message) || '').split('\n');
        return { tur: 'commit', n: x.sha.slice(0, 7), baslik: baslik.trim(), tarih: (x.commit.committer || x.commit.author).date, url: x.html_url, bot: false, ozet: '', basliklar: [], govde: rest.join('\n').trim().slice(0, 4000) };
      });
    }
    write('gunluk.json', { ...base, status: 'ok', kayitlar });
    log('gunluk.json: ' + kayitlar.length + ' kayıt');
  } catch (e) {
    write('gunluk.json', { ...base, status: 'error', kayitlar: [] });
    log('gunluk: ' + e.message);
  }
}

// ------------------------------------------------------------------ 4) GitHub Actions: durum anlık görüntüsü
async function durum() {
  const base = { updated: NOW.toISOString(), repo: REPO || null };
  if (!REPO) { write('durum.json', { ...base, status: 'off', smoke: [], deploy: [] }); return; }
  const from = new Date(NOW.getTime() - 30 * 864e5).toISOString().slice(0, 10);
  const runs = async (file) => {
    const r = await get('https://api.github.com/repos/' + REPO + '/actions/workflows/' + file + '/runs?per_page=100&created=' + encodeURIComponent('>=' + from), GH);
    if (r.status === 404) return [];
    if (!r.ok) throw new Error(file + ' ' + r.status);
    return ((await r.json()).workflow_runs || []).map((x) => ({ id: x.id, durum: x.status, sonuc: x.conclusion, olay: x.event, tarih: x.created_at, url: x.html_url }));
  };
  try {
    const smoke = await runs('smoke.yml'), deploy = await runs('deploy.yml');
    write('durum.json', { ...base, status: 'ok', smoke, deploy });
    log('durum.json: ' + smoke.length + ' duman testi, ' + deploy.length + ' yayın (30 gün)');
  } catch (e) {
    write('durum.json', { ...base, status: 'error', smoke: [], deploy: [] });
    log('durum: ' + e.message);
  }
}

// ------------------------------------------------------------------ 5) Haftalık rapor
const HAFTA = { surum: 1, ilk: 8, enCok: 26 };   // hesap değişirse surum artar: eski haftalar da yeniden hesaplanır
const DK = 60000, ts = (t) => new Date(t).getTime();
// Haftanın pazartesisi (YYYY-AA-GG, sitenin saat diliminde) ve ISO hafta numarası
const gunEkle = (g, n) => new Date(ts(g + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const pazartesi = (d) => { const g = day(d), hg = (new Date(g + 'T00:00:00Z').getUTCDay() + 6) % 7; return gunEkle(g, -hg); };
function isoHafta(bas) {
  const per = new Date(gunEkle(bas, 3) + 'T00:00:00Z'), yil = per.getUTCFullYear(), oc4 = new Date(Date.UTC(yil, 0, 4));
  return { yil, no: 1 + Math.round((ts(bas + 'T00:00:00Z') - (oc4.getTime() - ((oc4.getUTCDay() + 6) % 7) * 864e5)) / (7 * 864e5)) };
}
const ortanca = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };
async function haftalik() {
  const base = { updated: NOW.toISOString(), repo: REPO || null, timeZone: TZ, surum: HAFTA.surum };
  if (!REPO) { write('haftalik.json', { ...base, status: 'off', haftalar: [] }); return; }
  try {
    const bu = pazartesi(NOW);
    // Canlıdaki rapor: biten haftalar olduğu gibi taşınır
    const eski = new Map();
    try {
      const r = cfg.site ? await get(String(cfg.site).replace(/\/$/, '') + '/api/haftalik.json') : null;
      const j = r && r.ok ? await r.json() : null;
      if (j && j.surum === HAFTA.surum && j.repo === REPO) for (const h of j.haftalar || []) if (h.bitti && h.bas < bu) { delete h.hiz; delete h.hatali; delete h.eksik; eski.set(h.bas, h); }   // ilk üç alan, Aralık 2026'da kaldırılan ziyaretçi ölçümünden kalma
    } catch (e) { /* ilk yayın ya da site kapalı: hepsi yeniden hesaplanır */ }
    const yeni = [];
    for (let i = 0; i < HAFTA.ilk; i++) { const b = gunEkle(bu, -7 * i); if (!eski.has(b)) yeni.push(b); }
    const enEski = yeni[yeni.length - 1];

    const sayfala = async (yol, ad) => {
      const out = [];
      for (let p = 1; p <= 6; p++) {
        const r = await get('https://api.github.com/repos/' + REPO + yol + '&per_page=100&page=' + p, GH);
        if (r.status === 404) return out;
        if (!r.ok) throw new Error(ad + ' ' + r.status);
        const j = await r.json(), l = Array.isArray(j) ? j : j.workflow_runs || [];
        out.push(...l);
        if (l.length < 100) break;
      }
      return out;
    };
    const calis = async (dosya) => (await sayfala('/actions/workflows/' + dosya + '/runs?created=' + encodeURIComponent('>=' + gunEkle(enEski, -1)), dosya))
      .filter((x) => x.status === 'completed' && x.conclusion !== 'skipped')
      .map((x) => ({ id: x.id, olay: x.event, sonuc: x.conclusion, sha: x.head_sha, baslik: x.display_title, url: x.html_url, t: ts(x.created_at),
        // bitiş: updated_at; sonradan dokunulmuş bir kayıt (ör. silinen günlük) süreyi şişirmesin diye en çok 30 dk
        son: Math.min(ts(x.updated_at), ts(x.run_started_at || x.created_at) + 30 * DK), sure: 0, bas: ts(x.run_started_at || x.created_at) }))
      .map((x) => Object.assign(x, { sure: x.son - x.bas })).sort((a, b) => a.t - b.t);
    const yayin = await calis('deploy.yml'), duman = await calis('smoke.yml');
    const prs = new Map((await sayfala('/pulls?state=closed&sort=updated&direction=desc', 'pulls')).filter((p) => p.merged_at && p.merge_commit_sha).map((p) => [p.merge_commit_sha, p]));

    // Değişiklik = ana dala giden her itme. Canlıya çıkışı: onu içeren ilk başarılı yayının bitişi (iptal olan ya da takılan
    // yayının değişikliği bir sonrakiyle çıkar). Hata: yayını ya da hemen ardından gelen duman testi takıldıysa.
    const degisiklik = [], gorulen = new Set();
    for (const y of yayin) {
      if ((y.olay !== 'push' && y.olay !== 'workflow_run') || gorulen.has(y.sha)) continue;
      gorulen.add(y.sha);
      const c = yayin.find((x) => x.sonuc === 'success' && x.t >= y.t);
      if (!c) continue;
      const hafta = pazartesi(c.son);
      if (!yeni.includes(hafta)) continue;
      const pr = prs.get(y.sha), test = duman.find((d) => d.t >= c.son - DK && d.t <= c.son + 15 * DK);
      let ilk = y.t;
      const cr = await get('https://api.github.com/repos/' + REPO + (pr ? '/pulls/' + pr.number + '/commits?per_page=100' : '/commits/' + y.sha), GH);
      if (cr.ok) { const j = await cr.json(); ilk = Math.min(...(Array.isArray(j) ? j : [j]).map((k) => ts(k.commit.author.date)).filter((t) => t > 0), pr ? ts(pr.created_at) : y.t); }
      degisiklik.push({ hafta, tur: pr ? 'pr' : 'commit', n: pr ? pr.number : y.sha.slice(0, 7), baslik: String(pr ? pr.title : y.baslik).slice(0, 160),
        url: pr ? pr.html_url : 'https://github.com/' + REPO + '/commit/' + y.sha, bot: !!(pr && pr.user && (pr.user.type === 'Bot' || /\[bot\]$/.test(pr.user.login))),
        ilk: new Date(ilk).toISOString(), canli: new Date(c.son).toISOString(), hat: Math.round(c.sure / 1000), hata: y.sonuc === 'failure' || !!(test && test.sonuc === 'failure') });
    }
    const olaylar = [];
    for (const [tur, l] of [['yayin', yayin], ['kontrol', duman]]) {
      l.forEach((x, i) => {
        if (x.sonuc !== 'failure' && x.sonuc !== 'timed_out') return;
        if (i && ['failure', 'timed_out'].includes(l[i - 1].sonuc)) return;   // art arda takılanlar tek olay
        const d = l.slice(i + 1).find((z) => z.sonuc === 'success');
        olaylar.push({ hafta: pazartesi(x.son), tur, tarih: new Date(x.son).toISOString(), duzeldi: d ? new Date(d.son).toISOString() : null, url: x.url });
      });
    }
    let yazilar = [];
    try { yazilar = (JSON.parse(readFileSync('posts/index.json', 'utf8')).posts || []).filter((p) => !p.draft); } catch (e) { /* yazı yok */ }

    const hesap = (bas) => {
      const son = gunEkle(bas, 6), bitti = bas < bu;
      const dg = degisiklik.filter((d) => d.hafta === bas).map(({ hafta, ...d }) => d).sort((a, b) => (a.canli < b.canli ? -1 : 1));
      const yh = yayin.filter((x) => pazartesi(x.son) === bas), kh = duman.filter((x) => pazartesi(x.son) === bas && x.sonuc !== 'cancelled');
      const h = { ...isoHafta(bas), bas, son, bitti, degisiklik: dg,
        sure: ortanca(dg.map((d) => Math.round((ts(d.canli) - ts(d.ilk)) / DK))), hat: ortanca(dg.map((d) => d.hat)),
        yayin: { degisiklik: yh.filter((x) => x.sonuc === 'success' && x.olay !== 'schedule').length, gunluk: yh.filter((x) => x.sonuc === 'success' && x.olay === 'schedule').length, hata: yh.filter((x) => x.sonuc === 'failure').length },
        kontrol: { n: kh.length, gecen: kh.filter((x) => x.sonuc === 'success').length, anlar: kh.map((x) => [Math.round((x.son - ts(bas + 'T00:00:00Z')) / DK), x.sonuc === 'success' ? 1 : 0]) },
        olaylar: olaylar.filter((o) => o.hafta === bas).map(({ hafta, ...o }) => o),
        yazilar: yazilar.filter((p) => p.date >= bas && p.date <= son).map((p) => ({ slug: p.slug, title: p.title, date: p.date })) };
      return h;
    };
    const haftalar = yeni.map(hesap);
    haftalar.push(...eski.values());
    haftalar.sort((a, b) => (a.bas < b.bas ? 1 : -1));
    // İlk yayından önceki haftalar yazılmaz
    while (haftalar.length > 1) { const h = haftalar[haftalar.length - 1]; if (h.degisiklik.length || h.kontrol.n || h.olaylar.length || h.yayin.gunluk) break; haftalar.pop(); }
    write('haftalik.json', { ...base, status: 'ok', haftalar: haftalar.slice(0, HAFTA.enCok) });
    log('haftalik.json: ' + haftalar.length + ' hafta (' + yeni.length + ' hesaplandı, ' + eski.size + ' taşındı)');
  } catch (e) {
    write('haftalik.json', { ...base, status: 'error', haftalar: [] });
    log('haftalik: ' + e.message);
  }
}

await activity();
await hava();
await gunluk();
await durum();
await haftalik();
