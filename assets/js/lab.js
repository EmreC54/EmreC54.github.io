// Garage — laboratuvar kabuğu (lab.js)
// Şema'daki Önbellek, API'deki Dayanıklılık ve Kontrol Odası'ndaki Kuyruk laboratuvarlarının ortak yanı: sekmeler, ayar düğmeleri, tohum, kod seçici,
// motorla (Web Worker) konuşma, sonuçların saklanması, karşılaştırma tablosu ve çizgi grafiği. Deneylerin kendisi
// onbellek.js, dayaniklilik.js ve kuyruk.js'te. ders.js bu dosyaları laboratuvara yaklaşınca yükler (sayfa açılışında indirilmez).
(function () {
  'use strict';
  const G = window.GARAGE;
  if (!G || window.GarageLab) return;
  const VTAG = ((((document.currentScript && document.currentScript.src) || '').match(/\?v=[\w.-]+/)) || [''])[0];

  // o: { kok: bölümün id'si, ad: metrik etiketi, motor: dosya, yedek: window'daki adı, D: durum { deney, tohum, <deney>: ayarlar },
  //      kisayol: { deney: 'ayar' } (#lab-deney:değer), ozel: { 'deney.ayar': (v) => … } (yeniden hesaplatmayan ayarlar), tikla: (e) => … }
  window.GarageLab = function (o) {
    const lab = document.getElementById(o.kok), D = o.D, CIZ = {}, sonuc = {};   // sonuc: deney → { ozet, r }
    const $ = (s, r) => (r || lab).querySelector(s), $$ = (s, r) => [...(r || lab).querySelectorAll(s)];
    const T = (tr, en) => G.t(tr, en), esc = G.esc;
    const yerel = () => (G.lang() === 'en' ? 'en-US' : 'tr-TR');
    const sayi = (n, d) => Number(n).toLocaleString(yerel(), { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
    const yuzde = (x, d) => { const s = sayi(x * 100, d == null ? 1 : d); return G.lang() === 'en' ? s + '%' : '%' + s; };
    const ms = (v) => sayi(v, v < 10 ? 1 : 0) + ' ms';
    const sn = (v) => sayi(v / 1000, v < 10000 ? 1 : 0) + T(' sn', ' s');
    const ayar = (d) => Object.assign({ tohum: D.tohum }, D[d]);

    // ---------------------------------------------------------------- motor istemcisi
    const MOTOR = (document.body.dataset.root || '') + 'assets/js/' + o.motor + VTAG, bekleyen = new Map();
    let isci = null, sira = 0, yedek = null;
    function yedekMotor() {   // Worker yoksa: aynı motor sayfada çalışır
      if (!yedek) yedek = new Promise((ok, no) => { const s = document.createElement('script'); s.src = MOTOR; s.onload = () => ok(window[o.yedek].DENEY); s.onerror = () => { yedek = null; no(new Error(o.motor)); }; document.head.appendChild(s); });
      return yedek;
    }
    function hesapla(deney, a) {
      if (typeof Worker !== 'function') return yedekMotor().then((M) => M[deney](a));
      return new Promise((ok, no) => {
        if (!isci) {
          isci = new Worker(MOTOR);
          isci.onmessage = (e) => { const p = bekleyen.get(e.data.id); if (!p) return; bekleyen.delete(e.data.id); if (e.data.ok) p.ok(e.data.r); else p.no(new Error(e.data.error)); };
          isci.onerror = (e) => { if (e.preventDefault) e.preventDefault(); const l = [...bekleyen.values()]; bekleyen.clear(); isci = null; l.forEach((p) => p.no(new Error(e.message || 'worker'))); };
        }
        const id = ++sira; bekleyen.set(id, { ok, no }); isci.postMessage({ id, deney, ayar: a });
      });
    }
    async function calistir(deney, kullanici) {
      const a = ayar(deney), ozet = JSON.stringify(a), eski = sonuc[deney];
      if (kullanici && G.metrics) G.metrics.inc('garage_lab_runs_total', { lab: o.ad, deney });
      if (eski && eski.ozet === ozet) { CIZ[deney](false); return; }
      const p = $('#lab-' + deney); p.setAttribute('aria-busy', 'true');
      try {
        const r = await hesapla(deney, a);
        if (JSON.stringify(ayar(deney)) !== ozet) return;   // bu arada ayar değişti: yeni hesap yolda
        sonuc[deney] = { ozet, r };
        CIZ[deney](true);
      } catch (e) {
        $$('[data-alan]', p).forEach((x, i) => { x.innerHTML = i ? '' : '<p class="lab-bekle mono">' + esc(T('Deney çalıştırılamadı: ', 'The experiment could not run: ') + e.message) + '</p>'; });
      } finally { p.removeAttribute('aria-busy'); }
    }
    const alan = (deney, ad) => $('#lab-' + deney + ' [data-alan="' + ad + '"]');
    const ozetle = (deney, metin, ikon) => { alan(deney, 'ozet').innerHTML = G.icon(ikon || 'bulb') + '<p>' + metin + '</p>'; };

    // ---------------------------------------------------------------- karşılaştırma tablosu
    // Her sayının altında, kendi sütununun en büyüğüne göre bir çubuk (sütunlar farklı birimlerde)
    function tablo(basliklar, satirlar) {
      const enb = basliklar.map((_, k) => Math.max(...satirlar.map((s) => s.h[k].v), 1e-9));
      return '<div class="lab-tw" tabindex="0" role="region" aria-label="' + esc(T('Karşılaştırma tablosu', 'Comparison table')) + '"><table class="lab-t"><thead><tr><th scope="col"><span class="vh">' + esc(T('strateji', 'strategy')) + '</span></th>' +
        basliklar.map((b) => '<th scope="col">' + esc(b[0]) + (b[1] ? '<small>' + esc(b[1]) + '</small>' : '') + '</th>').join('') + '</tr></thead><tbody>' +
        satirlar.map((s) => '<tr' + (s.secili ? ' class="sec"' : '') + '><th scope="row">' + (s.renk ? '<i style="background:' + s.renk + '" aria-hidden="true"></i>' : '') + esc(s.ad) + '</th>' +
          s.h.map((h, k) => '<td>' + esc(h.y) + '<span class="lab-cb" aria-hidden="true"><i style="width:' + Math.max(h.v > 0 ? 1.5 : 0, h.v / enb[k] * 100).toFixed(1) + '%"></i></span></td>').join('') + '</tr>').join('') + '</tbody></table></div>';
    }

    // ---------------------------------------------------------------- çizgi grafiği
    // Üstte gezinince (ya da ok tuşlarıyla) dikey imleç ve ipucu; seri adları çizginin ucunda. g: { seriler: [{ ad, renk, v, uc, ham, nokta }], x(i),
    // (v'de null: çizginin grafikten taştığı yer; ham: ipucunda yazacak gerçek değerler; nokta: [[x, y]] ölçülen noktalar)
    // ters(v), xMax, xAdim + xEt | xIsaret: [[v, ad]], yMax, yAdim, yEt, deger, baslik, ad, H, sag, sol, bant + bantAd, ref: { v, ad },
    // serit: [{ a, b, tur, ad }] + seritAd (durum şeridi; seritInce: ince çizilecek tür), sec(i) }. Dönen nesne başka bir grafikle eşlenebilir: a.es.push(b) → imleç ikisinde birlikte gezer.
    function cizgi(kutu, g, canli) {
      const svg = $('svg', kutu), tip = $('.ts-tip', kutu), W = Math.max(460, Math.round(kutu.clientWidth || 900)), H = g.H || 250, L = g.sol || 50, R = g.sag || 118, U = g.serit ? 44 : 18, A = 30;
      const X = (v) => L + (W - L - R) * v / g.xMax, Y = (v) => U + (H - U - A) * (1 - Math.min(v, g.yMax) / g.yMax);
      let h = '';
      if (g.bant) { const x0 = X(g.bant[0]), x1 = Math.max(x0 + 1.5, X(g.bant[1])); h += '<rect class="lab-bant" x="' + x0.toFixed(1) + '" y="' + U + '" width="' + (x1 - x0).toFixed(1) + '" height="' + (H - U - A) + '"/><text class="lab-ax" x="' + (x0 + 5).toFixed(1) + '" y="' + (g.serit ? 16 : U - 6) + '">' + esc(g.bantAd) + '</text>'; }
      for (let v = 0; v <= g.yMax + 1e-9; v += g.yAdim) h += '<line class="lab-iz" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '"/><text class="lab-ax" x="' + (L - 8) + '" y="' + (Y(v) + 3.5).toFixed(1) + '" text-anchor="end">' + esc(g.yEt(v)) + '</text>';
      const isaret = g.xIsaret || (() => { const l = []; for (let v = 0; v <= g.xMax + 1e-9; v += g.xAdim) l.push([v, g.xEt(v)]); return l; })();
      isaret.forEach(([v, ad]) => { h += (g.xIsaret ? '<line class="lab-iz" x1="' + X(v).toFixed(1) + '" x2="' + X(v).toFixed(1) + '" y1="' + U + '" y2="' + (H - A) + '"/>' : '') + '<text class="lab-ax" x="' + X(v).toFixed(1) + '" y="' + (H - 9) + '" text-anchor="middle">' + esc(ad) + '</text>'; });
      if (g.serit) g.serit.forEach((s) => { const x0 = X(s.a), w = Math.max(1.5, X(s.b) - x0 - 1); const ince = s.tur === g.seritInce; h += '<rect class="lab-s ' + s.tur + '" x="' + x0.toFixed(1) + '" y="' + (ince ? 28 : 23) + '" width="' + w.toFixed(1) + '" height="' + (ince ? 4 : 14) + '" rx="2"/>' + (!ince && w > s.ad.length * 6.6 + 8 ? '<text class="lab-st ' + s.tur + '" x="' + (x0 + 5).toFixed(1) + '" y="33.5">' + esc(s.ad) + '</text>' : ''); });
      if (g.serit) h += '<text class="lab-ax" x="' + (L - 8) + '" y="33.5" text-anchor="end">' + esc(g.seritAd) + '</text>';
      if (g.ref) h += '<line class="lab-ref" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(g.ref.v).toFixed(1) + '" y2="' + Y(g.ref.v).toFixed(1) + '"/><text class="lab-reft" x="' + (L + 7) + '" y="' + (Y(g.ref.v) - 6).toFixed(1) + '">' + esc(g.ref.ad) + '</text>';
      const sonu = (s) => { let i = s.v.length - 1; while (i > 0 && s.v[i] == null) i--; return s.v[i]; };
      const uc = g.seriler.map((s) => ({ s, y: Y(sonu(s)) })).sort((a, b) => a.y - b.y);
      for (let k = 1; k < uc.length; k++) uc[k].y = Math.max(uc[k].y, uc[k - 1].y + 17);
      const tasma = uc.length ? uc[uc.length - 1].y - (H - A + 4) : 0; if (tasma > 0) uc.forEach((x) => { x.y -= tasma; });
      g.seriler.forEach((s) => { h += '<path class="lab-c' + (canli && !G.reduce && !G.lite() ? ' ciz' : '') + '" pathLength="1" stroke="' + s.renk + '" d="' + Array.from(s.v, (v, i) => (v == null ? '' : (i && s.v[i - 1] != null ? 'L' : 'M') + X(g.x(i)).toFixed(1) + ' ' + Y(v).toFixed(1))).join('') + '"/>'; });
      g.seriler.forEach((s) => (s.nokta || []).forEach(([x, y]) => { if (y <= g.yMax) h += '<circle class="lab-olc" cx="' + X(x).toFixed(1) + '" cy="' + Y(y).toFixed(1) + '" r="4" stroke="' + s.renk + '"/>'; }));
      uc.forEach(({ s, y }) => { h += '<circle cx="' + (W - R + 8) + '" cy="' + y.toFixed(1) + '" r="4" fill="' + s.renk + '"/><text class="lab-uc" x="' + (W - R + 17) + '" y="' + (y + 4).toFixed(1) + '">' + esc(s.uc) + '</text>'; });
      h += '<g class="lab-im" visibility="hidden"><line y1="' + U + '" y2="' + (H - A) + '"/>' + g.seriler.map((s) => '<circle r="4" fill="' + s.renk + '"/>').join('') + '</g>';
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('height', H); svg.innerHTML = h;
      svg.setAttribute('aria-label', g.ad);
      const im = $('.lab-im', svg), n = g.seriler[0].v.length, kendi = { es: [] };
      let i = -1;
      kendi.goster = (k, sessiz) => {
        i = Math.max(0, Math.min(n - 1, k));
        const x = X(g.x(i));
        im.setAttribute('visibility', 'visible'); $('line', im).setAttribute('x1', x); $('line', im).setAttribute('x2', x);
        $$('circle', im).forEach((c, j) => { const v = g.seriler[j].v[i]; c.setAttribute('visibility', v == null ? 'hidden' : 'inherit'); c.setAttribute('cx', x); if (v != null) c.setAttribute('cy', Y(v)); });
        tip.innerHTML = g.seriler.map((s) => '<p><i style="background:' + s.renk + '"></i><b>' + esc(g.deger((s.ham || s.v)[i])) + '</b><span>' + esc(s.ad) + '</span></p>').join('') + '<small>' + esc(g.baslik(i)) + '</small>';
        tip.hidden = false;
        const olcek = svg.getBoundingClientRect().width / W, tw = tip.offsetWidth, px = x * olcek;
        tip.style.left = (px + 14 + tw > kutu.clientWidth ? px - tw - 14 : px + 14) + 'px'; tip.style.top = (U * olcek + 4) + 'px';
        if (!sessiz) { if (g.sec) g.sec(i); kendi.es.forEach((e) => e.goster(i, true)); }
      };
      kendi.gizle = (sessiz) => { tip.hidden = true; im.setAttribute('visibility', 'hidden'); i = -1; if (sessiz !== true) { if (g.sec) g.sec(-1); kendi.es.forEach((e) => e.gizle(true)); } };
      svg.onpointermove = (e) => { const r = svg.getBoundingClientRect(), v = ((e.clientX - r.left) / r.width * W - L) / (W - L - R) * g.xMax; kendi.goster(Math.round(g.ters(v))); };
      svg.onpointerleave = kendi.gizle; svg.onblur = kendi.gizle;
      svg.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key]; if (e.key === 'Home') kendi.goster(0); else if (e.key === 'End') kendi.goster(n - 1); else if (e.key === 'Escape') kendi.gizle(); else if (d) kendi.goster(i < 0 ? 0 : i + d); else return; e.preventDefault(); };
      kendi.gizle();
      return kendi;
    }
    const lejant = (l) => '<div class="lab-lej">' + l.map(([renk, ad, cls]) => '<span><i class="' + (cls || '') + '" style="background-color:' + renk + '"></i>' + esc(ad) + '</span>').join('') + '</div>';

    // ---------------------------------------------------------------- sekmeler ve ayarlar
    const sekmeler = $$('.lab-sc [data-deney]');
    function sec(deney, odak) {
      if (!CIZ[deney]) return;
      D.deney = deney;
      sekmeler.forEach((b) => { const on = b.dataset.deney === deney; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on && odak) b.focus(); });
      $$('.lab-p').forEach((p) => { p.hidden = p.id !== 'lab-' + deney; });
      calistir(deney);
    }
    function ayarla(deney, ad, v) {
      const seg = $('[data-ayar="' + deney + '.' + ad + '"]');
      if (!seg || !$('[data-v="' + v + '"]', seg)) return false;
      $$('button', seg).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === String(v))));
      const oz = o.ozel && o.ozel[deney + '.' + ad];
      if (oz) oz(v); else D[deney][ad] = isNaN(+v) ? v : +v;
      return true;
    }
    const tohumYaz = () => { $('[data-alan="tohum"]').textContent = D.tohum; };
    lab.addEventListener('click', (e) => {
      const t = e.target.closest('.lab-sc [data-deney]');
      if (t) { sec(t.dataset.deney); return; }
      const b = e.target.closest('[data-ayar] [data-v]');
      if (b) { const yol = b.closest('[data-ayar]').dataset.ayar, [d, k] = yol.split('.'); if (ayarla(d, k, b.dataset.v) && !(o.ozel && o.ozel[yol])) calistir(d, true); return; }
      const kod = e.target.closest('[data-kod]');
      if (kod) { const g = kod.closest('.lab-kod'); $$('[data-kod]', g).forEach((x) => x.setAttribute('aria-pressed', String(x === kod))); $$('[data-kodp]', g).forEach((x) => { x.hidden = x.dataset.kodp !== kod.dataset.kod; }); return; }
      if (e.target.closest('[data-tohum]')) { D.tohum++; tohumYaz(); calistir(D.deney, true); return; }
      if (o.tikla) o.tikla(e);
    });
    $('.lab-sc').addEventListener('keydown', (e) => {
      const i = sekmeler.findIndex((b) => b.dataset.deney === D.deney), n = sekmeler.length;
      const k = { ArrowDown: (i + 1) % n, ArrowRight: (i + 1) % n, ArrowUp: (i - 1 + n) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
      if (k == null) return;
      e.preventDefault(); sec(sekmeler[k].dataset.deney, true);
    });
    // Derslerden, yazılardan ve adresten (#lab-tahliye:tarama): "tahliye", "tahliye:tarama", "bayat:once"
    function ac(yol, kaydir) {
      const [deney, v] = String(yol || '').split(':');
      if (!CIZ[deney]) return false;
      if (v) ayarla(deney, o.kisayol[deney], v);
      sec(deney);
      if (kaydir) {
        lab.scrollIntoView({ behavior: G.reduce ? 'auto' : 'smooth', block: 'start' });
        lab.classList.remove('ders-hedef'); void lab.offsetWidth; lab.classList.add('ders-hedef'); setTimeout(() => lab.classList.remove('ders-hedef'), 1900);
        setTimeout(() => { const b = $('.lab-sc [aria-selected="true"]'); if (b) b.focus({ preventScroll: true }); }, G.reduce ? 0 : 420);
      }
      return true;
    }
    // Deneylerin çizim işlevleri verilince başlar: ilk sekme, dil değişince ve genişlik değişince yeniden çizim
    function basla(ciz) {
      Object.assign(CIZ, ciz);
      let boy = 0, zt = 0;
      new ResizeObserver(() => { const w = lab.clientWidth; if (w === boy) return; const ilk = !boy; boy = w; if (ilk) return; clearTimeout(zt); zt = setTimeout(() => { if (sonuc[D.deney]) CIZ[D.deney](false); }, 120); }).observe(lab);
      document.addEventListener('garage:lang', () => { if (sonuc[D.deney]) CIZ[D.deney](false); });   // ötekiler açılınca zaten yeniden çiziliyor
      G.lab = { ac };
      tohumYaz(); sec(D.deney);
      lab.classList.add('hazir');
    }
    return { lab, $, $$, T, esc, sayi, yuzde, ms, sn, D, sonuc, alan, ozetle, tablo, cizgi, lejant, calistir, basla };
  };
})();
