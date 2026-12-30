// Söz: panelde ziyaretçiyle ilgili hiçbir şey yok. Eski sürümün kayıtları yükseltmede silinir, yenisi kabul edilmez.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { kur, vt, parmak, iste, tanit, gir } from './yardim.mjs';

const oku = (y) => readFileSync(new URL('../' + y, import.meta.url), 'utf8'), tablolar = (db) => db.hepsi("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map((x) => x.name);
test('eski sürümün ziyaret kayıtları silinir; cihazlar, oturum ve bildirim ayarı kalır', async () => {
  const db = vt(), p = await parmak(), ilk = kur({}, { db }), t = await tanit(ilk.o, p);
  db.betik("CREATE TABLE ziyaret(id INTEGER PRIMARY KEY, sehir TEXT, ag TEXT); CREATE TABLE adim(id INTEGER PRIMARY KEY, z INTEGER, p TEXT); CREATE TABLE olay(id INTEGER PRIMARY KEY, a INTEGER, deger TEXT); CREATE TABLE gunluk(g TEXT PRIMARY KEY, v TEXT) WITHOUT ROWID; CREATE TABLE hata(m TEXT PRIMARY KEY, son INTEGER) WITHOUT ROWID; INSERT INTO ziyaret(sehir,ag) VALUES('Ankara','Türk Telekom'); INSERT INTO gunluk VALUES('2026-12-30','{\"z\":4}'); INSERT INTO giris(t,ok,ne,cihaz,yer) VALUES(1,0,'yanlış kod','Telefon, Safari, iOS','Ankara')");
  db.calistir("INSERT INTO ayar(k,v) VALUES('tuz','{\"gun\":\"x\",\"v\":\"gizli\"}') ON CONFLICT(k) DO NOTHING"); db.calistir("UPDATE ayar SET v='2' WHERE k='surum'"); db.calistir("UPDATE ayar SET v=? WHERE k='tercih'", JSON.stringify({ uyari: { cv: 1, site: 0 }, kanal: { push: 1 }, bot: 1 }));
  const { o } = kur({}, { db }); assert.deepEqual(tablolar(db), ['abone', 'ayar', 'cihaz', 'giris', 'kullanilan', 'oturum', 'yoklama']); assert.deepEqual(db.hepsi("SELECT k FROM ayar WHERE k IN ('tuz','yazim','ozet')"), []); assert.deepEqual(db.hepsi('SELECT cihaz,yer FROM giris WHERE ok=0'), [{ cihaz: '', yer: '' }]); assert.ok(!JSON.stringify(tablolar(db).map((x) => db.hepsi('SELECT * FROM ' + x))).includes('Ankara'));
  assert.equal((await iste(o, 'saglik', undefined, { cerez: t.c })).d, 200, 'açık oturum'); assert.equal((await gir(o, p)).d, 200, 'tanıtılmış cihaz'); assert.deepEqual(o.tercih(), { uyari: { site: 0, yayin: 1, giris: 1, rapor: 0 }, kanal: { push: 1, telegram: 0, eposta: 0 } });
});
test('ziyaret soran ya da silen eski adresler yok', async () => { const { o } = kur(), t = await tanit(o, await parmak()), c = { cerez: t.c }; for (const y of ['veri', 'canli']) assert.equal((await iste(o, y, undefined, c)).d, 404); for (const y of ['ziyaret/sil', 'sil', 'hata']) assert.equal((await iste(o, y, {}, c)).d, 404); });
test('sunucuda ziyaret kabul eden bir kapı kalmadı', () => { const k = oku('src/index.js') + readdirSync(new URL('../src/', import.meta.url)).map((f) => oku('src/' + f)).join(''); assert.ok(!/['"]\/t['"]|topla\(|latitude|asOrganization|regionCode/.test(k)); assert.ok(!oku('wrangler.jsonc').includes('KAYIT_SINIRI')); });
test('site panele istek göndermiyor', () => { for (const f of ['config.js', 'assets/js/site.js', 'scripts/build.mjs']) assert.ok(!/workers\.dev|iz\.js|sendBeacon|goatcounter/i.test(oku('../' + f)), f); });
