// Arka Ofis — ham kaydı okunur ada çeviren kurallar. Hem sunucu (uyarı metinleri) hem panel kullanır.
// Veritabanında ham değer durur; kural burada düzelince eski kayıtlar da düzelir.

export const duz = (s) => String(s || '').replace(/[İIı]/g, 'i').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');

// ---- nereden geldi?
const KAYNAK = [
  [/(^|\.)google\.[a-z.]+$|^com\.google\.android\.(googlequicksearchbox|gm)$/, 'Google'], [/(^|\.)bing\.com$/, 'Bing'], [/(^|\.)yandex\.[a-z.]+$|^ya\.ru$/, 'Yandex'], [/duckduckgo\.com$/, 'DuckDuckGo'], [/ecosia\.org$/, 'Ecosia'], [/(^|\.)yahoo\.com$/, 'Yahoo'], [/search\.brave\.com$/, 'Brave'],
  [/(^|\.)linkedin\.com$|^lnkd\.in$|^com\.linkedin\.android$/, 'LinkedIn'], [/(^|\.)github\.(com|io)$/, 'GitHub'], [/^t\.co$|(^|\.)(twitter|x)\.com$/, 'X'], [/(^|\.)instagram\.com$|^com\.instagram\.android$/, 'Instagram'], [/(^|\.)facebook\.com$|^fb\.me$/, 'Facebook'],
  [/(^|\.)reddit\.com$|^com\.reddit\.frontpage$/, 'Reddit'], [/(^|\.)youtube\.com$|^youtu\.be$/, 'YouTube'], [/whatsapp/, 'WhatsApp'], [/^t\.me$|telegram/, 'Telegram'], [/(^|\.)discord(app)?\.com$/, 'Discord'], [/slack\.com$/, 'Slack'], [/teams\.(microsoft|live)\.com$|teams\.cdn\.office\.net$/, 'Teams'],
  [/^mail\.|(^|\.)outlook\.(com|live\.com|office\.com|office365\.com)$|webmail/, 'E-posta'], [/chatgpt\.com$|chat\.openai\.com$/, 'ChatGPT'], [/claude\.ai$/, 'Claude'], [/perplexity\.ai$/, 'Perplexity'], [/gemini\.google\.com$/, 'Gemini'], [/kariyer\.net$/, 'Kariyer.net'], [/news\.ycombinator\.com$/, 'Hacker News'], [/(^|\.)medium\.com$/, 'Medium'], [/dev\.to$/, 'dev.to']
];
const UYGULAMA = { 'LinkedIn uygulaması': 'LinkedIn', 'Instagram uygulaması': 'Instagram', 'Facebook uygulaması': 'Facebook', 'X uygulaması': 'X', 'Google uygulaması': 'Google' };   // uygulama içi tarayıcı kaynağı söylemezse kendisi söyler
export function kaynakAdi(ref, tar) {
  const h = String(ref || '').toLowerCase().replace(/^www\./, '');
  if (!h) return UYGULAMA[tar] || 'Doğrudan';
  if (/gemini\.google\.com$/.test(h)) return 'Gemini';
  if (/^mail\.google\.com$/.test(h)) return 'E-posta';
  for (const [re, ad] of KAYNAK) if (re.test(h)) return ad;
  return h;
}
export const gelis = (k) => (k === 'Doğrudan' ? 'Doğrudan geldi' : k + ' üzerinden geldi');

// ---- internet ağı: [kalıp, okunur ad ('' = olduğu gibi), tür]   ev: ev interneti · mobil · okul · sunucu: veri merkezi, VPN · kurum: şirket ya da kamu
const AG = [
  [/national academic|ulakbim|universit|\bcollege\b|\bschool\b|academic/i, '', 'okul'],
  [/avea|tt ?mobil|turk ?telekom ?mobil/i, 'Türk Telekom Mobil', 'mobil'], [/turk ?telekom|^tt ?net|ttnet/i, 'Türk Telekom', 'ev'], [/superonline|tellcom/i, 'Turkcell Superonline', 'ev'], [/turkcell/i, 'Turkcell', 'mobil'],
  [/vodafone ?net|koc\.?net|borusan ?telekom/i, 'Vodafone Net', 'ev'], [/vodafone/i, 'Vodafone', 'mobil'], [/turk ?net\b|turknet/i, 'TurkNet', 'ev'], [/turksat|kablo ?net/i, 'Türksat Kablonet', 'ev'], [/milleni/i, 'Millenicom', 'ev'], [/d-?smart|dogan tv/i, 'D-Smart', 'ev'], [/net ?speed|netspeed/i, 'Netspeed', 'ev'], [/starlink|spacex/i, 'Starlink', 'ev'],
  [/amazon|\baws\b|google|microsoft|azure|digital ?ocean|hetzner|\bovh|linode|akamai|oracle|cloudflare|fastly|m247|datacamp|leaseweb|contabo|scaleway|vultr|choopa|alibaba|tencent|hosting|\bhost\b|datacenter|data ?center|server|\bvps\b|\bvpn\b|colo(cation)?\b|dgn tek|radore|natro|turhost|veridyen|nord|proton|mullvad|ikoula|online s\.?a\.?s/i, '', 'sunucu'],
  [/yazilim|software|bank|holding|sigorta|insurance|otomotiv|automotive|savunma|defen[cs]e|sanayi|industr|koc ?sistem|bilisim|danismanlik|consult|bakanlig|ministry|belediye|municipal|hastane|hospital|zscaler|netskope/i, '', 'kurum'],   // adında "iletişim" geçse de şirket ya da kamu
  [/telekom|telecom|telco|telefon|comcast|charter|spectrum|\bcox\b|verizon|at&t|t-mobile|orange|free sas|bouygues|\bsfr\b|swisscom|sunrise|\bbt\b|british telec|virgin media|\bsky\b|talktalk|kpn|ziggo|telia|telenor|tele2|telstra|optus|rogers|\bbell\b|telus|jio|airtel|\bisp\b|internet|broadband|cable|kabel|fib(er|re)|mobile|wireless|cellular|communications|iletisim|haberlesme|networks?\b|\bnet\b|1&1|o2\b|proximus|liberty|a1 |magenta|etisalat|\bdu\b|stc\b|azertelecom|delta tel|baktelekom|uztelecom|rostelecom|\bmts\b|beeline|megafon/i, '', 'ev']
];
const AG_ONBELLEK = new Map();
// Kayda yalnız bu listedeki sağlayıcıların adı geçer. Şirket, okul ve tanınmayan ağların adı saklanmaz, yerine türü yazılır.
const TUR_ADI = { kurum: 'Kurumsal ağ', okul: 'Okul ağı', sunucu: 'Sunucu ya da VPN', ev: 'Diğer sağlayıcı' };
const SAKLI = new Map([...AG.filter((x) => x[1]).map((x) => [x[1], x[2]]), ...Object.entries(TUR_ADI).map(([t, a]) => [a, t])]);
export const agSakla = (org) => { const a = agBilgi(org); return !org ? '' : SAKLI.has(a.ad) ? a.ad : TUR_ADI[a.tur]; };
export function agBilgi(org) {
  const k = String(org || ''); if (AG_ONBELLEK.has(k)) return AG_ONBELLEK.get(k);
  let r = !k || /private customer/i.test(k) ? { ad: 'Bilinmeyen ağ', tur: 'ev' } : SAKLI.has(k) ? { ad: k, tur: SAKLI.get(k) } : null;
  if (!r) for (const [re, ad, tur] of AG) if (re.test(k)) { r = { ad: ad || (/national academic|ulakbim/i.test(k) ? 'Üniversite ağı (ULAKBİM)' : guzel(k)), tur }; break; }
  if (!r) r = { ad: guzel(k), tur: 'kurum' };
  AG_ONBELLEK.set(k, r); return r;
}
// "ORNEK YAZILIM ANONIM SIRKETI" → "Ornek Yazilim": hepsi büyük yazılmış adları yumuşat, şirket türü eklerini at
const guzel = (s) => { let x = s.replace(/^AS\d+\s+/i, '').replace(/[\s,.]+(anonim sirketi|limited sirketi|ltd\.? ?sti|a\.? ?s|inc|llc|gmbh|ag|b\.?v|ltd|limited|corp(oration)?|co|s\.?a|s\.?r\.?l|plc|oy|ab)\.?$/i, '').trim() || s; if (x.length > 5 && x === x.toUpperCase()) x = x.toLowerCase().replace(/(^|[\s\-/&.])([a-z\u00c0-\u017f])/g, (m, a, b) => a + b.toUpperCase()); return x.slice(0, 60); };

// ---- şehir: Cloudflare adları çoğu zaman Türkçe harfsiz verir (Izmit). İl adları haritadan, ilçeler buradan düzelir.
const ILCE = 'Adapazarı Serdivan Erenler Arifiye Hendek Akyazı Karasu Sapanca Geyve İzmit Gebze Gölcük Körfez Derince Darıca Çayırova Dilovası Kartepe Başiskele Karamürsel Kandıra Kadıköy Üsküdar Ümraniye Beşiktaş Şişli Bakırköy Beyoğlu Fatih Esenyurt Küçükçekmece Büyükçekmece Bağcılar Bahçelievler Pendik Kartal Maltepe Ataşehir Sancaktepe Sultanbeyli Sultangazi Sarıyer Eyüpsultan Gaziosmanpaşa Esenler Başakşehir Avcılar Beylikdüzü Arnavutköy Çatalca Silivri Şile Tuzla Çekmeköy Zeytinburnu Kağıthane Güngören Bayrampaşa Beykoz Çankaya Keçiören Yenimahalle Mamak Etimesgut Sincan Altındağ Pursaklar Gölbaşı Polatlı Bornova Karşıyaka Buca Konak Bayraklı Çiğli Gaziemir Karabağlar Torbalı Menemen Aliağa Ödemiş Çeşme Urla Bergama Tire Menderes Nilüfer Osmangazi Yıldırım İnegöl Gemlik Mudanya Karacabey Gürsu Orhangazi Muratpaşa Kepez Konyaaltı Alanya Manavgat Serik Kumluk Finike Seyhan Çukurova Yüreğir Ceyhan Kozan Selçuklu Meram Karatay Ereğli Akşehir Seydişehir Odunpazarı Tepebaşı Tarsus Yenişehir Mezitli Toroslar Akdeniz Erdemli Silifke Şahinbey Şehitkamil Nizip Çorlu Çerkezköy Süleymanpaşa Kapaklı Ergene Lüleburgaz Bandırma Edremit Ayvalık Gönen Burhaniye Bodrum Fethiye Marmaris Milas Menteşe Ortaca Dalaman Kuşadası Nazilli Söke Didim Efeler Pamukkale Merkezefendi Turgutlu Akhisar Salihli Soma Alaşehir Yunusemre Şehzadeler Ortahisar Akçaabat Of Atakum İlkadım Canik Bafra Çarşamba Terme Altınordu Ünye Fatsa Bulancak Talas Kocasinan Melikgazi Develi İskenderun Antakya Defne Dörtyol Samandağ Kırıkhan Onikişubat Dulkadiroğlu Elbistan Battalgazi Yeşilyurt Eyyübiye Haliliye Karaköprü Siverek Viranşehir Kızıltepe Midyat Nusaybin Bağlar Kayapınar Sur Bismil İpekyolu Tuşba Erciş Doğubayazıt Patnos Tatvan Cizre Silopi Yüksekova Zile Turhal Erbaa Niksar Merzifon Suluova Boyabat Safranbolu Karadenizereğli Çaycuma Alaplı Akçakoca Gerede Bozüyük Tavşanlı Simav Dinar Sandıklı Bolvadin Eğirdir Yalvaç Bucak Çan Biga Gelibolu Keşan Uzunköprü İpsala Ürgüp Avanos Göreme'.split(' ');
let sehirler = null;
export function sehirAdi(ham, il, iller) {   // iller: { '41': 'Kocaeli', … }
  if (!sehirler) { sehirler = new Map(ILCE.map((x) => [duz(x), x])); }
  const k = duz(ham), ilAd = iller && iller[il];
  if (!ham) return ilAd || '';
  if (ilAd && k === duz(ilAd)) return ilAd;
  if (il && sehirler.has(k)) return sehirler.get(k);
  if (il && iller) for (const a of Object.values(iller)) if (duz(a) === k) return a;
  return String(ham).slice(0, 60);
}
const DIS = { munich: 'Münih', vienna: 'Viyana', zurich: 'Zürih', cologne: 'Köln', london: 'Londra', warsaw: 'Varşova', singapore: 'Singapur', baku: 'Bakü', athens: 'Atina', rome: 'Roma', milan: 'Milano', brussels: 'Brüksel', copenhagen: 'Kopenhag', moscow: 'Moskova', bucharest: 'Bükreş', belgrade: 'Belgrad', sofia: 'Sofya', budapest: 'Budapeşte', prague: 'Prag', lisbon: 'Lizbon', cairo: 'Kahire', beirut: 'Beyrut', geneva: 'Cenevre', thessaloniki: 'Selanik', sydney: 'Sidney', skopje: 'Üsküp', sarajevo: 'Saraybosna', nicosia: 'Lefkoşa', kyiv: 'Kiev', dusseldorf: 'Düsseldorf', nuremberg: 'Nürnberg', frankfurtammain: 'Frankfurt', tehran: 'Tahran', baghdad: 'Bağdat', tbilisi: 'Tiflis', tashkent: 'Taşkent', seoul: 'Seul', newyorkcity: 'New York' };
export const disSehir = (ham) => DIS[duz(ham)] || String(ham || '').slice(0, 60);

const ulkeler = typeof Intl !== 'undefined' && Intl.DisplayNames ? new Intl.DisplayNames(['tr'], { type: 'region' }) : null;
const KISA = { US: 'ABD', AE: 'BAE', XX: 'Bilinmeyen ülke', T1: 'Tor ağı' };
export function ulkeAdi(k) { if (!k) return 'Bilinmeyen ülke'; if (KISA[k]) return KISA[k]; try { return (ulkeler && ulkeler.of(k)) || k; } catch (e) { return k; } }

export const sureYaz = (s) => { s = Math.round(s || 0); return s < 60 ? s + ' sn' : s >= 3600 ? Math.floor(s / 3600) + ' sa ' + Math.round(s % 3600 / 60) + ' dk' : Math.floor(s / 60) + ' dk' + (s % 60 ? ' ' + s % 60 + ' sn' : ''); };

// ---- kimliksiz toplam: 30 günü dolan ziyaretler silinmeden önce buna indirgenir: sayılar gün gün, sayfa/kaynak/yer/cihaz dağılımı ay ay (az ziyaretli bir gün tek kişiyi anlatmasın). Ziyaret: { yol: [sayfa…], sure, ders, kaynak, yer, cihaz }
export function ozetle(l) {
  const o = { z: 0, s: 0, d: 0, cv: 0, ders: 0, p: {}, k: {}, y: {}, c: {} }, art = (m, k) => { if (k) m[k] = (m[k] || 0) + 1; };
  for (const v of l) { o.z++; o.s += v.yol.length; o.d += v.sure; o.cv += v.yol.includes('/cv.html') ? 1 : 0; o.ders += v.ders ? 1 : 0; for (const p of v.yol) art(o.p, p); art(o.k, v.kaynak); art(o.y, v.yer); art(o.c, v.cihaz); }
  return o;
}
const parca = (o, dagilim) => Object.fromEntries(Object.entries(o).filter(([, v]) => (typeof v !== 'number') === dagilim));
export const eskiYaz = (gun, l) => { const o = ozetle(l); return [[gun, parca(o, false)], [gun.slice(0, 7), parca(o, true)]]; };
export function birlestir(l) { const o = ozetle([]); for (const x of l) for (const k of Object.keys(o)) if (typeof o[k] === 'number') o[k] += x[k] || 0; else for (const [a, n] of Object.entries(x[k] || {})) o[k][a] = (o[k][a] || 0) + n; return o; }
