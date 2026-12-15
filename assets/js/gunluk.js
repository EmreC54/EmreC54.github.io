// Garage — garaj günlüğü (gunluk.js): bu sitede neler değişti. Seyir Defteri'nde, yazıların altında.
// Kaynak: yayında scripts/canli.mjs'in yazdığı /api/gunluk.json (birleştirilen pull request'ler: başlık, tarih, özet,
// öne çıkanlar ve açıklamanın kendisi; PR'sız depolarda son commit'ler). Açıklama Markdown'dır ve blog.js'in güvenli
// çeviricisiyle gösterilir (HTML kaçırılır, yalnızca güvenli bağlantılar). Otomatik bakım kayıtları (Dependabot) aynı
// günde toplanıp tek satır olur.
(() => {
  const G = window.GARAGE;
  const list = document.getElementById('gunlukList'), more = document.getElementById('gunlukMore');
  if (!G || !list) return;
  const esc = G.esc, ILK = 8;
  let data, hepsi = false;   // data: undefined = yükleniyor, null = yok
  const loc = () => (G.lang() === 'en' ? 'en-GB' : 'tr-TR');
  const tarih = (iso) => new Date(iso).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' });
  const md = (s) => (G.blog && G.blog.render ? G.blog.render(String(s || '')).html : '<p>' + esc(s) + '</p>');

  function grupla(kayitlar) {
    const out = [];
    for (const k of kayitlar) {
      const gun = String(k.tarih).slice(0, 10), son = out[out.length - 1];
      if (k.bot && son && son.bakim && son.gun === gun) son.ogeler.push(k);
      else if (k.bot) out.push({ bakim: true, gun, tarih: k.tarih, ogeler: [k] });
      else out.push(k);
    }
    return out;
  }
  function satir(k) {
    if (k.bakim) {
      return '<li class="g-kayit g-bakim"><time datetime="' + esc(k.tarih) + '">' + esc(tarih(k.tarih)) + '</time><div class="g-govde">' +
        '<h3>' + esc(G.t('Bakım: yayın araçları güncellendi', 'Maintenance: build tools updated')) + ' <span class="g-no">' + k.ogeler.length + '</span></h3>' +
        '<details><summary>' + esc(G.t('Neler güncellendi', 'What was updated')) + '</summary><ul class="g-bakim-l">' +
        k.ogeler.map((o) => '<li><a href="' + esc(o.url) + '" target="_blank" rel="noopener">' + esc(o.baslik.replace(/^Yayın araçları\s*/, '')) + '</a> <span class="g-no">#' + esc(o.n) + '</span></li>').join('') +
        '</ul></details></div></li>';
    }
    const no = k.tur === 'commit' ? k.n : '#' + k.n;
    return '<li class="g-kayit"><time datetime="' + esc(k.tarih) + '">' + esc(tarih(k.tarih)) + '</time><div class="g-govde">' +
      '<h3><a href="' + esc(k.url) + '" target="_blank" rel="noopener">' + esc(k.baslik) + '</a> <span class="g-no">' + esc(no) + '</span></h3>' +
      (k.ozet ? '<p class="g-ozet">' + esc(k.ozet) + '</p>' : '') +
      (k.basliklar && k.basliklar.length ? '<ul class="g-etiket">' + k.basliklar.map((b) => '<li>' + esc(b) + '</li>').join('') + '</ul>' : '') +
      (k.govde ? '<details><summary>' + esc(G.t('Ayrıntılar', 'Details')) + '</summary><div class="prose g-md">' + md(k.govde) + '</div></details>' : '') +
      '</div></li>';
  }
  function render() {
    if (data === undefined) return;
    if (data === null) { list.innerHTML = '<li class="g-bos">' + esc(G.t('Günlük henüz yok: yayında GitHub’dan kendiliğinden üretilir.', 'No log yet: it is generated from GitHub at deploy.')) + '</li>'; more.hidden = true; return; }
    const g = grupla(data.kayitlar || []);
    if (!g.length) { list.innerHTML = '<li class="g-bos">' + esc(G.t('Henüz kayıt yok.', 'No entries yet.')) + '</li>'; more.hidden = true; return; }
    list.innerHTML = (hepsi ? g : g.slice(0, ILK)).map(satir).join('');
    more.hidden = g.length <= ILK;
    more.textContent = hepsi ? G.t('Daha az göster', 'Show fewer') : G.t('Tümünü göster (' + g.length + ')', 'Show all (' + g.length + ')');
    more.setAttribute('aria-expanded', String(hepsi));
  }
  more.addEventListener('click', () => { hepsi = !hepsi; render(); if (!hepsi) document.getElementById('gunluk').scrollIntoView({ block: 'start' }); });
  fetch('api/gunluk.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
    .then((d) => { data = d && d.status === 'ok' ? d : null; if (d && d.status === 'off') { document.getElementById('gunluk').hidden = true; return; } render(); });
  document.addEventListener('garage:lang', render);
})();
