// Garage — hizmet hedefleri (slo.js): bu sitenin SLO'ları, hata bütçeleri ve bütçe grafiği.
// Üç hedef, son 30 gün:
//   1) Site açılıyor     SLI = geçen duman testi kontrolleri / bütün kontroller     hedef %99
//   2) Yayın sorunsuz    SLI = başarıyla biten yayınlar / biten yayınlar            hedef %95
//   3) Veriler taze      SLI = en az bir kez yayınlanan günler / geçen günler       hedef %95
// Hata bütçesi = (1 − hedef) × ölçüm sayısı; kalan = 1 − kötü / bütçe. Hepsi bu deponun GitHub Actions geçmişinden çıkar
// (tarayıcıdan canlı; ulaşılamazsa yayında alınmış /api/durum.json). Ziyaretçiden hiçbir ölçüm alınmaz.
// Durum sayfası da çalıştırma geçmişini buradan alır (G.slo.runs): iki sayfa aynı 5 dakikalık önbelleği paylaşır.
(() => {
  'use strict';
  const G = window.GARAGE;
  if (!G) return;
  const $ = (id) => document.getElementById(id);
  const esc = G.esc;
  const GUN = 30, CK = 'garage-durum-gh';
  const REPO = (G.giscus && G.giscus.repo) || (() => { const u = String(G.github || '').split('/').pop(); return u ? u + '/' + u + '.github.io' : ''; })();
  const loc = () => (G.lang() === 'en' ? 'en-GB' : 'tr-TR');

  // ------------------------------------------------------------------ veri (sayfa içinde bir kez)
  const memo = {};
  const json = (u, force) => (!force && memo[u]) || (memo[u] = fetch(u, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  async function wfRuns(file) {
    const r = await fetch('https://api.github.com/repos/' + REPO + '/actions/workflows/' + file + '/runs?per_page=100', { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error('GitHub ' + r.status);
    const since = Date.now() - GUN * 864e5;
    return ((await r.json()).workflow_runs || []).filter((x) => Date.parse(x.created_at) >= since)
      .map((x) => ({ id: x.id, durum: x.status, sonuc: x.conclusion, olay: x.event, tarih: x.created_at, url: x.html_url }));
  }
  let runsP = null;
  function runs(force) {
    if (runsP && !force) return runsP;
    runsP = (async () => {
      if (!REPO) return { smoke: null, deploy: null, kaynak: 'yok', at: null };
      try {
        let c = G.store.json(CK, true);
        if (force || !c || Date.now() - c.at >= 5 * 6e4) {
          const [smoke, deploy] = await Promise.all([wfRuns('smoke.yml'), wfRuns('deploy.yml')]);
          c = { at: Date.now(), smoke, deploy };
          G.store.setJson(CK, c, true);
        }
        return { smoke: c.smoke, deploy: c.deploy, kaynak: 'canli', at: c.at };
      } catch (e) {
        const snap = await json('api/durum.json', force);
        if (snap && snap.status === 'ok') return { smoke: snap.smoke, deploy: snap.deploy, kaynak: 'anlik', at: Date.parse(snap.updated) };
        return { smoke: null, deploy: null, kaynak: 'yok', at: null };
      }
    })();
    return runsP;
  }
  // tamamlanmış (iptal ya da atlanmış olmayan) çalıştırmalar, yeniden eskiye
  const done = (list) => (list || []).filter((x) => x.durum === 'completed' && x.sonuc !== 'cancelled' && x.sonuc !== 'skipped');

  // ------------------------------------------------------------------ hedefler ve hesap
  const HEDEFLER = [
    { id: 'site', ad: ['Site açılıyor', 'Site is up'], sli: ['geçen duman testi kontrolleri', 'smoke-test checks that passed'], hedef: 0.99, min: 20, birim: ['kontrol', 'checks'] },
    { id: 'yayin', ad: ['Yayın sorunsuz', 'Deploys succeed'], sli: ['başarıyla biten yayınlar', 'deploys that finished successfully'], hedef: 0.95, min: 10, birim: ['yayın', 'deploys'] },
    { id: 'taze', ad: ['Veriler taze', 'Data is fresh'], sli: ['en az bir kez yayınlanan günler', 'days with at least one deploy'], hedef: 0.95, min: 10, birim: ['gün', 'days'] }
  ];
  function sonuc(h, iyi, n, ek) {
    const kotu = Math.max(0, n - iyi), izin = (1 - h.hedef) * n;
    const kalan = n ? (izin > 0 ? 1 - kotu / izin : (kotu ? -Infinity : 1)) : null;
    const durum = !n ? 'yok' : n < h.min ? 'az' : kalan >= 0.25 ? 'iyi' : kalan >= 0 ? 'uyari' : 'kotu';
    return Object.assign({ h, iyi, n, kotu, izin, kalan, oran: n ? iyi / n : null, durum }, ek || {});
  }
  function hesapla(D) {
    const R = {};
    const sm = D.smoke ? done(D.smoke) : null;
    R.site = sm ? sonuc(HEDEFLER[0], sm.filter((x) => x.sonuc === 'success').length, sm.length, { liste: sm }) : sonuc(HEDEFLER[0], 0, 0, { erisim: false });
    const dp = D.deploy ? done(D.deploy) : null, iyi = (dp || []).filter((x) => x.sonuc === 'success');
    R.yayin = dp ? sonuc(HEDEFLER[1], iyi.length, dp.length) : sonuc(HEDEFLER[1], 0, 0);
    // Tazelik: ilk kayıttan bugüne kadar her gün en az bir başarılı yayın var mı? Bugün, ancak yayın olduysa sayılır (gün daha bitmedi)
    const gun = (t) => { const x = new Date(t); return new Date(x.getFullYear(), x.getMonth(), x.getDate(), 12).getTime(); }, yayinli = new Set(iyi.map((x) => gun(x.tarih))), bugun = gun(Date.now());
    let n = 0, dolu = 0;
    if (dp && dp.length) for (let g = Math.min(...dp.map((x) => gun(x.tarih))); g <= bugun; g = gun(g + 864e5)) { const v = yayinli.has(g); if (g < bugun || v) { n++; dolu += v ? 1 : 0; } }
    R.taze = sonuc(HEDEFLER[2], dolu, n);
    return R;
  }
  // Son 7 günün yanma hızı (yalnızca zaman serisi olan duman testi için): 1× = bütçe dönem sonunda biter
  function yanma(r, gun) {
    if (!r.liste) return null;
    const since = Date.now() - gun * 864e5, L = r.liste.filter((x) => Date.parse(x.tarih) >= since);
    if (!L.length) return null;
    const kotu = L.filter((x) => x.sonuc !== 'success').length;
    return (kotu / L.length) / (1 - r.h.hedef);
  }

  // ------------------------------------------------------------------ biçim
  // Yüzde aşağı yuvarlanır: %99,96 “%100” görünmesin (yalnızca gerçekten hepsi iyiyse %100)
  const pct = (x, d) => { if (x == null) return '—'; const f = Math.pow(10, d == null ? 1 : d), n = (Math.floor(x * f * 100 + 1e-9) / f).toLocaleString(loc()); return G.t('%' + n, n + '%'); };
  const num = (x, d) => Number(x).toLocaleString(loc(), { maximumFractionDigits: d == null ? 1 : d });
  const ADLAR = { iyi: ['hedefte', 'on target'], uyari: ['bütçe azaldı', 'budget low'], kotu: ['bütçe aşıldı', 'budget exceeded'], az: ['az veri', 'too little data'], yok: ['veri yok', 'no data'] };
  function butceMetin(r) {
    if (r.durum === 'yok') return G.t('ölçüm yok', 'no measurements');
    if (r.kalan === -Infinity || r.kalan < 0) return G.t('aşıldı', 'exceeded');
    return G.t(pct(r.kalan, 0) + ' kaldı', pct(r.kalan, 0) + ' left');
  }
  function butceAlt(r) {
    if (r.durum === 'yok') return '';
    const b = G.t(r.h.birim[0], r.h.birim[1]);
    return G.t('hak ' + num(r.izin) + ' ' + b + ' · harcanan ' + num(r.kotu, 0), 'allowance ' + num(r.izin) + ' ' + b + ' · used ' + num(r.kotu, 0));
  }

  // ------------------------------------------------------------------ Kontrol Odası kartı
  function grafik(r) {
    const el = $('sloGrafik');
    if (!el) return;
    const W = 420, H = 168, L = 40, Rr = 12, T = 14, B = 30, w = W - L - Rr, h = H - T - B;
    const t1 = Date.now(), t0 = t1 - GUN * 864e5;
    const x = (t) => L + (t - t0) / (t1 - t0) * w;
    // Bütçe aşılmadıysa eksen %0'da biter; aşıldıysa eksi tarafa (en çok −%100) uzar
    let enAz = 1;
    if (r.liste && r.izin > 0) { let k = 1; r.liste.forEach((s) => { if (s.sonuc !== 'success') { k -= 1 / r.izin; enAz = Math.min(enAz, k); } }); }
    const yMin = enAz < 0 ? Math.max(-1, Math.floor(enAz * 2) / 2) : 0, y = (v) => T + (1 - (Math.max(yMin, v) - yMin) / (1 - yMin)) * h;
    if (!r.liste || !r.n) {
      el.innerHTML = '<figcaption>' + esc(G.t('Hata bütçesi: Site açılıyor', 'Error budget: Site is up')) + '</figcaption><p class="slo-yok">' +
        esc(r.erisim === false ? G.t('Kontrol geçmişine şu an ulaşılamıyor.', 'Check history is unavailable right now.') : G.t('Son 30 günde kontrol yok.', 'No checks in the last 30 days.')) + '</p>';
      return;
    }
    const L2 = r.liste.slice().sort((a, b) => (a.tarih < b.tarih ? -1 : 1));
    let kalan = 1, d = 'M' + x(t0).toFixed(1) + ' ' + y(1).toFixed(1);
    const dots = [];
    L2.forEach((s) => {
      if (s.sonuc === 'success') return;
      const tt = Date.parse(s.tarih), xx = x(tt).toFixed(1);
      d += 'H' + xx;
      kalan -= 1 / r.izin;
      d += 'V' + y(kalan).toFixed(1);
      dots.push('<circle class="slo-nokta" cx="' + xx + '" cy="' + y(kalan).toFixed(1) + '" r="4"><title>' + esc(new Date(tt).toLocaleString(loc(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' · ' + G.t('takılan kontrol', 'failed check')) + '</title></circle>');
    });
    d += 'H' + x(t1).toFixed(1);
    const cls = kalan >= 0.25 ? 'iyi' : kalan >= 0 ? 'uyari' : 'kotu';
    const grid = [1, 0.5, 0].concat(yMin < 0 ? [yMin] : []).map((v) => '<line class="slo-izgara' + (v === 0 ? ' sifir' : '') + '" x1="' + L + '" x2="' + (L + w) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '"/>' +
      '<text class="slo-eks" x="' + (L - 8) + '" y="' + (y(v) + 4).toFixed(1) + '" text-anchor="end">' + G.t('%' + Math.round(v * 100), Math.round(v * 100) + '%') + '</text>').join('');
    const ideal = '<line class="slo-ideal" x1="' + x(t0).toFixed(1) + '" y1="' + y(1).toFixed(1) + '" x2="' + x(t1).toFixed(1) + '" y2="' + y(0).toFixed(1) + '"/>';
    const lbl = G.t('Hata bütçesi: Site açılıyor, son 30 gün. Kalan: ', 'Error budget: Site is up, last 30 days. Remaining: ') + butceMetin(r) + '. ' +
      G.t(r.kotu + ' kontrol takıldı, ' + r.n + ' kontrol yapıldı.', r.kotu + ' of ' + r.n + ' checks failed.');
    const yh = yanma(r, 7);
    el.innerHTML = '<figcaption><span>' + esc(G.t('Hata bütçesi: Site açılıyor', 'Error budget: Site is up')) + '</span><span class="mono">' + esc(butceMetin(r)) + '</span></figcaption>' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(lbl) + '">' + grid + ideal +
      '<path class="slo-cizgi ' + cls + '" d="' + d + '"/>' + dots.join('') +
      '<text class="slo-eks" x="' + L + '" y="' + (H - 8) + '">' + esc(new Date(t0).toLocaleDateString(loc(), { day: 'numeric', month: 'short' })) + '</text>' +
      '<text class="slo-eks" x="' + (L + w) + '" y="' + (H - 8) + '" text-anchor="end">' + esc(G.t('bugün', 'today')) + '</text></svg>' +
      '<p class="slo-lejant"><span><i class="ln ' + cls + '"></i>' + esc(G.t('kalan bütçe', 'budget left')) + '</span><span><i class="ln ideal"></i>' + esc(G.t('eşit harcama (1×)', 'even spend (1×)')) + '</span>' +
      (yh != null ? '<span class="mono">' + esc(G.t('son 7 gün yanma hızı ', 'last 7 days burn rate ')) + '<b>' + num(yh) + '×</b></span>' : '') + '</p>';
  }
  function kart(R, D) {
    const g = $('sloGrid');
    if (!g) return;
    const rows = HEDEFLER.map((h) => {
      const r = R[h.id], az = r.durum === 'az', bar = r.kalan == null ? 0 : Math.max(0, Math.min(1, r.kalan));
      return '<tr class="slo-' + r.durum + '">' +
        '<th scope="row"><b>' + esc(G.t(h.ad[0], h.ad[1])) + '</b><span>' + esc(G.t(h.sli[0], h.sli[1])) + '</span></th>' +
        '<td class="num mono">' + pct(h.hedef, 1) + '</td>' +
        '<td class="num"><b class="slo-oran">' + pct(r.oran, 1) + '</b><span class="mono">' + (r.n ? esc(num(r.iyi, 0) + ' / ' + num(r.n, 0)) : '—') + '</span></td>' +
        '<td class="slo-butce"><span class="slo-bar' + (az ? ' az' : '') + '" aria-hidden="true"><i style="width:' + (bar * 100).toFixed(1) + '%"></i></span>' +
          '<span class="slo-bm"><b>' + esc(butceMetin(r)) + '</b><span class="mono">' + esc(butceAlt(r)) + '</span></span></td>' +
        '<td><span class="slo-rozet"><i aria-hidden="true"></i>' + esc(G.t(ADLAR[r.durum][0], ADLAR[r.durum][1])) + '</span></td></tr>';
    }).join('');
    g.innerHTML = '<table class="slo-t"><caption class="vh">' + esc(G.t('Bu sitenin hizmet hedefleri, son 30 gün', 'This site’s service level objectives, last 30 days')) + '</caption>' +
      '<thead><tr><th scope="col">' + esc(G.t('hedef · gösterge (SLI)', 'objective · indicator (SLI)')) + '</th><th scope="col" class="num">SLO</th><th scope="col" class="num">' + esc(G.t('son 30 gün', 'last 30 days')) + '</th>' +
      '<th scope="col">' + esc(G.t('hata bütçesi', 'error budget')) + '</th><th scope="col">' + esc(G.t('durum', 'status')) + '</th></tr></thead><tbody>' + rows + '</tbody></table>';
    grafik(R.site);
    const f = $('sloFoot');
    if (f) {
      const kay = D.kaynak === 'canli' ? G.t('bu deponun GitHub Actions geçmişi (canlı)', 'this repository’s GitHub Actions history (live)') : D.kaynak === 'anlik' ? G.t('GitHub Actions geçmişinin yayında alınmış kopyası', 'a copy of the GitHub Actions history taken at deploy') : G.t('GitHub Actions geçmişi okunamadı', 'GitHub Actions history unavailable');
      const az = HEDEFLER.some((h) => R[h.id].durum === 'az');
      f.textContent = G.t('Kaynak: ', 'Source: ') + kay + (az ? G.t(' · “az veri”: ölçüm sayısı bütçeyi anlamlı kılacak kadar değil', ' · “too little data”: not enough measurements for the budget to mean much') : '');
    }
  }
  let son = null;
  async function yukle(force) {
    if (!$('sloGrid')) return;
    const D = await runs(force);
    son = { R: hesapla(D), D };
    kart(son.R, son.D);
  }
  if ($('sloGrid')) {
    document.addEventListener('garage:lang', () => { if (son) kart(son.R, son.D); });
    yukle(false);
  }

  G.slo = { HEDEFLER, runs, json, done, hesapla, yanma, pct, butceMetin };
})();
