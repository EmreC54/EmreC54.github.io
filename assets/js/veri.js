// Garage — Veri Odası (veri.js)
// Sitenin içeriği, bu ziyaretin ölçümleri ve 100.000 satırlık sentetik bir erişim kaydı üzerinde iki dil:
// SQL (gerçek SQLite 3.54, WebAssembly; tarayıcıda, bellekte, yazılabilir) ve mongosh (salt okunur, query.js).
// SQLite sayfa açılışında indirilmez: ziyaretçi konsola ya da Dizin laboratuvarına yönelince veri-sqlite.js ve
// onun işçisi (veri-isci.js, Web Worker) yüklenir; sorgular sayfanın ana iş parçacığında çalışmaz. SQLite
// yüklenemezse SQL, eski salt okunur motorla (GarageSQL, query.js) çalışır. Bu dosyada: renklendirmeli düzenleyici,
// satır numaraları, otomatik tamamlama, nesne gezgini, sonuç ızgarası, mesajlar, sorgu planı, grafik, örnek
// sorgular, paylaşılabilir bağlantı (#sql=… / #mongo=…) ve Dizin laboratuvarının sekmeleri.
(function () {
  'use strict';
  const G = window.GARAGE, Q = window.GarageQuery;
  const VTAG = ((((document.currentScript && document.currentScript.src) || '').match(/\?v=[\w.-]+/)) || [''])[0];
  const $ = (id) => document.getElementById(id);
  const root = $('db');
  if (!G || !Q || !root) return;
  const esc = G.esc, T = (tr, en) => G.t(tr, en);
  const input = $('dbInput'), hlCode = $('dbHl'), gutter = $('dbGutter'), acEl = $('dbAc');
  const pane = $('dbPane'), statusEl = $('dbStatus'), tree = $('dbTree'), treeBtn = $('dbTreeBtn'), treeCount = $('dbTreeCount');
  const runBtn = $('dbRun'), exBtn = $('dbExBtn'), exMenu = $('dbExMenu'), chartBtn = $('dbChartBtn'), connEl = $('dbConn'), linkBtn = $('dbLink');
  const stopBtn = $('dbStop'), resetBtn = $('dbReset'), modeEl = $('dbMode'), labEl = $('dizinLab');
  const langBtns = [...root.querySelectorAll('.db-lang [data-lang]')];
  const tabBtns = [...root.querySelectorAll('.db-tabs [data-tab]')];
  const copyBtns = [...root.querySelectorAll('[data-copy-res]')];
  const MAC = /Mac|iPhone|iPad/.test(navigator.platform || '');
  const MOD = MAC ? '⌘' : 'Ctrl';
  const locale = () => (G.lang() === 'en' ? 'en-US' : 'tr-TR');
  const fmtN = (n) => Number(n).toLocaleString(locale(), { maximumFractionDigits: 2 });
  const fmtMs = (ms) => (ms < 1 ? ms.toFixed(2) : ms < 100 ? ms.toFixed(1) : String(Math.round(ms))) + ' ms';
  const fold = (s) => String(s).replace(/[İIı]/g, 'i').toLowerCase();
  const pick = (v) => (Array.isArray(v) ? T(v[0], v[1]) : v);

  // =================================================================== ÖRNEKLER
  const EX = {
    sql: [
      { g: 'icerik', k: 'cekmece', t: ['Takım çantası: çekmeceye göre', 'Toolbox: by drawer'], s: 'GROUP BY · group_concat', q: "SELECT category, count(*) AS tools, group_concat(name, ', ') AS names\nFROM skills\nGROUP BY category\nORDER BY tools DESC;" },
      { g: 'icerik', k: 'deneyim', t: ['İş deneyimi', 'Work experience'], s: 'coalesce · "end"', q: ["SELECT role, company, team, start, coalesce(\"end\", 'devam ediyor') AS \"end\"\nFROM experience;", "SELECT role, company, team, start, coalesce(\"end\", 'ongoing') AS \"end\"\nFROM experience;"] },
      { g: 'icerik', k: 'etiket-json', t: ['Yazılar ve etiketleri', 'Posts and their tags'], s: 'json_each', q: 'SELECT p.date, p.title, t.value AS tag\nFROM posts AS p, json_each(p.tags) AS t\nORDER BY p.date DESC, tag;' },
      { g: 'icerik', k: 'left-join', t: ['Etiket sayısı (etiketsizler de)', 'Tag count (untagged too)'], s: 'LEFT JOIN · count(col)', q: 'SELECT p.title, count(t.tag) AS tags\nFROM posts AS p\nLEFT JOIN post_tags AS t ON t.slug = p.slug\nGROUP BY p.slug\nORDER BY tags DESC, p.title;' },
      { g: 'ziyaret', k: 'yavas-sayfa', t: ['Bu ziyarette en yavaş sayfalar', 'Slowest pages this visit'], s: 'ORDER BY · LIMIT', q: 'SELECT page, load_ms, ttfb_ms, transfer_kb\nFROM page_views\nORDER BY load_ms DESC\nLIMIT 5;' },
      { g: 'ziyaret', k: 'join', t: ['Gezdiğin sayfalar ve rotaları', 'Pages you visited and their routes'], s: 'JOIN · avg', q: 'SELECT p.title, p.route, count(*) AS views, round(avg(v.load_ms)) AS avg_load_ms\nFROM page_views AS v\nJOIN pages AS p ON p.page = v.page\nGROUP BY p.title, p.route\nORDER BY views DESC;' },
      { g: 'ziyaret', k: 'sema-istek', t: ['Şema: önbellek isabeti', 'Blueprint: cache hits'], s: 'GROUP BY · round', q: 'SELECT cache, count(*) AS requests, round(avg(total_ms), 1) AS avg_ms\nFROM sim_requests\nGROUP BY cache\nORDER BY requests DESC;' },
      { g: 'ziyaret', k: 'loglar', t: ['Son uyarı ve hata logları', 'Latest warnings and errors'], s: "IN ('warn', 'error')", q: "SELECT ts, level, page, msg\nFROM logs\nWHERE level IN ('warn', 'error')\nORDER BY ts DESC\nLIMIT 20;" },
      { g: 'kayit', k: 'haftalik', t: ['Haftalık istek ve 500 sayısı', 'Weekly requests and 500s'], s: "date(ts, 'weekday 1') · sum(koşul)", q: ["-- access_log: 13 haftalık sentetik erişim kaydı (100.000 satır, UTC)\nSELECT date(ts, '-6 days', 'weekday 1') AS week, count(*) AS requests, sum(status = 500) AS errors_500\nFROM access_log\nGROUP BY week\nORDER BY week;", "-- access_log: a synthetic 13-week access log (100,000 rows, UTC)\nSELECT date(ts, '-6 days', 'weekday 1') AS week, count(*) AS requests, sum(status = 500) AS errors_500\nFROM access_log\nGROUP BY week\nORDER BY week;"] },
      { g: 'kayit', k: 'saatlik', t: ['Saatlere göre yük', 'Load by hour'], s: "strftime('%H')", q: "SELECT strftime('%H', ts) AS hour_utc, count(*) AS requests\nFROM access_log\nGROUP BY hour_utc\nORDER BY hour_utc;" },
      { g: 'kayit', k: 'olay', t: ['Olay incelemesi: 500’ler hangi gün?', 'Incident review: which day were the 500s?'], s: 'sum() OVER ()', q: 'SELECT date(ts) AS day, count(*) AS errors,\n       round(100.0 * count(*) / sum(count(*)) OVER (), 1) AS pct_of_all\nFROM access_log\nWHERE status = 500\nGROUP BY day\nORDER BY errors DESC\nLIMIT 5;' },
      { g: 'kayit', k: 'p95', t: ['Uçlara göre p95 süre', 'p95 latency by endpoint'], s: 'percent_rank() OVER', q: 'SELECT route, count(*) AS requests,\n       max(CASE WHEN pr <= 0.95 THEN ms END) AS p95_ms\nFROM (\n  SELECT route, ms, percent_rank() OVER (PARTITION BY route ORDER BY ms) AS pr\n  FROM access_log\n  WHERE status = 200\n)\nGROUP BY route\nORDER BY p95_ms DESC;' },
      { g: 'kayit', k: 'kayitsiz', t: ['Kayıtlı olmayan uçlar', 'Endpoints that aren’t registered'], s: 'LEFT JOIN … IS NULL', q: 'SELECT a.route, a.status, count(*) AS requests\nFROM access_log AS a\nLEFT JOIN api_routes AS r ON r.route = a.route\nWHERE r.route IS NULL\nGROUP BY a.route, a.status;' },
      { g: 'motor', k: 'plan', tab: 'plan', t: ['Sorgu planı: SCAN mı, SEARCH mi?', 'Query plan: SCAN or SEARCH?'], s: 'EXPLAIN QUERY PLAN', q: ['-- Çalıştır, sonra Plan sekmesine bak\nSELECT count(*) AS errors, round(avg(ms)) AS avg_ms\nFROM access_log\nWHERE status = 500;', '-- Run it, then look at the Plan tab\nSELECT count(*) AS errors, round(avg(ms)) AS avg_ms\nFROM access_log\nWHERE status = 500;'] },
      { g: 'motor', k: 'dizin', tab: 'plan', t: ['Dizin ekle, planı yeniden gör', 'Add an index, see the plan change'], s: 'CREATE INDEX', q: ['CREATE INDEX IF NOT EXISTS ix_status ON access_log(status);\n\nSELECT count(*) AS errors, round(avg(ms)) AS avg_ms\nFROM access_log\nWHERE status = 500;\n-- Plan: SCAN access_log → SEARCH access_log USING INDEX ix_status (status=?)\n-- Geri almak için: DROP INDEX ix_status;', 'CREATE INDEX IF NOT EXISTS ix_status ON access_log(status);\n\nSELECT count(*) AS errors, round(avg(ms)) AS avg_ms\nFROM access_log\nWHERE status = 500;\n-- Plan: SCAN access_log → SEARCH access_log USING INDEX ix_status (status=?)\n-- To undo: DROP INDEX ix_status;'] },
      { g: 'motor', k: 'dizinler', t: ['Dizinleri listele', 'List the indexes'], s: 'sqlite_schema · pragma_index_info', q: "SELECT m.tbl_name AS tbl, m.name AS idx, group_concat(i.name, ', ') AS cols\nFROM sqlite_schema AS m\nJOIN pragma_index_info(m.name) AS i\nWHERE m.type = 'index'\nGROUP BY m.name\nORDER BY tbl, idx;" },
      { g: 'motor', k: 'islem', t: ['İşlem: değiştir, gör, geri al', 'Transaction: change, look, undo'], s: 'BEGIN · ROLLBACK', q: ["BEGIN;\nUPDATE skills SET note = '★ ' || note WHERE category = 'data';\nSELECT name, note FROM skills WHERE category = 'data';  -- işlemin içinden: değişmiş\nROLLBACK;\nSELECT name, note FROM skills WHERE category = 'data';  -- geri alındı", "BEGIN;\nUPDATE skills SET note = '★ ' || note WHERE category = 'data';\nSELECT name, note FROM skills WHERE category = 'data';  -- inside the transaction: changed\nROLLBACK;\nSELECT name, note FROM skills WHERE category = 'data';  -- undone"] },
      { g: 'motor', k: 'kesif', t: ['Veritabanını keşfet', 'Explore the database'], s: 'sqlite_schema · pragma_table_info', q: "SELECT m.name AS tbl, count(c.name) AS columns\nFROM sqlite_schema AS m\nJOIN pragma_table_info(m.name) AS c\nWHERE m.type = 'table'\nGROUP BY m.name\nORDER BY m.name;" }
    ],
        mongo: [
      { t: ['Takım çantası: veri çekmecesi', 'Toolbox: the data drawer'], s: 'find · projection', q: "db.skills.find({ category: 'data' }, { _id: 0, name: 1, note: 1 })" },
      { t: ['Yavaş açılan sayfalar', 'Slow page loads'], s: '$gt · sort', q: 'db.page_views.find({ load_ms: { $gt: 300 } }, { _id: 0, page: 1, load_ms: 1, viewed_at: 1 })\n  .sort({ load_ms: -1 })' },
      { t: ['Şema istekleri: duruma göre', 'Blueprint requests by status'], s: '$group · $avg', q: "db.sim_requests.aggregate([\n  { $group: { _id: '$status', requests: { $sum: 1 }, avg_ms: { $avg: '$total_ms' } } },\n  { $sort: { requests: -1 } }\n])" },
      { t: ['Uyarı ve hata logları', 'Warning and error logs'], s: '$in · limit', q: "db.logs.find({ level: { $in: ['warn', 'error'] } }, { _id: 0, ts: 1, level: 1, page: 1, msg: 1 })\n  .sort({ ts: -1 })\n  .limit(10)" },
      { t: ['Etiket sayıları', 'Tag counts'], s: '$unwind · $sortByCount', q: "db.posts.aggregate([\n  { $unwind: '$tags' },\n  { $sortByCount: '$tags' }\n])" },
      { t: ['Görüntülemeler ve sayfa adları', 'Views with page titles'], s: '$lookup · $first', q: "db.page_views.aggregate([\n  { $lookup: { from: 'pages', localField: 'page', foreignField: 'page', as: 'p' } },\n  { $project: { _id: 0, title: { $first: '$p.title' }, load_ms: 1, viewed_at: 1 } },\n  { $sort: { viewed_at: -1 } },\n  { $limit: 10 }\n])" },
      { t: ['Yazılar', 'Posts'], s: 'find · sort', q: 'db.posts.find({}, { _id: 0, title: 1, date: 1, tags: 1 }).sort({ date: -1 })' },
      { t: ['Adında “net” geçen teknolojiler', 'Technologies with “net” in the name'], s: 'regex /net/i', q: 'db.skills.find({ name: /net/i }, { _id: 0, name: 1, drawer: 1 })' },
      { t: ['Prometheus sayaçları', 'Prometheus counters'], s: "type: 'counter'", q: "db.metrics.find({ type: 'counter' }, { _id: 0, name: 1, labels: 1, value: 1 })\n  .sort({ value: -1 })" },
      { t: ['Koleksiyonlar', 'Collections'], s: 'show collections', q: 'show collections' }
    ]
  };
  const EX_GRUP = { icerik: ['Sitenin içeriği', 'Site content'], ziyaret: ['Bu ziyaret (canlı)', 'This visit (live)'], kayit: ['Erişim kaydı (sentetik)', 'Access log (synthetic)'], motor: ['Plan, dizin, işlem', 'Plans, indexes, transactions'] };
  const DEF = {
    sql: () => T('-- Veri Odası · SQLite (tarayıcında, bellekte; Sıfırla ilk hâline döndürür)\n-- Çalıştır: ' + MOD + '+Enter · tablolar solda, örnekler yukarıda, plan Plan sekmesinde\n', '-- Data Room · SQLite (in your browser, in memory; Reset puts it back)\n-- Run: ' + MOD + '+Enter · tables on the left, examples above, the plan on the Plan tab\n') + EX.sql[0].q,
    mongo: () => T('// Veri Odası · mongosh (salt okunur)\n// Çalıştır: ' + MOD + '+Enter · koleksiyonlar solda, örnekler yukarıda\n', '// Data Room · mongosh (read-only)\n// Run: ' + MOD + '+Enter · collections on the left, examples above\n') +
      'db.page_views.find({}, { _id: 0, page: 1, load_ms: 1, viewed_at: 1 })\n  .sort({ viewed_at: -1 })\n  .limit(10)'
  };

  // =================================================================== DURUM
  let lang = 'sql';
  let posts = [], catalog = null;
  let out = null;            // son çalıştırma
  let tab = 'grid', docView = 'docs', chartMeasure = null;
  const mstate = { db: 'garage' };
  const openTables = new Set();
  const qKey = (l) => 'garage-db-q-' + l;
  const rebuild = () => { catalog = Q.build(G, posts); return catalog; };

  // =================================================================== SQLITE (tembel yüklenir)
  // İçerik ve canlı tablolar query.js'in kataloğundan gelir; sentetik tablolar işçide üretilir. SQLite açılmadan önce de
  // gezgin, renklendirme ve öneriler bu tabloları bilsin diye tanımları burada da var.
  const SENTETIK = [
    { name: 'access_log', group: 'sentetik', desc: ['Sitenin API’sine 13 haftada gelmiş gibi üretilmiş 100.000 istek (sentetik, UTC)', '100,000 requests as if sent to the site’s API over 13 weeks (synthetic, UTC)'],
      cols: [['id', 'INTEGER', 1], ['ts', 'TEXT'], ['method', 'TEXT'], ['route', 'TEXT'], ['status', 'INTEGER'], ['ms', 'INTEGER'], ['bytes', 'INTEGER'], ['country', 'TEXT'], ['client', 'TEXT']], count: 100000, indexes: [] },
    { name: 'api_routes', group: 'sentetik', desc: ['API uçlarının sahibi ve önbellek süresi (JOIN için)', 'Owner and cache lifetime of each API endpoint (for JOINs)'],
      cols: [['route', 'TEXT', 1], ['owner', 'TEXT'], ['max_age', 'INTEGER']], count: 8, indexes: [{ name: 'sqlite_autoindex_api_routes_1', cols: 'route', auto: true }] }
  ];
  const SQLT = { int: 'INTEGER', bigint: 'INTEGER', bit: 'INTEGER', float: 'REAL', real: 'REAL' };
  let S = null, modulP = null, motorAsama = '', kosuyor = false, runTok = 0, stopT = 0;
  const hucre = (v) => (Array.isArray(v) ? JSON.stringify(v) : Q.toCell(v));
  // İşçiye gidecek tablolar: { name, cols: [[ad, tür]], rows: [[…]] }. hepsi=false: yalnız canlı tablolar (her çalıştırmada)
  function paket(hepsi) {
    rebuild();
    const cv = (t) => ({ name: t.name, cols: t.cols.map(([n, ty]) => [n, SQLT[ty] || 'TEXT']), rows: t.docs.map((d) => t.cols.map(([c]) => hucre(d[c]))) });
    const o = { canli: catalog.tables.filter((t) => t.group === 'session').map(cv) };
    if (hepsi) o.icerik = catalog.tables.filter((t) => t.group === 'content').map(cv);
    return o;
  }
  // SQL tarafının tablo listesi: SQLite açıksa gerçek şema (kullanıcının tabloları ve dizinleri dahil), değilse katalog + sentetik
  let stOnbellek = null, stAnahtar = [];   // renklendirme her tuşta sorar; katalog ya da şema değişmedikçe aynı liste
  function sqlTables() {
    const sem = S && S.durum.hazir ? S.sema() : null;
    if (stOnbellek && stAnahtar[0] === catalog && stAnahtar[1] === sem && stAnahtar[2] === G.lang()) return stOnbellek;
    const bilinen = new Map(catalog.tables.map((t) => [t.name, t]));
    SENTETIK.forEach((t) => bilinen.set(t.name, t));
    const liste = !sem
      ? catalog.tables.map((t) => ({ name: t.name, group: t.group, desc: t.desc, cols: t.cols.map(([n, ty]) => [n, SQLT[ty] || 'TEXT']), count: t.docs.length, indexes: [] }))
        .concat(SENTETIK.map((t) => Object.assign({}, t, { desc: pick(t.desc) })))
      : sem.tables.map((st) => {
        const b = bilinen.get(st.name);
        return { name: st.name, group: b ? b.group : 'senin', desc: b ? pick(b.desc) : st.view ? T('Görünüm (VIEW): kaydedilmiş bir sorgu', 'A view: a saved query') : T('Bu ziyarette oluşturduğun tablo', 'A table you created in this visit'), cols: st.cols, count: st.count, indexes: st.indexes, view: st.view };
      });
    stAnahtar = [catalog, sem, G.lang()]; stOnbellek = liste;
    return liste;
  }
  const tablesFor = (l) => (!catalog ? [] : l === 'sql' ? sqlTables() : catalog.tables);
  function olay(ad, v) {
    if (ad === 'asama') { motorAsama = v; if (kosuyor || !out) status(); connDurum(); return; }
    if (ad === 'hazir') motorAsama = '';
    if (ad === 'kapandi') motorAsama = '';
    connDurum(); renderTree(); if (!kosuyor) status();
    if (S) S.lab.senk();
  }
  // veri-sqlite.js'i bir kez yükle (aynı sürüm etiketiyle); hata olursa bir sonraki denemede yeniden dener
  function modul() {
    if (!modulP) {
      modulP = new Promise((ok, no) => {
        if (window.GarageSQLite) { ok(window.GarageSQLite); return; }
        const sc = document.createElement('script');
        sc.src = (document.body.dataset.root || '') + 'assets/js/veri-sqlite.js' + VTAG;
        sc.onload = () => (window.GarageSQLite ? ok(window.GarageSQLite) : no(Object.assign(new Error('veri-sqlite.js'), { motor: true })));
        sc.onerror = () => no(Object.assign(new Error('veri-sqlite.js'), { motor: true }));
        document.head.appendChild(sc);
      }).then((M) => { M.bagla({ paket, olay }); if (labEl) M.lab.bagla(labEl); S = M; return M; });
      modulP.catch(() => { modulP = null; });
    }
    return modulP;
  }
  const motor = () => modul().then((M) => M.hazirla().then(() => M));
  const ASAMA = { basla: ['SQLite hazırlanıyor (ilk açılış, ~360 KB)…', 'Getting SQLite ready (first time, ~360 KB)…'], wasm: ['SQLite indiriliyor (WebAssembly)…', 'Downloading SQLite (WebAssembly)…'],
    veri: ['Tablolar yükleniyor…', 'Loading the tables…'], sentetik: ['Erişim kaydı üretiliyor (100.000 satır)…', 'Generating the access log (100,000 rows)…'] };
  function connDurum() {
    if (!connEl) return;
    const sql = lang === 'sql', hazir = sql && S && S.durum.hazir;
    connEl.textContent = sql ? 'garage.db' : 'mongodb://' + mstate.db;
    if (modeEl) modeEl.textContent = !sql ? T('salt okunur', 'read-only') : motorAsama ? T('yükleniyor', 'loading') : hazir ? T('bellekte · SQLite ' + S.durum.surum, 'in memory · SQLite ' + S.durum.surum) : T('tarayıcında, bellekte', 'in your browser, in memory');
    root.classList.toggle('db-yukleniyor', !!(sql && motorAsama));
    if (resetBtn) resetBtn.hidden = !hazir;
  }

  // =================================================================== RENKLENDİRME
  const SQL_KW = new Set(('SELECT FROM WHERE GROUP BY HAVING ORDER ASC DESC LIMIT OFFSET DISTINCT AS AND OR NOT IN IS NULL LIKE GLOB BETWEEN ESCAPE ' +
    'JOIN INNER LEFT RIGHT FULL OUTER ON USING CROSS NATURAL INSERT INTO VALUES UPDATE SET DELETE REPLACE CREATE TABLE INDEX VIEW TRIGGER DROP ALTER ' +
    'RENAME ADD COLUMN IF EXISTS UNIQUE PRIMARY KEY FOREIGN REFERENCES DEFAULT CHECK CONSTRAINT CASE WHEN THEN ELSE END UNION ALL EXCEPT INTERSECT ' +
    'WITH RECURSIVE OVER PARTITION ROWS RANGE GROUPS PRECEDING FOLLOWING UNBOUNDED CURRENT ROW WINDOW FILTER EXPLAIN QUERY PLAN PRAGMA BEGIN COMMIT ' +
    'ROLLBACK SAVEPOINT RELEASE TRANSACTION ANALYZE VACUUM CAST COLLATE INDEXED RETURNING TRUE FALSE NULLS FIRST LAST TEMP MATERIALIZED').split(' '));
  const SQL_FN = ['count', 'sum', 'avg', 'min', 'max', 'total', 'group_concat', 'string_agg', 'coalesce', 'ifnull', 'nullif', 'iif', 'length', 'lower', 'upper',
    'trim', 'ltrim', 'rtrim', 'substr', 'substring', 'replace', 'instr', 'printf', 'format', 'concat', 'concat_ws', 'round', 'abs', 'ceil', 'floor', 'sign', 'sqrt',
    'pow', 'ln', 'log', 'exp', 'mod', 'pi', 'random', 'randomblob', 'hex', 'quote', 'typeof', 'date', 'time', 'datetime', 'julianday', 'unixepoch', 'strftime',
    'json', 'json_extract', 'json_array', 'json_object', 'json_group_array', 'json_group_object', 'json_array_length', 'json_each', 'json_tree',
    'row_number', 'rank', 'dense_rank', 'percent_rank', 'cume_dist', 'ntile', 'lag', 'lead', 'first_value', 'last_value', 'nth_value',
    'sqlite_version', 'changes', 'total_changes', 'char', 'unicode', 'likely', 'pragma_table_info', 'pragma_index_list', 'pragma_index_info'];
  const SQL_FNS = new Set(SQL_FN.map((f) => f.toUpperCase()));
  const span = (c, s) => '<span class="' + c + '">' + esc(s) + '</span>';
  const isTable = (w) => tablesFor(lang).some((t) => fold(t.name) === fold(w));
  function hlSql(src) {
    const re = /(--[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:[^']|'')*'?)|(\[[^\]\n]*\]?|"(?:[^"\n]|"")*"?)|(\b\d+(?:\.\d+)?\b)|([@:$][\w]+)|([A-Za-z_À-ɏ][\wÀ-ɏ]*)|([\s\S])/g;
    let o = '', m;
    while ((m = re.exec(src))) {
      if (m[1]) o += span('c', m[1]);
      else if (m[2]) o += span('s', m[2]);
      else if (m[3]) o += esc(m[3]);
      else if (m[4]) o += span('n', m[4]);
      else if (m[5]) o += span('b', m[5]);
      else if (m[6]) {
        const w = m[6], up = w.toUpperCase();
        if (SQL_FNS.has(up) && /^\s*\(/.test(src.slice(re.lastIndex))) o += span('f', w);
        else if (SQL_KW.has(up)) o += span('k', w);
        else if (/^(sqlite_schema|sqlite_master|sqlite_temp_schema|sqlite_stat1|main|temp)$/i.test(w)) o += span('b', w);
        else if (isTable(w)) o += span('t', w);
        else o += esc(w);
      } else o += esc(m[7]);
    }
    return o;
  }
  const M_METHODS = ['find', 'findOne', 'aggregate', 'countDocuments', 'estimatedDocumentCount', 'distinct', 'getIndexes', 'stats', 'sort', 'limit', 'skip', 'count', 'pretty', 'toArray', 'getCollectionNames', 'getName', 'insertOne', 'insertMany', 'updateOne', 'updateMany', 'deleteOne', 'deleteMany', 'drop'];
  const M_SET = new Set(M_METHODS);
  function hlMongo(src) {
    const re = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:[^'\\\n]|\\.)*'?|"(?:[^"\\\n]|\\.)*"?)|(\/(?![*/\s])(?:[^/\\\n[]|\\.|\[[^\]\n]*\])+\/[gimsuy]*)|(\$\$?[A-Za-z_][\w.]*)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][\w]*)|([\s\S])/g;
    let o = '', m, prevDb = false;
    while ((m = re.exec(src))) {
      if (m[1]) o += span('c', m[1]);
      else if (m[2]) o += span('s', m[2]);
      else if (m[3]) o += span('r', m[3]);
      else if (m[4]) o += span('o', m[4]);
      else if (m[5]) o += span('n', m[5]);
      else if (m[6]) {
        const w = m[6], after = src.slice(re.lastIndex);
        if (w === 'db') { o += span('k', w); prevDb = true; continue; }
        if (/^(true|false|null|undefined)$/.test(w)) o += span('v', w);
        else if (/^(ISODate|ObjectId|NumberInt|NumberLong|Date|new|show|use)$/.test(w)) o += span('b', w);
        else if (M_SET.has(w) && /^\s*\(/.test(after)) o += span('f', w);
        else if (prevDb && isTable(w)) o += span('t', w);
        else o += esc(w);
      } else o += esc(m[7]);
      if (!m[7] || m[7] !== '.') prevDb = false;
    }
    return o;
  }

  // =================================================================== DÜZENLEYİCİ
  const gIn = document.createElement('div');
  gIn.className = 'g-in';
  gutter.textContent = '';
  gutter.appendChild(gIn);
  let lineCount = 0, metrics = null;
  function em() {   // satır yüksekliği, dolgu, karakter genişliği (eş aralıklı yazı)
    if (metrics) return metrics;
    const cs = getComputedStyle(input);
    const c = document.createElement('canvas').getContext('2d');
    c.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    metrics = { lh: parseFloat(cs.lineHeight) || 21, pt: parseFloat(cs.paddingTop) || 12, pl: parseFloat(cs.paddingLeft) || 14, cw: c.measureText('MMMMMMMMMM').width / 10 || 8 };
    return metrics;
  }
  const remeasure = () => { metrics = null; lineCount = 0; sync(); };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(remeasure);
  matchMedia('(max-width: 600px)').addEventListener('change', remeasure);
  function sync() {
    const v = input.value;
    hlCode.innerHTML = (lang === 'sql' ? hlSql(v) : hlMongo(v)) + '\n';
    const n = v.split('\n').length;
    if (n !== lineCount) {
      lineCount = n;
      let h = ''; for (let k = 1; k <= n; k++) h += '<span>' + k + '</span>';
      gIn.innerHTML = h;
      const m = em();
      input.style.height = Math.round(Math.min(18, Math.max(7, n)) * m.lh + m.pt * 2 + 14) + 'px';
    }
    markLine();
    syncScroll();
  }
  function syncScroll() {
    hlCode.style.transform = 'translate(' + -input.scrollLeft + 'px,' + -input.scrollTop + 'px)';
    gIn.style.transform = 'translateY(' + -input.scrollTop + 'px)';
  }
  let curLine = -1;
  function markLine() {
    const ln = input.value.slice(0, input.selectionStart).split('\n').length - 1;
    if (ln === curLine && gIn.children[ln] && gIn.children[ln].classList.contains('on')) return;
    if (gIn.children[curLine]) gIn.children[curLine].classList.remove('on');
    curLine = ln;
    if (gIn.children[ln]) gIn.children[ln].classList.add('on');
  }
  // Geri alınabilir ekleme (execCommand tarayıcının geri al yığınını korur)
  function insertText(text, from, to) {
    input.focus();
    if (from != null) input.setSelectionRange(from, to);
    let ok = false;
    try { ok = document.execCommand('insertText', false, text); } catch (e) { ok = false; }
    if (!ok) { input.setRangeText(text, input.selectionStart, input.selectionEnd, 'end'); sync(); }
  }
  function setCode(text, keepUndo) {
    if (keepUndo) { insertText(text, 0, input.value.length); }
    else { input.value = text; sync(); }
    input.scrollTop = 0; input.scrollLeft = 0; syncScroll();
  }

  // =================================================================== OTOMATİK TAMAMLAMA
  const AC = { open: false, items: [], idx: 0, from: 0, to: 0 };
  const KIND = { k: 'K', f: 'ƒ', t: 'T', c: 'C', m: 'm', o: '$', p: '•', b: 'B' };
  const KIND_NAME = { k: ['anahtar sözcük', 'keyword'], f: ['fonksiyon', 'function'], t: ['tablo', 'table'], c: ['sütun', 'column'], m: ['metot', 'method'], o: ['operatör', 'operator'], p: ['alan', 'field'], b: ['yerleşik', 'built-in'] };
  const M_OPS = [
    ['$match', 'stage'], ['$group', 'stage'], ['$project', 'stage'], ['$sort', 'stage'], ['$limit', 'stage'], ['$skip', 'stage'], ['$unwind', 'stage'], ['$lookup', 'stage'], ['$count', 'stage'], ['$sortByCount', 'stage'], ['$addFields', 'stage'], ['$set', 'stage'], ['$unset', 'stage'],
    ['$eq', 'query'], ['$ne', 'query'], ['$gt', 'query'], ['$gte', 'query'], ['$lt', 'query'], ['$lte', 'query'], ['$in', 'query'], ['$nin', 'query'], ['$exists', 'query'], ['$regex', 'query'], ['$options', 'query'], ['$size', 'query'], ['$all', 'query'], ['$elemMatch', 'query'], ['$not', 'query'], ['$type', 'query'], ['$and', 'query'], ['$or', 'query'], ['$nor', 'query'], ['$expr', 'query'],
    ['$sum', 'acc'], ['$avg', 'acc'], ['$min', 'acc'], ['$max', 'acc'], ['$first', 'acc'], ['$last', 'acc'], ['$push', 'acc'], ['$addToSet', 'acc'],
    ['$concat', 'expr'], ['$toUpper', 'expr'], ['$toLower', 'expr'], ['$add', 'expr'], ['$subtract', 'expr'], ['$multiply', 'expr'], ['$divide', 'expr'], ['$round', 'expr'], ['$ifNull', 'expr'], ['$arrayElemAt', 'expr'], ['$substr', 'expr'], ['$split', 'expr'], ['$year', 'expr'], ['$month', 'expr'], ['$cond', 'expr'], ['$toString', 'expr'], ['$dateToString', 'expr'], ['$literal', 'expr']
  ];
  const OP_NAME = { stage: ['aşama', 'stage'], query: ['sorgu', 'query'], acc: ['toplayıcı', 'accumulator'], expr: ['ifade', 'expression'] };
  function inStrOrComment(before) {
    // Satırdaki konum: yorum ya da kapanmamış metin içinde mi?
    let q = null;
    for (let k = 0; k < before.length; k++) {
      const ch = before[k];
      if (q) { if (ch === '\\' && lang === 'mongo') { k++; continue; } if (ch === q) q = null; continue; }
      if (lang === 'sql' && ch === '-' && before[k + 1] === '-') { const e = before.indexOf('\n', k); if (e < 0) return 'c'; k = e; continue; }
      if (lang === 'mongo' && ch === '/' && before[k + 1] === '/') { const e = before.indexOf('\n', k); if (e < 0) return 'c'; k = e; continue; }
      if (ch === '/' && before[k + 1] === '*') { const e = before.indexOf('*/', k + 2); if (e < 0) return 'c'; k = e + 1; continue; }
      if (ch === "'" || (lang === 'mongo' && ch === '"')) q = ch;
    }
    return q ? 's' : null;
  }
  function aliasMap(text) {
    const map = {};
    const re = /\b(?:FROM|JOIN)\s+([\w.]+)(?:\s+(?:AS\s+)?(?!(?:ON|USING|WHERE|JOIN|INNER|LEFT|RIGHT|FULL|CROSS|NATURAL|GROUP|ORDER|HAVING|LIMIT|WINDOW|UNION|EXCEPT|INTERSECT|INDEXED|NOT)\b)([A-Za-z_]\w*))?/gi;
    let m;
    while ((m = re.exec(text))) { const t = tableOf(m[1]); if (t) { map[fold(t.name)] = t; if (m[2]) map[fold(m[2])] = t; } }
    return map;
  }
  const tableOf = (name) => tablesFor(lang).find((t) => fold(t.name) === fold(String(name).replace(/^(dbo|main)\./i, '')));
  const colItems = (t) => t.cols.map(([n, ty]) => ({ label: n, kind: 'c', detail: t.name + ' · ' + ty }));
  function sqlCtx(before) {
    const m = before.match(/(?:([\wÀ-ɏ]+)\.)?([\wÀ-ɏ@#]*)$/);
    const qual = m[1], prefix = m[2];
    if (qual) {
      if (/^main$/i.test(qual)) return { prefix, trigger: true, items: tablesFor('sql').map((t) => ({ label: t.name, kind: 't', detail: t.desc })) };
      const t = aliasMap(input.value)[fold(qual)] || tableOf(qual);
      return t ? { prefix, trigger: true, items: colItems(t) } : null;
    }
    const head = before.slice(0, before.length - prefix.length);
    const all = tablesFor('sql'), tables = all.map((t) => ({ label: t.name, kind: 't', detail: t.desc }));
    const yerlesik = [{ label: 'sqlite_schema', kind: 'b', detail: T('şema tablosu', 'schema table') }, { label: 'pragma_table_info', kind: 'b', insert: "pragma_table_info('", detail: T('sütunlar', 'columns') },
      { label: 'pragma_index_list', kind: 'b', insert: "pragma_index_list('", detail: T('dizinler', 'indexes') }, { label: 'json_each', kind: 'b', insert: 'json_each(', detail: 'JSON' }];
    if (/\b(FROM|JOIN)\s+$/i.test(head)) return { prefix, trigger: /\s$/.test(head) && !prefix ? false : true, items: tables.concat(yerlesik) };
    if (!prefix) return null;
    const used = Object.values(aliasMap(input.value)).filter((t, k, a) => a.indexOf(t) === k);
    const cols = (used.length ? used : all).reduce((a, t) => a.concat(colItems(t)), []);
    const fns = SQL_FN.map((f) => ({ label: f, kind: 'f', insert: f + '(', detail: T('fonksiyon', 'function') }));
    const kws = [...SQL_KW].filter((k) => k.length > 2).map((k) => ({ label: k, kind: 'k', insert: k, detail: T('anahtar sözcük', 'keyword') }));
    return { prefix, items: cols.concat(fns, kws, tables) };
  }
  function collOf(text) { const all = [...text.matchAll(/\bdb\.(\w+)/g)].map((x) => x[1]).filter((n) => tableOf(n)); return all.length ? tableOf(all[all.length - 1]) : null; }
  function mongoFields(t) { return ['_id'].concat(t.cols.map((c) => c[0])); }
  function mongoCtx(before, where) {
    let m;
    const stmt = before.slice(Math.max(before.lastIndexOf('\ndb.'), 0));
    if (where === 's') {
      if ((m = before.match(/(['"])(\$[\w.]*)$/))) { const t = collOf(stmt) || collOf(before); if (!t) return null; return { prefix: m[2], trigger: true, items: mongoFields(t).map((f) => ({ label: '$' + f, kind: 'p', detail: t.name })) }; }
      return null;
    }
    if ((m = before.match(/\bdb\.(\w+)\.(\w*)$/)) && tableOf(m[1])) return { prefix: m[2], trigger: true, items: ['find', 'findOne', 'aggregate', 'countDocuments', 'estimatedDocumentCount', 'distinct', 'getIndexes', 'stats'].map((x) => ({ label: x, kind: 'm', insert: x + (x === 'aggregate' ? '([' : '('), detail: T('koleksiyon', 'collection') })) };
    if ((m = before.match(/\bdb\.(\w*)$/))) return { prefix: m[1], trigger: true, items: catalog.tables.map((t) => ({ label: t.name, kind: 't', detail: fmtN(t.docs.length) + T(' belge', ' docs') })).concat(['getCollectionNames', 'getName'].map((x) => ({ label: x, kind: 'm', insert: x + '()', detail: 'db' }))) };
    if ((m = before.match(/\)\s*\.(\w*)$/))) return { prefix: m[1], trigger: true, items: ['sort', 'limit', 'skip', 'count', 'pretty', 'toArray'].map((x) => ({ label: x, kind: 'm', insert: x + (x === 'sort' ? '({ ' : '('), detail: T('imleç', 'cursor') })) };
    if ((m = before.match(/(?:^|[^\w$])(\$\w*)$/))) {
      const agg = /aggregate\(\s*\[/.test(stmt) && !/\]\s*\)/.test(stmt.slice(stmt.lastIndexOf('aggregate(')));
      const order = agg ? ['stage', 'acc', 'expr', 'query'] : ['query', 'expr', 'stage', 'acc'];
      const ops = M_OPS.slice().sort((a, b) => order.indexOf(a[1]) - order.indexOf(b[1]));
      return { prefix: m[1], trigger: true, items: ops.map(([op, k]) => ({ label: op, kind: 'o', detail: T(OP_NAME[k][0], OP_NAME[k][1]) })) };
    }
    if ((m = before.match(/([{,]\s*)(\w+)$/)) && m[2]) {
      const t = collOf(stmt) || collOf(before); if (!t) return null;
      return { prefix: m[2], items: mongoFields(t).map((f) => ({ label: f, kind: 'p', detail: t.name })) };
    }
    if ((m = before.match(/(?:^|\n)\s*(\w+)$/)) && m[1]) return { prefix: m[1], items: [{ label: 'db', kind: 'k', insert: 'db.', detail: 'garage' }, { label: 'show collections', kind: 'b', detail: 'shell' }, { label: 'show dbs', kind: 'b', detail: 'shell' }, { label: 'use garage', kind: 'b', detail: 'shell' }] };
    return null;
  }
  function acUpdate(force) {
    if (input.selectionStart !== input.selectionEnd || !catalog) return acClose();
    const pos = input.selectionStart, before = input.value.slice(0, pos);
    const where = inStrOrComment(before);
    if (where === 'c' || (where === 's' && lang === 'sql')) return acClose();
    const ctx = lang === 'sql' ? sqlCtx(before) : mongoCtx(before, where);
    if (!ctx || (!force && !ctx.prefix && !ctx.trigger)) return acClose();
    const p = fold(ctx.prefix);
    const seen = new Set();
    const items = ctx.items.filter((it) => { const k = it.kind + it.label; if (seen.has(k) || !fold(it.label).startsWith(p)) return false; seen.add(k); return true; }).slice(0, 8);
    if (!items.length || (!force && items.length === 1 && fold(items[0].label) === p)) return acClose();
    Object.assign(AC, { open: true, items, idx: 0, from: pos - ctx.prefix.length, to: pos });
    acEl.innerHTML = items.map((it, k) => '<li role="option" id="dbAc' + k + '" data-k="' + k + '" aria-selected="' + (k === 0) + '"><span class="ak ' + it.kind + '" title="' + esc(T(KIND_NAME[it.kind][0], KIND_NAME[it.kind][1])) + '">' + KIND[it.kind] + '</span><b>' + esc(it.label) + '</b><small>' + esc(it.detail || '') + '</small></li>').join('');
    acEl.hidden = false;
    input.setAttribute('aria-activedescendant', 'dbAc0');
    // İmlecin altına yerleştir
    const lines = before.split('\n'), ln = lines.length - 1, col = lines[ln].length - ctx.prefix.length;
    const m = em(), boxW = input.clientWidth;
    const w = Math.min(acEl.offsetWidth || 280, boxW - 8);
    const x = Math.max(4, Math.min(m.pl + col * m.cw - input.scrollLeft, boxW - w - 4));
    const y = m.pt + (ln + 1) * m.lh - input.scrollTop + 2;
    acEl.style.left = x + 'px';
    acEl.style.top = Math.max(4, y) + 'px';
  }
  function acMove(d) {
    if (!AC.open) return;
    const lis = acEl.children;
    lis[AC.idx].setAttribute('aria-selected', 'false');
    AC.idx = (AC.idx + d + AC.items.length) % AC.items.length;
    lis[AC.idx].setAttribute('aria-selected', 'true');
    lis[AC.idx].scrollIntoView({ block: 'nearest' });
    input.setAttribute('aria-activedescendant', 'dbAc' + AC.idx);
  }
  function acAccept(k) {
    const it = AC.items[k == null ? AC.idx : k]; if (!it) return;
    const from = AC.from, to = AC.to;
    acClose();
    insertText(it.insert || it.label, from, to);
  }
  function acClose() {
    if (!AC.open && acEl.hidden) return;
    AC.open = false; acEl.hidden = true; acEl.innerHTML = '';
    input.removeAttribute('aria-activedescendant');
  }
  acEl.addEventListener('mousedown', (e) => { const li = e.target.closest('li[data-k]'); if (!li) return; e.preventDefault(); acAccept(+li.dataset.k); });

  // Klavye: çalıştır, girinti, öneri, odaktan çıkış
  let tabEscape = false;
  input.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if ((mod && e.key === 'Enter') || e.key === 'F5') { e.preventDefault(); acClose(); run(); return; }
    if (mod && (e.key === ' ' || e.code === 'Space')) { e.preventDefault(); acUpdate(true); return; }
    if (AC.open) {
      if (e.key === 'ArrowDown') { e.preventDefault(); acMove(1); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); acMove(-1); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); acAccept(); return; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); acClose(); tabEscape = true; return; }
    }
    if (e.key === 'Escape') { tabEscape = true; e.stopPropagation(); return; }
    if (e.key === 'Tab' && !e.shiftKey && !mod && !e.altKey) {
      if (tabEscape) { tabEscape = false; return; }   // Esc sonrası Tab: odaktan çık
      e.preventDefault(); insertText('  '); return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !mod && !e.altKey) {
      const pos = input.selectionStart, line = input.value.slice(0, pos).split('\n').pop();
      const ind = (line.match(/^\s*/) || [''])[0] + (/[{[(]\s*$/.test(line) ? '  ' : '');
      e.preventDefault(); insertText('\n' + ind); return;
    }
    tabEscape = false;
  });
  input.addEventListener('input', () => { sync(); acUpdate(false); });
  input.addEventListener('scroll', () => { syncScroll(); if (AC.open) acClose(); });
  ['keyup', 'click', 'select'].forEach((ev) => input.addEventListener(ev, (e) => { markLine(); if (ev === 'click') acClose(); if (ev === 'keyup' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End')) acClose(); }));
  input.addEventListener('blur', () => setTimeout(acClose, 120));
  let saveT = 0;
  input.addEventListener('input', () => { clearTimeout(saveT); saveT = setTimeout(() => G.store.sset(qKey(lang), input.value), 400); });

  // =================================================================== NESNE GEZGİNİ
  function mongoType(t, name) {
    const d = t.docs.find((x) => x[name] != null); const v = d ? d[name] : null;
    if (v == null) return 'null';
    if (v instanceof Date) return 'date';
    if (Array.isArray(v)) return 'array';
    if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'double';
    if (typeof v === 'object') return v.$oid ? 'ObjectId' : 'object';
    return typeof v;
  }
  function renderTree() {
    if (!catalog) return;
    const mongo = lang === 'mongo';
    const tables = mongo ? catalog.tables.map((t) => Object.assign({}, t, { count: t.docs.length })) : sqlTables();
    const total = tables.reduce((n, t) => n + (t.count || 0), 0);
    const item = (t) => {
      const open = openTables.has(t.name);
      const cols = mongo ? [['_id', 'ObjectId']].concat(t.cols.map((c) => [c[0], mongoType(t, c[0])])) : t.cols;
      const ix = mongo ? [] : (t.indexes || []);
      return '<li class="dt-t' + (open ? ' open' : '') + '" data-t="' + esc(t.name) + '">' +
        '<div class="dt-row">' +
          '<button type="button" class="dt-name" aria-expanded="' + open + '"><span class="tw" aria-hidden="true"></span>' + G.icon(mongo ? 'file' : 'table') + '<span class="nm">' + esc(t.name) + '</span><small class="mono">' + (t.count == null ? '' : fmtN(t.count)) + '</small></button>' +
          '<button type="button" class="dt-top" data-top="' + esc(t.name) + '" aria-label="' + esc(mongo ? T(t.name + ': ilk 20 belgeyi getir', t.name + ': fetch the first 20 documents') : T(t.name + ': ilk 100 satırı getir', t.name + ': select the first 100 rows')) + '" title="' + esc(mongo ? 'find().limit(20)' : 'SELECT * … LIMIT 100') + '">' + G.icon('play') + '</button>' +
        '</div>' +
        '<div class="dt-more"' + (open ? '' : ' hidden') + '><p class="dt-desc">' + esc(t.desc) + '</p><ul class="dt-cols">' +
          cols.map(([n, ty, pk]) => '<li><button type="button" class="dt-col" data-col="' + esc(n) + '" title="' + esc(T('Sorguya ekle', 'Insert into the query')) + '"><span>' + esc(n) + (pk ? ' <em>' + esc(T('anahtar', 'key')) + '</em>' : '') + '</span><small class="mono">' + esc(ty) + '</small></button></li>').join('') +
        '</ul>' + (ix.length ? '<p class="dt-ixh mono">' + esc(T('dizinler', 'indexes')) + '</p><ul class="dt-ix">' + ix.map((i) => '<li class="mono"><span>' + esc(i.auto ? T('birincil anahtar', 'primary key') : i.name) + '</span><small>(' + esc(i.cols) + ')</small></li>').join('') + '</ul>' : '') +
        '</div></li>';
    };
    const group = (g, title, live, ipucu) => {
      const ts = tables.filter((t) => t.group === g);
      return ts.length ? '<div class="dt-g"><p class="dt-gh mono"' + (ipucu ? ' title="' + esc(ipucu) + '"' : '') + '>' + (live ? '<span class="live" aria-hidden="true"></span>' : '') + esc(title) + '</p><ul class="dt-list">' + ts.map(item).join('') + '</ul></div>' : '';
    };
    const boyut = !mongo && S && S.durum.hazir && S.sema() ? ' · ' + fmtN(S.sema().bayt / 1048576) + ' MB' : '';
    tree.innerHTML = '<div class="dt-head mono">' + G.icon('db') + '<b>' + (mongo ? 'garage' : 'garage.db') + '</b><span>' + tables.length + (mongo ? T(' koleksiyon', ' collections') : T(' tablo', ' tables')) + ' · ' + fmtN(total) + (mongo ? T(' belge', ' docs') : T(' satır', ' rows')) + boyut + '</span>' +
      '<button type="button" class="dt-refresh" aria-label="' + esc(T('Yenile: canlı verileri yeniden oku', 'Refresh: re-read the live data')) + '" title="' + esc(T('Yenile', 'Refresh')) + '">' + G.icon('refresh') + '</button></div>' +
      group('content', T('İçerik', 'Content'), false) +
      group('session', T('Bu ziyaret · canlı', 'This visit · live'), true, mongo ? '' : T('Her çalıştırmadan önce bu sekmenin ölçümleriyle tazelenir', 'Refreshed from this tab’s measurements before every run')) +
      group('sentetik', T('Erişim kaydı · sentetik', 'Access log · synthetic'), false) + group('senin', T('Senin oluşturdukların', 'Created by you'), false);
    if (treeCount) treeCount.textContent = tables.length;
  }
  tree.addEventListener('click', (e) => {
    const nm = e.target.closest('.dt-name');
    if (nm) {
      const li = nm.closest('.dt-t'), name = li.dataset.t, open = !openTables.has(name);
      open ? openTables.add(name) : openTables.delete(name);
      li.classList.toggle('open', open); nm.setAttribute('aria-expanded', String(open));
      li.querySelector('.dt-more').hidden = !open;
      return;
    }
    const top = e.target.closest('[data-top]');
    if (top) {
      const n = top.dataset.top;
      setCode(lang === 'sql' ? 'SELECT *\nFROM ' + (/^[A-Za-z_]\w*$/.test(n) ? n : '"' + n.replace(/"/g, '""') + '"') + '\nLIMIT 100;' : 'db.' + n + '.find().limit(20)', true);
      run();
      if (matchMedia('(max-width: 860px)').matches) toggleTree(false);
      return;
    }
    const col = e.target.closest('[data-col]');
    if (col) { insertText(col.dataset.col); return; }
    if (e.target.closest('.dt-refresh')) { rebuild(); renderTree(); G.toast(T('Canlı veriler yenilendi', 'Live data refreshed'), 'refresh'); }
  });
  function toggleTree(open) {
    const o = open == null ? treeBtn.getAttribute('aria-expanded') !== 'true' : open;
    treeBtn.setAttribute('aria-expanded', String(o));
    root.classList.toggle('tree-open', o);
  }
  if (treeBtn) treeBtn.addEventListener('click', () => toggleTree());

  // =================================================================== ÇALIŞTIR
  // SQL: SQLite işçisinde (async, sayfa donmaz); süre dolarsa ya da Durdur'a basılırsa işçi durdurulur. SQLite
  // yüklenemezse yedek motor GarageSQL (query.js, salt okunur T-SQL alt kümesi). MongoDB: query.js, eşzamanlı.
  function secim() {
    const a = input.selectionStart, b = input.selectionEnd;
    if (b > a && b - a < input.value.length && input.value.slice(a, b).trim()) return { src: input.value.slice(a, b), partial: true };
    return { src: input.value, partial: false };
  }
  function calisiyor(on) {
    kosuyor = on;
    root.classList.toggle('db-kosuyor', on);
    runBtn.disabled = on;
    clearTimeout(stopT);
    if (stopBtn) { if (on) stopT = setTimeout(() => { stopBtn.hidden = false; }, 400); else stopBtn.hidden = true; }
    status();
  }
  async function run() {
    if (!catalog) return;
    const { src, partial } = secim();
    if (lang === 'mongo') {
      rebuild();
      const t0 = performance.now();
      const blocks = Q.splitShell(src).map((stmt) => ({ src: stmt, r: Q.runMongo(stmt, catalog, mstate) }));
      const sets = blocks.filter((x) => x.r.kind === 'docs').map((x) => docsToSet(x.r.docs, x.r.ms));
      out = { lang: 'mongo', blocks, sets, errors: blocks.filter((x) => x.r.kind === 'error').length, partial, at: new Date(), ms: performance.now() - t0 };
      bitir(src);
      return;
    }
    if (kosuyor) return;
    const tok = ++runTok, t0 = performance.now();
    calisiyor(true);
    let o;
    try {
      const M = await motor();
      const r = await M.calistir(src);
      o = { motor: 'sqlite', results: r.sonuc, islem: r.islem, ms: r.sonuc.reduce((n, x) => n + (x.ms || 0), 0) };
    } catch (e) {
      if (e.motor && !e.zaman && !e.durdu) {
        rebuild();
        const t1 = performance.now();
        o = { motor: 'garagesql', results: Q.runSql(src, catalog), uyari: T('SQLite yüklenemedi; sorgu yedek motorla (GarageSQL: salt okunur bir T-SQL alt kümesi) çalıştırıldı.', 'SQLite could not be loaded; the query ran on the fallback engine (GarageSQL: a read-only subset of T-SQL).') };
        o.ms = performance.now() - t1;
      } else {
        const sure = T('Sorgu 10 saniyede bitmedi ve durduruldu (zaman aşımı).', 'The query didn’t finish in 10 seconds and was stopped (timeout).');
        const neden = e.zaman ? sure : e.durdu ? T('Sorgu durduruldu.', 'The query was stopped.') : String(e.message || e);
        o = { motor: 'sqlite', results: [{ error: neden + (e.zaman || e.durdu ? T(' Veritabanı bir sonraki çalıştırmada yeniden kurulur; yaptığın değişiklikler sıfırlandı.', ' The database is rebuilt on the next run; your changes were reset.') : ''), sys: true }], ms: performance.now() - t0 };
      }
    } finally {
      calisiyor(false);
    }
    if (tok !== runTok) return;
    out = Object.assign({ lang: 'sql', sets: o.results.filter((r) => r.cols), errors: o.results.filter((r) => r.error).length, partial, at: new Date() }, o);
    bitir(src);
  }
  function bitir(src) {
    out.empty = out.lang === 'sql' ? !out.results.length : !out.blocks.length;
    const rows = out.sets.reduce((n, s) => n + (s.total != null ? s.total : s.rows.length), 0);
    chartMeasure = null;
    if (out.errors && !out.sets.length) tab = 'msg';
    else if (tab === 'msg' && out.sets.length && !out.errors) tab = 'grid';
    else if (tab === 'chart' && !chartable()) tab = 'grid';
    render();
    renderTree();
    G.store.sset(qKey(out.lang), input.value);
    G.store.sset('garage-db-last', JSON.stringify({ lang: out.lang, q: src.replace(/(--|\/\/)[^\n]*\n?/g, '').trim().slice(0, 120), rows, errors: out.errors, at: Date.now() }));
    G.metrics.inc('garage_db_queries_total', { lang: out.lang, status: out.errors ? 'error' : 'ok' });
    G.metrics.observe('garage_db_query_duration_ms', { lang: out.lang }, out.ms);
    G.log(out.errors ? 'warn' : 'info', 'db query ' + out.lang + (out.motor ? ' (' + out.motor + ')' : '') + (out.errors ? ' with errors' : ''), { rows, ms: +out.ms.toFixed(2) });
  }
  // Mongo belgeleri → tablo (üst düzey alanlar; diziler virgülle, nesneler JSON)
  function docsToSet(docs, ms) {
    const cols = [];
    docs.forEach((d) => Object.keys(d).forEach((k) => { if (!cols.includes(k)) cols.push(k); }));
    return { cols, rows: docs.map((d) => cols.map((c) => Q.toCell(d[c]))), ms, docs };
  }

  // =================================================================== GÖRÜNTÜLEME
  const isNum = (v) => typeof v === 'number' && isFinite(v);
  function cell(v) {
    if (v === null || v === undefined) return '<td class="nul">NULL</td>';
    if (isNum(v)) return '<td class="num">' + esc(String(Number.isInteger(v) ? v : +v.toFixed(4))) + '</td>';
    const s = String(v);
    return '<td' + (s.length > 48 ? ' title="' + esc(s.slice(0, 600)) + '"' : '') + '>' + esc(s.length > 160 ? s.slice(0, 160) + '…' : s) + '</td>';
  }
  function grid(set, k, many) {
    const MAX = 500, rows = set.rows.slice(0, MAX), total = set.total != null ? set.total : set.rows.length;
    const dar = out && out.lang === 'sql' && out.motor !== 'garagesql' ? T('LIMIT ya da WHERE ile daralt', 'narrow it with LIMIT or WHERE') : T('TOP ya da WHERE ile daralt', 'narrow it with TOP or WHERE');
    return '<div class="db-set">' + (many ? '<p class="db-set-h mono">' + esc(T('Sonuç ' + (k + 1), 'Result ' + (k + 1))) + ' · ' + fmtN(total) + T(' satır', ' rows') + '</p>' : '') +
      '<div class="db-scroll"><table class="db-grid"><thead><tr><th class="rn" scope="col"><span class="vh">#</span></th>' + set.cols.map((c) => '<th scope="col">' + esc(c || T('(Sütun adı yok)', '(No column name)')) + '</th>').join('') + '</tr></thead><tbody>' +
      rows.map((r, i) => '<tr><th class="rn" scope="row">' + (i + 1) + '</th>' + r.map(cell).join('') + '</tr>').join('') +
      (total > rows.length ? '<tr><td class="more" colspan="' + (set.cols.length + 1) + '">' + esc(T('… ' + fmtN(total - rows.length) + ' satır daha (' + dar + ')', '… ' + fmtN(total - rows.length) + ' more rows (' + dar + ')')) + '</td></tr>' : '') +
      (!set.rows.length ? '<tr><td class="empty" colspan="' + (set.cols.length + 1) + '">' + esc(T('(0 satır)', '(0 rows)')) + '</td></tr>' : '') +
      '</tbody></table></div></div>';
  }
  function completion(at) {
    const p = (n, l) => String(n).padStart(l || 2, '0'), off = -at.getTimezoneOffset(), sg = off >= 0 ? '+' : '-';
    return at.getFullYear() + '-' + p(at.getMonth() + 1) + '-' + p(at.getDate()) + 'T' + p(at.getHours()) + ':' + p(at.getMinutes()) + ':' + p(at.getSeconds()) + '.' + p(at.getMilliseconds(), 3) + '0000' + sg + p(Math.floor(Math.abs(off) / 60)) + ':' + p(Math.abs(off) % 60);
  }
  function messagesHtml() {
    if (!out) return '';
    let h = '';
    if (out.lang === 'sql' && out.motor === 'sqlite') {
      const ilk = (q) => { const l = String(q || '').split('\n').map((x) => x.trim()).filter(Boolean); return (l[0] || '').slice(0, 160) + (l.length > 1 ? ' …' : ''); };
      out.results.forEach((r) => {
        if (r.sql) h += '<pre class="m-dim">sqlite&gt; ' + esc(ilk(r.sql)) + '</pre>';
        if (r.error) {
          h += '<pre class="m-err">' + esc(r.sys ? r.error : T('Hata', 'Error') + (r.line ? T(' (satır ' + r.line + ')', ' (line ' + r.line + ')') : '') + ': ' + r.error) + '</pre>';
          const ip = !r.sys && S ? S.ipucu(r.error, r.sql) : '';
          if (ip) h += '<pre class="m-tip">' + esc(T('İpucu: ', 'Hint: ') + ip) + '</pre>';
        } else if (r.cols) h += '<pre>' + esc(T('(' + fmtN(r.total) + ' satır)', '(' + fmtN(r.total) + (r.total === 1 ? ' row' : ' rows') + ')') + (r.total > r.rows.length ? T(' · ilk ' + fmtN(r.rows.length) + ' satır getirildi', ' · first ' + fmtN(r.rows.length) + ' fetched') : '') + ' · ' + fmtMs(r.ms)) + '</pre>';
        else if (r.changes != null) h += '<pre>' + esc(T('(' + fmtN(r.changes) + ' satır etkilendi)', '(' + fmtN(r.changes) + (r.changes === 1 ? ' row' : ' rows') + ' affected)') + ' · ' + fmtMs(r.ms)) + '</pre>';
        else h += '<pre>' + esc(T('Komut tamamlandı · ', 'Command completed · ') + fmtMs(r.ms || 0)) + '</pre>';
      });
      if (!out.results.length) h += '<pre class="m-dim">' + esc(T('Çalıştırılacak ifade yok (yalnız yorum ya da boşluk).', 'Nothing to run (only comments or whitespace).')) + '</pre>';
      if (out.islem) h += '<pre class="m-tip">' + esc(T('Açık bir işlem var: değişiklikler COMMIT ile kalıcı olur, ROLLBACK ile geri alınır.', 'A transaction is open: COMMIT makes the changes stick, ROLLBACK undoes them.')) + '</pre>';
      h += '<pre class="m-dim">' + esc(T('Tamamlanma zamanı: ', 'Completion time: ') + completion(out.at)) + '</pre>';
    } else if (out.lang === 'sql') {
      if (out.uyari) h += '<pre class="m-tip">' + esc(out.uyari) + '</pre>';
      out.results.forEach((r) => {
        if (r.error) h += '<pre class="m-err">' + esc(Q.sqlErrText(r.error)) + '</pre>';
        else if (r.message) h += '<pre>' + esc(r.message) + '</pre>';
        else h += '<pre>' + esc(T('(' + fmtN(r.rows.length) + ' satır etkilendi)', '(' + fmtN(r.rows.length) + (r.rows.length === 1 ? ' row' : ' rows') + ' affected)')) + '</pre>';
      });
      if (!out.results.length) h += '<pre>' + esc(T('Komutlar başarıyla tamamlandı.', 'Commands completed successfully.')) + '</pre>';
      h += '<pre class="m-dim">' + esc(T('Tamamlanma zamanı: ', 'Completion time: ') + completion(out.at)) + '</pre>';
    } else {
      out.blocks.forEach((x) => {
        h += '<pre class="m-dim">garage&gt; ' + esc(x.src.split('\n')[0] + (x.src.includes('\n') ? ' …' : '')) + '</pre>';
        if (x.r.kind === 'error') h += '<pre class="m-err">' + esc(x.r.error) + '</pre>';
        else if (x.r.kind === 'docs') h += '<pre>' + esc(T(fmtN(x.r.docs.length) + ' belge döndü · ' + fmtMs(x.r.ms), fmtN(x.r.docs.length) + ' documents returned · ' + fmtMs(x.r.ms))) + '</pre>';
        else h += '<pre>' + esc(T('tamam · ', 'ok · ') + fmtMs(x.r.ms || 0)) + '</pre>';
      });
      if (!out.blocks.length) h += '<pre class="m-dim">' + esc(T('Çalıştırılacak ifade yok.', 'Nothing to run.')) + '</pre>';
    }
    return '<div class="db-msgs mono">' + h + '</div>';
  }
  const MONGO_HELP = () => [
    T('  Kabuk komutları', '  Shell commands'),
    '    show collections        ' + T('koleksiyonları listeler', 'lists the collections'),
    '    show dbs · use garage   ' + T('veritabanları', 'databases'),
    '    db.<c>.find(filtre, projeksiyon).sort().limit().skip()'.replace('filtre, projeksiyon', T('filtre, projeksiyon', 'filter, projection')),
    '    db.<c>.aggregate([...])  $match $group $project $sort $unwind $lookup $sortByCount …',
    '    db.<c>.countDocuments() · distinct(\'alan\') · findOne()'.replace("'alan'", T("'alan'", "'field'")),
    T('  Yazma işlemleri kapalı: veritabanı salt okunur.', '  Writes are disabled: the database is read-only.')
  ].join('\n');
  function mongoHtml() {
    if (!out.blocks.length) return empty(T('Çalıştırılacak ifade yok. Örneklerden birini dene.', 'Nothing to run. Try one of the examples.'));
    const showTable = docView === 'table';
    let h = '<div class="db-shell mono">';
    out.blocks.forEach((x) => {
      const r = x.r;
      h += '<p class="sh-in"><span class="pr">garage&gt;</span> ' + esc(x.src.length > 220 ? x.src.slice(0, 220) + '…' : x.src) + '</p>';
      if (r.kind === 'error') h += '<pre class="sh-err">' + esc(r.error) + '</pre>';
      else if (r.kind === 'docs') {
        if (!r.docs.length) h += '<pre class="sh-out m-dim">[]</pre>';
        else if (showTable) h += grid(docsToSet(r.docs, r.ms), 0, false);
        else {
          const MAX = 50, shown = r.docs.slice(0, MAX);
          h += '<pre class="sh-out">' + Q.inspect(shown, 0, { html: true }) + '</pre>';
          if (r.docs.length > MAX) h += '<p class="sh-more">' + esc(T('… ' + fmtN(r.docs.length - MAX) + ' belge daha: tablo görünümünde hepsi var', '… ' + fmtN(r.docs.length - MAX) + ' more documents: the table view shows them all')) + '</p>';
        }
      } else if (r.kind === 'value') h += '<pre class="sh-out">' + Q.inspect(r.value, 0, { html: true }) + '</pre>';
      else if (r.kind === 'lines') h += '<pre class="sh-out">' + esc(r.lines.join('\n')) + '</pre>';
      else if (r.kind === 'cmd') h += '<pre class="sh-out m-dim">' + esc(r.cmd === 'help' ? MONGO_HELP() : r.cmd === 'it' ? 'no cursor' : T('Bu kabuk sayfaya gömülü; çıkmak için başka bir odaya geç.', 'This shell is part of the page; to leave, walk into another room.')) + '</pre>';
    });
    return h + '</div>';
  }
  const empty = (msg) => '<div class="db-empty"><p>' + esc(msg) + '</p></div>';
  let spec = null;
  function render() {
    tabBtns.forEach((b) => { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    pane.setAttribute('aria-labelledby', 'dbTab-' + tab);
    spec = chartSpec();
    const can = !!spec;
    chartBtn.disabled = !can;
    copyBtns.forEach((b) => { b.disabled = !(out && out.sets.length); });
    pane.classList.toggle('is-chart', tab === 'chart');
    if (!out) { pane.innerHTML = empty(T('Bir sorgu yaz ya da örneklerden birini seç, sonra Çalıştır’a bas.', 'Write a query or pick an example, then press Run.')); status(); return; }
    if (tab === 'msg') pane.innerHTML = messagesHtml();
    else if (tab === 'plan') pane.innerHTML = out.lang === 'sql' && out.motor === 'sqlite' && S ? S.planHtml(out.results)
      : empty(out.lang === 'mongo' ? T('Plan sekmesi SQL (SQLite) sorguları için. MongoDB’de karşılığı: db.koleksiyon.find(…).explain()', 'The Plan tab is for SQL (SQLite) queries. In MongoDB the equivalent is db.collection.find(…).explain()') : T('Plan, SQLite motoruyla çalışan sorgularda görünür.', 'Plans show up for queries run on the SQLite engine.'));
    else if (tab === 'chart') pane.innerHTML = can ? chartHtml(spec) : empty(T('Grafik için sonuçta bir metin ya da tarih sütunu ve bir sayı sütunu olmalı (en çok 60 satır). Örnek: SELECT page, load_ms FROM page_views', 'A chart needs a text or date column and a number column in the result (60 rows at most). Example: SELECT page, load_ms FROM page_views'));
    else if (out.lang === 'mongo') pane.innerHTML = viewSwitch() + mongoHtml();
    else if (!out.sets.length) pane.innerHTML = empty(out.errors ? T('Sorgu hata verdi: ayrıntı Mesajlar sekmesinde.', 'The query failed: details are on the Messages tab.') : T('Sonuç kümesi yok; ayrıntı Mesajlar sekmesinde.', 'No result set; see the Messages tab.'));
    else pane.innerHTML = out.sets.map((s, k) => grid(s, k, out.sets.length > 1)).join('');
    if (tab === 'chart' && can) wireChart(spec);
    status();
  }
  function viewSwitch() {
    if (!out.sets.length) return '';
    return '<div class="db-view seg" role="group" aria-label="' + esc(T('Belge görünümü', 'Document view')) + '">' +
      '<button type="button" data-view="docs" aria-pressed="' + (docView === 'docs') + '">' + esc(T('Belge', 'Documents')) + '</button>' +
      '<button type="button" data-view="table" aria-pressed="' + (docView === 'table') + '">' + esc(T('Tablo', 'Table')) + '</button></div>';
  }
  const motorAdi = () => (lang !== 'sql' ? 'mongodb://' + mstate.db : out && out.motor === 'garagesql' ? 'GarageSQL · ' + T('yedek', 'fallback') : S && S.durum.hazir ? 'SQLite ' + S.durum.surum + ' · ' + T('bellekte', 'in memory') : 'SQLite');
  function status() {
    const sag = '<span class="grow"></span><span>' + esc(motorAdi()) + '</span>';
    if (kosuyor || (!out && motorAsama)) {
      const a = motorAsama && ASAMA[motorAsama];
      statusEl.innerHTML = '<span class="st bekle">' + G.icon('clock') + esc(a ? T(a[0], a[1]) : T('Çalışıyor…', 'Running…')) + '</span>' + sag;
      return;
    }
    if (!out) { statusEl.innerHTML = '<span class="st">' + G.icon('db') + esc(T('Hazır', 'Ready')) + '</span>' + sag; return; }
    const rows = out.sets.reduce((n, s) => n + (s.total != null ? s.total : s.rows.length), 0);
    const ok = !out.errors;
    const msg = out.empty ? T('Çalıştırılacak bir şey yok', 'Nothing to run')
      : ok ? (out.lang === 'sql' ? T('Sorgu başarıyla yürütüldü.', 'Query executed successfully.') : T('Komut tamamlandı.', 'Command completed.'))
        : T('Sorgu hatalarla tamamlandı.', 'Query completed with errors.');
    const islem = out.lang === 'sql' && out.islem ? '<span class="st islem" title="' + esc(T('BEGIN ile açılan işlem COMMIT ya da ROLLBACK bekliyor', 'A transaction opened with BEGIN is waiting for COMMIT or ROLLBACK')) + '">' + G.icon('zap') + esc(T('işlem açık', 'transaction open')) + '</span>' : '';
    statusEl.innerHTML = '<span class="st ' + (ok ? 'ok' : 'bad') + '">' + G.icon(ok ? 'check' : 'zap') + esc(msg) + (out.partial ? ' <em>' + esc(T('(yalnız seçim)', '(selection only)')) + '</em>' : '') + '</span>' + islem + sag +
      '<span>' + fmtMs(out.ms) + '</span><span>' + fmtN(rows) + (out.lang === 'sql' ? T(' satır', rows === 1 ? ' row' : ' rows') : T(' belge', rows === 1 ? ' doc' : ' docs')) + '</span>';
  }

  // =================================================================== GRAFİK
  // Tek seri, tek renk (oda rengi). Kategoriler için yatay çubuk, zaman için çizgi; her işaretin üstünde ipucu.
  const parseTime = (v) => {
    if (v instanceof Date) return +v;
    if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(v)) return NaN;
    const t = Date.parse(v.length > 10 ? v.replace(' ', 'T') : v + 'T00:00:00');
    return isNaN(t) ? NaN : t;
  };
  function chartSpec() {
    if (!out || !out.sets.length) return null;
    const set = out.sets[0];
    if (!set.rows.length || set.rows.length > 60) return null;
    const ci = set.cols.map((c, k) => k);
    const numeric = ci.filter((k) => set.rows.some((r) => isNum(r[k])) && set.rows.every((r) => r[k] == null || isNum(r[k])) && set.cols[k] !== 'id' && !/(^|_)id$/.test(set.cols[k]));
    const label = ci.find((k) => !numeric.includes(k) && set.rows.every((r) => r[k] == null || typeof r[k] === 'string' || typeof r[k] === 'number'));
    if (!numeric.length) return null;
    const lk = label == null ? (out.lang === 'mongo' && set.cols[0] === '_id' ? 0 : -1) : label;
    if (lk === -1 && set.rows.length < 2) return null;
    let mk = numeric.includes(chartMeasure) ? chartMeasure : numeric.find((k) => k !== lk);
    if (mk == null) return null;
    const time = lk >= 0 && set.rows.length >= 3 && set.rows.every((r) => !isNaN(parseTime(r[lk])));
    return { set, lk, mk, numeric: numeric.filter((k) => k !== lk), time };
  }
  const chartable = () => !!chartSpec();
  function niceStep(span, n) {
    const raw = span / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(raw || 1))), r = raw / p;
    return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * p;
  }
  const fmtAxis = (v) => (Math.abs(v) >= 10000 ? (v / 1000).toLocaleString(locale(), { maximumFractionDigits: 1 }) + 'K' : v.toLocaleString(locale(), { maximumFractionDigits: 2 }));
  let measureCtx = null;
  function textW(s, px) { if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d'); measureCtx.font = px + 'px "JetBrains Mono", monospace'; return measureCtx.measureText(s).width; }
  function chartHtml(sp) {
    const set = sp.set;
    const W = Math.max(300, Math.floor(pane.clientWidth - 32));
    const measure = set.cols[sp.mk], labelName = sp.lk >= 0 ? set.cols[sp.lk] : '#';
    const pickM = sp.numeric.length > 1 ? '<label class="db-measure mono">' + esc(T('Ölçü', 'Measure')) + ' <select id="dbMeasure">' + sp.numeric.map((k) => '<option value="' + k + '"' + (k === sp.mk ? ' selected' : '') + '>' + esc(set.cols[k]) + '</option>').join('') + '</select></label>' : '';
    const head = '<div class="db-ch-h"><div><p class="db-ch-t">' + esc(measure) + ' <span>' + esc(T('· ' + labelName + ' başına', 'by ' + labelName)) + '</span></p><p class="db-ch-s mono">' + esc(fmtN(set.rows.length) + T(' satır · ilk sonuç kümesi', ' rows · first result set')) + '</p></div>' + pickM + '</div>';
    return '<div class="db-chart">' + head + (sp.time ? lineSvg(sp, W) : barSvg(sp, W)) + '<div class="db-tip" id="dbTip" hidden></div></div>';
  }
  function barSvg(sp, W) {
    const set = sp.set, rows = set.rows.map((r, i) => ({ label: sp.lk >= 0 ? (r[sp.lk] == null ? 'NULL' : String(r[sp.lk])) : String(i + 1), v: r[sp.mk] == null ? 0 : r[sp.mk], nil: r[sp.mk] == null }));
    const FS = 12, BAND = 30, BAR = 18;
    const labW = Math.min(Math.max(...rows.map((r) => textW(r.label, FS))) + 14, W * 0.38);
    const vals = rows.map((r) => r.v), lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
    const showVals = rows.length <= 25;   // çok çubukta değerler ipucunda ve tabloda kalır
    const valW = showVals ? Math.max(...rows.map((r) => textW(fmtAxis(r.v), FS))) + 10 : 8;
    const x0 = labW, x1 = W - valW - (lo < 0 ? valW : 0);
    const step = niceStep((hi - lo) || 1, Math.max(2, Math.floor((x1 - x0) / 90)));
    const dlo = Math.floor(lo / step) * step, dhi = Math.ceil(hi / step) * step || step;
    const sx = (v) => x0 + (v - dlo) / (dhi - dlo) * (x1 - x0);
    const H = rows.length * BAND + 26, base = sx(0);
    const trunc = (s) => { let t = s; if (textW(t, FS) <= labW - 14) return t; while (t.length > 1 && textW(t + '…', FS) > labW - 14) t = t.slice(0, -1); return t + '…'; };
    let g = '';
    for (let v = dlo; v <= dhi + 1e-9; v += step) { const x = sx(v); g += '<line class="gl" x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="0" y2="' + (H - 22) + '"/><text class="ax" x="' + x.toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(fmtAxis(+v.toFixed(10))) + '</text>'; }
    const bars = rows.map((r, i) => {
      const y = i * BAND + (BAND - BAR) / 2, xa = Math.min(base, sx(r.v)), xb = Math.max(base, sx(r.v)), w = xb - xa, rr = Math.min(4, w);
      const pos = r.v >= 0;
      const path = w < 0.5 ? '' : pos
        ? 'M' + xa.toFixed(1) + ' ' + y + 'H' + (xb - rr).toFixed(1) + 'Q' + xb.toFixed(1) + ' ' + y + ' ' + xb.toFixed(1) + ' ' + (y + rr) + 'V' + (y + BAR - rr) + 'Q' + xb.toFixed(1) + ' ' + (y + BAR) + ' ' + (xb - rr).toFixed(1) + ' ' + (y + BAR) + 'H' + xa.toFixed(1) + 'Z'
        : 'M' + xb.toFixed(1) + ' ' + y + 'H' + (xa + rr).toFixed(1) + 'Q' + xa.toFixed(1) + ' ' + y + ' ' + xa.toFixed(1) + ' ' + (y + rr) + 'V' + (y + BAR - rr) + 'Q' + xa.toFixed(1) + ' ' + (y + BAR) + ' ' + (xa + rr).toFixed(1) + ' ' + (y + BAR) + 'H' + xb.toFixed(1) + 'Z';
      const vx = pos ? xb + 6 : xa - 6;
      return '<g class="bar" tabindex="0" role="listitem" data-i="' + i + '" aria-label="' + esc(r.label + ': ' + (r.nil ? 'NULL' : fmtN(r.v))) + '">' +
        '<rect class="hit" x="0" y="' + (i * BAND) + '" width="' + W + '" height="' + BAND + '"/>' +
        '<text class="lb" x="' + (labW - 10) + '" y="' + (y + BAR / 2 + 4) + '" text-anchor="end">' + esc(trunc(r.label)) + '</text>' +
        (path ? '<path class="mk" d="' + path + '"/>' : '') +
        (showVals ? '<text class="vl" x="' + vx.toFixed(1) + '" y="' + (y + BAR / 2 + 4) + '"' + (pos ? '' : ' text-anchor="end"') + '>' + esc(r.nil ? 'NULL' : fmtAxis(r.v)) + '</text>' : '') + '</g>';
    }).join('');
    sp.points = rows;
    return '<svg class="db-svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="list" aria-label="' + esc(sp.set.cols[sp.mk]) + '">' + g + '<line class="base" x1="' + base.toFixed(1) + '" x2="' + base.toFixed(1) + '" y1="0" y2="' + (H - 22) + '"/>' + bars + '</svg>';
  }
  function lineSvg(sp, W) {
    const set = sp.set;
    const pts = set.rows.map((r) => ({ t: parseTime(r[sp.lk]), v: r[sp.mk], raw: r[sp.lk] })).filter((p) => isNum(p.v)).sort((a, b) => a.t - b.t);
    const H = 240, L = 8, R = 12, TOP = 14, B = 28;
    const yw = Math.max(...pts.map((p) => textW(fmtAxis(p.v), 11))) + 10;
    const x0 = L + yw, x1 = W - R, y0 = TOP, y1 = H - B;
    const t0 = pts[0].t, t1 = pts[pts.length - 1].t || t0 + 1;
    const hi = Math.max(...pts.map((p) => p.v)), lo = Math.min(0, ...pts.map((p) => p.v));
    const step = niceStep((hi - lo) || 1, 4), dhi = Math.ceil(hi / step) * step || step, dlo = Math.floor(lo / step) * step;
    const sx = (t) => x0 + (t1 === t0 ? 0.5 : (t - t0) / (t1 - t0)) * (x1 - x0), sy = (v) => y1 - (v - dlo) / (dhi - dlo) * (y1 - y0);
    let g = '';
    for (let v = dlo; v <= dhi + 1e-9; v += step) { const y = sy(v); g += '<line class="gl" x1="' + x0 + '" x2="' + x1 + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"/><text class="ax" x="' + (x0 - 8) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end">' + esc(fmtAxis(+v.toFixed(10))) + '</text>'; }
    const span = t1 - t0, fmtT = (t) => { const d = new Date(t); return span > 2 * 864e5 ? d.toLocaleDateString(locale(), { day: '2-digit', month: 'short' }) : d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit', second: span < 3e5 ? '2-digit' : undefined }); };
    [0, 0.5, 1].forEach((f) => { const t = t0 + span * f; g += '<text class="ax" x="' + sx(t).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + (f === 0 ? 'start' : f === 1 ? 'end' : 'middle') + '">' + esc(fmtT(t)) + '</text>'; });
    const d = pts.map((p, i) => (i ? 'L' : 'M') + sx(p.t).toFixed(1) + ' ' + sy(p.v).toFixed(1)).join('');
    const area = d + 'L' + sx(pts[pts.length - 1].t).toFixed(1) + ' ' + sy(Math.max(0, dlo)).toFixed(1) + 'L' + sx(pts[0].t).toFixed(1) + ' ' + sy(Math.max(0, dlo)).toFixed(1) + 'Z';
    const dots = pts.length <= 40 ? pts.map((p) => '<circle class="dot" cx="' + sx(p.t).toFixed(1) + '" cy="' + sy(p.v).toFixed(1) + '" r="4"/>').join('') : '';
    sp.points = pts.map((p) => ({ x: sx(p.t), y: sy(p.v), v: p.v, label: typeof p.raw === 'string' ? p.raw : fmtT(p.t) }));
    sp.box = { x0, x1, y0, y1 };
    return '<svg class="db-svg line" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" tabindex="0" role="img" aria-label="' + esc(set.cols[sp.mk] + T(' zamana göre; ' + pts.length + ' nokta. Ok tuşlarıyla gez.', ' over time; ' + pts.length + ' points. Use the arrow keys.')) + '">' + g +
      '<path class="area" d="' + area + '"/><path class="ln" d="' + d + '"/>' + dots +
      '<line class="xh" x1="0" x2="0" y1="' + y0 + '" y2="' + y1 + '" hidden/><circle class="xhd" r="5" hidden/>' +
      '<rect class="hit" x="' + x0 + '" y="' + y0 + '" width="' + (x1 - x0) + '" height="' + (y1 - y0) + '"/></svg>';
  }
  function wireChart(sp) {
    // chartHtml çizerken noktaları sp.points'e yazar; ipuçları aynı noktaları kullanır
    const svg = pane.querySelector('.db-svg'), tip = $('dbTip'), wrap = pane.querySelector('.db-chart');
    const sel = $('dbMeasure');
    if (sel) sel.addEventListener('change', () => { chartMeasure = +sel.value; render(); const s2 = $('dbMeasure'); if (s2) s2.focus(); });
    if (!svg || !tip) return;
    const showTip = (html, px, py) => {
      tip.innerHTML = html; tip.hidden = false;
      const wr = wrap.getBoundingClientRect(), sr = svg.getBoundingClientRect(), scale = sr.width / svg.viewBox.baseVal.width;
      let x = sr.left - wr.left + px * scale + 12, y = sr.top - wr.top + py * scale - tip.offsetHeight - 8;
      x = Math.min(x, wr.width - tip.offsetWidth - 4); if (y < 0) y = sr.top - wr.top + py * scale + 14;
      tip.style.left = Math.max(4, x) + 'px'; tip.style.top = y + 'px';
    };
    const hide = () => { tip.hidden = true; };
    const label = (s) => esc(s.length > 60 ? s.slice(0, 60) + '…' : s);
    if (!svg.classList.contains('line')) {
      const vb = svg.viewBox.baseVal;
      svg.querySelectorAll('.bar').forEach((b) => {
        const i = +b.dataset.i, r = sp.set.rows[i];
        const lv = sp.lk >= 0 ? String(r[sp.lk] == null ? 'NULL' : r[sp.lk]) : '#' + (i + 1), v = r[sp.mk];
        const html = '<b>' + esc(v == null ? 'NULL' : fmtN(v)) + '</b><span>' + label(lv) + ' · ' + esc(sp.set.cols[sp.mk]) + '</span>';
        const at = () => { const m = b.querySelector('.mk'), bb = m ? m.getBBox() : b.querySelector('.lb').getBBox(); showTip(html, Math.min(bb.x + bb.width, vb.width - 40), bb.y); };
        b.addEventListener('pointerenter', at); b.addEventListener('focus', at);
        b.addEventListener('pointerleave', hide); b.addEventListener('blur', hide);
      });
      return;
    }
    // Çizgi: artı imleç en yakın noktaya oturur
    const xh = svg.querySelector('.xh'), xd = svg.querySelector('.xhd');
    const pts = sp.points;
    let cur = -1;
    const show = (i) => {
      if (!pts || !pts[i]) return; cur = i;
      const p = pts[i];
      xh.setAttribute('x1', p.x); xh.setAttribute('x2', p.x); xh.removeAttribute('hidden');
      xd.setAttribute('cx', p.x); xd.setAttribute('cy', p.y); xd.removeAttribute('hidden');
      showTip('<b>' + esc(fmtN(p.v)) + '</b><span>' + label(p.label) + ' · ' + esc(sp.set.cols[sp.mk]) + '</span>', p.x, p.y);
    };
    const nearest = (e) => {
      const sr = svg.getBoundingClientRect(), x = (e.clientX - sr.left) / (sr.width / svg.viewBox.baseVal.width);
      let best = 0, bd = Infinity; pts.forEach((p, i) => { const d = Math.abs(p.x - x); if (d < bd) { bd = d; best = i; } }); return best;
    };
    const off = () => { xh.setAttribute('hidden', ''); xd.setAttribute('hidden', ''); hide(); cur = -1; };
    svg.addEventListener('pointermove', (e) => show(nearest(e)));
    svg.addEventListener('pointerleave', off);
    svg.addEventListener('blur', off);
    svg.addEventListener('focus', () => show(cur < 0 ? pts.length - 1 : cur));
    svg.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); show(Math.max(0, Math.min(pts.length - 1, (cur < 0 ? pts.length - 1 : cur) + (e.key === 'ArrowRight' ? 1 : -1)))); }
      if (e.key === 'Home') { e.preventDefault(); show(0); } if (e.key === 'End') { e.preventDefault(); show(pts.length - 1); }
    });
  }
  let rT = 0;
  window.addEventListener('resize', () => { if (tab !== 'chart' || !out) return; clearTimeout(rT); rT = setTimeout(render, 150); });

  // =================================================================== DIŞA AKTAR, BAĞLANTI
  function copyResult(kind) {
    if (!out || !out.sets.length) return;
    const set = out.sets[0];
    if (kind === 'json') {
      const data = out.lang === 'mongo' && set.docs ? set.docs : set.rows.map((r) => Object.fromEntries(set.cols.map((c, k) => [c, r[k]])));
      G.copy(JSON.stringify(data, (k, v) => (v && typeof v === 'object' && v.$oid ? { $oid: v.$oid } : v), 2), 'JSON');
    } else {
      const clean = (v) => (v == null ? '' : String(v).replace(/[\t\r\n]+/g, ' '));
      G.copy([set.cols.join('\t')].concat(set.rows.map((r) => r.map(clean).join('\t'))).join('\n'), 'TSV');
    }
    G.metrics.inc('garage_db_exports_total', { kind });
  }
  copyBtns.forEach((b) => b.addEventListener('click', () => copyResult(b.dataset.copyRes)));
  if (linkBtn) linkBtn.addEventListener('click', () => {
    const url = location.origin + location.pathname + '#' + lang + '=' + encodeURIComponent(input.value);
    if (url.length > 6000) { G.toast(T('Sorgu bağlantı için çok uzun', 'The query is too long for a link'), 'link'); return; }
    G.copy(url, T('Sorgu bağlantısı', 'Query link'));
  });

  // =================================================================== ÖRNEKLER MENÜSÜ
  function renderEx() {
    let grup = null;
    exMenu.innerHTML = '<p class="dbx-h mono">' + esc((lang === 'sql' ? 'SQLite' : 'mongosh') + T(' · örnek sorgular', ' · example queries')) + '</p>' +
      EX[lang].map((e, k) => {
        const g = e.g && e.g !== grup ? '<p class="dbx-g mono" role="presentation">' + esc(pick(EX_GRUP[e.g])) + '</p>' : '';
        grup = e.g;
        return g + '<button type="button" role="menuitem" data-ex="' + k + '"><b>' + esc(pick(e.t)) + '</b><small class="mono">' + esc(e.s) + '</small></button>';
      }).join('');
  }
  const exItems = () => [...exMenu.querySelectorAll('[data-ex]')];
  function exOpen(focusFirst) { renderEx(); exMenu.hidden = false; exBtn.setAttribute('aria-expanded', 'true'); if (focusFirst) exItems()[0].focus(); }
  function exClose(focusBtn) { if (exMenu.hidden) return; exMenu.hidden = true; exBtn.setAttribute('aria-expanded', 'false'); if (focusBtn) exBtn.focus(); }
  exBtn.addEventListener('click', () => (exMenu.hidden ? exOpen(false) : exClose()));
  exBtn.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { e.preventDefault(); exOpen(true); } });
  exMenu.addEventListener('keydown', (e) => {
    const items = exItems(), i = items.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); exClose(true); }
    else if (e.key === 'Tab') exClose();
  });
  exMenu.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ex]'); if (!b) return;
    const ex = EX[lang][+b.dataset.ex];
    exClose();
    setCode(pick(ex.q), true);
    tab = ex.tab || 'grid';
    run();
    G.metrics.inc('garage_db_examples_total', { lang });
  });
  document.addEventListener('click', (e) => { if (!exMenu.hidden && !e.target.closest('.db-ex')) exClose(); });

  // =================================================================== DİL, SEKMELER, DÜĞMELER
  function setLang(l, opts) {
    opts = opts || {};
    if (l !== 'sql' && l !== 'mongo') l = 'sql';
    if (catalog && lang !== l && !opts.init) G.store.sset(qKey(lang), input.value);
    lang = l;
    G.store.sset('garage-db-lang', l);
    root.dataset.lang = l;
    langBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === l)));
    connDurum();
    const tl = treeBtn && treeBtn.querySelector('span[data-en]');
    if (tl) { tl.dataset.tr = l === 'sql' ? 'Tablolar ve sütunlar' : 'Koleksiyonlar ve alanlar'; tl.dataset.en = l === 'sql' ? 'Tables and columns' : 'Collections and fields'; tl.textContent = G.lang() === 'en' ? tl.dataset.en : tl.dataset.tr; }
    if (!opts.keepCode) setCode(G.store.sget(qKey(l)) || DEF[l]());
    acClose(); exClose();
    out = null; tab = 'grid';
    renderTree(); render();
  }
  langBtns.forEach((b) => b.addEventListener('click', () => { if (b.dataset.lang !== lang) { setLang(b.dataset.lang); input.focus(); } }));
  tabBtns.forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; render(); }));
  root.querySelector('.db-tabs').addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const i = tabBtns.findIndex((b) => b.dataset.tab === tab), n = tabBtns[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabBtns.length) % tabBtns.length];
    tab = n.dataset.tab; render(); n.focus();
  });
  pane.addEventListener('click', (e) => { const v = e.target.closest('[data-view]'); if (v) { docView = v.dataset.view; render(); const b = pane.querySelector('[data-view="' + docView + '"]'); if (b) b.focus(); } });
  runBtn.addEventListener('click', () => { run(); });
  if (stopBtn) stopBtn.addEventListener('click', () => { if (S && kosuyor) S.durdur(); });
  if (resetBtn) resetBtn.addEventListener('click', () => {
    if (!S || kosuyor) return;
    calisiyor(true);
    S.sifirla().then(() => { out = null; tab = 'grid'; G.toast(T('Veritabanı ilk hâline döndü', 'The database is back to how it started'), 'refresh'); },
      () => G.toast(T('Sıfırlanamadı', 'Couldn’t reset'), 'zap')).then(() => { calisiyor(false); render(); renderTree(); S.lab.senk(); });
  });
  chartBtn.addEventListener('click', () => { if (chartable()) { tab = 'chart'; render(); } });
  const kRun = runBtn.querySelector('.k-run'); if (kRun) kRun.textContent = MOD + ' ↵';
  document.addEventListener('garage:lang', () => { connDurum(); renderTree(); render(); if (!exMenu.hidden) renderEx(); if (S) { S.dil(); S.lab.senk(); } labKod(); });

  // =================================================================== DİZİN LABORATUVARI (sekmeler; ölçümler veri-sqlite.js'te)
  function labSec(sc, odak) {
    if (!labEl) return;
    const tabs = [...labEl.querySelectorAll('.dlab-sc [data-sc]')];
    if (!tabs.some((b) => b.dataset.sc === sc)) return;
    tabs.forEach((b) => { const on = b.dataset.sc === sc; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
    labEl.querySelectorAll('.dlab-p').forEach((p) => { p.hidden = p.dataset.sc !== sc; });
    if (odak) labEl.querySelector('.dlab-sc [data-sc="' + sc + '"]').focus();
  }
  function labKod() { if (labEl) labEl.querySelectorAll('.dlab-sql code').forEach((c) => { c.innerHTML = hlSql(c.textContent); }); }
  const reduce = () => G.reduce || matchMedia('(prefers-reduced-motion: reduce)').matches;
  function vurgula(el) { el.classList.remove('ders-hedef'); void el.offsetWidth; el.classList.add('ders-hedef'); setTimeout(() => el.classList.remove('ders-hedef'), 1900); }
  // Bir sorguyu konsola koy, çalıştır, konsolu göster (laboratuvardaki "Konsolda aç" ve derslerdeki "Burada dene")
  function konsolda(sql, sekme) {
    if (lang !== 'sql') setLang('sql', { keepCode: true });
    setCode(sql, true);
    tab = sekme || 'grid';
    root.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'start' });
    vurgula(root);
    setTimeout(() => input.focus({ preventScroll: true }), reduce() ? 0 : 380);
    run();
  }
  if (labEl) {
    labEl.addEventListener('click', (e) => {
      const t = e.target.closest('.dlab-sc [data-sc]');
      if (t) { labSec(t.dataset.sc); return; }
      const k = e.target.closest('[data-lab="konsol"]');
      if (k) {
        const p = k.closest('.dlab-p');
        const ad = (labEl.querySelector('.dlab-sc [data-sc="' + p.dataset.sc + '"] b') || {}).textContent || '';
        konsolda(T('-- Dizin laboratuvarı: ', '-- Index lab: ') + ad + '\n' + p.querySelector('.dlab-sql code').textContent.trim(), 'plan');
        return;
      }
      const b = e.target.closest('[data-lab], [data-ix]');
      if (b) G.metrics.inc('garage_lab_runs_total', { lab: 'veri', deney: 'dizin' });
      if (b) modul().then((M) => M.lab.is(b)).catch(() => G.toast(T('SQLite yüklenemedi', 'SQLite failed to load'), 'zap'));
    });
    const sc = labEl.querySelector('.dlab-sc');
    if (sc) sc.addEventListener('keydown', (e) => {
      const tabs = [...sc.querySelectorAll('[data-sc]')], i = tabs.findIndex((b) => b.getAttribute('aria-selected') === 'true');
      let n = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = (i + 1) % tabs.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = tabs.length - 1;
      if (n < 0) return;
      e.preventDefault(); labSec(tabs[n].dataset.sc, true);
    });
  }
  // Derslerin "Burada dene" düğmeleri (ders.js → garage:ders)
  document.addEventListener('garage:ders', (e) => {
    const d = e.detail || {};
    if (d.olay === 'veri-sorgu') {
      const ex = EX.sql.find((x) => x.k === d.arg);
      if (ex) konsolda(pick(ex.q), ex.tab);
    } else if (d.olay === 'veri-lab' && labEl) {
      labSec(d.arg);
      labEl.scrollIntoView({ behavior: reduce() ? 'auto' : 'smooth', block: 'start' });
      vurgula(labEl);
      setTimeout(() => { const b = labEl.querySelector('.dlab-sc [aria-selected="true"]'); if (b) b.focus({ preventScroll: true }); }, reduce() ? 0 : 380);
    }
  });
  // Niyet: konsola ya da laboratuvara yönelince SQLite'ı arkada hazırlamaya başla (sayfa açılışında değil)
  const niyet = () => { motor().catch(() => {}); };
  [root, labEl].forEach((el) => { if (el) ['pointerenter', 'focusin'].forEach((ev) => el.addEventListener(ev, niyet, { once: true })); });

  // =================================================================== BAŞLAT
  function fromHash() {
    const m = location.hash.match(/^#(sql|mongo)=([\s\S]*)$/);
    if (!m) return null;
    try { return { lang: m[1], q: decodeURIComponent(m[2]) }; } catch (e) { return null; }
  }
  const h = fromHash();
  setLang(h ? h.lang : G.store.sget('garage-db-lang') === 'mongo' ? 'mongo' : 'sql', { init: true });
  if (h) setCode(h.q);
  render();
  Q.loadPosts(document.body.dataset.root || '').then((p) => {
    posts = p || [];
    rebuild(); renderTree(); sync(); labKod();
    if (h) { run(); history.replaceState(null, '', location.pathname + location.search); }
  });
  window.addEventListener('hashchange', () => { const x = fromHash(); if (x && catalog) { setLang(x.lang, { keepCode: true }); setCode(x.q); run(); history.replaceState(null, '', location.pathname + location.search); } });
})();
