// Garage — Veri Odası'nın SQLite tarafı (veri-sqlite.js)
// veri.js bu dosyayı ziyaretçi konsola ya da Dizin laboratuvarına ilk yöneldiğinde yükler; sayfa açılışında indirilmez.
// İçinde: SQLite işçisiyle (veri-isci.js, Web Worker) konuşan istemci (zaman aşımı, durdurma, sıfırlama), sorgu planı
// ağacı (EXPLAIN QUERY PLAN'in her adımı Türkçe açıklamasıyla), hata ipuçları (T-SQL alışkanlıkları için) ve
// Dizin laboratuvarı (aynı sorgu dizinli/dizinsiz: plan, ortanca süre, dizin boyutu, yazmanın bedeli).
(function () {
  'use strict';
  const G = window.GARAGE;
  if (!G || window.GarageSQLite) return;
  const T = (tr, en) => G.t(tr, en), esc = G.esc;
  const locale = () => (G.lang() === 'en' ? 'en-US' : 'tr-TR');
  const fmtN = (n, d) => Number(n).toLocaleString(locale(), { maximumFractionDigits: d == null ? 2 : d });
  const fmtMs = (ms) => (ms < 0.1 ? fmtN(ms, 3) : ms < 10 ? fmtN(ms, 2) : ms < 100 ? fmtN(ms, 1) : fmtN(Math.round(ms), 0)) + ' ms';
  const fmtKB = (kb) => (kb >= 1024 ? fmtN(kb / 1024, 1) + ' MB' : fmtN(Math.round(kb), 0) + ' KB');
  const ZAMAN = 10000;   // bir çalıştırmanın en çok süresi; aşılırsa işçi durdurulur (statement timeout)
  const me = document.currentScript;
  const surumEki = (((me && me.src) || '').match(/\?v=[\w.-]+/) || [''])[0];
  const ISCI = (document.body.dataset.root || '') + 'assets/js/veri-isci.js' + surumEki;

  // =================================================================== İŞÇİ İSTEMCİSİ
  let isci = null, acilis = null, sira = 0, sema = null, hataSayisi = 0;
  const bekleyen = new Map();
  const ust = { paket: () => ({ icerik: [], canli: [] }), olay: () => {} };   // veri.js bağlar
  const durum = { hazir: false, asama: '', surum: '', islem: false, yazildi: false, ms: null };
  const hata = (msg, ek) => Object.assign(new Error(msg), ek);

  function yeniIsci() {
    isci = new Worker(ISCI);
    isci.onmessage = (e) => {
      const m = e.data || {};
      if (m.asama) { durum.asama = m.asama; ust.olay('asama', m.asama); return; }
      const p = bekleyen.get(m.id);
      if (!p) return;
      bekleyen.delete(m.id); clearTimeout(p.t);
      if (m.ok) p.ok(m.r); else p.no(hata(m.error, { sql: true }));
    };
    isci.onerror = (e) => { if (e.preventDefault) e.preventDefault(); kapat(hata(e.message || 'worker', { motor: true })); };
  }
  function iste(op, veri, sure) {
    return new Promise((ok, no) => {
      if (!isci) { no(hata('no worker', { motor: true })); return; }
      const id = ++sira;
      const t = setTimeout(() => { bekleyen.delete(id); const err = hata('timeout', { zaman: true }); kapat(err); no(err); }, sure || ZAMAN);
      bekleyen.set(id, { ok, no, t });
      isci.postMessage(Object.assign({ id, op }, veri));
    });
  }
  // İşçiyi durdur: bekleyen her istek reddedilir. Veritabanı işçinin belleğinde olduğu için onunla gider; bir sonraki
  // çalıştırmada yeni bir işçi temiz bir veritabanıyla açılır.
  function kapat(err) {
    if (isci) { try { isci.terminate(); } catch (e) { /* zaten kapalı */ } }
    isci = null; acilis = null; sema = null;
    Object.assign(durum, { hazir: false, asama: '', islem: false, yazildi: false });
    const hepsi = [...bekleyen.values()];
    bekleyen.clear();
    hepsi.forEach((p) => { clearTimeout(p.t); p.no(err); });
    ust.olay('kapandi', err);
  }
  function hazirla() {
    if (acilis) return acilis;
    if (typeof Worker !== 'function' || typeof WebAssembly !== 'object' || hataSayisi >= 2) return Promise.reject(hata('no engine', { motor: true }));
    yeniIsci();
    const t0 = performance.now();
    ust.olay('asama', 'basla');
    acilis = iste('ac', ust.paket(true), 60000).then((r) => {
      Object.assign(durum, { hazir: true, asama: '', surum: r.surum, islem: false, yazildi: false, ms: Object.assign({ toplam: performance.now() - t0 }, r.ms) });
      sema = r.sema; hataSayisi = 0;
      ust.olay('hazir', r);
      return r;
    }, (e) => {
      hataSayisi++;
      const err = e.zaman || e.motor ? e : hata(e.message, { motor: true });
      err.motor = true;
      kapat(err);
      throw err;
    });
    return acilis;
  }
  const sonuc = (r) => { durum.islem = !!r.islem; durum.yazildi = !!r.yazildi; if (r.sema) { sema = r.sema; ust.olay('sema', sema); } return r; };
  async function calistir(sql) {
    await hazirla();
    return sonuc(await iste('calistir', { sql, canli: ust.paket(false).canli }, ZAMAN));
  }
  async function sifirla() {
    await hazirla();
    const r = await iste('sifirla', ust.paket(true), 60000);
    sema = r.sema; Object.assign(durum, { asama: '', islem: false, yazildi: false });
    ust.olay('asama', '');
    ust.olay('sema', sema);
    return r;
  }
  function dil() {
    if (!durum.hazir) return;
    iste('dil', { icerik: ust.paket(true).icerik }, 20000).then((r) => { if (r.sema) { sema = r.sema; ust.olay('sema', sema); } }).catch(() => {});
  }

  // =================================================================== HATA İPUÇLARI
  // SQLite'ın hata metinleri İngilizce; altına neyin yanlış gittiğini ve SQLite'taki karşılığını yazar.
  const FN = {
    ISNULL: 'ifnull(x, y) · coalesce(x, y)', LEN: 'length(x)', GETDATE: "datetime('now')", SYSDATETIME: "datetime('now')", GETUTCDATE: "datetime('now')",
    DATEDIFF: 'julianday(b) - julianday(a)', DATEADD: "datetime(x, '+1 day')", CHARINDEX: 'instr(metin, aranan)', YEAR: "strftime('%Y', x)",
    MONTH: "strftime('%m', x)", DAY: "strftime('%d', x)", NEWID: 'hex(randomblob(16))', CEILING: 'ceil(x)', CONVERT: 'CAST(x AS INTEGER)',
    FORMAT: "printf('%.2f', x)", STRING_SPLIT: 'json_each(…)', TRY_CAST: 'CAST(x AS …)', IIF: 'iif(koşul, a, b)', LEFT: 'substr(x, 1, n)', RIGHT: 'substr(x, -n)'
  };
  function ipucu(msg, sql) {
    const m = String(msg || ''), s = String(sql || '');
    let r;
    if (/syntax error/i.test(m) && /\bTOP\s*\(?\s*\d/i.test(s)) return T('SQLite’ta TOP yok; satır sınırı sorgunun sonuna yazılır: SELECT … FROM … LIMIT 5', 'SQLite has no TOP; the row limit goes at the end: SELECT … FROM … LIMIT 5');
    if ((r = m.match(/near "(\w+)": syntax error/i)) && FN[r[1].toUpperCase()]) return T('SQLite’ta ' + r[1].toUpperCase() + '() yok; karşılığı: ' + FN[r[1].toUpperCase()], 'SQLite has no ' + r[1].toUpperCase() + '(); use ' + FN[r[1].toUpperCase()]);
    if ((r = m.match(/no such function: (\w+)/i))) {
      const f = r[1].toUpperCase();
      return FN[f] ? T('SQLite’ta ' + f + '() yok; karşılığı: ' + FN[f], 'SQLite has no ' + f + '(); use ' + FN[f]) : T('Bu fonksiyon SQLite’ta yok. Yerleşik fonksiyonların listesi: sqlite.org/lang_corefunc.html', 'SQLite has no such function. The built-in ones are listed at sqlite.org/lang_corefunc.html');
    }
    if ((r = m.match(/no such table: (\S+)/i))) {
      if (/information_schema|^sys\b|sysobjects/i.test(r[1])) return T('SQLite’ta INFORMATION_SCHEMA yok. Tablolar: SELECT name FROM sqlite_schema WHERE type = \'table\'; sütunlar: SELECT * FROM pragma_table_info(\'skills\');', 'SQLite has no INFORMATION_SCHEMA. Tables: SELECT name FROM sqlite_schema WHERE type = \'table\'; columns: SELECT * FROM pragma_table_info(\'skills\');');
      return T('Böyle bir tablo yok. Tablolar soldaki gezginde; bir tabloyu sildiysen Sıfırla ilk hâline döndürür.', 'There is no such table. The tables are in the explorer on the left; if you dropped one, Reset brings it back.');
    }
    if (/no such column/i.test(m)) return T('Böyle bir sütun yok. Metinler tek tırnakla yazılır (\'TR\'); çift tırnak ("…") sütun adı demektir.', 'There is no such column. Text goes in single quotes (\'TR\'); double quotes ("…") mean a column name.');
    if (/within a transaction/i.test(m)) return T('Zaten açık bir işlem var: önce COMMIT ya da ROLLBACK.', 'A transaction is already open: COMMIT or ROLLBACK first.');
    if (/no transaction is active/i.test(m)) return T('Açık bir işlem yok; işlem BEGIN ile başlar.', 'No transaction is open; a transaction starts with BEGIN.');
    if (/UNIQUE constraint failed/i.test(m)) return T('Bu anahtar değeri zaten var (birincil anahtar ya da UNIQUE dizin).', 'That key value already exists (primary key or UNIQUE index).');
    if (/NOT NULL constraint failed/i.test(m)) return T('Bu sütun boş (NULL) bırakılamaz.', 'This column can’t be NULL.');
    if (/already exists/i.test(m)) return T('Bu adla bir nesne zaten var; CREATE … IF NOT EXISTS yazabilirsin.', 'An object with this name already exists; you can write CREATE … IF NOT EXISTS.');
    if (/incomplete input|unrecognized token/i.test(m)) return T('Sorgu yarım kalmış: kapanmamış bir tırnak, parantez ya da yorum olabilir.', 'The query is incomplete: an unclosed quote, parenthesis or comment, perhaps.');
    if (/syntax error/i.test(m)) return T('Sözdizimi hatası: hata, tırnak içinde gösterilen kelimenin hemen yanında. Virgül, parantez ve tırnakları kontrol et.', 'Syntax error: the problem is right next to the word in quotes. Check commas, parentheses and quotes.');
    if (/out of memory|too big/i.test(m)) return T('Sonuç belleğe sığmadı; LIMIT ya da WHERE ile daralt.', 'The result didn’t fit in memory; narrow it with LIMIT or WHERE.');
    return '';
  }

  // =================================================================== SORGU PLANI
  const ETIKET = {
    scan: ['TAM TARAMA', 'FULL SCAN'], iscan: ['DİZİN TARAMASI', 'INDEX SCAN'], search: ['DİZİN ARAMASI', 'INDEX SEARCH'],
    kapsayan: ['KAPSAYAN DİZİN', 'COVERING INDEX'], anahtar: ['ANAHTARLA ERİŞİM', 'KEY LOOKUP'], oto: ['GEÇİCİ DİZİN', 'AUTOMATIC INDEX'],
    gecici: ['EK SIRALAMA', 'EXTRA SORT'], alt: ['ALT SORGU', 'SUBQUERY'], bloom: ['BLOOM SÜZGECİ', 'BLOOM FILTER'], sanal: ['SANAL TABLO', 'VIRTUAL TABLE'], sabit: ['SABİT', 'CONSTANT']
  };
  const AMACLAR = { 'ORDER BY': ['sıralama', 'ordering'], 'GROUP BY': ['gruplama', 'grouping'], DISTINCT: ['tekrarları ayıklama', 'removing duplicates'] };
  function cozumle(detail, adlar) {
    const d = String(detail), sol = / LEFT-JOIN$/.test(d) ? T(' (LEFT JOIN)', ' (LEFT JOIN)') : '';
    const tabloAd = (a) => (adlar[a] && adlar[a] !== a ? a + ' = ' + adlar[a] : a);
    let m;
    if (/^SCAN CONSTANT ROW/.test(d)) return { tur: 'sabit', a: T('Tablo okunmadı; sabit değerler hesaplandı.', 'No table was read; constant values were computed.') };
    if ((m = d.match(/^SCAN (\S+)(?: AS \S+)? VIRTUAL TABLE/))) return { tur: 'sanal', a: T(m[1] + ': satırları bir fonksiyon üretiyor (json_each, pragma_table_info gibi).', m[1] + ': a function produces the rows (like json_each or pragma_table_info).') };
    if ((m = d.match(/^SCAN \((subquery-\d+)\)/)) || (m = d.match(/^SCAN (\S+)$/)) && adlar.__cte && adlar.__cte.has(m[1])) return { tur: 'alt', a: T('Alt sorgunun ya da WITH ile tanımlanan tablonun satırları sırayla okundu.', 'The rows of a subquery or a WITH table were read in order.') };
    if ((m = d.match(/^SCAN (\S+)(?: AS \S+)? USING COVERING INDEX (\S+)/))) return { tur: 'iscan', tablo: m[1], a: T(m[2] + ' dizini baştan sona okundu ama tabloya gidilmedi: gereken sütunlar dizinde. Tablodan küçük olduğu için tam taramadan ucuzdur; yine de bütün kayıtlar okunur.', 'The whole ' + m[2] + ' index was read but the table wasn’t touched: the needed columns are in the index. Cheaper than a full scan because it’s smaller, but every entry is still read.') + sol };
    if ((m = d.match(/^SCAN (\S+)(?: AS \S+)? USING INDEX (\S+)/))) return { tur: 'iscan', tablo: m[1], a: T(tabloAd(m[1]) + ', ' + m[2] + ' dizininin sırasıyla baştan sona okundu (çoğu zaman sıralamayı hazır almak için).', tabloAd(m[1]) + ' was read start to finish in the order of the ' + m[2] + ' index (usually to get the ordering for free).') + sol };
    if ((m = d.match(/^SCAN (\S+)/))) return { tur: 'scan', tablo: m[1], a: T(tabloAd(m[1]) + ' tablosunun bütün satırları baştan sona okundu; koşul her satırda tek tek denendi.', 'Every row of ' + tabloAd(m[1]) + ' was read start to finish; the condition was tried on each one.') + sol };
    if ((m = d.match(/^SEARCH (\S+)(?: AS \S+)? USING AUTOMATIC (?:PARTIAL )?COVERING INDEX \((.+?)\)/))) return { tur: 'oto', tablo: m[1], a: T('Uygun bir dizin olmadığı için SQLite bu sorgu için geçici bir dizin kurdu (' + m[2] + '); her çalıştırmada yeniden kurulur. Kalıcı bir dizin bu maliyeti ortadan kaldırır.', 'There was no suitable index, so SQLite built a temporary one for this query (' + m[2] + '); it is rebuilt on every run. A permanent index removes that cost.') + sol };
    if ((m = d.match(/^SEARCH (\S+)(?: AS \S+)? USING (?:INTEGER )?PRIMARY KEY \((.+?)\)/))) return { tur: 'anahtar', tablo: m[1], a: T('Satırlara doğrudan birincil anahtarla (' + m[2] + ') gidildi; tablonun geri kalanı okunmadı.', 'The rows were reached directly by primary key (' + m[2] + '); the rest of the table wasn’t read.') + sol };
    if ((m = d.match(/^SEARCH (\S+)(?: AS \S+)? USING COVERING INDEX (\S+) \((.+?)\)/))) return { tur: 'kapsayan', tablo: m[1], a: T(m[2] + ' dizininde arandı (' + m[3] + '). Gereken bütün sütunlar dizinde olduğu için tabloya hiç gidilmedi: en ucuz yol.', 'Searched in the ' + m[2] + ' index (' + m[3] + '). Every needed column is in the index, so the table was never touched: the cheapest path.') + sol };
    if ((m = d.match(/^SEARCH (\S+)(?: AS \S+)? USING INDEX (\S+) \((.+?)\)/))) {
      const oto = /^sqlite_autoindex_/.test(m[2]);
      return { tur: 'search', tablo: m[1], a: T((oto ? 'Birincil anahtarın / UNIQUE kısıtının dizininde' : m[2] + ' dizininde') + ' arandı (' + m[3] + '); tablodan yalnız eşleşen satırlar okundu.', 'Searched in ' + (oto ? 'the primary key / UNIQUE index' : 'the ' + m[2] + ' index') + ' (' + m[3] + '); only the matching rows were read from the table.') + sol };
    }
    if ((m = d.match(/^USE TEMP B-TREE FOR (.+)$/))) {
      const amac = AMACLAR[m[1]] || (/ORDER BY/.test(m[1]) ? ['sıralamanın bir kısmı', 'part of the ordering'] : [m[1], m[1]]);
      return { tur: 'gecici', a: T('Satırlar dizinden istenen sırada gelmediği için ' + amac[0] + ' için ayrıca sıralandı (geçici B-ağacı). Sonuç büyükse pahalıdır; uygun bir dizin bu adımı kaldırabilir.', 'The rows didn’t come out of an index in the needed order, so they were sorted separately for ' + amac[1] + ' (a temporary B-tree). Expensive for big results; a suitable index can remove this step.') };
    }
    if ((m = d.match(/^BLOOM FILTER ON (\S+)/))) return { tur: 'bloom', a: T('Birleştirmeden önce, ' + m[1] + ' tarafında eşleşmesi imkânsız satırları ucuzca eleyen olasılıksal bir süzgeç kuruldu.', 'Before the join, a probabilistic filter was built to cheaply skip rows of ' + m[1] + ' that can’t match.') };
    if (/^CO-ROUTINE/.test(d)) return { tur: 'alt', a: T('Alt sorgu, ihtiyaç oldukça satır satır üretildi (önce tamamı yazılmadan).', 'The subquery produced its rows one by one, as needed (without writing them all out first).') };
    if (/^MATERIALIZE/.test(d)) return { tur: 'alt', a: T('Alt sorgunun (ya da WITH tablosunun) sonucu önce geçici bir tabloya yazıldı.', 'The result of the subquery (or WITH table) was first written to a temporary table.') };
    if (/^CORRELATED SCALAR SUBQUERY/.test(d)) return { tur: 'alt', a: T('İlişkili alt sorgu: dış sorgunun her satırı için yeniden çalışır. Satır çoksa yavaşlatır; çoğu zaman JOIN’e çevrilebilir.', 'Correlated subquery: it runs again for every row of the outer query. Slow with many rows; it can often become a JOIN.') };
    if (/^SCALAR SUBQUERY/.test(d)) return { tur: 'alt', a: T('Tek değer döndüren alt sorgu; bir kez hesaplandı.', 'A subquery that returns a single value; computed once.') };
    if (/^LIST SUBQUERY/.test(d)) return { tur: 'alt', a: T('IN (…) listesi için alt sorgu.', 'A subquery for an IN (…) list.') };
    if (/^(COMPOUND QUERY|LEFT-MOST SUBQUERY|UNION|EXCEPT|INTERSECT|MERGE)/.test(d)) return { tur: 'alt', a: T('Birleşik sorgu (UNION / EXCEPT / INTERSECT) parçası.', 'Part of a compound query (UNION / EXCEPT / INTERSECT).') };
    if (/^MULTI-INDEX OR/.test(d)) return { tur: 'search', a: T('OR koşulunun her parçası için ayrı bir dizin kullanıldı.', 'A separate index was used for each part of the OR condition.') };
    if (/^(SETUP|RECURSIVE STEP)$/.test(d)) return { tur: 'alt', a: d === 'SETUP' ? T('Özyinelemeli WITH: başlangıç satırları.', 'Recursive WITH: the starting rows.') : T('Özyinelemeli WITH: her turda tekrarlanan adım.', 'Recursive WITH: the step repeated on every round.') };
    return { tur: 'diger', a: '' };
  }
  // FROM / JOIN takma adları (EXPLAIN takma adı yazar: "SCAN a") ve WITH tablo adları
  function adlarOf(sql) {
    const map = {}, cte = new Set();
    const s = String(sql || '');
    for (const m of s.matchAll(/\b(?:FROM|JOIN)\s+([A-Za-z_][\w]*|"[^"]+"|\[[^\]]+\])(?:\s+(?:AS\s+)?(?!(?:ON|USING|WHERE|JOIN|INNER|LEFT|RIGHT|FULL|CROSS|NATURAL|GROUP|ORDER|HAVING|LIMIT|WINDOW|UNION|EXCEPT|INTERSECT|INDEXED|NOT)\b)([A-Za-z_]\w*))?/gi)) {
      const t = m[1].replace(/^["[]|["\]]$/g, '');
      map[t] = t; if (m[2]) map[m[2]] = t;
    }
    for (const m of s.matchAll(/(?:\bWITH(?:\s+RECURSIVE)?|,)\s*([A-Za-z_]\w*)\s*(?:\([^)]*\))?\s+AS\s*(?:NOT\s+)?(?:MATERIALIZED\s*)?\(/gi)) cte.add(m[1]);
    map.__cte = cte;
    return map;
  }
  const sayi = (tablo) => { const t = sema && sema.tables.find((x) => x.name === tablo); return t ? t.count : null; };
  function planAgaci(plan, sql) {
    const adlar = adlarOf(sql), cocuk = new Map(), dugum = [];
    plan.forEach(([id, ebeveyn, detay]) => { const n = { id, detay, c: cozumle(detay, adlar), alt: [] }; dugum.push(n); cocuk.set(id, n); });
    const kok = [];
    dugum.forEach((n, k) => { const e = cocuk.get(plan[k][1]); if (e && e !== n) e.alt.push(n); else kok.push(n); });
    return { kok, dugum, adlar };
  }
  function ozet(a) {
    const say = {}; a.dugum.forEach((n) => { say[n.c.tur] = (say[n.c.tur] || 0) + 1; });
    const buyuk = a.dugum.filter((n) => n.c.tur === 'scan' && n.c.tablo).map((n) => { const ad = a.adlar[n.c.tablo] || n.c.tablo; return { ad, n: sayi(ad) }; }).filter((x) => x.n >= 10000);
    let tur = 'iyi', metin;
    if (buyuk.length) {
      tur = 'uyari';
      metin = T('Büyük bir tablo baştan sona tarandı: ' + buyuk.map((x) => x.ad + ' (' + fmtN(x.n, 0) + ' satır)').join(', ') + '. Koşuldaki sütuna bir dizin bu adımı aramaya çevirebilir; Dizin laboratuvarında ölçebilirsin.',
        'A big table was scanned start to finish: ' + buyuk.map((x) => x.ad + ' (' + fmtN(x.n, 0) + ' rows)').join(', ') + '. An index on the column in the condition can turn this step into a search; you can measure it in the Index lab.');
    } else if (say.oto) { tur = 'uyari'; metin = T('SQLite her çalıştırmada geçici bir dizin kuruyor: birleştirme sütununa kalıcı bir dizin bunu ortadan kaldırır.', 'SQLite builds a temporary index on every run: a permanent index on the join column removes that.'); }
    else if (say.search || say.kapsayan || say.anahtar) metin = T('Bu sorgu dizinle çalışıyor: tablolardan yalnız gereken satırlar okundu.', 'This query uses an index: only the needed rows were read.') + (say.gecici ? T(' Sıralama adımı hâlâ ayrı.', ' The sort step is still separate.') : '');
    else if (say.scan) metin = T('Tablolar küçük; burada tam tarama sorun değil.', 'The tables are small; a full scan is fine here.');
    else { tur = 'notr'; metin = T('Tablo okunmayan bir sorgu.', 'A query that reads no table.'); }
    return { tur, metin };
  }
  function dugumHtml(n) {
    const e = ETIKET[n.c.tur];
    return '<li><div class="pn pn-' + n.c.tur + '"><code>' + esc(n.detay) + '</code>' + (e ? '<span class="pc pc-' + n.c.tur + '">' + esc(T(e[0], e[1])) + '</span>' : '') + '</div>' +
      (n.c.a ? '<p class="pa">' + esc(n.c.a) + '</p>' : '') + (n.alt.length ? '<ul>' + n.alt.map(dugumHtml).join('') + '</ul>' : '') + '</li>';
  }
  const DERS_PLAN = () => '<button type="button" class="ders-ac uzun" data-ders="sorgu-plani" aria-expanded="false" aria-controls="dersCekmece" aria-label="' +
    esc(T('ders sorgu planı: Sorgu planı: EXPLAIN ne söyler?', 'lesson query plan: Query plans: what EXPLAIN tells you')) + '">' + G.icon('book') + '<span>' + esc(T('ders', 'lesson')) + '</span> <b>' + esc(T('sorgu planı', 'query plan')) + '</b></button>';
  // sonuc: veri.js'in sonuç listesi ({ sql, line, plan, cols, rows }); EXPLAIN QUERY PLAN'i elle yazılmış ifadelerin satırları da plan sayılır
  function planHtml(sonuclar) {
    const kume = [];
    sonuclar.forEach((r, k) => {
      let plan = r.plan;
      if (!plan && r.cols && r.cols.join(',') === 'id,parent,notused,detail') plan = r.rows.map((x) => [x[0], x[1], String(x[3])]);
      if (plan && plan.length) kume.push({ r, k, plan });
    });
    if (!kume.length) return '<div class="db-empty"><p>' + esc(T('Bu çalıştırmada planı olan bir ifade yok (CREATE, BEGIN gibi komutların planı olmaz). Bir SELECT, UPDATE ya da DELETE çalıştır; plan burada ağaç olarak görünür.', 'Nothing in this run has a plan (commands like CREATE or BEGIN don’t). Run a SELECT, UPDATE or DELETE and its plan shows up here as a tree.')) + '</p></div>';
    return '<div class="db-plan">' + kume.map((x, i) => {
      const a = planAgaci(x.plan, x.r.sql), o = ozet(a);
      const ilk = String(x.r.sql || '').split('\n').map((s) => s.trim()).filter(Boolean).join(' ');
      return '<section class="pl-set">' +
        '<div class="pl-h"><div><p class="pl-t mono">' + esc(T('Sorgu ' + (x.k + 1), 'Query ' + (x.k + 1))) + (x.r.line ? ' · ' + esc(T('satır ' + x.r.line, 'line ' + x.r.line)) : '') + (x.r.ms != null ? ' · ' + fmtMs(x.r.ms) : '') + '</p>' +
        '<p class="pl-sql mono" title="' + esc(ilk.slice(0, 600)) + '">' + esc(ilk.length > 150 ? ilk.slice(0, 150) + '…' : ilk) + '</p></div>' + (i === 0 ? DERS_PLAN() : '') + '</div>' +
        '<p class="pl-ozet ' + o.tur + '">' + G.icon(o.tur === 'uyari' ? 'zap' : o.tur === 'iyi' ? 'check' : 'pulse') + '<span>' + esc(o.metin) + '</span></p>' +
        '<ul class="pl-agac">' + a.kok.map(dugumHtml).join('') + '</ul></section>';
    }).join('') + '<p class="pl-not mono">' + esc(T('EXPLAIN QUERY PLAN · SQLite planı sorguyu çalıştırmadan önce seçer; süreler bu çalıştırmanın ölçümü.', 'EXPLAIN QUERY PLAN · SQLite picks the plan before running the query; the times are from this run.')) + '</p></div>';
  }
  // Laboratuvar satırının etiketi: access_log'a nasıl erişildiği (küçük tablonun taranması değil)
  const planEtiketi = (plan, sql) => {
    const adlar = adlarOf(sql), cz = (plan || []).map((p) => cozumle(p[2], adlar));
    const al = cz.find((c) => c.tablo && (adlar[c.tablo] || c.tablo) === 'access_log' && ETIKET[c.tur]);
    if (al) return al.tur;
    for (const t of ['oto', 'scan', 'iscan', 'kapsayan', 'search', 'anahtar']) if (cz.some((c) => c.tur === t)) return t;
    return 'diger';
  };

  // =================================================================== DİZİN LABORATUVARI
  const lab = { el: null, olcum: {}, yazma: [], mesgul: false };
  const labPanel = (sc) => lab.el && lab.el.querySelector('#dlabP-' + sc);
  const aktif = () => (lab.el && lab.el.querySelector('.dlab-sc [aria-selected="true"]') || {}).dataset || {};
  function labDurum(panel, html, tur) {
    const d = panel && panel.querySelector('.dlab-durum');
    if (d) { d.innerHTML = html || ''; d.className = 'dlab-durum mono' + (tur ? ' ' + tur : ''); }
  }
  const adaylar = (panel) => [...panel.querySelectorAll('[data-ix]')].map((b) => b.dataset.ix);
  function labSenk() {   // dizin düğmeleri veritabanındaki gerçek durumu göstersin (konsoldan eklenen/kaldırılan da)
    if (!lab.el) return;
    const t = sema && sema.tables.find((x) => x.name === 'access_log');
    const var_ = new Set(t ? t.indexes.filter((i) => !i.auto).map((i) => i.name) : []);
    lab.el.querySelectorAll('[data-ix]').forEach((b) => { b.setAttribute('aria-pressed', String(var_.has(b.dataset.ix))); });
    // Bu senaryonun adayı olmayan dizinler (başka senaryodan ya da konsoldan kalan) planı değiştirebilir
    lab.el.querySelectorAll('.dlab-p').forEach((panel) => {
      const uy = panel.querySelector('.dlab-uyari'); if (!uy) return;
      const aday = adaylar(panel), diger = [...var_].filter((n) => !aday.includes(n));
      uy.hidden = !diger.length;
      uy.textContent = diger.length ? T('Başka dizinler de var: ' + diger.join(', ') + '. Bu sorgunun planını değiştirebilirler; temiz bir karşılaştırma için aşağıdaki Dizinleri kaldır’a bas.', 'Other indexes exist too: ' + diger.join(', ') + '. They can change this query’s plan; for a clean comparison, press Drop all indexes below.') : '';
    });
    const n = t ? t.indexes.filter((i) => !i.auto).length : 0;
    const say = lab.el.querySelector('.dlab-ixsay');
    if (say) say.textContent = n ? T('access_log’da ' + n + ' dizin', n + (n === 1 ? ' index' : ' indexes') + ' on access_log') : T('access_log’da dizin yok', 'no index on access_log');
  }
  function dizinAdi(d, aday) {
    if (!d.length) return T('dizin yok', 'no index');
    const bu = d.filter((x) => aday.includes(x)), n = d.length - bu.length;
    return (bu.length ? bu.join(' + ') : T('aday dizin yok', 'no candidate index')) + (n ? T(' · +' + n + ' başka dizin', ' · +' + n + (n === 1 ? ' other index' : ' other indexes')) : '');
  }
  function oranMetni(r) {   // r = ilk ölçüm / bu ölçüm
    const k = (v) => fmtN(v, v < 10 ? 1 : 0);
    if (r >= 1.15) return ['iyi', T('ilk ölçüme göre ' + k(r) + '× hızlı', k(r) + '× faster than the first run')];
    if (r <= 0.87) return ['kotu', T('ilk ölçüme göre ' + k(1 / r) + '× yavaş', k(1 / r) + '× slower than the first run')];
    return ['', T('ilk ölçümle aşağı yukarı aynı', 'about the same as the first run')];
  }
  function olcumHtml(liste, aday) {
    if (!liste.length) return '';
    const maks = Math.max(...liste.map((x) => x.ms)), taban = liste[0];
    return liste.map((x, i) => {
      const tur = planEtiketi(x.plan, x.sql), e = ETIKET[tur];
      const o = i === 0 ? ['', T('ilk ölçüm', 'first run')] : oranMetni(taban.ms / x.ms);
      const w = Math.max(0.6, x.ms / maks * 100);
      return '<li class="dm"><div class="dm-ust"><b class="mono">' + esc(dizinAdi(x.dizinler, aday)) + '</b>' + (e ? '<span class="pc pc-' + tur + '">' + esc(T(e[0], e[1])) + '</span>' : '') +
        '<span class="dm-x' + (o[0] ? ' ' + o[0] : '') + '">' + esc(o[1]) + '</span><span class="dm-v mono">' + fmtMs(x.ms) + '</span></div>' +
        '<div class="dm-cubuk" aria-hidden="true"><i style="width:' + w.toFixed(2) + '%"></i></div>' +
        '<p class="dm-p mono">' + esc(x.plan.map((p) => p[2]).join(' → ')) + '</p></li>';
    }).join('');
  }
  function labCiz(sc) {
    const p = labPanel(sc); if (!p) return;
    const ol = p.querySelector('.dlab-sonuc'), liste = lab.olcum[sc] || [];
    ol.innerHTML = olcumHtml(liste, adaylar(p));
    ol.hidden = !liste.length;
    const tm = p.querySelector('[data-lab="sil"]'); if (tm) tm.hidden = !liste.length;
  }
  function yazmaCiz() {
    const ol = lab.el && lab.el.querySelector('.dlab-yaz-s'); if (!ol) return;
    const maks = Math.max(...lab.yazma.map((x) => x.ms), 0.001);
    ol.innerHTML = lab.yazma.map((x) => '<li class="dm"><div class="dm-ust"><b class="mono">' + esc(x.dizin ? T(x.dizin + ' dizin', x.dizin + (x.dizin === 1 ? ' index' : ' indexes')) : T('dizin yok', 'no index')) + '</b><span class="dm-v mono">' + fmtMs(x.ms) + '</span></div>' +
      '<div class="dm-cubuk" aria-hidden="true"><i style="width:' + Math.max(0.6, x.ms / maks * 100).toFixed(2) + '%"></i></div></li>').join('');
    ol.hidden = !lab.yazma.length;
  }
  async function labIs(btn) {
    const ne = btn.dataset.lab || (btn.dataset.ix ? 'dizin' : '');
    const sc = btn.closest('.dlab-p') ? btn.closest('.dlab-p').dataset.sc : aktif().sc, p = labPanel(sc);
    if (ne === 'sil') { lab.olcum[sc] = []; labCiz(sc); return; }
    if (lab.mesgul) return;
    lab.mesgul = true;
    lab.el.classList.add('mesgul');
    const yukleniyor = !durum.hazir;
    try {
      if (yukleniyor) labDurum(p, esc(T('SQLite hazırlanıyor…', 'Getting SQLite ready…')), 'bekle');
      await hazirla();
      if (ne === 'olc') {
        const code = p.querySelector('.dlab-sql code'), sql = code.textContent.trim().replace(/;\s*$/, '');
        labDurum(p, esc(T('Ölçülüyor: ısınma + 5 parti…', 'Measuring: warm-up + 5 batches…')), 'bekle');
        const r = await iste('olc', { sql }, 30000);
        r.sql = sql;
        (lab.olcum[sc] = lab.olcum[sc] || []).push(r);
        if (lab.olcum[sc].length > 5) lab.olcum[sc].splice(1, 1);   // ilk ölçüm (taban) kalsın
        labCiz(sc);
        labDurum(p, esc(T(fmtN(r.satir, 0) + ' satır döndü · 5 partinin ortancası', fmtN(r.satir, 0) + (r.satir === 1 ? ' row' : ' rows') + ' returned · median of 5 batches')));
      } else if (ne === 'dizin') {
        const ac = btn.getAttribute('aria-pressed') !== 'true', ad = btn.dataset.ix;
        labDurum(p, esc(ac ? T(ad + ' oluşturuluyor…', 'Creating ' + ad + '…') : T(ad + ' kaldırılıyor…', 'Dropping ' + ad + '…')), 'bekle');
        const r = await iste('dizin', { ac, ad, ddl: btn.dataset.ddl }, 30000);
        sema = r.sema; ust.olay('sema', sema); labSenk();
        labDurum(p, esc(ac ? T(ad + ' oluşturuldu · ' + fmtMs(r.ms) + ' · ' + fmtKB(r.kb), ad + ' created · ' + fmtMs(r.ms) + ' · ' + fmtKB(r.kb)) : T(ad + ' kaldırıldı', ad + ' dropped')) + ' · ' + esc(T('şimdi yeniden ölç', 'now measure again')), 'iyi');
      } else if (ne === 'yazma') {
        const r = await iste('yazma', {}, 30000);
        lab.yazma.push(r); if (lab.yazma.length > 6) lab.yazma.shift();
        yazmaCiz();
      } else if (ne === 'temizle') {
        const r = await iste('hepsiniKaldir', {}, 30000);
        sema = r.sema; ust.olay('sema', sema); labSenk();
        labDurum(p, esc(T('access_log’daki bütün dizinler kaldırıldı', 'All indexes on access_log were dropped')), 'iyi');
      }
    } catch (e) {
      labDurum(p, esc(e.zaman ? T('Süre doldu; veritabanı yeniden kurulacak.', 'Timed out; the database will be rebuilt.') : e.motor ? T('SQLite yüklenemedi: ', 'SQLite failed to load: ') + (e.message || '') : String(e.message || e)), 'kotu');
    } finally {
      lab.mesgul = false;
      lab.el.classList.remove('mesgul');
    }
  }
  function labBagla(el) { lab.el = el; labSenk(); }

  window.GarageSQLite = {
    bagla: (o) => { Object.assign(ust, o); },
    hazirla, calistir, sifirla, dil,
    durdur: () => kapat(hata('stopped', { durdu: true })),
    durum, sema: () => sema, ipucu, planHtml,
    lab: { bagla: labBagla, is: labIs, senk: labSenk }
  };
})();
