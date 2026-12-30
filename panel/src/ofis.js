// Arka Ofis — sunucunun mantığı. Cloudflare'e bağlı değildir: veritabanı (eşzamanlı SQL), ortam ve ağ işlevi dışarıdan verilir.
// Yayında src/index.js bunu bir Durable Object içinde çalıştırır, testler aynı kodu Node'un kendi SQLite'ıyla dener.
//
// Kural: ziyaretçiyle ilgili hiçbir şey burada yoktur. Site buraya istek göndermez, ziyaret kabul eden bir adres de yoktur. Tutulanlar:
// panelin sahibinin cihazları, oturumları ve ayarları; siteyi 15 dakikada bir yoklamanın sonuçları.
import { tani } from './tani.js';
import { b64, rastgele, ozet, esit, kayitDogrula, girisDogrula, meydanUret, meydanGecerli } from './gecis.js';
import { vapidUret, it, ucUygun } from './itme.js';

const DK = 6e4, SA = 36e5, GUN = 864e5;
const OTURUM = 12 * SA, TAZE = 5 * DK;
export const VARSAYILAN = { uyari: { site: 1, yayin: 1, giris: 1, rapor: 0 }, kanal: { push: 0, telegram: 0, eposta: 0 } };
const YOKLAMA = 90;   // yoklama sonuçları bu kadar gün durur

const SEMA = `
CREATE TABLE IF NOT EXISTS ayar(k TEXT PRIMARY KEY, v TEXT NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS yoklama(dk INTEGER PRIMARY KEY, ms INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS cihaz(id TEXT PRIMARY KEY, ad TEXT NOT NULL, anahtar TEXT NOT NULL, sayac INTEGER NOT NULL DEFAULT 0, t INTEGER NOT NULL, son INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS oturum(h TEXT PRIMARY KEY, cihaz TEXT NOT NULL, biter INTEGER NOT NULL, taze INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS kullanilan(m TEXT PRIMARY KEY, t INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS giris(id INTEGER PRIMARY KEY, t INTEGER NOT NULL, ok INTEGER NOT NULL, ne TEXT NOT NULL, cihaz TEXT NOT NULL, yer TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS abone(uc TEXT PRIMARY KEY, p256 TEXT NOT NULL, auth TEXT NOT NULL, ad TEXT NOT NULL, t INTEGER NOT NULL) WITHOUT ROWID;
`;

const temiz = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').trim().slice(0, n);
const say = (v, en) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(n, en) : 0; };
const uy = (v, re) => (typeof v === 'string' && re.test(v) ? v : '');
const onalti = (u) => [...u].map((x) => x.toString(16).padStart(2, '0')).join('');
const ulkeler = typeof Intl !== 'undefined' && Intl.DisplayNames ? new Intl.DisplayNames(['tr'], { type: 'region' }) : null;
const ulkeAdi = (k) => { try { return (k && ulkeler && ulkeler.of(k)) || k || ''; } catch (e) { return k; } };

export class Ofis {
  constructor({ db, env, arka, getir }) {
    this.db = db; this.env = env || {}; this.arka = arka || (() => {}); this.getir = getir || ((...a) => fetch(...a));
    db.betik(SEMA); this.onbellek = new Map(); this.yukselt();
  }
  yukselt() {   // 3: ziyaret kaydı kaldırıldı. Eski sürümün tuttuğu bütün ziyaretler, toplamlar ve başkalarının başarısız giriş denemelerindeki yer ve cihaz bilgisi silinir
    if (this.al('surum', 0) >= 3) return;
    this.db.islem(() => { for (const t of ['olay', 'adim', 'ziyaret', 'gunluk', 'hata', 'bag', 'ben']) this.db.betik('DROP TABLE IF EXISTS ' + t); this.db.calistir("DELETE FROM ayar WHERE k IN ('tuz','benTuz','yazim','eskidi','artis','ozet','siteDurum')"); this.db.calistir("UPDATE giris SET cihaz='', yer='' WHERE ok=0"); });
    this.onbellek.clear(); this.koy('tercih', this.tercih()); this.koy('surum', 3);
  }
  site() { return String(this.env.SITE || '').replace(/\/+$/, ''); }

  // ---------------------------------------------------------------- ayarlar
  al(k, yoksa) { if (this.onbellek.has(k)) return this.onbellek.get(k); const r = this.db.hepsi('SELECT v FROM ayar WHERE k=?', k)[0], v = r ? JSON.parse(r.v) : yoksa; this.onbellek.set(k, v); return v; }
  koy(k, v) { this.db.calistir('INSERT INTO ayar(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, JSON.stringify(v)); this.onbellek.set(k, v); }
  gizli(k) { let v = this.al(k); if (!v) { v = b64(rastgele(32)); this.koy(k, v); } return v; }
  tercih() { const t = this.al('tercih', {}); return Object.fromEntries(Object.entries(VARSAYILAN).map(([b, v]) => [b, Object.fromEntries(Object.keys(v).map((k) => [k, t[b] && k in t[b] ? t[b][k] : v[k]]))])); }   // yalnız bilinen ayarlar
  yerel(n) { const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: this.env.SAAT_DILIMI || 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(n).map((x) => [x.type, x.value])); return { gun: p.year + '-' + p.month + '-' + p.day, saat: +p.hour, dk: +p.minute }; }
  // ---------------------------------------------------------------- uyarılar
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
    const n = simdi || Date.now(), y = this.yerel(n), t = this.tercih().uyari;
    await this.siteBak(n, t.site); if (t.yayin) await this.isBak(n);
    if (t.rapor && y.saat >= 9 && this.haftaninGunu(y.gun) === 1 && this.al('rapor') !== y.gun) await this.raporBak(y.gun);
    if (y.saat === 4 && y.dk < 15) this.bakim(n);
  }
  haftaninGunu(g) { return new Date(g + 'T12:00:00Z').getUTCDay(); }
  // Siteyi yoklar: açılıyor mu, kaç milisaniyede? Sonuç yazılır (-1: cevap yok), iki kez üst üste açılmazsa haber gider
  async siteBak(n, haber) {
    let h = '', ms = -1; const b = Date.now(); try { const r = await this.getir(this.site() + '/?ofis=' + n, { headers: { 'user-agent': 'arka-ofis/1.0' }, signal: AbortSignal.timeout(15000) }), m = await r.text(); if (r.status === 200 && /<title/i.test(m)) ms = Math.max(1, Date.now() - b); else h = 'HTTP ' + r.status; } catch (e) { h = 'cevap yok'; }
    this.db.calistir('INSERT INTO yoklama(dk,ms) VALUES(?,?) ON CONFLICT(dk) DO UPDATE SET ms=excluded.ms', Math.round(n / DK), ms);
    const s = this.al('siteDurum', { kac: 0 }), kac = h ? s.kac + 1 : 0; if (kac !== s.kac) this.koy('siteDurum', { kac, ne: h, t: n }); if (!haber) return;
    if (kac === 2) await this.bildir('Site açılmıyor', this.site() + ' iki denemedir açılmıyor (' + h + ').', '#genel'); if (!h && s.kac >= 2) await this.bildir('Site yeniden açıldı', 'Yaklaşık ' + (s.kac * 15) + ' dakika kapalı kaldı.', '#genel');
  }
  // main dalında takılan yayın ya da duman testi: son iki saatte bitmiş ve daha önce haber verilmemişse
  async isBak(n) {
    const d = this.env.DEPO, j = this.env.GITHUB_JETON; if (!d) return; let l; try { const r = await this.getir('https://api.github.com/repos/' + d + '/actions/runs?branch=main&status=completed&per_page=20', { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'arka-ofis', ...(j ? { Authorization: 'Bearer ' + j } : {}) }, signal: AbortSignal.timeout(15000) }); if (!r.ok) return; l = (await r.json()).workflow_runs || []; } catch (e) { return; }   // GitHub cevap vermezse bir sonraki turda yeniden bakılır
    const eski = this.al('takilan', []), yeni = l.filter((r) => /\/(deploy|smoke)\.yml$/.test(r.path) && /^(failure|timed_out)$/.test(r.conclusion) && n - Date.parse(r.updated_at) < 2 * SA && !eski.includes(r.id)); if (!yeni.length) return;
    this.koy('takilan', [...yeni.map((r) => r.id), ...eski].slice(0, 30)); for (const r of yeni.reverse()) await this.bildir(r.path.endsWith('deploy.yml') ? 'Yayın takıldı' : 'Duman testi takıldı', temiz(r.display_title, 120) + '\n' + temiz(r.html_url, 200), '#yayin');
  }
  async raporBak(gun) {   // pazartesi sabahı: biten haftanın özeti, sitenin kendi /api/haftalik.json dosyasından
    let h; try { const r = await this.getir(this.site() + '/api/haftalik.json', { signal: AbortSignal.timeout(15000) }); if (!r.ok) return; h = ((await r.json()).haftalar || []).find((x) => x.bitti); } catch (e) { return; }
    if (!h || Date.parse(gun + 'T00:00:00Z') - Date.parse(h.son + 'T00:00:00Z') > 2 * GUN) return;   // o haftanın raporu daha çıkmamış: bir sonraki turda yeniden bakılır
    this.koy('rapor', gun); const k = h.kontrol || {}; await this.bildir('Haftalık rapor hazır', (h.degisiklik.length ? h.degisiklik.length + ' değişiklik yayına çıktı.' : 'Bu hafta yayına çıkan bir değişiklik yok.') + (k.n ? ' ' + k.n + ' canlı kontrolün ' + (k.gecen === k.n ? 'hepsi geçti.' : (k.n - k.gecen) + ' tanesi takıldı.') : '') + '\n' + this.site() + '/rapor.html#' + h.yil + '-' + h.no, '#genel');
  }
  bakim(n) {
    this.db.calistir('DELETE FROM oturum WHERE biter<?', n); this.db.calistir('DELETE FROM kullanilan WHERE t<?', n - GUN); this.db.calistir('DELETE FROM giris WHERE id<=(SELECT max(id)-300 FROM giris)'); this.db.calistir('DELETE FROM yoklama WHERE dk<?', Math.round((n - YOKLAMA * GUN) / DK));
  }

  // ---------------------------------------------------------------- giriş
  async oturum(cerez) { const m = /(?:^|;\s*)__Host-ofis=([\w-]{43})(?:;|$)/.exec(cerez || ''); if (!m) return null; const h = onalti(await ozet(m[1])), o = this.db.hepsi('SELECT h,cihaz,biter,taze FROM oturum WHERE h=?', h)[0]; return o && o.biter > Date.now() ? o : null; }
  async oturumAc(cihaz) { const j = b64(rastgele(32)), n = Date.now(); this.db.calistir('INSERT INTO oturum(h,cihaz,biter,taze) VALUES(?,?,?,?)', onalti(await ozet(j)), cihaz, n + OTURUM, n + TAZE); return '__Host-ofis=' + j + '; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=' + OTURUM / 1e3; }
  // Başarılı girişte cihaz ve yer de yazılır (panelin sahibinin kendisi). Başarısız denemede yalnız saat ve neden: deneyenin kim olduğu tutulmaz
  deneme(ok, ne, i) {
    const n = Date.now(); if (!ok && this.db.hepsi('SELECT count(*) AS n FROM giris WHERE ok=0 AND t>?', n - SA)[0].n >= 30) return; const t = tani(i.ua), c = i.cf || {};
    this.db.calistir('INSERT INTO giris(t,ok,ne,cihaz,yer) VALUES(?,?,?,?,?)', n, ok ? 1 : 0, ne, ok ? t.cihaz + ', ' + t.tar + ', ' + t.sis : '', ok ? [temiz(c.city, 60), ulkeAdi(c.country)].filter(Boolean).join(', ') : '');
    if (!ok && this.tercih().uyari.giris && n - (this.al('zorlama') || 0) > 6 * SA) { this.koy('zorlama', n); this.arka(this.bildir('Panelin kapısı zorlandı', 'Biri paneli açmayı denedi ve giremedi (' + ne + '). Sen değilsen yapman gereken bir şey yok, kapı kapalı kaldı.', '#guvenlik')); }
  }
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

    if (y === 'durum') { const kurulu = cihazN() > 0, kh = this.env.KURULUM_KODU ? onalti(await ozet(this.env.KURULUM_KODU)) : ''; return c({ girdi: !!ot, kurulu, kod: this.kodAcik(kh), kodYok: !this.env.KURULUM_KODU, kisa: !!this.env.KURULUM_KODU && String(this.env.KURULUM_KODU).length < 8 }); }
    if (yaz && y === 'giris/basla') return c({ challenge: await meydanUret(this.gizli('mac')), rpId: alan });
    if (yaz && y === 'giris/bitir') {
      const k = this.db.hepsi('SELECT id,anahtar,sayac FROM cihaz WHERE id=?', uy(g.id, /^[\w-]{10,700}$/))[0];
      try { if (!k) throw new Error('tanınmayan cihaz'); const s = await girisDogrula(g, { ...dog, jwk: JSON.parse(k.anahtar), sayac: k.sayac }); this.db.calistir('UPDATE cihaz SET sayac=?, son=? WHERE id=?', s, Date.now(), k.id); }
      catch (e) { this.deneme(0, k ? 'doğrulanamadı' : 'tanınmayan cihaz', i); return hata(k ? 'Doğrulama tutmadı. Yeniden dene.' : 'Bu cihaz tanınmıyor.', 401); }
      if (ot) this.db.calistir('DELETE FROM oturum WHERE h=?', ot.h); this.deneme(1, 'girdi', i); return c({ tamam: 1 }, 200, { 'Set-Cookie': await this.oturumAc(k.id) });
    }
    if (yaz && (y === 'cihaz/basla' || y === 'cihaz/bitir')) {   // yeni cihaz: ya kurulum koduyla ya da az önce parmak iziyle girmiş oturumla
      const kodla = !ot && await this.kodDogru(g.kod); if (!kodla && !ot) { if (this.db.hepsi("SELECT count(*) AS n FROM giris WHERE ok=0 AND ne='yanlış kod' AND t>?", Date.now() - SA)[0].n >= 8) return hata('Çok fazla deneme oldu. Bir saat sonra yeniden dene.', 429); this.deneme(0, 'yanlış kod', i); return hata('Kod doğru değil ya da daha önce kullanılmış.', 401); } if (ot && ot.taze < Date.now()) return hata('tazele', 401);
      if (y === 'cihaz/basla') return c({ challenge: await meydanUret(this.gizli('mac')), rpId: alan, kimlik: b64((await ozet('ofis|' + this.gizli('mac'))).slice(0, 16)), var: this.db.hepsi('SELECT id FROM cihaz').map((x) => x.id) });
      let k; try { k = await kayitDogrula(g, dog); } catch (e) { this.deneme(0, 'doğrulanamadı', i); return hata('Cihaz tanıtılamadı. Yeniden dene.', 401); }
      if (this.db.hepsi('SELECT 1 AS v FROM cihaz WHERE id=?', k.id).length) return hata('Bu cihaz zaten tanıtılmış.');
      const t = tani(i.ua), n = Date.now(); this.db.calistir('INSERT INTO cihaz(id,ad,anahtar,sayac,t,son) VALUES(?,?,?,?,?,?)', k.id, temiz(g.ad, 40) || t.cihaz + ' (' + t.sis + ')', JSON.stringify(k.jwk), k.sayac, n, n);
      if (kodla) this.koy('sonKod', onalti(await ozet(this.env.KURULUM_KODU))); this.deneme(1, 'cihaz tanıtıldı', i); if (ot) return c({ tamam: 1 }); return c({ tamam: 1 }, 200, { 'Set-Cookie': await this.oturumAc(k.id) });
    }
    if (!ot) return hata('giris', 401);

    // ---- buradan sonrası yalnız içeride
    const taze = () => ot.taze > Date.now();
    if (y === 'saglik') {   // yoklamalar: [dakika, ms] (ms -1: cevap yok). sonra verilirse yalnız yenileri
      const sonra = say(i.sorgu.sonra, 1e9), bak = () => this.db.hepsi('SELECT dk,ms FROM yoklama WHERE dk>? ORDER BY dk', sonra).map((x) => [x.dk, x.ms]); let l = bak();
      if (!sonra && !l.length) { await this.siteBak(Date.now()); l = bak(); } return c({ yoklama: l, durum: this.al('siteDurum', { kac: 0 }) });   // panel yeni kurulmuşsa ilk yoklamayı bekletme
    }
    if (y === 'ayar' && !yaz) return c({ tercih: this.tercih(), var: { github: !!this.env.GITHUB_JETON, telegram: !!this.env.TELEGRAM_JETON, sohbet: !!this.al('sohbet'), eposta: !!(this.env.RESEND_JETON && this.env.EPOSTA) }, site: this.site(), depo: this.env.DEPO || '' });
    if (y === 'ayar') { const t = this.tercih(); for (const b of Object.keys(t)) for (const k of Object.keys(t[b])) if (g[b] && Object.hasOwn(g[b], k)) t[b][k] = g[b][k] ? 1 : 0; this.koy('tercih', t); return c({ tercih: t }); }
    if (y === 'guvenlik') return c({ cihazlar: this.db.hepsi('SELECT id,ad,t,son FROM cihaz ORDER BY t').map((x) => ({ ...x, bu: x.id === ot.cihaz })), oturum: this.db.hepsi('SELECT count(*) AS n FROM oturum WHERE biter>?', Date.now())[0].n, denemeler: this.db.hepsi('SELECT t,ok,ne,cihaz,yer FROM giris ORDER BY id DESC LIMIT 12'), biter: ot.biter });
    if (yaz && y === 'cihaz/sil') { if (!taze()) return hata('tazele', 401); if (cihazN() < 2) return hata('Son cihazı kaldıramazsın, yoksa sen de giremezsin.'); this.db.calistir('DELETE FROM cihaz WHERE id=?', String(g.id || '')); this.db.calistir('DELETE FROM oturum WHERE cihaz=? AND h<>?', String(g.id || ''), ot.h); return c({ tamam: 1 }); }
    if (yaz && y === 'cikis') { this.db.calistir(g.hepsi ? 'DELETE FROM oturum' : 'DELETE FROM oturum WHERE h=?', ...(g.hepsi ? [] : [ot.h])); return c({ tamam: 1 }, 200, { 'Set-Cookie': '__Host-ofis=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0' }); }
    if (y === 'push/anahtar') return c({ anahtar: (await this.vapid()).acik });
    if (yaz && y === 'push/abone') { const a = g.abone || {}, k = a.keys || {}; if (!ucUygun(a.endpoint) || !uy(k.p256dh, /^[\w-]{80,90}$/) || !uy(k.auth, /^[\w-]{20,26}$/)) return hata('Bu tarayıcının bildirim adresi tanınmadı.'); const t = tani(i.ua); this.db.calistir('INSERT INTO abone(uc,p256,auth,ad,t) VALUES(?,?,?,?,?) ON CONFLICT(uc) DO UPDATE SET p256=excluded.p256, auth=excluded.auth', a.endpoint, k.p256dh, k.auth, t.tar + ', ' + t.sis, Date.now()); const tr = this.tercih(); tr.kanal.push = 1; this.koy('tercih', tr); return c({ tercih: tr }); }
    if (yaz && y === 'push/birak') { this.db.calistir('DELETE FROM abone WHERE uc=?', String(g.uc || '')); const tr = this.tercih(); if (!this.db.hepsi('SELECT 1 AS v FROM abone LIMIT 1').length) { tr.kanal.push = 0; this.koy('tercih', tr); } return c({ tercih: tr }); }
    if (yaz && y === 'telegram/bul') { const j = this.env.TELEGRAM_JETON; if (!j) return hata('TELEGRAM_JETON eklenmemiş.'); const r = await this.getir('https://api.telegram.org/bot' + j + '/getUpdates'); if (!r.ok) return hata('Telegram anahtarı kabul etmedi (' + r.status + ').'); const d = await r.json(), m = (d.result || []).map((x) => x.message).filter((x) => x && x.chat && x.chat.type === 'private').pop(); if (!m) return hata('Botuna henüz mesaj gelmemiş. Telegram’da botuna bir şey yaz, sonra yeniden dene.'); this.koy('sohbet', m.chat.id); const tr = this.tercih(); tr.kanal.telegram = 1; this.koy('tercih', tr); return c({ tercih: tr, ad: temiz(m.chat.first_name, 40) }); }
    if (yaz && y === 'uyari/dene') { const k = uy(g.kanal, /^(push|telegram|eposta)$/); if (!k) return hata('Kanal yok.'); const r = await this.bildir('Deneme bildirimi', 'Arka Ofis bu kanaldan sana ulaşabiliyor.', '#uyarilar', k); return r[k] ? hata(r[k]) : c({ tamam: 1 }); }
    if (yaz && y === 'yayin') return this.calistir(g, c, hata, taze);
    return hata('Böyle bir adres yok.', 404);
  }

  // GitHub'daki işleri başlatır. Anahtar (yalnız bu depo, yalnız Actions izni) Cloudflare'de gizli değişken; panele hiç gönderilmez
  async calistir(g, c, hata, taze) {
    const j = this.env.GITHUB_JETON, d = this.env.DEPO; if (!j || !d) return hata('GITHUB_JETON eklenmemiş.'); const is = { yayin: 'deploy.yml', geri: 'deploy.yml', duman: 'smoke.yml' }[g.is], surum = g.is === 'geri' ? uy(g.surum, /^[0-9a-f]{40}$/) : ''; if (!is || (g.is === 'geri' && !surum)) return hata('Böyle bir iş yok.'); if (surum && !taze()) return hata('tazele', 401);
    const r = await this.getir('https://api.github.com/repos/' + d + '/actions/workflows/' + is + '/dispatches', { method: 'POST', headers: { Authorization: 'Bearer ' + j, Accept: 'application/vnd.github+json', 'User-Agent': 'arka-ofis', 'X-GitHub-Api-Version': '2022-11-28' }, body: JSON.stringify(surum ? { ref: 'main', inputs: { surum } } : { ref: 'main' }) });
    return r.ok ? c({ tamam: 1 }) : hata(r.status === 401 || r.status === 403 ? 'GitHub anahtarı kabul etmedi. Süresi dolmuş ya da Actions izni eksik olabilir.' : 'GitHub ' + r.status + ' döndürdü.', 502);
  }
}
