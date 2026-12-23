// Garage — kişiselleştirme kütüphanesi (tarayıcıda "Garajını kur" sihirbazı, Node'da scripts/sablon.mjs ve scripts/kisisellestir.mjs kullanır).
// Bir garajın kimliğini (ad, kullanıcı adı, e-posta, şehir, şirket, unvan, okul…) bir başkasınınkiyle değiştirmek için
// "eski metin → yeni metin" eşlemesi üretir ve dosyalara uygular. Türkçe ekler (Emre'nin / Deniz'in, Çuhadar'ın / Yılmaz'ın) ünlü uyumuna göre çekilir.
(function (root) {
  'use strict';
  const VOWELS = 'aeıioöuüAEIİOÖUÜ';
  const lastVowel = (w) => { for (let i = w.length - 1; i >= 0; i--) if (VOWELS.includes(w[i])) return w[i].toLocaleLowerCase('tr'); return 'e'; };
  const endsVowel = (w) => VOWELS.includes(w[w.length - 1]);
  // Ünlü uyumu: büyük (a/e) ve küçük (ı/i/u/ü)
  const big = (w) => ('aıou'.includes(lastVowel(w)) ? 'a' : 'e');
  const small = (w) => ({ a: 'ı', ı: 'ı', e: 'i', i: 'i', o: 'u', u: 'u', ö: 'ü', ü: 'ü' }[lastVowel(w)] || 'i');
  const HARD = 'çfhkpsştÇFHKPSŞT';
  const sfx = {
    gen: (w) => (endsVowel(w) ? 'n' : '') + small(w) + 'n',                          // -(n)ın: Emre'nin, Çuhadar'ın
    acc: (w) => (endsVowel(w) ? 'y' : '') + small(w),                                // -(y)ı: Emre'yi, Can'ı
    dat: (w) => (endsVowel(w) ? 'y' : '') + big(w),                                  // -(y)a: Emre'ye, Can'a
    loc: (w) => (HARD.includes(w[w.length - 1]) ? 't' : 'd') + big(w),              // -da/-de/-ta/-te
    abl: (w) => (HARD.includes(w[w.length - 1]) ? 't' : 'd') + big(w) + 'n'          // -dan/-den/-tan/-ten
  };
  const AP = ['’', "'"];
  const up = (s) => String(s).toLocaleUpperCase('tr');

  // Kişinin kimlik bilgisinden sitede geçen tüm biçimleri çıkar
  function forms(k) {
    const out = [];
    const add = (key, val) => { if (val != null && String(val).length) out.push([key, String(val)]); };
    const ad = k.ad || '', ilk = k.ilk_ad || ad.split(' ')[0] || '', soyad = ad.split(' ').slice(1).join(' ') || ad;
    for (const a of AP) {
      for (const [n, f] of Object.entries(sfx)) {
        add('ad' + a + n, ad + a + f(soyad));
        add('AD' + a + n, up(ad) + a + up(f(soyad)));
        add('soyad' + a + n, soyad + a + f(soyad));
        add('SOYAD' + a + n, up(soyad) + a + up(f(soyad)));
        add('ilk' + a + n, ilk + a + f(ilk));
      }
    }
    add('ad', ad); add('AD', up(ad));
    const gh = k.github || '';
    add('repo', gh + '/' + gh + '.github.io');
    add('site', (k.site || (gh.toLowerCase() + '.github.io')).replace(/^https?:\/\//, '').replace(/\/$/, ''));
    add('github', gh); add('github_lc', gh.toLowerCase());
    add('eposta', k.eposta);
    add('linkedin', k.linkedin);
    if (k.linkedin) {
      try { add('linkedin_enc', encodeURI(decodeURI(k.linkedin))); } catch (e) { /* bozuk adres */ }
      const h = decodeURIComponent((k.linkedin.match(/\/in\/([^/?#]+)/) || [])[1] || '');
      add('linkedin_etiket', h.replace(/-[0-9a-f]{6,}$/i, ''));
      add('linkedin_kimlik', h);
    }
    add('sehir', k.sehir); add('SEHIR', k.sehir && up(k.sehir));
    add('ilk', ilk);
    add('kisa', k.kisa || ilk.toLocaleLowerCase('tr').replace(/[^a-z0-9]/g, '') || 'ben');
    return out;
  }

  // İçerikteki metin yapraklarını yollarıyla listele
  function leaves(obj, path, out) {
    if (obj == null) return out;
    if (typeof obj === 'string') { out.push([path, obj]); return out; }
    if (Array.isArray(obj)) { obj.forEach((v, i) => leaves(v, path + '[' + i + ']', out)); return out; }
    if (typeof obj === 'object') Object.keys(obj).forEach((k) => { if (k[0] !== '_') leaves(obj[k], path + '.' + k, out); });
    return out;
  }

  // eski → yeni eşlemesi. from/to: { kisi, profile, education, experience } (icerik.json biçimi)
  function mapping(from, to) {
    const pairs = new Map();
    // boş hedef: eski metin kalır (ör. LinkedIn yazılmadıysa bağlantı silinmez)
    const set = (a, b) => { if (!a || b == null || b === '' || a === b || a.length < 3) return; if (!pairs.has(a)) pairs.set(a, b); };
    const fa = new Map(forms(from.kisi || {})), fb = new Map(forms(to.kisi || {}));
    // tek başına geçen ilk ad ve kısa ad ("emre") sadece kelime sınırında değişir: emre@garage, /api/emre, "get to know Emre"
    const words = [];
    for (const k of ['kisa', 'ilk']) { if (fa.get(k) && fb.get(k) && fa.get(k) !== fb.get(k)) words.push([fa.get(k), fb.get(k)]); fa.delete(k); fb.delete(k); }
    for (const [key, val] of fa) set(val, fb.get(key));
    // sadece kimlik yaprakları: unvan, ekip, şirket, konum, okul, bölüm (CV maddeleri değil); büyük harf biçimleri de
    const pick = (o) => leaves({ p: o.profile && { role: o.profile.role, team: o.profile.team, company: o.profile.company, location: o.profile.location },
      e: (o.education || []).map((x) => ({ school: x.school, field: x.field })), x: (o.experience || []).map((x) => ({ company: x.company, role: x.role, team: x.team })) }, '', []);
    const lb = new Map(pick(to));
    for (const [p, v] of pick(from)) {
      if (v.length < 4 || /^\d/.test(v) || !lb.get(p)) continue;
      set(v, lb.get(p)); set(up(v), up(lb.get(p)));
    }
    // en uzun önce: "Emre Çuhadar’ın" "Emre Çuhadar"dan önce değişsin
    const list = Array.from(pairs.entries()).sort((a, b) => b[0].length - a[0].length);
    list.words = words;
    return list;
  }

  // Tek geçişte değiştir: bir değişikliğin çıktısı ikinci kez değişmez
  function apply(text, map) {
    const words = map.words || [];
    if (!map.length && !words.length) return text;
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = map.map(([a]) => esc(a)).concat(words.map(([a]) => '(?<![\\p{L}\\p{N}_-])' + esc(a) + '(?![\\p{L}\\p{N}_])'));
    const dict = new Map(map.concat(words));
    return text.replace(new RegExp(parts.join('|'), 'gu'), (m) => dict.get(m));
  }

  const TEXT_EXT = /\.(html|css|js|mjs|json|md|xml|yml|yaml|txt|webmanifest|svg|cs|razor|csproj|props)$/i;
  const api = { forms, mapping, apply, sfx, TEXT_EXT, up };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.GarageKisilik = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
