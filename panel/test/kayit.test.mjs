// Siteden gelen kayıtlar: ziyaretler doğru birleşiyor mu, IP bir yere yazılıyor mu, bozuk veri ne oluyor?
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kur, gonder, satirlar, kk, TR, UA, TEL } from './yardim.mjs';

test('aynı kişinin sayfaları tek ziyarette toplanır', async () => {
  const { o } = kur(), k = kk();
  assert.equal(await gonder(o, { k, y: '/', r: 'www.linkedin.com' }), 'tamam'); await gonder(o, { k, y: '/', s: 14, o: 60, l: 1800 }); await gonder(o, { y: '/cv.html' }); await gonder(o, { y: '/csharp.html' });
  const v = satirlar(o); assert.equal(v.length, 1); assert.deepEqual(v[0].adim.map((a) => a.p), ['/', '/cv.html', '/csharp.html']); assert.equal(v[0].adim[0].d, 14); assert.equal(v[0].adim[0].o, 60); assert.equal(v[0].adim[0].lcp, 1800);
  assert.equal(v[0].ref, 'linkedin.com'); assert.equal(v[0].il, '41'); assert.equal(v[0].sehir, 'Izmit'); assert.equal(v[0].b, 40.8); assert.equal(v[0].cihaz, 'Bilgisayar'); assert.equal(v[0].tar, 'Chrome');
});
test('başka IP ya da başka tarayıcı ayrı ziyarettir', async () => {
  const { o } = kur(); await gonder(o, {}); await gonder(o, {}, { ip: '203.0.113.8' }); await gonder(o, {}, { ua: TEL }); const v = satirlar(o); assert.equal(v.length, 3); assert.equal(v[2].cihaz, 'Telefon');
});
test('IPv6: aynı evin değişen adresi aynı ziyarettir', async () => { const { o } = kur(); await gonder(o, {}, { ip: '2001:db8:1:2:aaaa::1' }); await gonder(o, {}, { ip: '2001:0db8:0001:0002:bbbb:cccc:dddd:9' }); await gonder(o, {}, { ip: '2001:db8:1:3::1' }); assert.equal(satirlar(o).length, 2); });
test('30 dakika sessizlikten sonra yeni ziyaret başlar', async () => { const { o, db } = kur(); await gonder(o, {}); db.calistir('UPDATE ziyaret SET son=son-31*60000'); await gonder(o, {}); assert.equal(satirlar(o).length, 2); });
test('IP ve tarayıcı satırı hiçbir tabloda durmaz; ertesi gün iz de silinir', async () => {
  const { o, db } = kur(); await gonder(o, { x: [[3, 'git', 'GitHub']] }); const dok = () => db.hepsi("SELECT name FROM sqlite_master WHERE type='table'").map((t) => JSON.stringify(db.hepsi('SELECT * FROM ' + t.name))).join('');
  const d = dok(); assert.ok(d.includes('Izmit')); assert.ok(!d.includes('203.0.113')); assert.ok(!d.includes('AppleWebKit')); assert.equal(db.hepsi('SELECT count(iz) AS n FROM ziyaret')[0].n, 1);
  const t1 = o.tuz(Date.now()), t2 = o.tuz(Date.now() + 864e5); assert.notEqual(t1, t2); assert.equal(db.hepsi('SELECT count(iz) AS n FROM ziyaret')[0].n, 0);
});
test('olaylar sayfasına bağlanır, tanınmayan tür alınmaz', async () => {
  const { o } = kur(), k = kk(); await gonder(o, { k, y: '/ogren.html', x: [[12, 'ders', 'middleware'], [1, 'uydurma', 'x'], 'bozuk', [20, 'lab', 'csharp:boru\n\u0000']] }); assert.deepEqual(satirlar(o)[0].adim[0].e, [[12, 'ders', 'middleware'], [20, 'lab', 'csharp:boru']]);
});
test('bozuk ve kötü niyetli veri yazılmaz', async () => {
  const { o } = kur(); for (const g of [{ k: 'x' }, { y: '/../etc/passwd' }, { y: 'https://kotu.example/' }, { y: '/admin/' }, { y: '/cv.html?x=<script>' }, { k: "a'); DROP TABLE ziyaret;--" }]) assert.equal(await gonder(o, g), 'biçim'); assert.equal(await o.topla({ g: null, ua: UA, ip: '1.1.1.1', cf: TR }), 'biçim');
  await gonder(o, { s: 1e12, o: 5000, l: -4, r: '<img src=x>', e: 'kocaman', d: '<b>' }); const [z] = satirlar(o); assert.equal(satirlar(o).length, 1); assert.equal(z.adim[0].d, 86400); assert.equal(z.adim[0].o, 100); assert.equal(z.adim[0].lcp, null); assert.equal(z.ref, '');
});
test('süre ve görülen kısım geri gitmez', async () => { const { o } = kur(), k = kk(); await gonder(o, { k, s: 40, o: 80, i: 120 }); await gonder(o, { k, s: 10, o: 20, i: 30 }); const a = satirlar(o)[0].adim[0]; assert.deepEqual([a.d, a.o, a.inp], [40, 80, 120]); });
test('robotlar işaretlenir', async () => {
  const { o } = kur(); await gonder(o, {}, { ua: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', ip: '192.0.2.1' }); await gonder(o, { n: 1 }, { ip: '192.0.2.2' }); await gonder(o, {}, { ip: '192.0.2.4' });
  assert.deepEqual(satirlar(o).map((z) => z.bot), [1, 1, 0]);
});
test('yurt dışında il kodu yazılmaz', async () => { const { o } = kur(); await gonder(o, {}, { cf: { country: 'DE', regionCode: '34', city: 'Munich', latitude: 48.14, longitude: 11.58, asOrganization: 'Deutsche Telekom AG' } }); const [z] = satirlar(o); assert.equal(z.il, ''); assert.equal(z.uk, 'DE'); });
test('günlük yazım sınırı dolunca kayıt durur', async () => { const { o } = kur(); await gonder(o, {}); o.yazim.n = 60000; assert.equal(await gonder(o, {}), 'sınır'); assert.equal(satirlar(o).length, 1); });
test('açık panele yalnız değişen ziyaret gider', async () => { const { o, yayin } = kur(), k = kk(); await gonder(o, { k }); await gonder(o, { k, s: 9 }); assert.equal(yayin.length, 2); assert.equal(yayin[1].z.length, 1); assert.equal(yayin[1].z[0][20][0][2], 9); });
test('büyük liste parça parça ve eksiksiz gelir', async () => {
  const { o, db } = kur(); for (let i = 0; i < 25; i++) db.calistir("INSERT INTO ziyaret(t,son,uk,sehir) VALUES(?,?,'TR','İzmit \"1\"')", 1000 + i, 1000 + i); let s = 0, l = [], n = 0; do { const r = JSON.parse(o.veri({ sonra: s, adet: 10 })); l.push(...r.z); s = r.sonra; n++; } while (s); assert.equal(l.length, 25); assert.equal(n, 3); assert.equal(new Set(l.map((x) => x[0])).size, 25); assert.equal(l[0][6], 'İzmit "1"');
});
test('kayıtlar aralıkla ve sayfa sayfa verilir', async () => {
  const { o } = kur(), G = Date.now, b = G(); try { for (let i = 0; i < 6; i++) { Date.now = () => b + i * 36e5; await gonder(o, {}, { ip: '10.0.0.' + i }); } } finally { Date.now = G; }
  const al = (x) => { const d = JSON.parse(o.veri(x)); return [d.z.map((r) => Math.round((r[1] - b) / 36e5)), d.sonra]; };
  assert.deepEqual(al({}), [[0, 1, 2, 3, 4, 5], 0]); assert.deepEqual(al({ den: b + 2 * 36e5 }), [[2, 3, 4, 5], 0]); assert.deepEqual(al({ den: b + 1, kadar: b + 4 * 36e5 }), [[1, 2, 3], 0]); assert.deepEqual(al({ den: b + 9 * 36e5 }), [[], 0]);
  const [bir, sonra] = al({ den: b + 1, adet: 2 }); assert.deepEqual(bir, [1, 2]); assert.deepEqual(al({ den: b + 1, adet: 2, sonra })[0], [3, 4]);
});
test('uzantısız adres aynı sayfadır', async () => { const { o } = kur(); for (const y of ['/cv', '/yazi/bekci', '/index', '/index.html', '/yazi/', '/a/b/c', '/admin/x.php']) await gonder(o, { y }); assert.deepEqual(satirlar(o)[0].adim.map((a) => a.p), ['/cv.html', '/yazi/bekci.html', '/', '/']); });
test('çıkış haberinden sonra ulaşan eski mesaj kişiyi geri getirmez, yeni süre getirir', async () => { const { o, db } = kur(), k = kk(), c = () => db.hepsi('SELECT cikis FROM ziyaret')[0].cikis > 0; await gonder(o, { k }); await gonder(o, { k, s: 5, c: 1 }); assert.equal(c(), true); await gonder(o, { k, s: 5 }); assert.equal(c(), true); await gonder(o, { k, s: 20 }); assert.equal(c(), false); await gonder(o, { k, s: 21, c: 1 }); await gonder(o, { y: '/cv.html' }); assert.equal(c(), false); });
test('şirket ve okul adı yazılmaz, yalnız türü; bilinen sağlayıcı adıyla kalır', async () => {
  const { o, db } = kur(), l = ['Seyir Ornek Yazilim Elektronik A.S.', 'National Academic Network and Information Center', 'Turk Telekom', 'Deutsche Telekom AG', 'M247 Europe SRL', 'Private Customer', '']; for (const [i, x] of l.entries()) await gonder(o, {}, { ip: '10.1.0.' + i, cf: { ...TR, asOrganization: x } });
  assert.deepEqual(satirlar(o).map((z) => z.ag), ['Kurumsal ağ', 'Okul ağı', 'Türk Telekom', 'Diğer sağlayıcı', 'Sunucu ya da VPN', 'Diğer sağlayıcı', '']); assert.equal(db.hepsi('SELECT count(asn) AS n FROM ziyaret')[0].n, 0);
});
test('eski kayıtlardaki şirket adı, bağlantı kodu ve cihaz izi yükseltmede silinir', async () => {
  const { o, db } = kur(); await gonder(o, {}); db.calistir("UPDATE ziyaret SET ag='ORNEK YAZILIM ANONIM SIRKETI', asn=5, bag='abc12', ben=1"); db.betik('CREATE TABLE bag(kod TEXT); CREATE TABLE ben(h TEXT)'); o.koy('surum', 1); o.koy('benTuz', 'x'); o.yukselt();
  assert.deepEqual(db.hepsi('SELECT ag,asn,bag,ben FROM ziyaret')[0], { ag: 'Kurumsal ağ', asn: null, bag: '', ben: 0 }); assert.equal(db.hepsi("SELECT count(*) AS n FROM sqlite_master WHERE name IN ('bag','ben')")[0].n + db.hepsi("SELECT count(*) AS n FROM ayar WHERE k='benTuz'")[0].n, 0);
});
