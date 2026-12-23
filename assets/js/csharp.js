// Garage — C# Laboratuvarı (csharp.js)
// csharp.html'deki deneyler JavaScript değil: csharp/ klasöründeki C# kodu, Blazor WebAssembly ile ziyaretçinin tarayıcısında çalışır.
// Bu dosya yalnız çevresiyle ilgilenir: sekmeler, adresler (#lab-di:tuzak), .NET'in istek üzerine indirilip açılması,
// sayfa dilinin bileşenlere iletilmesi ve "ne indi?" tablosu. Sayfa açılırken .NET inmez; "Başlat", bir dersin "Burada dene"
// düğmesi ya da #lab-… ile biten bir adres başlatır.
(() => {
  'use strict';
  const G = window.GARAGE, lab = document.getElementById('csharpLab');
  if (!G || !lab) return;
  const $ = (s) => lab.querySelector(s), $$ = (s) => [...lab.querySelectorAll(s)];
  const T = (tr, en) => G.t(tr, en), esc = G.esc, KOK = document.body.dataset.root || '';
  const sayi = (n, d) => Number(n).toLocaleString(G.lang() === 'en' ? 'en-US' : 'tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const boy = (b) => (b < 1e6 ? sayi(b / 1e3, 0) + ' KB' : sayi(b / 1e6, 1) + ' MB');
  const kart = $('#csKart'), sekmeler = $$('.lab-sc [data-deney]'), bilesen = new Map(), ayar = {};
  let deney = sekmeler[0].dataset.deney, durum = 'kapali', bilgi = null, inen = 0, sira = 0, surec = null, calisan = null, hata = '';

  // ------------------------------------------------------------------ .NET: indir, aç
  // bilgi.json dosyaları, boyutları ve klasörü söyler. Yayında klasörün adı içeriğinin özetidir (build.mjs): içindekiler hiç
  // değişmez, bu yüzden önbellekten sorulmadan okunur. Yerelde scripts/csharp.mjs'in yazdığı assets/csharp/ kullanılır.
  async function bilgiAl() {
    if (bilgi) return bilgi;
    const r = await fetch(KOK + 'assets/csharp/bilgi.json', { cache: 'no-cache' });
    if (!r.ok) throw Object.assign(new Error('bilgi.json: ' + r.status), { yok: r.status === 404 });
    bilgi = await r.json();
    return bilgi;
  }
  const betik = (src) => new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = src; s.setAttribute('autostart', 'false'); s.onload = ok; s.onerror = () => no(new Error(src.split('/').pop()));
    document.head.appendChild(s);
  });
  // Üzerine gelince önden hazırlanan sayfada (prerender) indirme başlamasın; ziyaretçi sayfaya gerçekten geçince başlasın
  const gorunsun = () => new Promise((ok) => { if (document.prerendering) document.addEventListener('prerenderingchange', ok, { once: true }); else ok(); });

  function baslat() {
    if (surec) return surec;
    surec = (async () => {
      await gorunsun();
      const t0 = performance.now();
      durum = 'iniyor'; ciz();
      const b = await bilgiAl(), gz = new Map(b.dosyalar.map((d) => [d.ad, d.gz]));
      const adres = (ad) => new URL(KOK + 'assets/csharp/' + (b.yol || '') + '_framework/' + ad, document.baseURI).href;
      const hazir = new Promise((ok) => { window.csharpHazir = ok; });   // csharp/app/Program.cs: bileşen eklenebilir olunca
      let kopar; const kopuk = new Promise((_, no) => { kopar = no; });   // bir dosya inmezse Blazor beklemede kalıyor: biz söyleyelim
      // Betikleri tarayıcı modül olarak kendisi indirir; ötekiler buradan geçer ki ilerleme görülsün. Özet (SRI) yine denetlenir.
      const indir = (tur, ad, _, ozet) => (tur === 'dotnetjs' ? adres(ad)
        : fetch(adres(ad), { integrity: ozet, cache: 'force-cache' }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); inen += gz.get(ad) || 0; ciz(); return r; })
          .catch((e) => { kopar(new Error(ad + ' (' + e.message + ')')); throw e; }));
      await betik(adres('blazor.webassembly.js'));
      await Promise.race([window.Blazor.start({ loadBootResource: indir }).then(() => hazir), kopuk]);
      await yerlestir(deney);
      const [ad, tur, bit] = await window.DotNet.invokeMethodAsync('Garage.Csharp', 'Runtime');
      calisan = { ad, tur, bit, ms: performance.now() - t0 };
      durum = 'acik'; ciz();
      if (G.log) G.log('info', 'dotnet started', { runtime: ad, ms: Math.round(calisan.ms) });
      yerlestir(deney);   // açılırken başka bir sekmeye geçildiyse
      if (document.activeElement === document.body) { const b = $('.lab-sc [aria-selected="true"]'); if (b) b.focus({ preventScroll: true }); }   // "Başlat" gitti: klavyedeki yerini kaybetme
    })();
    surec.catch((e) => { if (calisan) return; durum = e.yok ? 'yok' : 'hata'; hata = e.message || String(e); ciz(); if (G.log) G.log('error', 'dotnet failed to start', { error: hata }); });
    return surec;
  }

  // Bir deneyin Blazor bileşenini sekmesine yerleştir (her biri ilk açılışında bir kez)
  function yerlestir(d) {
    const el = document.getElementById('cs-' + d);
    if (!bilesen.has(d)) {
      bilesen.set(d, window.Blazor.rootComponents.add(el, 'cs-' + d, Object.assign({ lang: G.lang() }, ilet(d))).then((r) => { el.parentNode.classList.add('calisiyor'); return r; }));
      if (G.metrics) G.metrics.inc('garage_lab_runs_total', { lab: 'csharp', deney: d });
    } else if (ayar[d]) bilesen.get(d).then((r) => r.setParameters(ilet(d)));
    return bilesen.get(d);
  }
  const ilet = (d) => { const v = ayar[d]; delete ayar[d]; return v ? { preset: v + '#' + (++sira) } : {}; };   // sayaç: aynı ayar yeniden istenince de işlesin

  // ------------------------------------------------------------------ başlatma kartı ve durum satırı
  function ciz() {
    lab.dataset.durum = durum;
    const top = Number(lab.dataset.gz) || (bilgi && bilgi.gz) || 0;
    $$('[data-cs-boy]').forEach((x) => { if (top) x.textContent = boy(top); });
    const b = kart.querySelector('[data-baslat]'), il = kart.querySelector('.cs-ilerle'), not = kart.querySelector('.cs-k-not');
    b.hidden = durum === 'iniyor' || durum === 'yok';
    b.querySelector('span').textContent = durum === 'hata' ? T('Yeniden dene', 'Try again') : T('Başlat', 'Start');
    il.hidden = durum !== 'iniyor';
    const oran = top ? Math.min(1, inen / top) : 0, bitti = oran > .93;   // betikler (modül olarak inenler) sayılmaz: gerisi açılış
    il.style.setProperty('--p', oran.toFixed(3));
    il.setAttribute('aria-valuenow', Math.round(oran * 100));
    il.querySelector('span').textContent = bitti ? T('.NET açılıyor…', 'Starting .NET…') : T('iniyor: ', 'downloading: ') + boy(inen) + ' / ' + boy(top || 1);
    not.hidden = !/^(hata|yok)$/.test(durum);
    if (durum === 'yok') not.innerHTML = T('Bu kopyada C# çıktısı yok: yayında GitHub derliyor. Kendi bilgisayarında <code>node scripts/csharp.mjs</code> aynı işi yapar.', 'This copy has no C# output: GitHub compiles it on deploy. On your own machine, <code>node scripts/csharp.mjs</code> does the same.');
    else if (durum === 'hata') not.innerHTML = T('.NET açılamadı: ', '.NET could not start: ') + '<code>' + esc(hata) + '</code>';
    $('#csDurum').innerHTML = durum === 'acik'
      ? '<i class="on"></i><b>' + esc(calisan.ad) + '</b> · ' + esc(calisan.tur) + ' · ' + esc(calisan.bit) + ' bit · ' + T(sayi(calisan.ms / 1000, 1) + ' sn’de açıldı', 'started in ' + sayi(calisan.ms / 1000, 1) + ' s')
      : '<i></i>' + (durum === 'iniyor' ? T('.NET iniyor…', 'downloading .NET…') : T('.NET kapalı', '.NET is off'));
  }

  // ------------------------------------------------------------------ sekmeler
  function sec(d, odak) {
    if (!document.getElementById('cs-' + d)) return false;
    deney = d;
    sekmeler.forEach((b) => { const on = b.dataset.deney === d; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; if (on && odak) b.focus(); });
    $$('.lab-p').forEach((p) => { p.hidden = p.id !== 'lab-' + d; });
    if (durum === 'acik') yerlestir(d); else document.getElementById('cs-' + d).parentNode.appendChild(kart);
    return true;
  }
  lab.addEventListener('click', (e) => {
    const t = e.target.closest('.lab-sc [data-deney]');
    if (t) { sec(t.dataset.deney); return; }
    if (e.target.closest('[data-baslat]')) {
      if (durum !== 'hata') { baslat(); return; }
      try { history.replaceState(history.state, '', '#lab-' + deney); } catch (x) { /* file:// */ }
      location.reload(); return;   // Blazor bir sayfada bir kez açılır; adres sayfa yenilenince yeniden başlatır
    }
    const kod = e.target.closest('[data-kod]');
    if (kod) { const g = kod.closest('.lab-kod'); g.querySelectorAll('[data-kod]').forEach((x) => x.setAttribute('aria-pressed', String(x === kod))); g.querySelectorAll('[data-kodp]').forEach((x) => { x.hidden = x.dataset.kodp !== kod.dataset.kod; }); }
  });
  $('.lab-sc').addEventListener('keydown', (e) => {
    const i = sekmeler.findIndex((b) => b.dataset.deney === deney), n = sekmeler.length;
    const k = { ArrowDown: (i + 1) % n, ArrowRight: (i + 1) % n, ArrowUp: (i - 1 + n) % n, ArrowLeft: (i - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (k == null) return;
    e.preventDefault(); sec(sekmeler[k].dataset.deney, true);
  });

  // Derslerden, yazılardan ve adresten (#lab-di, #lab-di:tuzak); ders.js çağırır
  function ac(yol, kaydir) {
    const [d, v] = String(yol || '').split(':');
    if (v) ayar[d] = v;
    if (!sec(d)) return false;
    baslat();
    if (kaydir) {
      lab.scrollIntoView({ behavior: G.reduce ? 'auto' : 'smooth', block: 'start' });
      setTimeout(() => { const b = $('.lab-sc [aria-selected="true"]'); if (b) b.focus({ preventScroll: true }); }, G.reduce ? 0 : 420);
    }
    return true;
  }
  G.lab = { ac };

  // ------------------------------------------------------------------ "Tarayıcına ne iniyor?": dosyalar ve boyutları (bilgi.json)
  const NE = {
    'dotnet.native.wasm': ['Mono: .NET’in çalışma zamanı, C’den WebAssembly’ye derlenmiş', 'Mono: the .NET runtime, compiled from C to WebAssembly'],
    'System.Private.CoreLib.wasm': ['temel türler: string, List, Task…', 'the core types: string, List, Task…'],
    'System.Text.Json.wasm': ['C# ile JavaScript arasında veri taşır', 'carries data between C# and JavaScript'],
    'Garage.Csharp.wasm': ['bu laboratuvarın kendi kodu', 'this lab’s own code'],
    'System.Linq.wasm': ['LINQ sekmesinde çalışan gerçek LINQ', 'the real LINQ behind the LINQ tab'],
    'Microsoft.Extensions.DependencyInjection.wasm': ['DI sekmesinde çalışan gerçek kapsayıcı', 'the real container behind the DI tab'],
    'dotnet.runtime.js': ['çalışma zamanını tarayıcıya bağlar', 'connects the runtime to the browser'],
    'dotnet.native.js': ['WebAssembly’nin tarayıcıya açılan kapıları (Emscripten)', 'WebAssembly’s doors to the browser (Emscripten)'],
    'blazor.webassembly.js': ['Blazor’un sayfa tarafı', 'the page side of Blazor']
  };
  const dosya = $('#csDosya');
  function tablo() {
    if (!bilgi || !dosya.open) return;
    const l = [...bilgi.dosyalar].sort((a, b) => b.gz - a.gz), ilk = l.filter((d, i) => i < 7 || NE[d.ad]), kalan = l.filter((d) => !ilk.includes(d)), en = l[0].gz;
    const blazor = (ad) => /^Microsoft\.AspNetCore\.Components/.test(ad) ? T('Blazor’un bileşenleri', 'Blazor’s components') : '';
    const satir = (ad, ne, gz) => '<tr><th scope="row">' + ad + '</th><td>' + ne + '</td><td>' + boy(gz) + '<span class="lab-cb" aria-hidden="true"><i style="width:' + Math.max(1, Math.min(100, gz / en * 100)).toFixed(1) + '%"></i></span></td></tr>';
    $('#csDosyaT').innerHTML = '<div class="lab-tw" tabindex="0" role="region" aria-label="' + esc(T('İnen dosyalar', 'Downloaded files')) + '"><table class="lab-t"><thead><tr><th scope="col">' + T('dosya', 'file') + '</th><th scope="col">' + T('ne işe yarıyor', 'what it does') + '</th><th scope="col">' + T('inen boyut', 'download size') + '</th></tr></thead><tbody>' +
      ilk.map((d) => satir(esc(d.ad), NE[d.ad] ? T(...NE[d.ad]) : blazor(d.ad), d.gz)).join('') +
      satir(T('öteki ' + kalan.length + ' dosya', kalan.length + ' other files'), T('küçük kütüphaneler', 'small libraries'), kalan.reduce((n, d) => n + d.gz, 0)) + '</tbody></table></div>';
  }
  dosya.addEventListener('toggle', () => { if (dosya.open) bilgiAl().then(tablo).catch(() => { $('#csDosyaT').innerHTML = '<p class="lab-bekle mono">' + T('Liste yüklenemedi.', 'The list could not be loaded.') + '</p>'; }); });

  document.addEventListener('garage:lang', () => { ciz(); tablo(); bilesen.forEach((p) => p.then((r) => r.setParameters({ lang: G.lang() }))); });
  ciz();
  lab.classList.add('hazir');
})();
