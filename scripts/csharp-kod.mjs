// Garage — C# Laboratuvarı'nın kod kutuları. csharp.html'de görünen kod ayrı yazılmaz: csharp/ içindeki dosyalarda
// "#region ad … #endregion" arasında duran, yani gerçekten çalışan satırlardır. build.mjs her derlemede sayfaya yerleştirir.
// Yorumlar iki dillidir:  // Türkçesi | English
//   "// | English" yalnız İngilizcede görünür, "|" olmayan bir yorum yalnız Türkçede.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const EN_UZUN = 108;   // laboratuvarın kod kutusunda yana kaydırmadan sığan sütun sayısı
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Derslerdeki kodla aynı boyama sınıfları: tk-c yorum, tk-s metin, tk-n sayı, tk-f işlev, tk-k anahtar sözcük, tk-t tür
const RX = new RegExp([
  '(?<c>//[^\\n]*|^ *#[^\\n]*)', '(?<s>\\$?"""[\\s\\S]*?"""|\\$?"(?:[^"\\\\\\n]|\\\\.)*"|\'(?:[^\'\\\\\\n]|\\\\.)*\')', '(?<n>\\b\\d[\\d_]*(?:\\.\\d+)?\\b)',
  '(?<f>(?<=\\.)[A-Za-z_]\\w*(?=\\s*[(<]))',
  '(?<k>\\b(?:var|new|using|return|if|else|await|async|public|private|protected|internal|static|sealed|readonly|class|record|struct|delegate|string|int|long|double|bool|object|true|false|null|for|foreach|while|switch|yield|in|out|is|not|this|void|try|catch|finally|throw|get|set)\\b)',
  '(?<t>\\b[A-Z][A-Za-z0-9]+\\b)'].join('|'), 'gm');
const boya = (kod) => {
  let out = '', i = 0;
  for (const m of kod.matchAll(RX)) {
    const tur = Object.keys(m.groups).find((k) => m.groups[k] != null);
    out += esc(kod.slice(i, m.index)) + '<span class="tk-' + tur + '">' + esc(m[0]) + '</span>';
    i = m.index + m[0].length;
  }
  return out + esc(kod.slice(i));
};

let BOLGE = null;
function oku() {
  BOLGE = new Map();
  const gez = (d) => readdirSync(d).forEach((ad) => {
    const yol = join(d, ad);
    if (/^(bin|obj|\.yayin)$/.test(ad)) return;
    if (statSync(yol).isDirectory()) { gez(yol); return; }
    if (!/\.(cs|razor)$/.test(ad)) return;
    let bolge = null, l = [];
    for (const satir of readFileSync(yol, 'utf8').split(/\r?\n/)) {
      const m = satir.match(/^\s*#region\s+([\w-]+)/);
      if (m) { bolge = m[1]; l = []; } else if (/^\s*#endregion/.test(satir)) { if (bolge) BOLGE.set(bolge, { dosya: ad, satirlar: l }); bolge = null; } else if (bolge) l.push(satir);
    }
  });
  gez('csharp');
}
function dilde(satirlar, dil) {
  const l = [];
  for (const s of satirlar) {
    const m = s.match(/^((?:[^"/]|"(?:[^"\\]|\\.)*"|\/(?!\/))*)\/\/ ?(.*)$/);
    if (!m) { l.push(s.trimEnd()); continue; }
    const [tr, en] = m[2].startsWith('| ') ? ['', m[2].slice(2)] : m[2].includes(' | ') ? m[2].split(' | ') : [m[2], ''];
    const yorum = (dil === 'en' ? en : tr).trim();
    if (yorum) l.push(m[1] + '// ' + yorum); else if (m[1].trim()) l.push(m[1].trimEnd());
  }
  const dolu = l.filter((x) => x.trim()), bosluk = Math.min(...dolu.map((x) => x.match(/^ */)[0].length));
  return l.map((x) => x.slice(bosluk)).join('\n').trim();
}

// <div class="ders-pre" data-cs-kod="di-kayit">…<code>…</code>: içini ilgili #region'dan doldur
export function kodYerlestir(html, sayfa, err, warn) {
  if (!html.includes('data-cs-kod="')) return html;
  if (!BOLGE) oku();
  return html.replace(/(<div class="ders-pre" data-cs-kod="([\w-]+)">[\s\S]*?<code)(?: data-en="[^"]*")?>[\s\S]*?<\/code>/g, (tum, bas, ad) => {
    const b = BOLGE.get(ad);
    if (!b) { err(`${sayfa}: csharp/ içinde "#region ${ad}" yok`); return tum; }
    const tr = dilde(b.satirlar, 'tr'), en = dilde(b.satirlar, 'en');
    for (const [dil, kod] of [['tr', tr], ['en', en]]) kod.split('\n').forEach((s) => { if (s.length > EN_UZUN) warn(`${b.dosya} · ${ad} (${dil}): ${s.length} sütunluk satır kod kutusuna sığmıyor → ${s.trim().slice(0, 60)}…`); });
    return bas + (en !== tr ? ' data-en="' + attr(boya(en)) + '"' : '') + '>' + boya(tr) + '</code>';
  });
}
