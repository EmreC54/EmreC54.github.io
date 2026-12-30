// Arka Ofis — sunucunun mantığı. Cloudflare'e bağlı değildir: veritabanı (eşzamanlı SQL), ortam ve yayın işlevi dışarıdan verilir.
// Yayında src/index.js bunu bir Durable Object içinde çalıştırır, testler aynı kodu Node'un kendi SQLite'ıyla dener.
//
// Kural: IP adresi hiçbir tabloya yazılmaz. Aynı ziyaretin sayfalarını birleştirmek için IP + tarayıcı satırı, her gün değişen
// rastgele bir tuzla karıştırılıp özetlenir (iz); tuz değişince eski izler de silinir, geriye doğru hesaplanamaz.
import { tani, ipKok } from './tani.js';
import { b64, rastgele, ozet, esit, kayitDogrula, girisDogrula, meydanUret, meydanGecerli } from './gecis.js';
import { vapidUret, it, ucUygun } from './itme.js';
import { ILLER } from './iller.js';
import { kaynakAdi, gelis, agBilgi, sehirAdi, disSehir, ulkeAdi, sureYaz } from '../public/ortak.js';

const DK = 6e4, SA = 36e5, GUN = 864e5;
const ARA = 30 * DK;              // bu kadar sessizlikten sonra gelen istek yeni ziyarettir
const YAZIM_SINIRI = 60000;       // günde en çok bu kadar satır yazılır (ücretsiz sınır 100.000); gerisi panelin kendisine kalsın
const OTURUM = 12 * SA, TAZE = 5 * DK;
export const VARSAYILAN = { uyari: { cv: 1, bag: 1, hata: 1, site: 1, artis: 0, ozet: 0 }, kanal: { push: 0, telegram: 0, eposta: 0 }, sakla: 0, kendi: 1, bot: 1 };

const SEMA = `
CREATE TABLE IF NOT EXISTS ayar(k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS ziyaret(id INTEGER PRIMARY KEY, t INTEGER NOT NULL, son INTEGER NOT NULL, cikis INTEGER NOT NULL DEFAULT 0, iz TEXT, uk TEXT, il TEXT, sehir TEXT, b REAL, l REAL, asn INTEGER, ag TEXT, ref TEXT, bag TEXT, cihaz TEXT, sis TEXT, tar TEXT, ekran TEXT, dil TEXT, tema TEXT, bot INTEGER NOT NULL DEFAULT 0, ben INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS ziyaret_t ON ziyaret(t);
CREATE INDEX IF NOT EXISTS ziyaret_iz ON ziyaret(iz) WHERE iz IS NOT NULL;
CREATE TABLE IF NOT EXISTS adim(id INTEGER PRIMARY KEY, z INTEGER NOT NULL, k TEXT NOT NULL, p TEXT NOT NULL, s INTEGER NOT NULL, d INTEGER NOT NULL DEFAULT 0, o INTEGER NOT NULL DEFAULT 0, lcp INTEGER, inp INTEGER);
CREATE INDEX IF NOT EXISTS adim_z ON adim(z);
CREATE UNIQUE INDEX IF NOT EXISTS adim_k ON adim(k);
CREATE TABLE IF NOT EXISTS olay(id INTEGER PRIMARY KEY, a INTEGER NOT NULL, s INTEGER NOT NULL, tur TEXT NOT NULL, deger TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS olay_a ON olay(a);
CREATE TABLE IF NOT EXISTS bag(kod TEXT PRIMARY KEY, ad TEXT NOT NULL, p TEXT NOT NULL, t INTEGER NOT NULL, ilk INTEGER) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS hata(m TEXT PRIMARY KEY, son INTEGER NOT NULL, cozuldu INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS cihaz(id TEXT PRIMARY KEY, ad TEXT NOT NULL, anahtar TEXT NOT NULL, sayac INTEGER NOT NULL DEFAULT 0, t INTEGER NOT NULL, son INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS oturum(h TEXT PRIMARY KEY, cihaz TEXT NOT NULL, biter INTEGER NOT NULL, taze INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS kullanilan(m TEXT PRIMARY KEY, t INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS giris(id INTEGER PRIMARY KEY, t INTEGER NOT NULL, ok INTEGER NOT NULL, ne TEXT NOT NULL, cihaz TEXT NOT NULL, yer TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS abone(uc TEXT PRIMARY KEY, p256 TEXT NOT NULL, auth TEXT NOT NULL, ad TEXT NOT NULL, t INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS ben(h TEXT PRIMARY KEY, t INTEGER NOT NULL) WITHOUT ROWID;
`;

const SATIR = `SELECT z.id AS id, json_array(z.id,z.t,z.son,z.cikis,z.uk,z.il,z.sehir,z.b,z.l,z.ag,z.ref,z.bag,z.cihaz,z.sis,z.tar,z.ekran,z.dil,z.tema,z.bot,z.ben,
 json((SELECT json_group_array(json(x.j)) FROM (SELECT json_array(a.p,a.s,a.d,a.o,a.lcp,a.inp,json((SELECT json_group_array(json(y.j)) FROM (SELECT json_array(o.s,o.tur,o.deger) AS j FROM olay o WHERE o.a=a.id ORDER BY o.id) y))) AS j FROM adim a WHERE a.z=z.id ORDER BY a.id) x))) AS j FROM ziyaret z `;

const TUR = new Set(['ders', 'lab', 'git', 'cv', 'son', 'kom', 'dil', 'hata', 'yok']);
const temiz = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').trim().slice(0, n);
const say = (v, en) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(n, en) : 0; };
const uy = (v, re) => (typeof v === 'string' && re.test(v) ? v : '');
const onalti = (u) => [...u].map((x) => x.toString(16).padStart(2, '0')).join('');
export const yolu = (y) => { let p = typeof y === 'string' ? y.replace(/\/index(\.html)?$/, '/') : ''; if (/^\/(yazi\/)?[a-z0-9-]+$/.test(p)) p += '.html'; return /^\/(?:[a-z0-9-]{1,60}\.html|yazi\/[a-z0-9-]{1,80}\.html)?$/.test(p) ? p : ''; };

export class Ofis {
  constructor({ db, env, yayinla, dinleyen, kapat, arka, getir }) {
    this.db = db; this.env = env || {}; this.yayinla = yayinla || (() => {}); this.dinleyen = dinleyen || (() => 0); this.kapat = kapat || (() => {}); this.arka = arka || (() => {}); this.getir = getir || ((...a) => fetch(...a));
    db.betik(SEMA); this.onbellek = new Map(); this.yazim = null;
  }
  site() { return String(this.env.SITE || '').replace(/\/+$/, ''); }

  // ---------------------------------------------------------------- ayarlar
  al(k, yoksa) { if (this.onbellek.has(k)) return this.onbellek.get(k); const r = this.db.hepsi('SELECT v FROM ayar WHERE k=?', k)[0], v = r ? JSON.parse(r.v) : yoksa; this.onbellek.set(k, v); return v; }
  koy(k, v) { this.db.calistir('INSERT INTO ayar(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, JSON.stringify(v)); this.onbellek.set(k, v); }
  gizli(k) { let v = this.al(k); if (!v) { v = b64(rastgele(32)); this.koy(k, v); } return v; }
  tercih() { const t = this.al('tercih', {}); return { ...VARSAYILAN, ...t, uyari: { ...VARSAYILAN.uyari, ...t.uyari }, kanal: { ...VARSAYILAN.kanal, ...t.kanal } }; }
  yerel(n) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: this.env.SAAT_DILIMI || 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(n).map((x) => [x.type, x.value])); return { gun: p.year + '-' + p.month + '-' + p.day, saat: +p.hour, dk: +p.minute }; }
  tuz(n) {   // gün 04.00'te döner: gece yarısı gezen biri ikiye bölünmesin
    const g = this.yerel(n - 4 * SA).gun, t = this.al('tuz'); if (t && t.gun === g) return t.v;
    const v = b64(rastgele(24)); this.koy('tuz', { gun: g, v }); this.db.calistir('UPDATE ziyaret SET iz=NULL WHERE iz IS NOT NULL'); return v;
  }
  doldu(n, ekle) { const g = Math.floor(n / GUN); if (!this.yazim || this.yazim.g !== g) { const y = this.al('yazim'); this.yazim = y && y.g === g ? { ...y } : { g, n: 0 }; this.kayitli = this.yazim.n; } this.yazim.n += ekle || 0; if (this.yazim.n - this.kayitli >= 500) { this.kayitli = this.yazim.n; this.koy('yazim', { ...this.yazim }); } return this.yazim.n >= YAZIM_SINIRI; }

  // ---------------------------------------------------------------- siteden gelen kayıt
  async topla({ g, ua, ip, cf }) {
    const n = Date.now(); if (!g || typeof g !== 'object') return 'biçim';
    const k = uy(g.k, /^[a-z0-9]{10,24}$/), p = yolu(g.y); if (!k || !p) return 'biçim'; if (this.doldu(n)) return 'sınır';
    const kok = ipKok(ip), t = tani(ua, !!g.m, !!g.n), iz = onalti((await ozet(this.tuz(n) + '|' + kok + '|' + ua)).slice(0, 12)), benH = onalti((await ozet(this.gizli('benTuz') + '|' + kok + '|' + ua)).slice(0, 16));
    const olan = []; let z, yeniSayfa = false, yeniZiyaret = false, bag = null, yazilan = 2, gec = false;   // gec: çıkış haberinden sonra ulaşan eski mesaj, kişiyi yeniden içeride göstermesin
    this.db.islem(() => {   // buradan sonra bekleme yok: iki istek birbirinin arasına giremez
      let a = this.db.hepsi('SELECT id,z,d,o,inp FROM adim WHERE k=?', k)[0];
      if (a) { z = this.db.hepsi('SELECT id,t,bag,bot,ben,uk,il,sehir,ag,ref,tar,cikis FROM ziyaret WHERE id=?', a.z)[0]; gec = !g.c && z.cikis > 0 && say(g.s, 86400) <= a.d; }
      else {
        z = this.db.hepsi('SELECT id,t,bag,bot,ben,uk,il,sehir,ag,ref,tar FROM ziyaret WHERE iz=? AND son>? ORDER BY son DESC LIMIT 1', iz, n - ARA)[0];
        const kod = uy(g.b, /^[a-z0-9]{4,12}$/), bg = kod ? this.db.hepsi('SELECT kod,ad,ilk FROM bag WHERE kod=?', kod)[0] : null;
        if (!z) {
          const c = cf || {}, tr = c.country === 'TR', il = tr ? uy(String(c.regionCode || '').padStart(2, '0'), /^\d{2}$/) : '';
          const ref = uy(String(g.r || '').toLowerCase().replace(/^www\./, ''), /^[a-z0-9._-]{1,80}$/);
          const y = { t: n, son: n, iz, uk: uy(c.country, /^[A-Z0-9]{2}$/), il: ILLER[il] ? il : '', sehir: temiz(c.city, 60), b: Math.round((+c.latitude || 0) * 10) / 10, l: Math.round((+c.longitude || 0) * 10) / 10, asn: say(c.asn, 4294967295), ag: temiz(c.asOrganization, 90), ref, bag: bg ? bg.kod : '', cihaz: t.cihaz, sis: t.sis, tar: t.tar, ekran: uy(g.e, /^\d{2,5}×\d{2,5}$/), dil: uy(String(g.d || '').slice(0, 2).toLowerCase(), /^[a-z]{2}$/), tema: g.t === 'açık' ? 'açık' : 'koyu', bot: t.bot, ben: this.db.hepsi('SELECT 1 AS v FROM ben WHERE h=? AND t>?', benH, n - 60 * GUN).length ? 1 : 0 };
          const s = Object.keys(y); z = { ...y, id: this.db.calistir('INSERT INTO ziyaret(' + s + ') VALUES(' + s.map(() => '?') + ')', ...Object.values(y)) }; yeniZiyaret = true; yazilan += 2;
        } else if (bg && !z.bag) { this.db.calistir('UPDATE ziyaret SET bag=? WHERE id=?', bg.kod, z.id); z.bag = bg.kod; }
        if (bg && !z.bot && !z.ben) { bag = bg; if (!bg.ilk) this.db.calistir('UPDATE bag SET ilk=? WHERE kod=?', n, bg.kod); }
        if (this.db.hepsi('SELECT count(*) AS n FROM adim WHERE z=?', z.id)[0].n >= 200) { z = null; return; }
        a = { id: this.db.calistir('INSERT INTO adim(z,k,p,s) VALUES(?,?,?,?)', z.id, k, p, Math.max(0, Math.round((n - z.t) / 1e3))), d: 0, o: 0, inp: 0 }; yeniSayfa = true; yazilan += 3;
      }
      const lcp = say(g.l, 60000);
      this.db.calistir('UPDATE adim SET d=?, o=?, inp=?' + (lcp ? ', lcp=' + lcp : '') + ' WHERE id=?', Math.max(a.d, say(g.s, 86400)), Math.max(a.o, say(g.o, 100)), Math.max(a.inp || 0, say(g.i, 20000)) || null, a.id);
      if (Array.isArray(g.x) && g.x.length) {
        let kac = this.db.hepsi('SELECT count(*) AS n FROM olay WHERE a=?', a.id)[0].n;
        for (const o of g.x.slice(0, 12)) { if (!Array.isArray(o) || !TUR.has(o[1]) || kac++ >= 40) continue; const d = temiz(o[2], 140); this.db.calistir('INSERT INTO olay(a,s,tur,deger) VALUES(?,?,?,?)', a.id, say(o[0], 86400), o[1], d); olan.push([o[1], d]); yazilan += 2; }
      }
      if (!gec) this.db.calistir('UPDATE ziyaret SET son=?, cikis=? WHERE id=?', n, g.c ? n : 0, z.id);
    });
    this.doldu(n, yazilan); if (!z) return 'çok sayfa';
    if (this.dinleyen()) this.yayinla('{"tip":"z","z":[' + this.satirlar('WHERE z.id=?', z.id) + ']}');
    if (!z.bot && !z.ben) this.arka(this.uyarilar(z, { p, yeniSayfa, bag, olan, n }));
    return 'tamam';
  }
  satirlar(kosul, ...b) { return this.db.hepsi(SATIR + kosul, ...b).map((r) => r.j).join(','); }
  // Numaralar zamanla birlikte arttığı için aralık önce numaraya çevrilir: böylece yalnız istenen satırlar okunur, bütün tablo taranmaz
  veri({ den, kadar, sonra, adet }) { const no = (t) => (this.db.hepsi('SELECT id FROM ziyaret WHERE t>=? ORDER BY t LIMIT 1', t)[0] || { id: 9e15 }).id, n = Math.min(1000, adet || 800), l = this.db.hepsi(SATIR + 'WHERE z.id>? AND z.id<? AND z.t>=? AND z.t<? ORDER BY z.id LIMIT ?', Math.max(sonra || 0, den ? no(den) - 1 : 0), kadar ? no(kadar) : 9e15, den || 0, kadar || 1e15, n); return '{"z":[' + l.map((r) => r.j).join(',') + '],"sonra":' + (l.length === n ? l[n - 1].id : 0) + '}'; }

  // ---------------------------------------------------------------- uyarılar
  yer(z) { return (z.uk === 'TR' ? sehirAdi(z.sehir, z.il, ILLER) : disSehir(z.sehir)) || ulkeAdi(z.uk); }
  async uyarilar(z, { p, yeniSayfa, bag, olan, n }) {
    const u = this.tercih().uyari, ag = agBilgi(z.ag), y = this.yer(z), ulke = ulkeAdi(z.uk), kim = y + (z.uk === 'TR' || y === ulke ? '' : ', ' + ulke) + ' · ' + ag.ad;
    if (bag && !bag.ilk && u.bag) await this.bildir('Başvuru bağlantın açıldı', bag.ad + '\n' + kim, '#baglantilar');
    else if (yeniSayfa && p === '/cv.html' && u.cv && this.db.hepsi("SELECT count(*) AS n FROM adim WHERE z=? AND p='/cv.html'", z.id)[0].n === 1) await this.bildir('CV’n açıldı', kim + '\n' + gelis(kaynakAdi(z.ref, z.tar)), '#ziyaretler');
    for (const [tur, m] of olan) {
      if (tur !== 'hata' || !m) continue; const h = this.db.hepsi('SELECT son,cozuldu FROM hata WHERE m=?', m)[0];
      this.db.calistir('INSERT INTO hata(m,son) VALUES(?,?) ON CONFLICT(m) DO UPDATE SET son=excluded.son, cozuldu=0', m, n);
      if (u.hata && (!h || h.cozuldu || n - h.son > GUN)) await this.bildir(h && h.cozuldu ? 'Çözüldü saydığın hata geri geldi' : 'Sitede yeni bir hata', m + '\n' + p + ' · ' + z.tar, '#hiz');
    }
  }
  async bildir(baslik, metin, yol, yalniz) {   // yalniz: tek kanalı dene, sonucunu söyle
    const k = this.tercih().kanal, r = {}, dene = async (ad, f) => { if (yalniz ? yalniz !== ad : !k[ad]) return; try { r[ad] = await f(); } catch (e) { r[ad] = temiz(e && e.message, 120) || 'hata'; } };
    await dene('push', async () => {
      const l = this.db.hepsi('SELECT uc,p256,auth FROM abone'); if (!l.length) return 'Abone tarayıcı yok.'; let iyi = 0; const v = await this.vapid();
      for (const a of l) { const s = await it(a, { baslik, metin, yol }, v, this.site(), this.getir); if (s === 404 || s === 410) this.db.calistir('DELETE FROM abone WHERE uc=?', a.uc); else if (s < 300) iyi++; } return iyi ? '' : 'Tarayıcının bildirim sunucusu kabul etmedi.';
    });
    await dene('telegram', async () => {
      const j = this.env.TELEGRAM_JETON, s = this.al('sohbet'); if (!j) return 'TELEGRAM_JETON eklenmemiş.'; if (!s) return 'Sohbet henüz bağlanmadı.';
      const c = await this.getir('https://api.telegram.org/bot' + j + '/sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: s, text: baslik + '\n' + metin, disable_web_page_preview: true }) }); return c.ok ? '' : 'Telegram ' + c.status + ' döndürdü.';
    });
    await dene('eposta', async () => {
      const j = this.env.RESEND_JETON, e = this.env.EPOSTA; if (!j || !e) return 'RESEND_JETON eklenmemiş.';
      const c = await this.getir('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + j, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: 'Arka Ofis <onboarding@resend.dev>', to: [e], subject: baslik, text: metin }) }); return c.ok ? '' : 'Resend ' + c.status + ' döndürdü.';
    });
    return r;
  }
  async vapid() { let v = this.al('vapid'); if (!v) { v = await vapidUret(); this.koy('vapid', v); } return v; }

  // ---------------------------------------------------------------- 15 dakikada bir (cron)
  async zaman(simdi) {
    const n = simdi || Date.now(), y = this.yerel(n), t = this.tercih(), ilk = y.dk < 15;
    if (t.uyari.site) await this.siteBak(n);
    if (ilk && t.uyari.artis) { const s = this.db.hepsi('SELECT count(*) AS n FROM ziyaret WHERE t>? AND bot=0 AND ben=0', n - SA)[0].n, o = this.db.hepsi('SELECT count(*) AS n FROM ziyaret WHERE t>? AND t<=? AND bot=0 AND ben=0', n - 14 * GUN, n - SA)[0].n / (14 * 24); if (s >= 12 && s > 3 * o && n - (this.al('artis') || 0) > 6 * SA) { this.koy('artis', n); await this.bildir('Ziyaret birden arttı', 'Son bir saatte ' + s + ' ziyaret geldi. Alışılmış ortalama saatte ' + o.toFixed(1).replace('.', ',') + '.', '#canli'); } }
    if (ilk && y.saat === 21 && t.uyari.ozet && this.al('ozet') !== y.gun) { this.koy('ozet', y.gun); const m = this.gunOzeti(n, y); await this.bildir('Bugünün özeti', m, '#genel'); }
    if (ilk && y.saat === 4) this.bakim(n, t);
  }
  gunOzeti(n, y) {
    const b = n - (y.saat * SA + y.dk * DK) - (n % DK), l = this.db.hepsi('SELECT z.id,z.ref,z.tar,(SELECT count(*) FROM adim a WHERE a.z=z.id) AS a,(SELECT sum(d) FROM adim a WHERE a.z=z.id) AS d,(SELECT count(*) FROM adim a WHERE a.z=z.id AND a.p=\'/cv.html\') AS c FROM ziyaret z WHERE z.t>=? AND z.bot=0 AND z.ben=0', b);
    if (!l.length) return 'Bugün ziyaret olmadı.'; const k = {}; for (const z of l) { const a = kaynakAdi(z.ref, z.tar); k[a] = (k[a] || 0) + 1; } const en = Object.entries(k).sort((a, c) => c[1] - a[1])[0];
    return l.length + ' ziyaret, ' + l.reduce((s, z) => s + z.a, 0) + ' sayfa. Ortalama süre ' + sureYaz(l.reduce((s, z) => s + (z.d || 0), 0) / l.length) + '.\nCV’ye bakan: ' + l.filter((z) => z.c).length + '. En çok gelinen yer: ' + en[0] + ' (' + en[1] + ').';
  }
  async siteBak(n) {
    const bak = async () => { try { const r = await this.getir(this.site() + '/?ofis=' + n, { headers: { 'user-agent': 'arka-ofis/1.0' }, signal: AbortSignal.timeout(15000) }); return r.status === 200 && /<title/i.test(await r.text()) ? '' : 'HTTP ' + r.status; } catch (e) { return 'cevap yok'; } };
    const s = this.al('siteDurum', { ok: 1, kac: 0 }), h = await bak(), kac = h ? (s.kac || 0) + 1 : 0;
    if (h && kac === 2) await this.bildir('Site açılmıyor', this.site() + ' iki denemedir açılmıyor (' + h + ').', '#yayin'); if (!h && s.kac >= 2) await this.bildir('Site yeniden açıldı', 'Yaklaşık ' + (s.kac * 15) + ' dakika kapalı kaldı.', '#yayin');
    if (kac !== s.kac) this.koy('siteDurum', { ok: h ? 0 : 1, kac, t: n });
  }
  bakim(n, t) {
    this.tuz(n); this.db.calistir('DELETE FROM oturum WHERE biter<?', n); this.db.calistir('DELETE FROM kullanilan WHERE t<?', n - GUN); this.db.calistir('DELETE FROM giris WHERE id<=(SELECT max(id)-300 FROM giris)'); this.db.calistir('DELETE FROM ben WHERE t<?', n - 60 * GUN);
    if (t.sakla > 0) this.sil('t<?', n - t.sakla * GUN);
  }
  sil(kosul, ...b) { this.db.islem(() => { const s = 'SELECT id FROM ziyaret WHERE ' + kosul; this.db.calistir('DELETE FROM olay WHERE a IN (SELECT id FROM adim WHERE z IN (' + s + '))', ...b); this.db.calistir('DELETE FROM adim WHERE z IN (' + s + ')', ...b); this.db.calistir('DELETE FROM ziyaret WHERE ' + kosul, ...b); }); }

  // ---------------------------------------------------------------- giriş
  async oturum(cerez) { const m = /(?:^|;\s*)__Host-ofis=([\w-]{43})(?:;|$)/.exec(cerez || ''); if (!m) return null; const h = onalti(await ozet(m[1])), o = this.db.hepsi('SELECT h,cihaz,biter,taze FROM oturum WHERE h=?', h)[0]; return o && o.biter > Date.now() ? o : null; }
  async oturumAc(cihaz) { const j = b64(rastgele(32)), n = Date.now(); this.db.calistir('INSERT INTO oturum(h,cihaz,biter,taze) VALUES(?,?,?,?)', onalti(await ozet(j)), cihaz, n + OTURUM, n + TAZE); return '__Host-ofis=' + j + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=' + OTURUM / 1e3; }
  deneme(ok, ne, i) { if (!ok && this.db.hepsi('SELECT count(*) AS n FROM giris WHERE ok=0 AND t>?', Date.now() - SA)[0].n >= 30) return; const t = tani(i.ua), c = i.cf || {}; this.db.calistir('INSERT INTO giris(t,ok,ne,cihaz,yer) VALUES(?,?,?,?,?)', Date.now(), ok ? 1 : 0, ne, t.cihaz + ', ' + t.tar + ', ' + t.sis, this.yer({ uk: c.country, il: String(c.regionCode || '').padStart(2, '0'), sehir: c.city })); }
  async meydan(m) { if (this.db.hepsi('SELECT 1 AS v FROM kullanilan WHERE m=?', m).length || !(await meydanGecerli(this.gizli('mac'), m))) return false; this.db.calistir('INSERT OR IGNORE INTO kullanilan(m,t) VALUES(?,?)', m, Date.now()); return true; }   // her meydan okuma bir kez
  async kodDogru(kod) {   // kurulum kodu Cloudflare'de gizli değişken; her kod bir kez iş görür. Bütün cihazlarını kaybedersen yeni bir kod yazman yeter
    const k = this.env.KURULUM_KODU; if (!k || String(k).length < 8 || typeof kod !== 'string') return false; const a = await ozet(k), b = await ozet(kod.trim()); return esit(a, b) && this.al('sonKod') !== onalti(a);
  }
  kodAcik(h) { return !!this.env.KURULUM_KODU && String(this.env.KURULUM_KODU).length >= 8 && this.al('sonKod') !== h; }

  // ---------------------------------------------------------------- panelin istekleri. Dönen: { durum, govde, basliklar }
  async istek(i) {
    const c = (govde, durum, basliklar) => ({ durum: durum || 200, govde: typeof govde === 'string' ? govde : JSON.stringify(govde), basliklar: basliklar || {} }), hata = (m, d) => c({ hata: m }, d || 400);
    const y = i.yol, yaz = i.yontem === 'POST'; if (yaz && i.kaynak !== i.kok) return hata('Bu istek panelin kendisinden gelmedi.', 403); let g = {}; if (yaz) { try { g = JSON.parse(i.govde || '{}'); } catch (e) { return hata('Biçim yanlış.'); } if (!g || typeof g !== 'object') return hata('Biçim yanlış.'); }
    const alan = new URL(i.kok).hostname, dog = { alan, kok: i.kok, meydan: (m) => this.meydan(m) }, ot = await this.oturum(i.cerez), cihazN = () => this.db.hepsi('SELECT count(*) AS n FROM cihaz')[0].n;

    if (y === 'durum') { const kurulu = cihazN() > 0, kh = this.env.KURULUM_KODU ? onalti(await ozet(this.env.KURULUM_KODU)) : ''; if (ot) this.arka(this.benim(i)); return c({ girdi: !!ot, kurulu, kod: this.kodAcik(kh), kodYok: !this.env.KURULUM_KODU, kisa: !!this.env.KURULUM_KODU && String(this.env.KURULUM_KODU).length < 8 }); }
    if (yaz && y === 'giris/basla') return c({ challenge: await meydanUret(this.gizli('mac')), rpId: alan });
    if (yaz && y === 'giris/bitir') {
      const k = this.db.hepsi('SELECT id,anahtar,sayac FROM cihaz WHERE id=?', uy(g.id, /^[\w-]{10,700}$/))[0];
      try { if (!k) throw new Error('tanınmayan cihaz'); const s = await girisDogrula(g, { ...dog, jwk: JSON.parse(k.anahtar), sayac: k.sayac }); this.db.calistir('UPDATE cihaz SET sayac=?, son=? WHERE id=?', s, Date.now(), k.id); }
      catch (e) { this.deneme(0, k ? 'doğrulanamadı' : 'tanınmayan cihaz', i); return hata(k ? 'Doğrulama tutmadı. Yeniden dene.' : 'Bu cihaz tanınmıyor.', 401); }
      if (ot) this.db.calistir('DELETE FROM oturum WHERE h=?', ot.h); this.deneme(1, 'girdi', i); await this.benim(i); return c({ tamam: 1 }, 200, { 'Set-Cookie': await this.oturumAc(k.id) });
    }
    if (yaz && (y === 'cihaz/basla' || y === 'cihaz/bitir')) {   // yeni cihaz: ya kurulum koduyla ya da az önce parmak iziyle girmiş oturumla
      const kodla = !ot && await this.kodDogru(g.kod); if (!kodla && !ot) { if (this.db.hepsi("SELECT count(*) AS n FROM giris WHERE ok=0 AND ne='yanlış kod' AND t>?", Date.now() - SA)[0].n >= 8) return hata('Çok fazla deneme oldu. Bir saat sonra yeniden dene.', 429); this.deneme(0, 'yanlış kod', i); return hata('Kod doğru değil ya da daha önce kullanılmış.', 401); } if (ot && ot.taze < Date.now()) return hata('tazele', 401);
      if (y === 'cihaz/basla') return c({ challenge: await meydanUret(this.gizli('mac')), rpId: alan, kimlik: b64((await ozet('ofis|' + this.gizli('mac'))).slice(0, 16)), var: this.db.hepsi('SELECT id FROM cihaz').map((x) => x.id) });
      let k; try { k = await kayitDogrula(g, dog); } catch (e) { this.deneme(0, 'doğrulanamadı', i); return hata('Cihaz tanıtılamadı. Yeniden dene.', 401); }
      if (this.db.hepsi('SELECT 1 AS v FROM cihaz WHERE id=?', k.id).length) return hata('Bu cihaz zaten tanıtılmış.');
      const t = tani(i.ua), n = Date.now(); this.db.calistir('INSERT INTO cihaz(id,ad,anahtar,sayac,t,son) VALUES(?,?,?,?,?,?)', k.id, temiz(g.ad, 40) || t.cihaz + ' (' + t.sis + ')', JSON.stringify(k.jwk), k.sayac, n, n);
      if (kodla) this.koy('sonKod', onalti(await ozet(this.env.KURULUM_KODU))); this.deneme(1, 'cihaz tanıtıldı', i); if (ot) return c({ tamam: 1 }); await this.benim(i); return c({ tamam: 1 }, 200, { 'Set-Cookie': await this.oturumAc(k.id) });
    }
    if (!ot) return hata('giris', 401);

    // ---- buradan sonrası yalnız içeride
    const taze = () => ot.taze > Date.now();
    if (y === 'veri') return c(this.veri({ den: say(i.sorgu.den, 1e15), kadar: say(i.sorgu.kadar, 1e15), sonra: say(i.sorgu.sonra, 1e12), adet: say(i.sorgu.adet, 1000) }));
    if (y === 'ayar' && !yaz) return c({ tercih: this.tercih(), bag: this.db.hepsi('SELECT kod,ad,p,t FROM bag ORDER BY t DESC'), cozuldu: this.db.hepsi('SELECT m FROM hata WHERE cozuldu=1').map((x) => x.m), var: { github: !!this.env.GITHUB_JETON, telegram: !!this.env.TELEGRAM_JETON, sohbet: !!this.al('sohbet'), eposta: !!(this.env.RESEND_JETON && this.env.EPOSTA) }, site: this.site(), depo: this.env.DEPO || '', durum: this.al('siteDurum', null) });
    if (y === 'ayar') { const t = this.tercih(), y2 = { ...t, uyari: { ...t.uyari }, kanal: { ...t.kanal } }; for (const k of Object.keys(VARSAYILAN.uyari)) if (g.uyari && k in g.uyari) y2.uyari[k] = g.uyari[k] ? 1 : 0; for (const k of Object.keys(VARSAYILAN.kanal)) if (g.kanal && k in g.kanal) y2.kanal[k] = g.kanal[k] ? 1 : 0; if ('kendi' in g) y2.kendi = g.kendi ? 1 : 0; if ('bot' in g) y2.bot = g.bot ? 1 : 0; if ([0, 30, 90, 365].includes(g.sakla)) { if (g.sakla && !taze()) return hata('tazele', 401); y2.sakla = g.sakla; } this.koy('tercih', y2); return c({ tercih: y2 }); }
    if (yaz && y === 'baglanti') { const ad = temiz(g.ad, 60), p = yolu(g.p); if (!ad || !p) return hata('Ad ve sayfa gerekli.'); if (this.db.hepsi('SELECT count(*) AS n FROM bag')[0].n >= 500) return hata('En çok 500 bağlantı olabilir.'); const h = 'abcdefghjkmnpqrstuvwxyz23456789'; let kod; do { kod = [...rastgele(5)].map((x) => h[x % h.length]).join(''); } while (this.db.hepsi('SELECT 1 AS v FROM bag WHERE kod=?', kod).length); const b = { kod, ad, p, t: Date.now() }; this.db.calistir('INSERT INTO bag(kod,ad,p,t) VALUES(?,?,?,?)', kod, ad, p, b.t); return c({ bag: b }); }
    if (yaz && y === 'baglanti/sil') { this.db.calistir('DELETE FROM bag WHERE kod=?', uy(g.kod, /^[a-z0-9]{4,12}$/)); return c({ tamam: 1 }); }
    if (yaz && y === 'hata') { const m = temiz(g.m, 140); if (!m) return hata('Hata adı gerekli.'); this.db.calistir('INSERT INTO hata(m,son,cozuldu) VALUES(?,?,?) ON CONFLICT(m) DO UPDATE SET cozuldu=excluded.cozuldu', m, Date.now(), g.cozuldu ? 1 : 0); return c({ tamam: 1 }); }
    if (y === 'guvenlik') return c({ cihazlar: this.db.hepsi('SELECT id,ad,t,son FROM cihaz ORDER BY t').map((x) => ({ ...x, bu: x.id === ot.cihaz })), oturum: this.db.hepsi('SELECT count(*) AS n FROM oturum WHERE biter>?', Date.now())[0].n, denemeler: this.db.hepsi('SELECT t,ok,ne,cihaz,yer FROM giris ORDER BY id DESC LIMIT 12'), biter: ot.biter });
    if (yaz && y === 'cihaz/sil') { if (!taze()) return hata('tazele', 401); if (cihazN() < 2) return hata('Son cihazı kaldıramazsın, yoksa sen de giremezsin.'); this.db.calistir('DELETE FROM cihaz WHERE id=?', String(g.id || '')); this.db.calistir('DELETE FROM oturum WHERE cihaz=? AND h<>?', String(g.id || ''), ot.h); return c({ tamam: 1 }); }
    if (yaz && y === 'cikis') { this.db.calistir(g.hepsi ? 'DELETE FROM oturum' : 'DELETE FROM oturum WHERE h=?', ...(g.hepsi ? [] : [ot.h])); this.kapat(g.hepsi ? '' : ot.h); return c({ tamam: 1 }, 200, { 'Set-Cookie': '__Host-ofis=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0' }); }
    if (yaz && y === 'ziyaret/sil') { if (!taze()) return hata('tazele', 401); const id = say(g.id, 1e12); if (!id) return hata('Hangi ziyaret?'); this.sil('id=?', id); return c({ tamam: 1 }); }
    if (yaz && y === 'sil') { if (!taze()) return hata('tazele', 401); if (g.hepsi !== 'evet') return hata('Onay gerekli.'); this.sil('1=1'); this.db.calistir('DELETE FROM hata'); return c({ tamam: 1 }); }
    if (y === 'push/anahtar') return c({ anahtar: (await this.vapid()).acik });
    if (yaz && y === 'push/abone') { const a = g.abone || {}, k = a.keys || {}; if (!ucUygun(a.endpoint) || !uy(k.p256dh, /^[\w-]{80,90}$/) || !uy(k.auth, /^[\w-]{20,26}$/)) return hata('Bu tarayıcının bildirim adresi tanınmadı.'); const t = tani(i.ua); this.db.calistir('INSERT INTO abone(uc,p256,auth,ad,t) VALUES(?,?,?,?,?) ON CONFLICT(uc) DO UPDATE SET p256=excluded.p256, auth=excluded.auth', a.endpoint, k.p256dh, k.auth, t.tar + ', ' + t.sis, Date.now()); const tr = this.tercih(); tr.kanal.push = 1; this.koy('tercih', tr); return c({ tercih: tr }); }
    if (yaz && y === 'push/birak') { this.db.calistir('DELETE FROM abone WHERE uc=?', String(g.uc || '')); const tr = this.tercih(); if (!this.db.hepsi('SELECT 1 AS v FROM abone LIMIT 1').length) { tr.kanal.push = 0; this.koy('tercih', tr); } return c({ tercih: tr }); }
    if (yaz && y === 'telegram/bul') { const j = this.env.TELEGRAM_JETON; if (!j) return hata('TELEGRAM_JETON eklenmemiş.'); const r = await this.getir('https://api.telegram.org/bot' + j + '/getUpdates'); if (!r.ok) return hata('Telegram anahtarı kabul etmedi (' + r.status + ').'); const d = await r.json(), m = (d.result || []).map((x) => x.message).filter((x) => x && x.chat && x.chat.type === 'private').pop(); if (!m) return hata('Botuna henüz mesaj gelmemiş. Telegram’da botuna bir şey yaz, sonra yeniden dene.'); this.koy('sohbet', m.chat.id); const tr = this.tercih(); tr.kanal.telegram = 1; this.koy('tercih', tr); return c({ tercih: tr, ad: temiz(m.chat.first_name, 40) }); }
    if (yaz && y === 'uyari/dene') { const k = uy(g.kanal, /^(push|telegram|eposta)$/); if (!k) return hata('Kanal yok.'); const r = await this.bildir('Deneme bildirimi', 'Arka Ofis bu kanaldan sana ulaşabiliyor.', '#uyarilar', k); return r[k] ? hata(r[k]) : c({ tamam: 1 }); }
    if (yaz && y === 'yayin') return this.calistir(g, c, hata, taze);
    return hata('Böyle bir adres yok.', 404);
  }
  async benim(i) { const h = onalti((await ozet(this.gizli('benTuz') + '|' + ipKok(i.ip) + '|' + i.ua)).slice(0, 16)), n = Date.now(), o = this.db.hepsi('SELECT t FROM ben WHERE h=?', h)[0]; if (!o || n - o.t > GUN) this.db.calistir('INSERT INTO ben(h,t) VALUES(?,?) ON CONFLICT(h) DO UPDATE SET t=excluded.t', h, n); }   // paneli açtığın cihaz: sitedeki ziyaretleri sayılmasın

  // GitHub'daki işleri başlatır. Anahtar (yalnız bu depo, yalnız Actions izni) Cloudflare'de gizli değişken; panele hiç gönderilmez
  async calistir(g, c, hata, taze) {
    const j = this.env.GITHUB_JETON, d = this.env.DEPO; if (!j || !d) return hata('GITHUB_JETON eklenmemiş.'); const is = { yayin: 'deploy.yml', geri: 'deploy.yml', duman: 'smoke.yml' }[g.is], surum = g.is === 'geri' ? uy(g.surum, /^[0-9a-f]{40}$/) : ''; if (!is || (g.is === 'geri' && !surum)) return hata('Böyle bir iş yok.'); if (surum && !taze()) return hata('tazele', 401);
    const r = await this.getir('https://api.github.com/repos/' + d + '/actions/workflows/' + is + '/dispatches', { method: 'POST', headers: { Authorization: 'Bearer ' + j, Accept: 'application/vnd.github+json', 'User-Agent': 'arka-ofis', 'X-GitHub-Api-Version': '2022-11-28' }, body: JSON.stringify(surum ? { ref: 'main', inputs: { surum } } : { ref: 'main' }) });
    return r.ok ? c({ tamam: 1 }) : hata(r.status === 401 || r.status === 403 ? 'GitHub anahtarı kabul etmedi. Süresi dolmuş ya da Actions izni eksik olabilir.' : 'GitHub ' + r.status + ' döndürdü.', 502);
  }
}
