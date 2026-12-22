// Garage — Veri Odası'nın SQLite işçisi (veri-isci.js)
// Ayrı bir iş parçacığında (Web Worker) çalışır: gerçek SQLite 3.54 (sql.js 1.17, WebAssembly) burada, bellekte açılır.
// Sayfanın ana iş parçacığı hiç beklemez; bitmeyen bir sorgu sayfayı dondurmaz: sayfa süre dolunca bu işçiyi durdurup
// yenisini açar (zaman aşımı). Ağa, sayfaya, çerezlere erişimi yoktur; yalnız kendisine gönderilen verilerle çalışır.
// Mesajlar: { id, op, ... } → { id, ok, r } ya da { id, ok: false, error }. Açılırken ilerleme: { asama }.
/* global initSqlJs */
'use strict';
const VENDOR = '../vendor/sqljs/';
const MAX_SATIR = 2000;        // bir sonuç kümesinden sayfaya gönderilen en çok satır (gerisi sayılır)
let SQL = null, db = null, kurulum = null, yazildi = false;
const now = () => performance.now();
const qi = (n) => '"' + String(n).replace(/"/g, '""') + '"';
const tek = (sql) => { const r = db.exec(sql); return r.length && r[0].values.length ? r[0].values[0][0] : null; };

// ------------------------------------------------------------------ sentetik veri: 13 haftalık erişim kaydı
// Sitenin /api uçlarına 2026-09-21 (Pazartesi) ile 2026-12-21 arasında (UTC) gelmiş gibi 100.000 istek. Rastgele değil,
// satır numarasından hesaplanır: her açılışta aynı veri. Her saate düşen istek sayısı o saatin ağırlığıyla orantılı (gece
// az, akşam çok; cumartesi ve pazar az), saatin içinde düzgün dağılır; kimlik (id) zamanla birlikte artar. 18 Kasım
// 17:30–20:30 arasında bir olay var: /api/posts.json'a istek yağar, cevaplar yavaşlar ve 500'ler çoğalır.
// Dizin laboratuvarındaki ölçümler bu tablo üzerinde. api_routes: uçların sahibi ve önbellek süresi (JOIN örnekleri için;
// /api/eski-uc.json bilerek yok: LEFT JOIN ile bulunur).
const SENTETIK = `
CREATE TABLE access_log (
  id INTEGER PRIMARY KEY, ts TEXT NOT NULL, method TEXT NOT NULL, route TEXT NOT NULL,
  status INTEGER NOT NULL, ms INTEGER NOT NULL, bytes INTEGER NOT NULL, country TEXT NOT NULL, client TEXT NOT NULL
);
CREATE TABLE api_routes (route TEXT PRIMARY KEY, owner TEXT NOT NULL, max_age INTEGER NOT NULL);
INSERT INTO api_routes VALUES
  ('/api/posts.json', 'blog', 600), ('/api/emre.json', 'profile', 3600), ('/api/stack.json', 'profile', 3600),
  ('/api/health.json', 'ops', 0), ('/api/experience.json', 'profile', 3600), ('/api/cv.json', 'profile', 3600),
  ('/api/index.json', 'docs', 600), ('/api/openapi.json', 'docs', 600);
WITH RECURSIVE
sira(j) AS (SELECT 0 UNION ALL SELECT j + 1 FROM sira WHERE j < 499),
saat(h) AS (SELECT 0 UNION ALL SELECT h + 1 FROM saat WHERE h < 2183),
agirlik(h, w) AS (
  SELECT h, (CASE h % 24 WHEN 0 THEN 22 WHEN 1 THEN 14 WHEN 2 THEN 10 WHEN 3 THEN 8 WHEN 4 THEN 9 WHEN 5 THEN 16 WHEN 6 THEN 34
             WHEN 7 THEN 58 WHEN 8 THEN 78 WHEN 9 THEN 88 WHEN 10 THEN 92 WHEN 11 THEN 90 WHEN 12 THEN 84 WHEN 13 THEN 86 WHEN 14 THEN 92
             WHEN 15 THEN 100 WHEN 16 THEN 104 WHEN 17 THEN 108 WHEN 18 THEN 112 WHEN 19 THEN 106 WHEN 20 THEN 90 WHEN 21 THEN 70
             WHEN 22 THEN 50 ELSE 34 END)
           * (CASE (h / 24) % 7 WHEN 5 THEN 64 WHEN 6 THEN 72 ELSE 100 END)
           * (CASE WHEN h BETWEEN 1409 AND 1412 THEN 4 ELSE 1 END)
  FROM saat
),
kum(h, lo, n) AS (
  SELECT h, lo, hi - lo + 1 FROM (
    SELECT h, CAST(100000.0 * (sum(w) OVER (ORDER BY h) - w) / (SELECT sum(w) FROM agirlik) AS INTEGER) + 1 AS lo,
              CAST(100000.0 * sum(w) OVER (ORDER BY h) / (SELECT sum(w) FROM agirlik) AS INTEGER) AS hi
    FROM agirlik)
)
INSERT INTO access_log (id, ts, method, route, status, ms, bytes, country, client)
SELECT i, datetime(e, 'unixepoch'), method, route, status,
       max(1, base + b % 31 + b % 17
          + CASE WHEN c % 1000 < 15 THEN 300 + (a / 13) % 1200 WHEN c % 100 < 9 THEN base * (2 + (a / 7) % 6) ELSE 0 END
          + CASE WHEN olay AND route = '/api/posts.json' THEN 600 + (a / 7) % 1800 ELSE 0 END
          - CASE WHEN status = 304 THEN base / 2 ELSE 0 END),
       CASE WHEN status IN (304, 429) OR method = 'HEAD' THEN 0 WHEN status = 404 THEN 1240 WHEN status = 500 THEN 96 ELSE size + (a / 11) % 400 END,
       CASE WHEN b % 100 < 58 THEN 'TR' WHEN b % 100 < 70 THEN 'DE' WHEN b % 100 < 79 THEN 'US' WHEN b % 100 < 85 THEN 'NL'
            WHEN b % 100 < 90 THEN 'GB' WHEN b % 100 < 94 THEN 'AZ' WHEN b % 100 < 97 THEN 'FR' ELSE 'JP' END,
       CASE WHEN (a / 256) % 100 < 68 THEN 'desktop' WHEN (a / 256) % 100 < 97 THEN 'mobile' ELSE 'bot' END
FROM (
  SELECT *, CASE route WHEN '/api/posts.json' THEN 34 WHEN '/api/emre.json' THEN 16 WHEN '/api/stack.json' THEN 18 WHEN '/api/health.json' THEN 5
                 WHEN '/api/experience.json' THEN 15 WHEN '/api/cv.json' THEN 26 WHEN '/api/index.json' THEN 9 WHEN '/api/openapi.json' THEN 22 ELSE 8 END AS base,
            CASE route WHEN '/api/posts.json' THEN 9100 WHEN '/api/emre.json' THEN 2200 WHEN '/api/stack.json' THEN 3100 WHEN '/api/health.json' THEN 140
                 WHEN '/api/experience.json' THEN 1800 WHEN '/api/cv.json' THEN 5200 WHEN '/api/index.json' THEN 900 ELSE 7600 END AS size,
            CASE WHEN route = '/api/eski-uc.json' THEN 404
                 WHEN olay AND c % 100 < (CASE WHEN route = '/api/posts.json' THEN 60 ELSE 15 END) THEN 500
                 WHEN c % 1000 < 2 THEN 500 WHEN c % 1000 < 5 THEN 429 WHEN c % 1000 < 65 AND route <> '/api/health.json' THEN 304 ELSE 200 END AS status,
            CASE WHEN route = '/api/health.json' AND c % 10 = 0 THEN 'HEAD' ELSE 'GET' END AS method
  FROM (
    SELECT i, a, b, c, e, e BETWEEN 1795023000 AND 1795033800 AS olay,
           CASE WHEN a % 100 < 30 THEN '/api/posts.json' WHEN a % 100 < 46 THEN '/api/emre.json' WHEN a % 100 < 58 THEN '/api/stack.json'
                WHEN a % 100 < 70 THEN '/api/health.json' WHEN a % 100 < 78 THEN '/api/experience.json' WHEN a % 100 < 85 THEN '/api/cv.json'
                WHEN a % 100 < 91 THEN '/api/index.json' WHEN a % 100 < 96 THEN '/api/openapi.json' ELSE '/api/eski-uc.json' END AS route
    FROM (
      SELECT i, (i * 2654435761) % 4294967296 AS a, (i * 40503 + 12345) % 65536 AS b, (i * 2246822519 + 3266489917) % 4294967296 AS c, e
      FROM (SELECT kum.lo + sira.j AS i, 1789948800 + kum.h * 3600 + sira.j * 3600 / kum.n AS e FROM kum JOIN sira ON sira.j < kum.n)
    )
  )
);`;

// ------------------------------------------------------------------ tablolar
function olustur(t) {
  db.run('CREATE TABLE ' + qi(t.name) + ' (' + t.cols.map((c) => qi(c[0]) + ' ' + c[1]).join(', ') + ')');
}
function doldur(t) {
  if (!t.rows.length) return;
  const st = db.prepare('INSERT INTO ' + qi(t.name) + ' VALUES (' + t.cols.map(() => '?').join(', ') + ')');
  try { for (const r of t.rows) st.run(r); } finally { st.free(); }
}
// SAVEPOINT: kullanıcı konsolda bir işlem (BEGIN) açık bıraktıysa da çalışır
function grupla(f) {
  db.run('SAVEPOINT garage_yukle');
  try { f(); db.run('RELEASE garage_yukle'); } catch (e) { db.run('ROLLBACK TO garage_yukle'); db.run('RELEASE garage_yukle'); throw e; }
}
function yukle(list) {
  grupla(() => list.forEach((t) => { db.run('DROP TABLE IF EXISTS ' + qi(t.name)); olustur(t); doldur(t); }));
}
// Canlı tablolar (bu ziyaretin ölçümleri) her çalıştırmadan önce tazelenir; şema aynı kalır, satırlar yenilenir
function tazele(list) {
  grupla(() => list.forEach((t) => {
    try { db.run('DELETE FROM ' + qi(t.name)); doldur(t); }
    catch (e) { db.run('DROP TABLE IF EXISTS ' + qi(t.name)); olustur(t); doldur(t); }
  }));
}

function kur() {
  if (db) db.close();
  db = new SQL.Database();
  yazildi = false;
  const t0 = now();
  postMessage({ asama: 'veri' });
  yukle(kurulum.icerik.concat(kurulum.canli));
  const t1 = now();
  postMessage({ asama: 'sentetik' });
  db.exec(SENTETIK);
  const t2 = now();
  return { surum: tek('SELECT sqlite_version()'), ms: { veri: t1 - t0, sentetik: t2 - t1 }, sema: sema(), islem: false, yazildi };
}

// ------------------------------------------------------------------ şema (nesne gezgini, öneriler, laboratuvar)
function sema() {
  const tablolar = {}, sira = [];
  const r = db.exec("SELECT m.name, m.type, p.name, p.type, p.pk FROM sqlite_schema m JOIN pragma_table_info(m.name) p " +
    "WHERE m.type IN ('table', 'view') AND m.name NOT LIKE 'sqlite_%' ORDER BY m.name, p.cid");
  (r[0] ? r[0].values : []).forEach(([t, tur, c, ct, pk]) => {
    if (!tablolar[t]) { tablolar[t] = { name: t, view: tur === 'view', cols: [], indexes: [], count: null }; sira.push(t); }
    tablolar[t].cols.push([c, ct || '', pk ? 1 : 0]);
  });
  const ix = db.exec("SELECT m.tbl_name, m.name, m.sql IS NULL, (SELECT group_concat(name, ', ') FROM pragma_index_info(m.name)) " +
    "FROM sqlite_schema m WHERE m.type = 'index' ORDER BY m.tbl_name, m.name");
  (ix[0] ? ix[0].values : []).forEach(([t, n, oto, cols]) => { if (tablolar[t]) tablolar[t].indexes.push({ name: n, cols: cols || '', auto: !!oto }); });
  sira.forEach((t) => { if (!tablolar[t].view) try { tablolar[t].count = tek('SELECT count(*) FROM ' + qi(t)); } catch (e) { /* bozuk görünüm vb. */ } });
  const sayfa = tek('PRAGMA page_size'), kullanilan = tek('PRAGMA page_count') - tek('PRAGMA freelist_count');
  return { tables: sira.map((t) => tablolar[t]), bayt: sayfa * kullanilan, surum: tek('PRAGMA schema_version') };
}
function islemAcik() {
  try { db.run('BEGIN'); } catch (e) { return /within a transaction/i.test(e.message); }
  db.run('ROLLBACK');
  return false;
}
const kullanilanSayfa = () => tek('PRAGMA page_count') - tek('PRAGMA freelist_count');

// ------------------------------------------------------------------ çalıştır
const PLANSIZ = /^(?:EXPLAIN|PRAGMA|BEGIN|COMMIT|END|ROLLBACK|SAVEPOINT|RELEASE|CREATE|DROP|ALTER|ANALYZE|VACUUM|ATTACH|DETACH|REINDEX)\b/i;
const DML = /^(?:INSERT|UPDATE|DELETE|REPLACE)\b|^WITH\b[\s\S]*\b(?:INSERT|UPDATE|DELETE|REPLACE)\b/i;
function yorumsuz(s) {
  let o = s;
  for (;;) {
    const t = o.replace(/^\s+/, '');
    if (t.startsWith('--')) { const k = t.indexOf('\n'); o = k < 0 ? '' : t.slice(k + 1); continue; }
    if (t.startsWith('/*')) { const k = t.indexOf('*/'); o = k < 0 ? '' : t.slice(k + 2); continue; }
    return t;
  }
}
function planla(sql) {
  if (PLANSIZ.test(yorumsuz(sql))) return null;
  try { const r = db.exec('EXPLAIN QUERY PLAN ' + sql); return r.length ? r[0].values.map((v) => [v[0], v[1], String(v[3])]) : []; } catch (e) { return null; }
}
function hucre(v) {
  if (v instanceof Uint8Array) { let h = ''; for (let k = 0; k < Math.min(v.length, 24); k++) h += v[k].toString(16).padStart(2, '0'); return "x'" + h + (v.length > 24 ? '…' : '') + "'"; }
  return v;
}
function satirNo(src, ofs) {
  const bas = src.length - yorumsuz(src.slice(ofs)).length;
  return src.slice(0, bas).split('\n').length;
}
function calistir(m) {
  if (m.canli) tazele(m.canli);
  const src = m.sql, out = [];
  const sv0 = tek('PRAGMA schema_version');
  const it = db.iterateStatements(src);
  for (;;) {
    const ofs = src.length - it.getRemainingSQL().length;
    let st;
    try { const n = it.next(); if (n.done) break; st = n.value; }
    catch (e) { out.push({ error: String(e.message || e), line: satirNo(src, ofs), sql: yorumsuz(src.slice(ofs)).slice(0, 200) }); break; }
    const sql = st.getSQL(), bare = yorumsuz(sql);
    const r = { sql: bare.slice(0, 2000), line: satirNo(src, ofs) };
    try {
      const plan = planla(sql), cols = st.getColumnNames();
      const tc0 = tek('SELECT total_changes()');
      const t0 = now();
      if (cols.length) {
        const rows = []; let total = 0;
        while (st.step()) { total++; if (rows.length < MAX_SATIR) rows.push(st.get().map(hucre)); }
        r.cols = cols; r.rows = rows; r.total = total;
      } else st.step();
      r.ms = now() - t0;
      if (DML.test(bare)) r.changes = tek('SELECT total_changes()') - tc0;
      if (plan) r.plan = plan;
    } catch (e) { r.error = String(e.message || e); }
    st.free();
    out.push(r);
    if (r.changes > 0) yazildi = true;
    if (r.error) break;
  }
  const sv1 = tek('PRAGMA schema_version');
  if (sv1 !== sv0) yazildi = true;
  return { sonuc: out, islem: islemAcik(), yazildi, sema: sv1 !== sv0 || m.sema ? sema() : null };
}

// ------------------------------------------------------------------ dizin laboratuvarı
// Ölçüm: hazırlanmış ifade önce bir kez ısınır; sonra en az 30 ms sürecek kadar art arda çalıştırılır (zamanlayıcının
// çözünürlüğü kaba olduğu için tek tek değil, toplu ölçülür). Beş partinin ortancası alınır.
function olc(m) {
  const st = db.prepare(m.sql);
  const bir = () => { let n = 0; while (st.step()) n++; st.reset(); return n; };
  let satir;
  try {
    satir = bir();
    const parti = [];
    for (let k = 0; k < 5; k++) {
      let n = 0; const s = now();
      do { bir(); n++; } while (now() - s < 30 && n < 5000);
      parti.push((now() - s) / n);
    }
    parti.sort((a, b) => a - b);
    return { ms: parti[2], satir, plan: planla(m.sql) || [], dizinler: dizinler('access_log') };
  } finally { st.free(); }
}
function dizinler(t) {
  const r = db.exec("SELECT name FROM sqlite_schema WHERE type = 'index' AND tbl_name = " + "'" + t.replace(/'/g, "''") + "' AND sql IS NOT NULL ORDER BY name");
  return r.length ? r[0].values.map((v) => v[0]) : [];
}
function dizin(m) {
  const p0 = kullanilanSayfa(), s = now();
  if (m.ac) db.run(m.ddl); else db.run('DROP INDEX IF EXISTS ' + qi(m.ad));
  const ms = now() - s;
  yazildi = true;
  return { ms, kb: (kullanilanSayfa() - p0) * tek('PRAGMA page_size') / 1024, sema: sema() };
}
function hepsiniKaldir() {
  dizinler('access_log').forEach((n) => db.run('DROP INDEX ' + qi(n)));
  yazildi = true;
  return { sema: sema() };
}
// Yazmanın bedeli: 2.000 satır ekle, süreyi ölç, geri al (tablo değişmez). Üç denemenin ortancası.
function yazma() {
  const ekle = "WITH RECURSIVE s(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM s WHERE i < 2000) " +
    "INSERT INTO access_log (ts, method, route, status, ms, bytes, country, client) " +
    "SELECT datetime(1797811200 + i, 'unixepoch'), 'GET', '/api/posts.json', 200, 20 + i % 60, 9100, 'TR', 'desktop' FROM s";
  const r = [];
  for (let k = 0; k < 3; k++) {
    db.run('SAVEPOINT garage_yazma');
    const s = now();
    try { db.run(ekle); r.push(now() - s); } finally { db.run('ROLLBACK TO garage_yazma'); db.run('RELEASE garage_yazma'); }
  }
  r.sort((a, b) => a - b);
  return { ms: r[1], dizin: dizinler('access_log').length };
}

// ------------------------------------------------------------------ mesajlar
async function ac(m) {
  if (!SQL) {
    postMessage({ asama: 'wasm' });
    importScripts(VENDOR + 'sql-wasm.js');
    // useOldExtensionFunctions: false → sql.js'in eski JS uzantıları yerine SQLite'ın kendi matematik ve metin fonksiyonları
    SQL = await initSqlJs({ locateFile: (f) => VENDOR + f, useOldExtensionFunctions: false });
  }
  kurulum = { icerik: m.icerik, canli: m.canli };
  return kur();
}
const OPS = {
  ac,
  sifirla: (m) => { if (m.icerik) kurulum.icerik = m.icerik; if (m.canli) kurulum.canli = m.canli; return kur(); },
  calistir,
  sema: () => ({ sema: sema(), islem: islemAcik() }),
  // Dil değişince içerik tabloları yeni dilde yeniden yazılır; kullanıcı veritabanını değiştirdiyse dokunulmaz
  dil: (m) => { kurulum.icerik = m.icerik; if (yazildi) return { degisti: false }; yukle(m.icerik); return { degisti: true, sema: sema() }; },
  olc, dizin, hepsiniKaldir, yazma
};
self.onmessage = async (e) => {
  const m = e.data || {};
  try {
    if (!OPS[m.op]) throw new Error('bilinmeyen işlem: ' + m.op);
    if (m.op !== 'ac' && !db) throw new Error('veritabanı açık değil');
    const r = await OPS[m.op](m);
    postMessage({ id: m.id, ok: true, r });
  } catch (err) {
    postMessage({ id: m.id, ok: false, error: String((err && err.message) || err) });
  }
};
