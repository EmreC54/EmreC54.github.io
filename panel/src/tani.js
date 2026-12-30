// Panele giren cihazın okunur adı: tarayıcının kendini tanıttığı satırdan (User-Agent) tür, sistem ve tarayıcı. Satırın kendisi saklanmaz.
const TARAYICI = [
  [/Edg(A|iOS)?\//, 'Edge'], [/OPR\/|OPiOS|Opera/, 'Opera'], [/SamsungBrowser/, 'Samsung Internet'], [/YaBrowser/, 'Yandex Browser'], [/Vivaldi/, 'Vivaldi'], [/DuckDuckGo/, 'DuckDuckGo'], [/MiuiBrowser/, 'Mi Browser'], [/HuaweiBrowser/, 'Huawei Browser'],
  [/Firefox\/|FxiOS/, 'Firefox'], [/CriOS|Chrome\/|Chromium/, 'Chrome'], [/Version\/[\d.]+.*Safari/, 'Safari'], [/AppleWebKit/, 'Safari']
];
export function tani(ua) {
  const u = String(ua || ''), ipad = /iPad/.test(u);
  const sis = ipad ? 'iPadOS' : /iPhone|iPod/.test(u) ? 'iOS' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /CrOS/.test(u) ? 'ChromeOS' : /Mac OS X|Macintosh/.test(u) ? 'macOS' : /Linux|X11/.test(u) ? 'Linux' : 'Bilinmiyor';
  const cihaz = ipad || (/Android/.test(u) && !/Mobile/.test(u)) || /Tablet/.test(u) ? 'Tablet' : /Mobi|iPhone|iPod/.test(u) ? 'Telefon' : 'Bilgisayar';
  const t = TARAYICI.find((x) => x[0].test(u));
  return { cihaz, sis, tar: t ? t[1] : 'Bilinmiyor' };
}
