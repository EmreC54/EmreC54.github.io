// Garage — haftalık rapor (rapor.js). Veriyi scripts/canli.mjs yayında üretir (/api/haftalik.json); burası seçilen haftayı çizer.
// Hafta adresle seçilebilir: rapor.html#2026-51. Açılışta son biten hafta gelir. "Sunum" seçili haftayı slaytlara çevirir
// (sunum.js, derslerle aynı gösterici), "Markdown kopyala" aynı özeti yapıştırılabilir metin olarak verir.
(() => {
  'use strict';
  const G = window.GARAGE;
  const $ = (s, r) => (r || document).querySelector(s);
  const T = (tr, en) => G.t(tr, en), esc = G.esc;
  const kok = $('#rapor');
  if (!kok) return;
  const EN = () => G.lang() === 'en', AZ = 20;   // bu kadar ölçümün altında hız yorumlanmaz
  let V = null, S = 0;                           // veri, seçili haftanın sırası (0 = en yeni)

  // ------------------------------------------------------------------ biçimler
  const TZ = () => (V && V.timeZone) || G.timeZone;
  const AY = { tr: ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'], en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] };
  const parca = (g) => g.split('-').map(Number);
  function aralik(h, kisa) {   // "14–20 Aralık 2026", "30 Kasım – 6 Aralık 2026"
    const [y1, m1, d1] = parca(h.bas), [y2, m2, d2] = parca(h.son), a = AY[EN() ? 'en' : 'tr'], ay = (m) => (kisa ? a[m - 1].slice(0, 3) : a[m - 1]);
    if (kisa) return d1 + ' ' + ay(m1);
    if (m1 === m2) return d1 + '–' + d2 + ' ' + ay(m2) + ' ' + y2;
    return d1 + ' ' + ay(m1) + (y1 !== y2 ? ' ' + y1 : '') + ' – ' + d2 + ' ' + ay(m2) + ' ' + y2;
  }
  const an = (t) => new Date(t).toLocaleString(EN() ? 'en-GB' : 'tr-TR', { timeZone: TZ(), day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(',', '');
  const gun = (g) => { const [, m, d] = parca(g); return d + ' ' + AY[EN() ? 'en' : 'tr'][m - 1].slice(0, 3); };
  const sayi = (n) => n.toLocaleString(EN() ? 'en-GB' : 'tr-TR');
  const yuzde = (k) => (EN() ? sayi(Math.round(k * 1000) / 10) + '%' : '%' + sayi(Math.round(k * 1000) / 10));
  function sure(dk) {
    dk = Math.round(dk);
    if (dk < 1) return T('1 dk’dan az', 'under 1 min');
    const g = Math.floor(dk / 1440), s = Math.floor((dk % 1440) / 60), d = dk % 60;
    return [g && g + T(' gün', ' d'), s && s + T(' sa', ' h'), !g && d && d + T(' dk', ' min')].filter(Boolean).join(' ');
  }
  const saniye = (s) => { s = Math.round(s); return s < 60 ? s + T(' sn', ' s') : Math.floor(s / 60) + T(' dk', ' min') + (s % 60 ? ' ' + (s % 60) + T(' sn', ' s') : ''); };
  const dkFark = (a, b) => (new Date(b) - new Date(a)) / 60000;
  const cogul = (n, bir, cok) => (n === 1 ? bir : cok);

  // ------------------------------------------------------------------ haftanın özeti: ekran, Markdown ve sunum aynı sayıları kullanır
  function ozet(h, once) {
    const dg = h.degisiklik, hatali = dg.filter((d) => d.hata).length, k = h.kontrol, dus = h.olaylar.filter((o) => o.duzeldi).map((o) => dkFark(o.tarih, o.duzeldi));
    const gecen = (v) => (once && h.bitti ? T('önceki hafta ', 'previous week ') + v : h.bitti ? '' : T('hafta sürüyor', 'week in progress'));
    const X = {
      Deg: { v: sayi(dg.length), a: once && h.bitti ? gecen(sayi(once.degisiklik.length)) : gecen('') },
      Sure: h.sure == null ? { v: '—', a: T('yayına çıkan değişiklik yok', 'nothing shipped') } : { v: sure(h.sure), a: [dg.length === 1 ? T('tek değişiklik', 'a single change') : T('ilk commit’ten canlıya, ' + dg.length + ' değişiklik', 'first commit to live, ' + dg.length + ' changes'), once && h.bitti && once.sure != null ? gecen(sure(once.sure)) : ''].filter(Boolean).join(' · ') },
      Hat: h.hat == null ? { v: '—', a: '' } : { v: saniye(h.hat), a: T('birleştirmeden canlıya', 'from merge to live') },
      Hata: !dg.length ? { v: '—', a: '' } : { v: yuzde(hatali / dg.length), a: T(dg.length + ' değişiklikten ' + hatali, hatali + ' of ' + dg.length + ' changes'), kotu: hatali > 0 },
      Donus: !h.olaylar.length ? { v: T('olay yok', 'no incidents'), a: T('takılan yayın ya da kontrol olmadı', 'no deploy or check broke'), az: true } : { v: dus.length ? sure(dus.reduce((a, b) => a + b, 0) / dus.length) : T('sürüyor', 'ongoing'), a: T(h.olaylar.length + ' olay', h.olaylar.length + cogul(h.olaylar.length, ' incident', ' incidents')) + (dus.length && dus.length < h.olaylar.length ? T(', ' + (h.olaylar.length - dus.length) + ' tanesi sürüyor', ', ' + (h.olaylar.length - dus.length) + ' still open') : '') },
      Kontrol: !k.n ? { v: '—', a: T('bu hafta kontrol yok', 'no checks this week') } : { v: k.gecen + '<small>/' + k.n + '</small>', a: T('duman testi geçti', 'smoke tests passed'), kotu: k.gecen < k.n },
      Hiz: !h.hiz ? { v: '—', a: T('ölçüm yok', 'not measured') } : h.hiz.n < AZ ? { v: T('az veri', 'too little data'), a: T(h.hiz.n + ' ölçüm; ' + AZ + '’nin altında yorum yok', h.hiz.n + cogul(h.hiz.n, ' measurement', ' measurements') + '; none read below ' + AZ), az: true } : { v: sayi(h.hiz.p75) + '<small> ms</small>', a: T(h.hiz.n + ' ölçüm', h.hiz.n + ' measurements') },
      Ziyaret: h.hatali == null ? { v: '—', a: T('ölçüm yok', 'not measured') } : { v: sayi(h.hatali), a: T('sitenin kendi kodunda hata görülen', 'where the site’s own code failed'), kotu: h.hatali > 0 }
    };
    // Cümle: yalnız kayıtlardan çıkan şeyler, yorum yok
    const c = [];
    if (!dg.length) c.push(T(h.bitti ? 'Bu hafta yayına çıkan bir değişiklik yok.' : 'Bu hafta henüz yayına çıkan bir değişiklik yok.', h.bitti ? 'Nothing shipped this week.' : 'Nothing has shipped yet this week.'));
    else if (dg.length === 1) c.push(T('<b>Bir değişiklik</b> yayına çıktı; ilk commit’ten <b>' + sure(h.sure) + '</b> sonra canlıdaydı.', '<b>One change</b> shipped; it was live <b>' + sure(h.sure) + '</b> after its first commit.'));
    else c.push(T('<b>' + dg.length + ' değişiklik</b> yayına çıktı; yarısı ilk commit’ten en geç <b>' + sure(h.sure) + '</b> sonra canlıdaydı.', '<b>' + dg.length + ' changes</b> shipped; half of them were live within <b>' + sure(h.sure) + '</b> of their first commit.'));
    if (h.olaylar.length) c.push(T(h.olaylar.length === 1 ? 'Bir iş takıldı' : h.olaylar.length + ' iş takıldı', h.olaylar.length === 1 ? 'One job broke' : h.olaylar.length + ' jobs broke') + (dus.length === h.olaylar.length ? T(h.olaylar.length === 1 ? ' ve ' + sure(dus[0]) + ' sonra düzeldi.' : '; hepsi düzeldi.', h.olaylar.length === 1 ? ' and recovered ' + sure(dus[0]) + ' later.' : '; all recovered.') : '.'));
    if (k.n) c.push(k.gecen === k.n ? T('<b>' + k.n + ' canlı kontrolün</b> hepsi geçti.', 'All <b>' + k.n + ' live checks</b> passed.') : T(k.n + ' canlı kontrolün <b>' + (k.n - k.gecen) + ' tanesi</b> takıldı.', '<b>' + (k.n - k.gecen) + '</b> of ' + k.n + ' live checks failed.'));
    return { X, cumle: c.join(' ') };
  }
  const AD = { Deg: ['Yayına çıkan değişiklik', 'Changes shipped'], Sure: ['Değişiklik süresi (ortanca)', 'Change lead time (median)'], Hat: ['Yayın hattı (ortanca)', 'Pipeline (median)'], Hata: ['Değişiklik hata oranı', 'Change fail rate'],
    Donus: ['Takılınca düzelme süresi', 'Time to recover'], Kontrol: ['Canlı kontroller', 'Live checks'], Hiz: ['Açılış hızı (LCP, p75)', 'Loading speed (LCP, p75)'], Ziyaret: ['Hatalı ziyaret', 'Visits with an error'] };
  const kimlik = (h) => h.yil + '-' + h.no;
  const adres = (h) => (G.site || location.origin) + '/rapor.html#' + kimlik(h);
  const duz = (s) => s.replace(/<[^>]+>/g, '');

  // ------------------------------------------------------------------ çizim
  function serit() {
    const enCok = Math.max(1, ...V.haftalar.map((h) => h.degisiklik.length));
    $('#raporSerit').innerHTML = V.haftalar.slice(0, 12).map((h, i) => '<button type="button" data-i="' + i + '" class="' + (h.bitti ? '' : 'surer') + '" aria-pressed="' + (i === S) + '" aria-label="' +
      esc(aralik(h) + ': ' + h.degisiklik.length + T(' değişiklik', cogul(h.degisiklik.length, ' change', ' changes')) + (h.bitti ? '' : T(', sürüyor', ', in progress'))) + '"><b aria-hidden="true">' + h.degisiklik.length + '</b><i style="--h:' + (h.degisiklik.length / enCok).toFixed(3) + '" aria-hidden="true"></i><span aria-hidden="true">' + aralik(h, true) + '</span></button>').reverse().join('');
  }
  function gantt(h) {
    const kutu = $('#raporDegisiklik'), t0 = Date.parse(h.bas + 'T00:00:00Z'), hafta = 7 * 864e5;
    // Hafta içindeki yer: sitenin saat dilimindeki gün ve saat (kayıtlar UTC)
    const yerel = (t) => { const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ(), year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(t)).reduce((o, x) => (o[x.type] = x.value, o), {}); return Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute); };
    const x = (t) => Math.max(0, Math.min(100, (yerel(t) - t0) / hafta * 100));
    const gunler = EN() ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];
    let s = '';
    if (!h.degisiklik.length) s += '<p class="rg-bos">' + T(h.bitti ? 'Bu hafta yayına çıkan bir değişiklik yok.' : 'Bu hafta henüz yayına çıkan bir değişiklik yok.', h.bitti ? 'Nothing shipped this week.' : 'Nothing has shipped yet this week.') + '</p>';
    s += '<div class="rg-s rg-bas" aria-hidden="true"><div class="rg-m">' + T('çubuk: ilk commit → canlı', 'bar: first commit → live') + '</div><div class="rg-z">' + gunler.map((g) => '<span>' + g + '</span>').join('') + '</div></div>';
    s += h.degisiklik.map((d) => {
      const a = x(d.ilk), b = x(d.canli), once = yerel(d.ilk) < t0;
      return '<div class="rg-s' + (d.bot ? ' rg-bot' : '') + '"><div class="rg-m"><a href="' + esc(d.url) + '" target="_blank" rel="noopener"><span class="mono">' + (d.tur === 'pr' ? '#' : '') + esc(d.n) + '</span>' + esc(d.baslik) + '</a><p>' +
        T('canlı: <b>' + an(d.canli) + '</b> · ilk commit’ten ' + sure(dkFark(d.ilk, d.canli)) + ' sonra', 'live <b>' + an(d.canli) + '</b> · ' + sure(dkFark(d.ilk, d.canli)) + ' after the first commit') +
        (d.bot ? T(' · bağımlılık güncellemesi', ' · dependency update') : '') + (d.hata ? ' · <span class="kotu">' + T('ilk yayını takıldı', 'its first deploy broke') + '</span>' : '') + '</p></div>' +
        '<div class="rg-z" aria-hidden="true"><span class="c' + (once ? ' once' : '') + '" style="left:' + a.toFixed(2) + '%;width:' + Math.max(0, b - a).toFixed(2) + '%"></span></div></div>';
    }).join('');
    if (h.kontrol.n) s += '<div class="rg-s rg-son"><div class="rg-m">' + T('Canlı kontroller: her çizgi bir duman testi', 'Live checks: each line is a smoke test') + '</div><div class="rg-z" aria-hidden="true">' +
      h.kontrol.anlar.map(([dk, ok]) => '<span class="k' + (ok ? '' : ' kotu') + '" style="left:' + x(t0 + dk * 60000).toFixed(2) + '%"></span>').join('') + '</div></div>';
    kutu.innerHTML = s;
  }
  function tablo() {
    const bas = [T('Hafta', 'Week'), T('Değişiklik', 'Changes'), T('Değişiklik süresi', 'Lead time'), T('Hatalı', 'Failed'), T('Kontrol', 'Checks'), T('Olay', 'Incidents'), T('LCP p75 (ölçüm)', 'LCP p75 (n)')];
    const yok = '<span class="yok">—</span>';
    $('#raporTablo').innerHTML = '<thead><tr>' + bas.map((b) => '<th scope="col">' + b + '</th>').join('') + '</tr></thead><tbody>' + V.haftalar.map((h, i) => {
      const hz = h.hiz ? (h.hiz.n >= AZ ? sayi(h.hiz.p75) + ' ms' : T('az veri', 'too little')) + ' (' + h.hiz.n + ')' : yok;
      return '<tr class="' + (i === S ? 'sec' : '') + '"><th scope="row"><button type="button" data-i="' + i + '">' + aralik(h) + '</button>' + (h.bitti ? '' : ' <span class="yok">' + T('sürüyor', 'in progress') + '</span>') + '</th><td>' + h.degisiklik.length + '</td><td>' + (h.sure == null ? yok : sure(h.sure)) + '</td><td>' +
        (h.degisiklik.length ? h.degisiklik.filter((d) => d.hata).length : yok) + '</td><td>' + (h.kontrol.n ? h.kontrol.gecen + '/' + h.kontrol.n : yok) + '</td><td>' + h.olaylar.length + '</td><td>' + hz + '</td></tr>';
    }).join('') + '</tbody>';
  }
  function ciz() {
    const h = V.haftalar[S], once = V.haftalar[S + 1], { X, cumle } = ozet(h, once);
    $('#rpNo').innerHTML = T(h.no + '. hafta · ' + h.yil, 'Week ' + h.no + ' · ' + h.yil) + (h.bitti ? '' : '<span class="surer">' + T('sürüyor', 'in progress') + '</span>');
    $('#rpHafta').textContent = aralik(h);
    $('#rpOnce').disabled = S >= V.haftalar.length - 1; $('#rpSonra').disabled = S <= 0;
    $('#rpOzet').innerHTML = cumle;
    for (const [k, v] of Object.entries(X)) {
      const el = $('#rk' + k);
      $('.rp-d', el).innerHTML = v.v; $('.rp-a', el).textContent = v.a || '';
      el.classList.toggle('az', !!v.az); el.classList.toggle('kotu', !!v.kotu);
    }
    gantt(h);
    const TUR = { yayin: ['Yayın takıldı', 'Deploy failed'], kontrol: ['Duman testi takıldı', 'Smoke test failed'] };
    $('#raporOlay').innerHTML = h.olaylar.length ? h.olaylar.map((o) => '<li><time datetime="' + o.tarih + '">' + an(o.tarih) + '</time><span><a href="' + esc(o.url) + '" target="_blank" rel="noopener">' + T(...TUR[o.tur]) + '</a><small>' +
      (o.duzeldi ? T(sure(dkFark(o.tarih, o.duzeldi)) + ' sonra düzeldi', 'recovered ' + sure(dkFark(o.tarih, o.duzeldi)) + ' later') : T('henüz düzelmedi', 'not recovered yet')) + '</small></span></li>').join('') : '<li class="bos">' + T('Bu hafta takılan bir yayın ya da kontrol yok.', 'No deploy or check broke this week.') + '</li>';
    $('#raporYazi').innerHTML = h.yazilar.length ? h.yazilar.map((y) => '<li><time datetime="' + y.date + '">' + gun(y.date) + '</time><span><a href="' + G.postUrl(y.slug) + '">' + esc(y.title) + '</a></span></li>').join('') : '<li class="bos">' + T('Bu hafta yeni yazı yok.', 'No new posts this week.') + '</li>';
    $('#rpBaslikNot').hidden = !EN();
    document.querySelectorAll('#raporSerit [data-i]').forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.i === S)));
    document.querySelectorAll('#raporTablo tr').forEach((r) => { const b = $('[data-i]', r); if (b) r.classList.toggle('sec', +b.dataset.i === S); });
  }
  function hepsi() {
    serit(); tablo(); ciz();
    $('#rpGuncel').textContent = T('Üretildi: ', 'Generated: ') + G.ago(V.updated) + ' · ' + T('kaynak: GitHub Actions, pull request’ler, GoatCounter · ', 'source: GitHub Actions, pull requests, GoatCounter · ') + 'api/haftalik.json';
  }
  function sec(i, adresle) {
    if (!V || !V.haftalar[i]) return;
    S = i; ciz();
    if (adresle) try { history.replaceState(history.state, '', '#' + kimlik(V.haftalar[S])); } catch (e) { /* file:// */ }
  }
  const adresten = () => { const m = /^#(\d{4})-(\d{1,2})$/.exec(location.hash), i = m ? V.haftalar.findIndex((h) => h.yil === +m[1] && h.no === +m[2]) : -1; return i; };

  // ------------------------------------------------------------------ dışarı: Markdown ve sunum
  function markdown() {
    const h = V.haftalar[S], { X, cumle } = ozet(h, V.haftalar[S + 1]);
    return ['## ' + T('Haftalık rapor', 'Weekly report') + ' · ' + aralik(h) + (h.bitti ? '' : T(' (sürüyor)', ' (in progress)')), '', duz(cumle), ''].concat(
      Object.keys(AD).filter((k) => X[k].v !== '—').map((k) => '- ' + T(...AD[k]) + ': **' + duz(X[k].v) + '**' + (X[k].a ? ' (' + X[k].a + ')' : '')),
      h.degisiklik.length ? ['', '### ' + T('Yayına çıkanlar', 'What shipped')].concat(h.degisiklik.map((d) => '- [' + (d.tur === 'pr' ? '#' : '') + d.n + '](' + d.url + ') ' + d.baslik)) : [],
      ['', adres(h)]).join('\n') + '\n';
  }
  function deste() {
    const h = V.haftalar[S], once = V.haftalar[S + 1];
    const { X, cumle } = ozet(h, once);
    const s = [{ tur: 'kapak', ust: T(h.no + '. hafta · ' + h.yil, 'Week ' + h.no + ' · ' + h.yil), b: T('Haftalık rapor', 'Weekly report'), o: aralik(h) },
      { tur: 'cumle', ust: T('Özet', 'Summary'), h: cumle },
      { tur: 'sayilar', ust: T('Sayılar', 'Numbers'), l: ['Deg', 'Sure', 'Hata', 'Kontrol'].map((k) => ({ v: duz(X[k].v), ad: T(...AD[k]), a: X[k].a || '' })) }];
    for (let i = 0; i < h.degisiklik.length; i += 6) s.push({ tur: 'liste', ust: T('Yayına çıkanlar', 'What shipped') + (h.degisiklik.length > 6 ? ' ' + (i / 6 + 1) + '/' + Math.ceil(h.degisiklik.length / 6) : ''), l: h.degisiklik.slice(i, i + 6).map((d) => ({ k: (d.tur === 'pr' ? '#' : '') + d.n, b: d.baslik, a: sure(dkFark(d.ilk, d.canli)) })) });
    if (h.olaylar.length) s.push({ tur: 'liste', ust: T('Takılan işler', 'What broke'), l: h.olaylar.map((o) => ({ k: an(o.tarih), b: o.tur === 'yayin' ? T('Yayın takıldı', 'Deploy failed') : T('Duman testi takıldı', 'Smoke test failed'), a: o.duzeldi ? T(sure(dkFark(o.tarih, o.duzeldi)) + ' sonra düzeldi', 'recovered ' + sure(dkFark(o.tarih, o.duzeldi)) + ' later') : T('sürüyor', 'ongoing') })) });
    s.push({ tur: 'son', b: T('Raporun kendisi', 'The report itself'), url: adres(h) });
    return { ad: T('Haftalık rapor · ', 'Weekly report · ') + aralik(h), slaytlar: s, yenile: deste };   // yenile: sunum açıkken dil değişirse
  }

  $('#rpOnce').addEventListener('click', () => sec(S + 1, true));
  $('#rpSonra').addEventListener('click', () => sec(S - 1, true));
  kok.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) { sec(+b.dataset.i, true); if (b.closest('table')) { $('#rpHafta').focus({ preventScroll: true }); $('#rapor').scrollIntoView({ behavior: G.reduce ? 'auto' : 'smooth', block: 'start' }); } } });
  $('#rpKopya').addEventListener('click', () => G.copy(markdown(), T('Rapor', 'Report')));
  $('#rpYazdir').addEventListener('click', () => window.print());
  $('#rpSunum').addEventListener('click', () => G.openSunum(deste()));
  document.addEventListener('garage:lang', () => { if (V) hepsi(); deney.ciz(); });
  window.addEventListener('hashchange', () => { if (V) { const i = adresten(); if (i >= 0) sec(i); } });

  // ------------------------------------------------------------------ deney: kaç ölçüm yeter?
  // Hiç değişmeyen bir sayfa: açılış süreleri log-normal (ortanca 600 ms, σ 0,6), yani gerçek p75 = 600·e^(0,6·0,6745) ≈ 899 ms.
  const deney = (() => {
    const GERCEK = 899, HAFTALAR = 12, kutu = $('#odGrafik'), W = 1000, H = 260, sol = 64, sag = 122, ust = 16, alt = 34, EK = 1800;
    let n = 5, d = [];
    const gauss = () => { let u = 0; while (!u) u = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random()); };
    const olc = () => { const x = new Float64Array(n); for (let i = 0; i < n; i++) x[i] = 600 * Math.exp(0.6 * gauss()); x.sort(); const k = 0.75 * (n - 1), f = Math.floor(k); return x[f] + (x[Math.min(f + 1, n - 1)] - x[f]) * (k - f); };
    const X = (i) => sol + (W - sol - sag) * (i + 0.5) / HAFTALAR, Y = (v) => ust + (H - ust - alt) * (1 - Math.min(EK, v) / EK);
    function ciz() {
      if (!d.length) d = Array.from({ length: HAFTALAR }, olc);
      const lo = Math.round(Math.min(...d)), hi = Math.round(Math.max(...d));
      kutu.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(T('12 haftanın ölçülen p75’i: en düşük ' + sayi(lo) + ' ms, en yüksek ' + sayi(hi) + ' ms; gerçek değer 899 ms', 'Measured p75 over 12 weeks: lowest ' + sayi(lo) + ' ms, highest ' + sayi(hi) + ' ms; the real value is 899 ms')) + '">' +
        [0, 600, 1200, 1800].map((v) => '<path class="iz" d="M' + sol + ' ' + Y(v) + 'H' + (W - sag) + '"/><text x="' + (sol - 10) + '" y="' + (Y(v) + 4) + '" text-anchor="end">' + sayi(v) + '</text>').join('') +
        '<path class="gercek" d="M' + sol + ' ' + Y(GERCEK) + 'H' + (W - sag) + '"/>' +
        '<path class="cizgi" d="M' + d.map((v, i) => X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join('L') + '"/>' + d.map((v, i) => '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(v).toFixed(1) + '" r="5.5"><title>' + sayi(Math.round(v)) + ' ms</title></circle>').join('') +
        d.map((v, i) => '<text x="' + X(i).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle">' + (i + 1) + '</text>').join('') +
        '<text class="gz" x="' + (W - sag + 10) + '" y="' + (Y(GERCEK) + 4) + '">' + T('gerçek 899 ms', 'real 899 ms') + '</text></svg>';
      const oyna = (hi - lo) / GERCEK;
      $('#odSonuc').innerHTML = T('Haftada <b>' + sayi(n) + ' ölçümle</b> p75 <b>' + sayi(lo) + '</b> ile <b>' + sayi(hi) + ' ms</b> arasında gezdi. ', 'With <b>' + sayi(n) + ' measurements</b> a week, p75 moved between <b>' + sayi(lo) + '</b> and <b>' + sayi(hi) + ' ms</b>. ') +
        (oyna > 0.45 ? T('Sayfa aynı sayfa: bu iniş çıkışın hepsi şans.', 'It’s the same page: all of that movement is chance.') : oyna > 0.18 ? T('Hâlâ şans; ama büyük bir yavaşlama artık bu gürültüden ayrılır.', 'Still chance, but a big slowdown would now stand out from the noise.') : T('Çizgi neredeyse düz: artık küçük bir değişiklik bile fark edilir.', 'The line is almost flat: now even a small change would show.'));
    }
    $('#olcumDeney').addEventListener('click', (e) => {
      const b = e.target.closest('[data-n]');
      if (b) { n = +b.dataset.n; document.querySelectorAll('#olcumDeney [data-n]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }
      if (b || e.target.closest('#odYeni')) { d = []; ciz(); }
    });
    return { ciz };
  })();
  deney.ciz();

  // ------------------------------------------------------------------ veri
  function mesaj(tr, en) {
    kok.setAttribute('aria-busy', 'false');
    const m = document.createElement('p');
    m.className = 'rp-mesaj'; m.dataset.en = en; m.dataset.tr = tr; m.textContent = T(tr, en);
    kok.innerHTML = ''; kok.appendChild(m);
  }
  fetch('api/haftalik.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((j) => {
    if (!j || j.status !== 'ok' || !j.haftalar || !j.haftalar.length) { mesaj('Rapor yayın sırasında üretilir; ilk yayından sonra burada olacak.', 'The report is built during deploys; it will be here after the first one.'); return; }
    V = j;
    const i = adresten(), bitti = V.haftalar.findIndex((h) => h.bitti);
    S = i >= 0 ? i : Math.max(0, bitti);
    if (i < 0 && /^#\d{4}-\d/.test(location.hash)) G.toast(T('Bu hafta raporda yok; son biten hafta açıldı', 'That week isn’t in the report; showing the latest finished week'), 'clock');
    kok.setAttribute('aria-busy', 'false');
    ['#rpSunum', '#rpKopya', '#rpYazdir'].forEach((s) => { $(s).disabled = false; });
    hepsi();
  });
})();
