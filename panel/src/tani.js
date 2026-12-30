// Tarayıcının kendini tanıttığı satırdan (User-Agent) cihaz, sistem ve tarayıcı adı. Satırın kendisi saklanmaz.
const BOT = /bot\b|bot[/;]|crawl|spider|slurp|facebookexternalhit|embedly|preview|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|scan|curl|wget|python|java\/|axios|node-fetch|undici|go-http|okhttp|libwww|phantom|puppeteer|playwright|selenium|archiver|feed|validator/i;
const TARAYICI = [
  [/LinkedInApp/, 'LinkedIn uygulaması'], [/Instagram/, 'Instagram uygulaması'], [/FBAN|FBAV|FB_IAB/, 'Facebook uygulaması'], [/Twitter/, 'X uygulaması'], [/\bGSA\//, 'Google uygulaması'],
  [/Edg(A|iOS)?\//, 'Edge'], [/OPR\/|OPiOS|Opera/, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'], [/YaBrowser/, 'Yandex Browser'], [/Vivaldi/, 'Vivaldi'], [/DuckDuckGo/, 'DuckDuckGo'], [/MiuiBrowser/, 'Mi Browser'], [/HuaweiBrowser/, 'Huawei Browser'],
  [/Firefox\/|FxiOS/, 'Firefox'], [/CriOS|Chrome\/|Chromium/, 'Chrome'], [/Version\/[\d.]+.*Safari/, 'Safari'], [/AppleWebKit/, 'Safari']
];
export function tani(ua, dokunma, otomatik) {
  const u = String(ua || '');
  const ipad = /iPad/.test(u) || (/Macintosh/.test(u) && dokunma);   // iPad'deki Safari kendini Mac diye tanıtır
  const sis = ipad ? 'iPadOS' : /iPhone|iPod/.test(u) ? 'iOS' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /CrOS/.test(u) ? 'ChromeOS' : /Mac OS X|Macintosh/.test(u) ? 'macOS' : /Linux|X11/.test(u) ? 'Linux' : 'Bilinmiyor';
  const cihaz = ipad || (/Android/.test(u) && !/Mobile/.test(u)) || /Tablet/.test(u) ? 'Tablet' : /Mobi|iPhone|iPod/.test(u) ? 'Telefon' : 'Bilgisayar';
  const t = TARAYICI.find((x) => x[0].test(u));
  return { cihaz, sis, tar: t ? t[1] : 'Bilinmiyor', bot: otomatik || !u || BOT.test(u) ? 1 : 0 };
}
// IP yalnız burada, bir iz hesaplamak için kullanılır. IPv6'da son yarı cihazda sık değişir, ilk dört öbek alınır.
export function ipKok(ip) {
  const s = String(ip || ''); if (!s.includes(':')) return s;
  const [a, b] = s.split('::'), sol = a ? a.split(':') : [], sag = b ? b.split(':') : [];
  const h = s.includes('::') ? [...sol, ...Array(Math.max(0, 8 - sol.length - sag.length)).fill('0'), ...sag] : sol;
  return h.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '').toLowerCase()).join(':');
}
