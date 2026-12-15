// Garage — durum sayfası (durum.js): bu sitenin ve onu ayakta tutan parçaların şu anki durumu.
// Kontroller GitHub Actions'ta: "Duman testi" canlı siteyi dolaşır (her yayından sonra ve 6 saatte bir), "Yayınla" derler ve
// yayınlar. Çalıştırma geçmişi tarayıcıdan GitHub API'sinden canlı okunur (5 dk önbellek); GitHub'a ulaşılamazsa (ör. saatlik
// istek sınırı) yayında alınmış anlık görüntü (/api/durum.json) kullanılır. Diğer bileşenler yayında üretilen dosyalardan:
// /api/activity.json (canlı veriler), /api/vitals.json (ziyaretçi ölçümleri, hız), /api/hatalar.json, /api/health.json (sürüm).
(() => {
  const G = window.GARAGE;
  if (!G || G.page() !== 'durum') return;
  const $ = (id) => document.getElementById(id);
  const esc = G.esc;
  const REPO = (G.giscus && G.giscus.repo) || (() => { const u = String(G.github || '').split('/').pop(); return u ? u + '/' + u + '.github.io' : ''; })();
  const CK = 'garage-durum-gh', GUN = 30;
  const loc = () => (G.lang() === 'en' ? 'en-GB' : 'tr-TR');
  const fmtN = (n) => Number(n || 0).toLocaleString(loc());
  const getJson = (u) => fetch(u, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const dayKey = (d) => { const x = new Date(d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  const dtFmt = (d, withTime) => new Date(d).toLocaleString(loc(), withTime ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short' });
  const sure = (ms) => { const m = Math.round(ms / 6e4); return m < 60 ? m + G.t(' dk', ' min') : m < 2880 ? Math.round(m / 60) + G.t(' sa', ' h') : Math.round(m / 1440) + G.t(' gün', ' d'); };
  // Durum adları: iyi / uyarı / kötü / bilgi / bilinmiyor (renk her zaman bir sözcükle birlikte)
  const D = { iyi: ['çalışıyor', 'operational'], uyari: ['dikkat', 'degraded'], kotu: ['sorun var', 'down'], bilgi: ['sürüyor', 'in progress'], yok: ['bilinmiyor', 'unknown'] };

  // ------------------------------------------------------------------ veri
  async function runs(file) {
    const r = await fetch('https://api.github.com/repos/' + REPO + '/actions/workflows/' + file + '/runs?per_page=100', { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) throw new Error('GitHub ' + r.status);
    const since = Date.now() - GUN * 864e5;
    return ((await r.json()).workflow_runs || []).filter((x) => Date.parse(x.created_at) >= since)
      .map((x) => ({ id: x.id, durum: x.status, sonuc: x.conclusion, olay: x.event, tarih: x.created_at, url: x.html_url }));
  }
  async function liveRuns(force) {
    const c = G.store.json(CK, true);
    if (!force && c && Date.now() - c.at < 5 * 6e4) return c;
    const [smoke, deploy] = await Promise.all([runs('smoke.yml'), runs('deploy.yml')]);
    const v = { at: Date.now(), smoke, deploy };
    G.store.setJson(CK, v, true);
    return v;
  }
  let S = null;
  async function load(force) {
    $('durumOzet').dataset.d = 'bekle';
    const [snap, act, vit, hat, health] = await Promise.all(['api/durum.json', 'api/activity.json', 'api/vitals.json', 'api/hatalar.json', 'api/health.json'].map(getJson));
    let smoke = null, deploy = null, kaynak = 'yok', at = null;
    if (REPO) {
      try { const v = await liveRuns(force); smoke = v.smoke; deploy = v.deploy; kaynak = 'canli'; at = v.at; }
      catch (e) { if (snap && snap.status === 'ok') { smoke = snap.smoke; deploy = snap.deploy; kaynak = 'anlik'; at = Date.parse(snap.updated); } }
    }
    S = { smoke, deploy, kaynak, at, act, vit, hat, health };
    render();
  }

  // ------------------------------------------------------------------ bileşenler
  const done = (list) => (list || []).filter((x) => x.durum === 'completed' && x.sonuc !== 'cancelled' && x.sonuc !== 'skipped');
  function bilesenler() {
    const B = [], now = Date.now();
    const agoTxt = (t) => G.ago(new Date(t).toISOString());
    // 1) Canlı site: en son tamamlanan duman testi
    if (S.smoke) {
      const s = done(S.smoke)[0];
      if (!s) B.push({ ad: ['Canlı site', 'Live site'], d: 'yok', not: [G.t('son 30 günde kontrol yok', 'no checks in the last 30 days')] });
      else {
        const eski = now - Date.parse(s.tarih) > 30 * 36e5;
        B.push({ ad: ['Canlı site', 'Live site'], d: s.sonuc === 'success' ? (eski ? 'uyari' : 'iyi') : 'kotu', url: s.url,
          not: [(s.sonuc === 'success' ? G.t('son kontrol geçti', 'last check passed') : G.t('son kontrol takıldı', 'last check failed')) + ' · ' + agoTxt(s.tarih) + (eski ? G.t(' · kontrol gecikmeli', ' · check overdue') : '')] });
      }
    } else B.push({ ad: ['Canlı site', 'Live site'], d: 'iyi', not: [G.t('bu sayfa açıldı; kontrol geçmişine ulaşılamadı', 'this page loaded; check history is unavailable')] });
    // 2) Yayın hattı: en son yayın
    if (S.deploy && S.deploy.length) {
      const y = S.deploy[0], son = done(S.deploy)[0];
      if (y.durum !== 'completed') B.push({ ad: ['Yayın hattı', 'Deploy pipeline'], d: 'bilgi', url: y.url, not: [G.t('şu an bir yayın sürüyor', 'a deploy is running right now')] });
      else B.push({ ad: ['Yayın hattı', 'Deploy pipeline'], d: son && son.sonuc === 'success' ? 'iyi' : 'kotu', url: (son || y).url,
        not: [(son && son.sonuc === 'success' ? G.t('son yayın başarılı', 'last deploy succeeded') : G.t('son yayın başarısız', 'last deploy failed')) + ' · ' + agoTxt((son || y).tarih)] });
    } else if (S.deploy) B.push({ ad: ['Yayın hattı', 'Deploy pipeline'], d: 'yok', not: [G.t('son 30 günde yayın yok', 'no deploys in the last 30 days')] });
    // 3) Canlı veriler (son çalışmalar, hız ve hata özetleri)
    const a = S.act;
    if (!a) B.push({ ad: ['Canlı veriler', 'Live data'], d: 'yok', not: [G.t('henüz üretilmedi (ilk yayından sonra gelir)', 'not built yet (arrives with the first deploy)')] });
    else if (a.status !== 'ok' && a.status !== 'off') B.push({ ad: ['Canlı veriler', 'Live data'], d: 'uyari', not: [G.t('son yayında GitHub’a ulaşılamadı', 'GitHub was unreachable at the last deploy')] });
    else { const age = now - Date.parse(a.updated); B.push({ ad: ['Canlı veriler', 'Live data'], d: age < 36 * 36e5 ? 'iyi' : 'uyari', not: [(age < 36 * 36e5 ? G.t('güncel', 'up to date') : G.t('gecikmeli', 'stale')) + ' · ' + agoTxt(a.updated)] }); }
    // 4) Ziyaretçi ölçümleri (GoatCounter) ve 5) hız
    const v = S.vit;
    if (v && v.status !== 'off') {
      const ok = v.status === 'ok', n = ok && v.metrics && v.metrics.lcp ? v.metrics.lcp.n : 0;
      B.push({ ad: ['Ziyaretçi ölçümleri', 'Visitor measurements'], d: ok ? 'iyi' : 'uyari',
        not: [ok ? G.t('son 30 günde ', 'last 30 days: ') + fmtN(n) + G.t(' açılış ölçümü', ' load measurements') : v.status === 'counter-off' ? G.t('sayaç okuma ayarı kapalı', 'counter reads are turned off') : G.t('son yayında okunamadı', 'could not be read at the last deploy')] });
      if (ok && n) {
        const p = v.metrics.lcp.p75, d = p == null ? 'yok' : p <= 2500 ? 'iyi' : p <= 4000 ? 'uyari' : 'kotu';
        B.push({ ad: ['Açılış hızı', 'Load speed'], d, href: 'kontrol-odasi.html#rum', rozet: d === 'iyi' ? ['iyi', 'good'] : d === 'uyari' ? ['iyileştirilmeli', 'needs work'] : d === 'kotu' ? ['yavaş', 'slow'] : null,
          not: [G.t('ziyaretlerin %75’i ', '75% of visits load within ') + (p < 1000 ? p + ' ms' : (p / 1000).toLocaleString(loc(), { maximumFractionDigits: 1 }) + G.t(' sn', ' s')) + G.t(' içinde açılıyor (p75)', ' (p75)')] });
      }
    }
    // 6) Ziyaretçilerde hatalar
    const h = S.hat;
    if (h && h.status === 'ok') B.push({ ad: ['Ziyaretçilerde hatalar', 'Errors visitors hit'], d: h.toplam ? 'uyari' : 'iyi', href: 'kontrol-odasi.html#hata',
      not: [h.toplam ? fmtN(h.toplam) + G.t(' ziyarette hata (30 gün)', ' visits with an error (30 days)') : G.t('son 30 günde yok', 'none in the last 30 days')] });
    return B;
  }

  // ------------------------------------------------------------------ çizim
  function render() {
    if (!S) return;
    const B = bilesenler();
    const genel = B.some((b) => b.d === 'kotu') ? 'kotu' : B.some((b) => b.d === 'uyari') ? 'uyari' : 'iyi';
    const oz = $('durumOzet');
    oz.dataset.d = genel;
    $('durumBaslik').textContent = genel === 'iyi' ? G.t('Her şey çalışıyor', 'All systems operational') : genel === 'uyari' ? G.t('Küçük aksaklıklar var', 'Minor issues') : G.t('Sorun var', 'Something is down');
    const sorun = B.filter((b) => b.d === 'kotu' || b.d === 'uyari').map((b) => G.t(b.ad[0], b.ad[1]));
    $('durumAlt').textContent = sorun.length ? sorun.join(' · ') : B.length + G.t(' bileşen kontrol edildi', ' components checked');

    $('durumBilesen').innerHTML = B.map((b) => {
      const ad = esc(G.t(b.ad[0], b.ad[1])), lnk = b.url || b.href;
      return '<li class="d-' + b.d + '"><span class="d-ad">' + (lnk ? '<a href="' + esc(lnk) + '"' + (b.url ? ' target="_blank" rel="noopener"' : '') + '>' + ad + (b.url ? ' ↗' : '') + '</a>' : ad) + '</span>' +
        '<span class="d-not">' + esc(b.not.join(' · ')) + '</span>' +
        '<span class="d-rozet"><i aria-hidden="true"></i>' + esc(G.t((b.rozet || D[b.d])[0], (b.rozet || D[b.d])[1])) + '</span></li>';
    }).join('');

    // Son 30 gün: gün başına en kötü sonuç
    const gun = $('durumGun');
    if (!S.smoke && !S.deploy) gun.innerHTML = '<p class="d-bos">' + esc(G.t('Kontrol geçmişine şu an ulaşılamıyor.', 'Check history is unavailable right now.')) + '</p>';
    else gun.innerHTML = [['smoke', ['Canlı site kontrolleri', 'Live site checks'], ['kontrol', 'checks']], ['deploy', ['Yayınlar', 'Deploys'], ['yayın', 'deploys']]]
      .filter(([k]) => S[k]).map(([k, ad, birim]) => serit(done(S[k]), G.t(ad[0], ad[1]), G.t(birim[0], birim[1]))).join('');

    // Olaylar: takılan çalıştırmalar ve ne zaman düzeldikleri (aynı iş akışının sonraki başarılı çalıştırması)
    const olay = [];
    for (const [k, ad] of [['smoke', ['Duman testi takıldı', 'Smoke test failed']], ['deploy', ['Yayın başarısız', 'Deploy failed']]]) {
      const L = done(S[k]);
      L.forEach((x, i) => {
        if (x.sonuc === 'success') return;
        const sonra = L.slice(0, i).reverse().find((y) => y.sonuc === 'success');
        olay.push({ t: x.tarih, ad, url: x.url, duzeldi: sonra ? Date.parse(sonra.tarih) - Date.parse(x.tarih) : null });
      });
    }
    olay.sort((a, b) => (a.t < b.t ? 1 : -1));
    $('durumOlay').innerHTML = !S.smoke && !S.deploy ? '' : olay.length ? olay.slice(0, 12).map((o) => '<li><time datetime="' + esc(o.t) + '">' + esc(dtFmt(o.t, true)) + '</time>' +
      '<span class="o-ad"><a href="' + esc(o.url) + '" target="_blank" rel="noopener">' + esc(G.t(o.ad[0], o.ad[1])) + ' ↗</a></span>' +
      '<span class="o-son ' + (o.duzeldi != null ? 'ok' : 'acik') + '">' + esc(o.duzeldi != null ? G.t(sure(o.duzeldi) + ' sonra düzeldi', 'recovered after ' + sure(o.duzeldi)) : G.t('henüz düzelmedi', 'not recovered yet')) + '</span></li>').join('')
      : '<li class="d-bos">' + esc(G.t('Son 30 günde olay yok.', 'No incidents in the last 30 days.')) + '</li>';

    const ver = S.health && (S.health.version || S.health.commit);
    $('durumGuncel').textContent = (S.kaynak === 'canli' ? G.t('Kaynak: GitHub Actions (canlı) · ', 'Source: GitHub Actions (live) · ') + G.t('okundu ', 'read ') + new Date(S.at).toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' })
      : S.kaynak === 'anlik' ? G.t('Kaynak: yayında alınmış anlık görüntü · ', 'Source: snapshot taken at deploy · ') + G.ago(new Date(S.at).toISOString()) : G.t('Kontrol geçmişi okunamadı', 'Check history unavailable')) +
      (ver ? G.t(' · sürüm ', ' · version ') + String(ver).slice(0, 12) : '');
  }
  function serit(list, ad, birim) {
    const by = {}; list.forEach((x) => { const k = dayKey(x.tarih); (by[k] = by[k] || []).push(x); });
    let ok = 0, tot = 0, cells = '';
    for (let i = GUN - 1; i >= 0; i--) {
      const d = new Date(Date.now() - i * 864e5), k = dayKey(d), L = by[k] || [], bad = L.filter((x) => x.sonuc !== 'success').length;
      ok += L.length - bad; tot += L.length;
      const c = !L.length ? 'bos' : bad ? 'kotu' : 'iyi';
      const tip = dtFmt(d) + ': ' + (!L.length ? G.t('kontrol yok', 'no runs') : L.length + ' ' + birim + (bad ? G.t(', ' + bad + ' takıldı', ', ' + bad + ' failed') : G.t(', hepsi geçti', ', all passed')));
      cells += '<i class="sg-' + c + '" data-tip="' + esc(tip) + '"></i>';
    }
    const pct = tot ? Math.round(ok / tot * 1000) / 10 : null;
    return '<div class="serit"><div class="s-ust"><span class="s-ad">' + esc(ad) + '</span><span class="s-pct">' + (pct == null ? '—' : '%' + pct.toLocaleString(loc())) + ' <small>' + esc(G.t(ok + '/' + tot + ' ' + birim + ' geçti', ok + '/' + tot + ' ' + birim + ' passed')) + '</small></span></div>' +
      '<div class="s-gun" role="img" aria-label="' + esc(ad + ': ' + (pct == null ? G.t('kayıt yok', 'no data') : '%' + pct + ' ' + G.t('başarılı', 'passed'))) + '" tabindex="0">' + cells + '</div>' +
      '<div class="s-alt"><span>' + esc(G.t(GUN + ' gün önce', GUN + ' days ago')) + '</span><span>' + esc(G.t('bugün', 'today')) + '</span></div></div>';
  }

  // Şerit hücreleri için ipucu (fare ve klavye)
  const tip = document.createElement('div'); tip.className = 'd-tip'; tip.hidden = true; document.body.appendChild(tip);
  const showTip = (el) => {
    if (!el) { tip.hidden = true; return; }
    tip.textContent = el.dataset.tip; tip.hidden = false;
    const r = el.getBoundingClientRect(), w = tip.offsetWidth;
    tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
    tip.style.top = (r.top + window.scrollY - tip.offsetHeight - 10) + 'px';
  };
  document.addEventListener('pointerover', (e) => { const c = e.target.closest && e.target.closest('.s-gun i'); showTip(c || null); });
  document.addEventListener('keydown', (e) => {
    const g = document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('s-gun') ? document.activeElement : null;
    if (!g || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
    e.preventDefault();
    const cs = [...g.children], cur = cs.findIndex((c) => c.classList.contains('on')), n = Math.max(0, Math.min(cs.length - 1, cur < 0 ? cs.length - 1 : cur + (e.key === 'ArrowRight' ? 1 : -1)));
    cs.forEach((c, i) => c.classList.toggle('on', i === n)); showTip(cs[n]);
  });
  document.addEventListener('focusout', (e) => { if (e.target.classList && e.target.classList.contains('s-gun')) { [...e.target.children].forEach((c) => c.classList.remove('on')); showTip(null); } });

  $('durumYenile').addEventListener('click', () => load(true));
  document.addEventListener('garage:lang', render);
  load(false);
})();
