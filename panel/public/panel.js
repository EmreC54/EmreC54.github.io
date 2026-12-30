// Arka Ofis — panel (panel.js)
// Beş ekran: Genel bakış, İçerik, Yayın, Uyarılar, Güvenlik. Gösterilen her şey üç yerden gelir: panelin sunucusu (siteyi 15 dakikada bir
// yoklar; cihazlar, ayarlar), sitenin kendi dosyaları (/api/*.json, posts/index.json) ve GitHub'ın herkese açık API'si.
// Ziyaretçiyle ilgili hiçbir veri yoktur.
const $ = (s, k) => (k || document).querySelector(s), $$ = (s, k) => [...(k || document).querySelectorAll(s)];
const DK = 6e4, SA = 36e5, GUN = 864e5, esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

// ------------------------------------------------------------------ biçimler
const s0 = (n) => Math.round(n).toLocaleString('tr-TR'), yuzde = (o) => '%' + (Math.floor(o * 1e4 + 1e-6) / 100).toLocaleString('tr-TR');   // aşağı yuvarlanır: %99,99 “%100” görünmesin
const trh = (t, o) => new Date(t).toLocaleDateString('tr-TR', o || { day: 'numeric', month: 'long' });
const saat = (t) => new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
const gunBas = (t, ek) => { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + (ek || 0)); return d.getTime(); };
const once = (t) => { const f = Date.now() - t; return f < 9e4 ? 'şimdi' : f < 59.5 * DK ? Math.round(f / DK) + ' dakika önce' : f < 23.5 * SA ? Math.round(f / SA) + ' saat önce' : f < 2 * GUN ? 'dün' : Math.floor(f / GUN) + ' gün önce'; };
const ortanca = (l) => { if (!l.length) return 0; const a = [...l].sort((x, y) => x - y); return a[a.length >> 1]; };
const duz = (s) => String(s || '').replace(/[İIı]/g, 'i').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
const sureYaz = (dk) => { dk = Math.round(dk); return dk < 60 ? dk + ' dk' : dk < 1440 ? Math.floor(dk / 60) + ' sa' + (dk % 60 ? ' ' + dk % 60 + ' dk' : '') : Math.round(dk / 1440) + ' gün'; };

const IK = {
  genel: '<path d="M3 13h4l3-8 4 14 3-6h4"/>', icerik: '<path d="M6 3h9l4 4v14H6ZM14 3v5h5M9 13h7M9 17h5"/>', yayin: '<path d="M12 15V4M8 8l4-4 4 4M4 15v5h16v-5"/>', uyari: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l2 2H4ZM10 21h4"/>', kilit: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  dis: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>', yaz: '<path d="M4 20l1-4L16 5l3 3L8 19ZM14 7l3 3"/>', ara: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>', oynat: '<path d="M7 5l11 7-11 7Z"/>', tamam: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', dal: '<circle cx="7" cy="5" r="2.200"/><circle cx="7" cy="19" r="2.200"/><circle cx="17" cy="9" r="2.200"/><path d="M7 7.200v9.600M17 11.200c0 3.300-4 3.800-7.500 4.800"/>', rapor: '<path d="M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6"/>',
  parmak: '<path d="M7 19c1-2 1.500-4 1.500-7a3.500 3.500 0 0 1 7 0c0 1.500 0 3-.3 4.500M12 12c0 3.500-.5 6-1.700 8.500M4.500 15c.5-1 .7-2 .7-3a6.800 6.800 0 0 1 11-5.400M18.500 10c.3 2.500.2 5-.4 7.500M14.600 20c.2-.5.3-1 .4-1.500"/>'
};
const i = (a) => '<svg class="i" viewBox="0 0 24 24" aria-hidden="true">' + IK[a] + '</svg>';

// ------------------------------------------------------------------ sunucu
async function api(y, g) {
  let r; try { r = await fetch('/api/' + y, g === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(g) }); } catch (e) { throw new Error('Sunucuya ulaşılamadı. Bağlantını kontrol et.'); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && d.hata === 'tazele') { await parmakIzi(); return api(y, g); }   // önemli işlerden önce parmak izi yeniden istenir
  if (r.status === 401 && d.hata === 'giris') { kilitle(1); throw new Error('Oturumun süresi doldu.'); }
  if (!r.ok) throw new Error(d.hata || 'Sunucu ' + r.status + ' döndürdü.'); return d;
}
const b64c = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)), b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function parmakIzi() {
  const b = await api('giris/basla', {}), k = await navigator.credentials.get({ publicKey: { challenge: b64c(b.challenge), rpId: b.rpId, userVerification: 'required', timeout: 9e4 } }), y = k.response;
  return api('giris/bitir', { id: b64(k.rawId), clientDataJSON: b64(y.clientDataJSON), authenticatorData: b64(y.authenticatorData), signature: b64(y.signature) });
}
async function tanit(kod, ad) {
  const b = await api('cihaz/basla', { kod }), k = await navigator.credentials.create({ publicKey: { challenge: b64c(b.challenge), rp: { id: b.rpId, name: 'Arka Ofis' }, user: { id: b64c(b.kimlik), name: 'Arka Ofis', displayName: 'Arka Ofis' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' }, attestation: 'none', timeout: 12e4, excludeCredentials: b.var.map((x) => ({ type: 'public-key', id: b64c(x) })) } });
  return api('cihaz/bitir', { kod, ad, clientDataJSON: b64(k.response.clientDataJSON), attestationObject: b64(k.response.attestationObject) });
}
const parmakHata = (e) => (e && e.name === 'NotAllowedError' ? 'Doğrulama tamamlanmadı. Yeniden dene.' : e && e.name === 'InvalidStateError' ? 'Bu cihaz zaten tanıtılmış. Girişi dene.' : e && e.name === 'NotSupportedError' ? 'Bu cihazda ekran kilidi (PIN ya da parmak izi) açık değil.' : (e && e.message) || 'Olmadı, yeniden dene.');

// ------------------------------------------------------------------ veriler
const S = { ekran: 'genel', donem: '24', girdi: 0 };
let T = null, VAR = {}, SITE = '', DEPO = '', GV = null, abonem = false;   // tercihler, tanımlı anahtarlar, güvenlik ekranı, bu tarayıcı bildirime abone mi
let YOK = [], kapali = 0;   // yoklamalar: [zaman, ms] (ms -1: site cevap vermedi); üst üste kaç yoklama cevapsız
let GH = null, ghT = 0, ghSorun = '', ghBekle = 0, SD = {};   // GitHub'dan gelenler (alındığı an, son sorun, o ana kadar sorma); sitenin kendi dosyaları
const YOKLAMA_ARA = 15 * DK, yokEkle = (l) => { for (const [dk, ms] of l) YOK.push([dk * DK, ms]); };
const gh = async (y) => {
  let r; try { r = await fetch('https://api.github.com/repos/' + DEPO + y, { headers: { Accept: 'application/vnd.github+json' } }); } catch (e) { ghBekle = Date.now() + 2 * DK; throw new Error('GitHub’a ulaşılamadı. Bağlantını kontrol et.'); }
  if ((r.status === 403 || r.status === 429) && r.headers.get('x-ratelimit-remaining') === '0') { ghBekle = +r.headers.get('x-ratelimit-reset') * 1e3 + 5e3; throw new Error('GitHub’ın saatlik okuma sınırı doldu. Yeniden açılacağı saat: ' + saat(ghBekle) + '.'); }
  if (!r.ok) { ghBekle = Date.now() + 2 * DK; throw new Error('GitHub ' + r.status + ' döndürdü.'); } return r.json();
};
const PR = (x) => ({ no: x.number, ad: x.title.replace(/ \(madde.*\)$/, ''), url: x.html_url, t: Date.parse(x.merged_at || x.created_at), taslak: x.draft, sha: x.head && x.head.sha });
const ince = (r) => r && { conclusion: r.conclusion, html_url: r.html_url, updated_at: r.updated_at, created_at: r.created_at, head_sha: r.head_sha, display_title: r.display_title, head_commit: r.head_commit && { message: r.head_commit.message, timestamp: r.head_commit.timestamp } };
let ghIs = null; function githubAl(zorla) {   // GitHub'ın saatlik sınırına takılmamak için en çok 10 dakikada bir
  if (ghIs) return ghIs; if (!zorla && GH && Date.now() - ghT < 10 * DK) return Promise.resolve(GH); if (Date.now() < ghBekle) return GH ? Promise.resolve(GH) : Promise.reject(new Error(ghSorun));
  return (ghIs = (async () => {
    const den = new Date(gunBas(Date.now(), -29)).toISOString().slice(0, 10), kosu = async (f) => { const y = '/actions/workflows/' + f + '/runs?per_page=100&created=%3E%3D' + den, a = await gh(y); return a.total_count > 100 ? [...a.workflow_runs, ...(await gh(y + '&page=2')).workflow_runs] : a.workflow_runs; };
    const [d, s, biten, acik] = await Promise.all([kosu('deploy.yml'), kosu('smoke.yml'), gh('/pulls?state=closed&base=main&per_page=20&sort=updated&direction=desc'), gh('/pulls?state=open&per_page=10')]);
    const g = Array.from({ length: 30 }, (_, k) => [gunBas(Date.now(), k - 29), 0, 0, 0, 0]), ekle = (l, x) => l.forEach((r) => { const q = g.find((y) => y[0] === gunBas(r.created_at)); if (q && r.conclusion === 'success') q[x]++; else if (q && r.conclusion === 'failure') q[x + 1]++; }); ekle(d, 1); ekle(s, 3);
    const bit = d.filter((r) => r.conclusion === 'success'), gor = new Set(), geri = bit.filter((r) => { if (gor.has(r.head_sha)) return false; gor.add(r.head_sha); return true; }).slice(1, 7), bitti = (l) => l.find((r) => r.status === 'completed' && r.conclusion !== 'cancelled' && r.conclusion !== 'skipped');
    const PRler = acik.map(PR); await Promise.all(PRler.slice(0, 3).map(async (p) => { try { const l = (await gh('/commits/' + p.sha + '/check-runs?per_page=50')).check_runs; p.durum = !l.length ? '' : l.some((c) => /^(failure|timed_out|action_required)$/.test(c.conclusion)) ? 'kotu' : l.some((c) => c.status !== 'completed') ? 'surer' : 'iyi'; } catch (e) { p.durum = ''; } }));
    GH = { g, geri: geri.map(ince), suren: [...d, ...s].filter((r) => r.status !== 'completed').length, yayin: ince(bitti(d)), duman: ince(bitti(s)), sn: ortanca(bit.map((r) => (new Date(r.updated_at) - new Date(r.run_started_at || r.created_at)) / 1e3)), yayinlar: bit.map((r) => Date.parse(r.updated_at)), biten: biten.filter((x) => x.merged_at).map(PR).sort((a, b) => b.t - a.t), acik: PRler }; ghT = Date.now(); ghSorun = ''; try { localStorage.setItem('github', JSON.stringify([ghT, DEPO, GH])); } catch (e) { /* saklanamazsa bir dahaki açılışta beklenir */ } return GH;
  })().catch((e) => { ghSorun = e.message; if (!GH) throw e; return GH; }).finally(() => { ghIs = null; }));
}
const ghSakli = () => { try { const [t, d, g] = JSON.parse(localStorage.getItem('github')); if (d === DEPO && t > Date.now() - GUN) { GH = g; ghT = t; } } catch (e) { /* ilk açılış */ } };   // panel açılırken son bilinen hâl hemen görünür, yenisi arkadan gelir
const ghNot = () => (GH && ghSorun ? '<p class="acik" style="margin-top:0">' + esc(ghSorun) + ' Görünen bilgiler ' + trh(ghT) + ' ' + saat(ghT) + ' itibarıyla.</p>' : '');
async function siteAl() {   // sitenin kendi dosyaları: biri gelmezse gerisi yine görünür
  const al = async (y) => { try { const r = await fetch(SITE + y, { cache: 'no-cache' }); return r.ok ? await r.json() : null; } catch (e) { return null; } };
  const [ic, yazilar, surum, hafta] = await Promise.all(['/api/icindekiler.json', '/posts/index.json', '/build.json', '/api/haftalik.json'].map(al));
  SD = { sayfalar: [], ...ic, yazilar: ((yazilar && yazilar.posts) || []).slice().sort((a, b) => String(b.date).localeCompare(a.date)), surum, hafta: hafta && hafta.haftalar && hafta.haftalar[0], alindi: !!ic };
}
const ADMIN = () => SITE + '/admin/#/collections/posts';

// ------------------------------------------------------------------ parçalar
const bag = (u, m, ek) => '<a href="' + esc(u) + '" target="_blank" rel="noopener"' + (ek || '') + '>' + m + '</a>', satirlar = (l) => '<div class="kay"><table><tbody>' + l.join('') + '</tbody></table></div>';
const kilavuz = (b) => 'https://github.com/' + DEPO + '/blob/main/panel/KURULUM.md#' + b;
const beklet = (ik, m) => '<div class="bosluk">' + i(ik) + '<p>' + m + '</p></div>';

// Cevap süresi grafiği. Dönem dilimlere bölünür; her nokta dilimin ortancası, cevapsız kalan dilim kırmızı. Yoklama olmayan yerde çizgi kopar
const DONEM = { 24: ['24 saat', 24 * SA, 96], 7: ['7 gün', 7 * GUN, 168], 30: ['30 gün', 30 * GUN, 180], 90: ['90 gün', 90 * GUN, 90] };
function cizgi(kutu) {
  const [, sure, n] = DONEM[S.donem], b = Math.ceil(Date.now() / YOKLAMA_ARA) * YOKLAMA_ARA, a = b - sure, dl = sure / n, W = kutu.clientWidth, Y = kutu.clientHeight, sl = 56, sg = 12, ut = 14, al = 34;
  const kova = Array.from({ length: n }, () => []); for (const [t, ms] of YOK) { const k = Math.floor((t - a) / dl); if (k >= 0 && k < n) kova[k].push(ms); }
  const d = kova.map((l) => { const iyi = l.filter((x) => x > 0); return { n: l.length, ms: iyi.length ? ortanca(iyi) : 0, yok: l.length - iyi.length }; }), en = Math.max(100, ...d.map((x) => x.ms)), ham = en / 3, us = Math.pow(10, Math.floor(Math.log10(ham))), ad = [1, 2, 2.5, 5, 10].find((k) => k * us >= ham) * us, ust = Math.ceil(en / ad) * ad;
  const x = (k) => sl + (W - sl - sg) * (k + .5) / n, y = (v) => ut + (Y - ut - al) * (1 - v / ust), fmt = (v) => (v < 1000 ? s0(v) + ' ms' : (v / 1000).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' sn'), dolu = d.map((q, k) => k).filter((k) => d[k].ms), bos = dolu.length < 2 ? 0 : Math.max(2, Math.ceil(1.6 * YOKLAMA_ARA / dl));
  let s = '<svg viewBox="0 0 ' + W + ' ' + Y + '" role="img" aria-label="Sitenin cevap süresi, ' + DONEM[S.donem][0] + '">'; for (let v = 0; v <= ust + 1e-9; v += ad) s += '<line class="izg" x1="' + sl + '" x2="' + (W - sg) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text class="eks" x="' + (sl - 10) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + (v ? fmt(v) : '0') + '</text>';
  const saatlik = sure <= GUN, adim = (saatlik ? 3 * SA : S.donem === '7' ? GUN : S.donem === '30' ? 4 * GUN : 13 * GUN) * (W < 560 ? 2 : 1), X = (t) => sl + (W - sl - sg) * (t - a) / sure, bas = saatlik ? Math.ceil(a / adim) * adim : gunBas(a, 1), yayinlar = S.donem === '90' ? [] : (GH && GH.yayinlar) || [];   // yayınların 30 günlük geçmişi bilinir
  for (let t = bas; t < b; t += adim) { const q = X(t); if (q > sl + 14 && q < W - 30) s += '<text class="eks" x="' + q.toFixed(1) + '" y="' + (Y - 6) + '" text-anchor="middle">' + (saatlik ? saat(t).replace(':', '.') : trh(t, S.donem === '7' ? { weekday: 'short', day: 'numeric' } : { day: 'numeric', month: 'short' })) + '</text>'; }
  for (const t of yayinlar) if (t > a && t < b) s += '<circle cx="' + X(t).toFixed(1) + '" cy="' + (Y - al + 9) + '" r="3" fill="#6DB3F8"/>';
  let yol = '', onceki = -9; const bolum = []; for (const k of dolu) { if (k - onceki > bos) { bolum.push([k, k]); yol += 'M'; } else { yol += 'L'; bolum[bolum.length - 1][1] = k; } yol += x(k).toFixed(1) + ' ' + y(d[k].ms).toFixed(1); onceki = k; }
  if (yol) s += '<path d="' + yol + '" fill="none" stroke="#F2B33D" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>'; for (const [p, q] of bolum) if (p === q) s += '<circle cx="' + x(p).toFixed(1) + '" cy="' + y(d[p].ms).toFixed(1) + '" r="3" fill="#F2B33D"/>';
  d.forEach((q, k) => { if (q.yok) s += '<rect x="' + (x(k) - Math.max(1.5, (W - sl - sg) / n / 2 - .5)).toFixed(1) + '" y="' + ut + '" width="' + Math.max(3, (W - sl - sg) / n - 1).toFixed(1) + '" height="' + (Y - ut - al) + '" fill="#FF7A70" opacity=".5"/>'; });
  kutu.innerHTML = s + '<g class="im" visibility="hidden"><line y1="' + ut + '" y2="' + (Y - al) + '" stroke="rgba(255,255,255,.35)"/><circle r="4.5" fill="#F2B33D" stroke="#0c0d10" stroke-width="2"/></g></svg>';
  const im = $('.im', kutu), cz = im.firstChild, da = im.lastChild;
  kutu.onpointermove = (e) => {
    const k = Math.max(0, Math.min(n - 1, Math.floor((e.clientX - kutu.getBoundingClientRect().left - sl) / (W - sl - sg) * n))), q = d[k], t = a + k * dl; im.setAttribute('visibility', 'visible'); cz.setAttribute('x1', x(k)); cz.setAttribute('x2', x(k)); da.setAttribute('visibility', q.ms ? 'inherit' : 'hidden'); if (q.ms) { da.setAttribute('cx', x(k)); da.setAttribute('cy', y(q.ms)); }
    const ne = dl >= GUN ? trh(t + dl / 2, { day: 'numeric', month: 'long', weekday: 'long' }) : trh(t, { day: 'numeric', month: 'long' }) + ', ' + saat(t) + (dl > YOKLAMA_ARA ? '–' + saat(t + dl) : ''), ys = yayinlar.filter((z) => z >= t && z < t + dl).length;
    ipucu((q.n ? (q.ms ? '<b>' + fmt(q.ms) + '</b>' + (q.n > 1 ? ' ortanca' : '') : '<b>cevap yok</b>') + (q.yok && q.ms ? '<br>' + q.yok + ' yoklama cevapsız' : '') : '<b>yoklama yok</b>') + '<br><span class="on2">' + ne + '</span>' + (ys ? '<br>' + ys + ' yayın' : ''), e.clientX, e.clientY);
  };
  kutu.onpointerleave = () => { im.setAttribute('visibility', 'hidden'); ipucu(); };
}

// ------------------------------------------------------------------ ekran: genel bakış
function isler() {   // ilgilenilmesi gerekenler, önem sırasıyla
  const l = [], ek = (ik, m, tur) => l.push('<li' + (tur ? ' class="' + tur + '"' : '') + '>' + i(ik) + '<p>' + m + '</p></li>'), git2 = (e, m) => '<button type="button" data-ekran="' + e + '">' + m + '</button>';
  if (kapali) ek('genel', '<b>Site cevap vermiyor.</b> Son ' + kapali + ' yoklama karşılıksız kaldı. ' + bag('https://www.githubstatus.com/', 'GitHub’ın durumuna bak'), 'kotu');
  if (GH) {
    if (GH.yayin && GH.yayin.conclusion !== 'success') ek('yayin', '<b>Son yayın takıldı.</b> Site önceki hâliyle açık. ' + bag(GH.yayin.html_url, 'Ne olduğuna bak'), 'kotu');
    if (GH.duman && GH.duman.conclusion !== 'success') ek('yayin', '<b>Son duman testi takıldı.</b> ' + bag(GH.duman.html_url, 'Ne olduğuna bak'), 'kotu');
    for (const p of GH.acik) ek('dal', '<b>#' + p.no + ' ' + esc(p.ad) + '</b><br>' + (p.taslak ? 'Taslak.' : p.durum === 'kotu' ? 'Denetimlerden biri takıldı.' : p.durum === 'surer' ? 'Denetimler sürüyor.' : p.durum === 'iyi' ? 'Denetimler geçti, birleştirmeni bekliyor.' : 'Açık.') + ' ' + bag(p.url, 'PR’ı aç'), p.durum === 'kotu' ? 'kotu' : '');
  }
  const t = (SD.yazilar || []).filter((p) => p.draft).length; if (t) ek('icerik', '<b>' + t + ' taslak yazı</b> yayınlanmayı bekliyor. ' + git2('icerik', 'Yazılara git'));
  if (T && !Object.values(T.kanal).some(Boolean)) ek('uyari', 'Site kapanırsa ya da bir yayın takılırsa <b>haberin olmaz</b>: hiçbir bildirim kanalı açık değil. ' + git2('uyarilar', 'Kanal aç'));
  if (GV && GV.cihazlar.length === 1) ek('kilit', 'Kapıyı <b>tek cihaz</b> açıyor. Onu kaybedersen yeni kurulum kodu gerekir; telefonunu da ekle. ' + git2('guvenlik', 'Cihaz ekle'));
  if (!VAR.github) ek('yayin', 'Yayın düğmeleri kapalı: <b>GitHub anahtarı</b> eklenmemiş. ' + bag(kilavuz('github'), 'Nasıl eklenir?'));
  return l.length ? '<ul class="dikkat">' + l.join('') + '</ul>' : !GH && !ghSorun ? '<p class="bos">Bakılıyor…</p>' : '<p class="bos tmm">' + i('tamam') + 'Bekleyen bir iş yok.</p>';
}
function genel(k) {
  const n = Date.now(), ay = YOK.filter((x) => x[0] > n - 30 * GUN), iyi = ay.filter((x) => x[1] > 0), gun = YOK.filter((x) => x[0] > n - GUN && x[1] > 0).map((x) => x[1]), son = YOK[YOK.length - 1], ilk = YOK.length ? YOK[0][0] : n, gd = Math.min(30, Math.max(1, Math.round((n - ilk) / GUN))), ds = GH && GH.g.reduce((a, x) => [a[0] + x[3], a[1] + x[4]], [0, 0]);
  const kutu = (ad, v, alt, tur) => '<div><span>' + ad + '</span><strong' + (tur ? ' class="' + tur + '"' : '') + '>' + v + '</strong><small>' + alt + '</small></div>', gy = GH && GH.yayin, h = SD.hafta, yz = (SD.yazilar || []).filter((p) => !p.draft), su = SD.surum;
  k.innerHTML = '<div><p class="cumle">' + (!son ? 'İlk yoklama yapılıyor…' : kapali ? '<b class="kotu">Site cevap vermiyor.</b> Son denenen: ' + once(son[0]) + '.' : '<b>Site ayakta.</b> ' + (ay.length > iyi.length ? 'Son ' + gd + ' günde ' + s0(ay.length) + ' yoklamanın ' + (ay.length - iyi.length) + ' tanesi cevapsız kaldı.' : ay.length > 1 ? (gd > 1 ? 'Son ' + gd + ' günde' : 'Şu ana kadar') + ' ' + s0(ay.length) + ' yoklamanın hepsi cevap aldı.' : 'Bundan sonra 15 dakikada bir yoklanacak.')) + '</p>'
    + '<div class="kpi">' + kutu('Erişilebilirlik', ay.length ? yuzde(iyi.length / ay.length) : '–', 'son ' + (gd > 1 ? gd + ' gün' : '24 saat'), ay.length && iyi.length / ay.length < .99 ? 'kotu' : '') + kutu('Cevap süresi', gun.length ? s0(ortanca(gun)) + '<i>ms</i>' : '–', 'ortanca, son 24 saat') + kutu('Son yayın', gy ? once(Date.parse(gy.updated_at)).replace(' dakika', ' dk').replace(' önce', '') : '–', gy ? (gy.conclusion === 'success' ? 'önce, başarılı' : '<span class="kotu">takıldı</span>') : ghSorun ? 'alınamadı' : 'bakılıyor') + kutu('Duman testi', ds ? ds[0] + '<i>/' + (ds[0] + ds[1]) + '</i>' : '–', 'geçti, son 30 gün', ds && ds[1] ? 'kotu' : '') + kutu('Bekleyen PR', GH ? GH.acik.length : '–', GH && GH.acik.length ? 'birleştirilmeyi bekliyor' : 'yok') + '</div>'
    + '<div class="grafik" id="g1"></div><div class="aciklama bolum" style="padding-top:0"><span><i></i>cevap süresi</span>' + (S.donem === '90' ? '' : '<span><i class="yaz" style="background:#6DB3F8"></i>yayın</span>') + '<span><i class="kare" style="background:#FF7A70;opacity:.6"></i>cevap yok</span><span>Panelin Avrupa’daki sunucusu ana sayfayı 15 dakikada bir açar.</span></div>'
    + '<div class="sira s2e"><section class="bolum"><div class="bas"><h2>İlgilenmen gerekenler</h2></div>' + isler() + '</section><section class="bolum"><div class="bas"><h2>Son yenilikler</h2><button type="button" class="metin" data-ekran="yayin">Bütün yayınlar</button></div>' + (GH ? ghNot() + satirlar(GH.biten.slice(0, 7).map((p) => '<tr><td style="width:56px">' + bag(p.url, '#' + p.no) + '</td><td>' + esc(p.ad) + '</td><td class="sag dar"><small>' + trh(p.t) + '</small></td></tr>')) : '<p class="bos">' + esc(ghSorun || 'GitHub’dan alınıyor…') + '</p>') + '</section></div>'
    + '<div class="sira s3"><section class="bolum"><div class="bas"><h2>Şu an yayında</h2></div><dl class="bil">' + (su && su.sha ? '<dt>Sürüm</dt><dd>' + bag('https://github.com/' + DEPO + '/commit/' + su.sha, '<code>' + esc(su.sha.slice(0, 7)) + '</code>') + '</dd><dt>Yayın no</dt><dd>' + esc(su.run || '–') + '</dd><dt>Ne zaman</dt><dd>' + trh(su.time) + ', ' + saat(su.time) + '</dd>' : '<dt>Sürüm</dt><dd class="sol2">bilinmiyor</dd>') + '<dt>İçinde</dt><dd>' + (SD.alindi ? [[SD.sayfalar.length, 'sayfa'], [yz.length, 'yazı'], [SD.ders, 'ders'], [SD.deney, 'deney'], [SD.terim, 'terim']].filter((x) => x[0]).map((x) => x[0] + ' ' + x[1]).join(', ') : '–') + '</dd></dl></section>'
    + '<section class="bolum"><div class="bas"><h2>Bu hafta</h2>' + bag(SITE + '/rapor.html', 'Haftalık rapor', ' class="metin"') + '</div>' + (h ? '<dl class="bil"><dt>Yayına çıkan</dt><dd>' + h.degisiklik.length + ' değişiklik</dd><dt>Canlıya çıkışı</dt><dd>' + (h.sure == null ? '–' : 'ortanca ' + sureYaz(h.sure)) + '</dd><dt>Duman testi</dt><dd>' + (h.kontrol.n ? h.kontrol.gecen + '/' + h.kontrol.n + ' geçti' : 'henüz yok') + '</dd><dt>Takılan iş</dt><dd>' + (h.olaylar.length || 'yok') + '</dd></dl>' : '<p class="bos">Rapor alınamadı.</p>') + '</section>'
    + '<section class="bolum"><div class="bas"><h2>Son yazılar</h2><button type="button" class="metin" data-ekran="icerik">Hepsi</button></div>' + (yz.length ? '<ul class="kisa">' + yz.slice(0, 4).map((p) => '<li>' + bag(SITE + '/yazi/' + encodeURIComponent(p.slug) + '.html', esc(p.title)) + '<small>' + trh(p.date + 'T12:00') + '</small></li>').join('') + '</ul>' : '<p class="bos">Yazı listesi alınamadı.</p>') + '</section></div></div>';
  cizgi($('#g1'));
}

// ------------------------------------------------------------------ ekran: içerik
function icerik(k) {
  if (!SD.alindi && !(SD.yazilar || []).length) { k.innerHTML = beklet('icerik', SD.yazilar ? 'Sitenin yazı ve sayfa listesi alınamadı. Site açılınca yeniden dene.' : 'Site okunuyor…'); return; }
  const yz = SD.yazilar, son = yz.find((p) => !p.draft), gun = son && Math.round((gunBas(Date.now()) - gunBas(son.date + 'T12:00')) / GUN);
  k.innerHTML = '<div><p class="cumle"><b>' + yz.filter((p) => !p.draft).length + ' yazı</b> yayında' + (yz.some((p) => p.draft) ? ', ' + yz.filter((p) => p.draft).length + ' taslak bekliyor' : '') + '.' + (son ? ' Sonuncusu ' + (gun < 1 ? 'bugün' : gun === 1 ? 'dün' : gun + ' gün önce') + ' çıktı.' : '') + '</p>'
    + '<section class="bolum" style="padding-top:12px"><div class="bas"><h2>Yazılar</h2>' + bag(ADMIN() + '/new', i('yaz') + 'Yeni yazı yaz', ' class="btn"') + '</div><div class="kay"><table><thead><tr><th>Yazı</th><th>Tarih</th><th class="sag">Okuma</th><th class="dargizle">Etiketler</th><th></th></tr></thead><tbody>' + yz.map((p) => '<tr><td>' + (p.draft ? esc(p.title) + ' <small class="etk">taslak</small>' : bag(SITE + '/yazi/' + encodeURIComponent(p.slug) + '.html', esc(p.title), ' class="ad"')) + '</td><td class="dar">' + trh(p.date + 'T12:00', { day: 'numeric', month: 'short', year: 'numeric' }) + '</td><td class="sag dar">' + (p.dk ? p.dk + ' dk' : '–') + '</td><td class="dargizle"><small>' + (p.tags || []).map(esc).join(', ') + '</small></td><td class="sag dar">' + bag(ADMIN() + '/entries/' + encodeURIComponent(p.slug), 'Düzenle') + '</td></tr>').join('') + '</tbody></table></div></section>'
    + '<div class="sira s2"><section class="bolum"><div class="bas"><h2>Sayfalar</h2></div><div class="hizli">' + SD.sayfalar.map(([p, a]) => bag(SITE + p, esc(a))).join('') + '</div></section><section class="bolum"><div class="bas"><h2>Kişisel metinler</h2>' + bag(SITE + '/admin/#/collections/site/entries/icerik', i('yaz') + 'Düzenle', ' class="btn"') + '</div><p class="acik">Hakkımda, garaj, CV, deneyim, eğitim ve takım çantası. İki dilde, tek dosyada durur; kaydedince site bir iki dakikada yenilenir.</p></section></div></div>';
}

// ------------------------------------------------------------------ ekran: yayın. Okuma doğrudan GitHub'dan, başlatma sunucudaki anahtarla
function yayin(k) {
  if (!GH) { k.innerHTML = ghSorun ? '<div class="bosluk">' + i('yayin') + '<h2>Yayın geçmişi alınamadı</h2><p>' + esc(ghSorun) + '</p></div>' : beklet('yayin', 'Yayın geçmişi GitHub’dan alınıyor…'); return; }
  const { g } = GH, d = g.reduce((a, x) => [a[0] + x[1], a[1] + x[2], a[2] + x[3], a[3] + x[4]], [0, 0, 0, 0]), saglam = !GH.duman || GH.duman.conclusion === 'success', kut = (iyi, kotu, ad, t) => '<i class="' + (kotu ? 'k' : iyi > 3 ? 't2' : iyi ? 't' : '') + '" data-ip="' + esc('<b>' + trh(t, { day: 'numeric', month: 'long', weekday: 'long' }) + '</b><br>' + (iyi + kotu ? iyi + kotu + ' ' + ad + (kotu ? ', ' + kotu + ' tanesi başarısız' : '') : ad + ' yok')) + '"></i>';
  k.innerHTML = '<div><p class="cumle">' + (saglam ? '' : '<b class="kotu">Son duman testi başarısız.</b> ') + 'Son 30 günde <b>' + (d[0] + d[1]) + ' yayın</b> ve <b>' + (d[2] + d[3]) + ' duman testi</b> çalıştı, ' + (d[1] + d[3] ? '<b>' + (d[1] + d[3]) + ' tanesi başarısız</b> oldu' : '<b>hepsi başarılı</b>') + '.' + (GH.suren ? ' Şu an ' + GH.suren + ' iş sürüyor.' : '') + '</p><section class="bolum" style="padding-top:12px"><div class="gunler"><b>Yayın</b>' + g.map((x) => kut(x[1], x[2], 'yayın', x[0])).join('') + '<b>Duman testi</b>' + g.map((x) => kut(x[3], x[4], 'duman testi', x[0])).join('') + '<b></b>' + g.map((x, n) => '<u>' + (n % 7 ? '' : trh(x[0], { day: 'numeric', month: 'short' })) + '</u>').join('') + '</div></section>'
    + '<div class="sira s2"><section class="bolum"><div class="bas"><h2>Yenilikler</h2></div>' + ghNot() + satirlar(GH.biten.slice(0, 12).map((p) => '<tr><td style="width:56px">' + bag(p.url, '#' + p.no) + '</td><td>' + esc(p.ad) + '</td><td class="sag dar"><small>' + trh(p.t) + '</small></td></tr>')) + '</section><section class="bolum"><div class="bas"><h2>Buradan yapabileceklerin</h2></div>' + (VAR.github ? '' : '<p class="acik" style="margin-top:0">Düğmelerin çalışması için GitHub anahtarı gerekiyor. ' + bag(kilavuz('github'), 'Nasıl eklenir?') + '</p>')
    + [['Siteyi yeniden yayınla', 'Canlı verileri tazeler. Son yayınların ortancası ' + Math.round(GH.sn) + ' saniye.', 'Yayınla', 'yayinla'], ['Duman testini çalıştır', 'Canlı sitenin bütün önemli adreslerini dener.', 'Çalıştır', 'duman'], ['Haftalık raporu yenile', 'Yayını çalıştırır, biten haftanın raporu da o sırada çıkar.', 'Yenile', 'yayinla'], ['Önceki sürüme dön', 'Eski bir sürümü yayınlar. Bir sonraki yayına kadar o sürüm açık kalır.', 'Geri al', 'geri']].map((x) => '<div class="kural"><b>' + x[0] + '</b><button type="button" class="btn" data-is="' + x[3] + '"' + (VAR.github ? '' : ' disabled') + ' style="grid-row:span 2">' + i('oynat') + x[2] + '</button><p>' + x[1] + '</p></div>').join('') + '</section></div></div>';
}

// ------------------------------------------------------------------ ekran: uyarılar
const UY = [['site', 'Site cevap vermeyince', '15 dakikada bir denenir, iki kez üst üste açılmazsa haber gelir. Açılınca bir daha yazar.'], ['yayin', 'Yayın ya da duman testi takılınca', 'main dalındaki işler 15 dakikada bir kontrol edilir.'], ['giris', 'Biri panele girmeyi deneyip giremeyince', 'En çok 6 saatte bir haber gelir. Deneyenin kim olduğu tutulmaz.'], ['rapor', 'Haftalık rapor hazır olunca', 'Pazartesi sabahı, geçen haftanın özetiyle.']];
const itmeVar = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window, abonelik = async () => { if (!itmeVar) return null; const r = await navigator.serviceWorker.getRegistration('/'); return r ? r.pushManager.getSubscription() : null; };
function uyarilar(k) {
  const an = (acik, d, ad, kapa) => '<button type="button" class="anahtar" role="switch" aria-checked="' + !!acik + '" aria-label="' + ad + '" data-anahtar="' + d + '"' + (kapa ? ' disabled' : '') + '></button>', dn = (kn) => '<button type="button" class="btn" data-is="dene" data-kanal="' + kn + '">Dene</button>', acik = Object.values(T.kanal).some(Boolean);
  const kan = [['Tarayıcı bildirimi', itmeVar ? 'Bu tarayıcıya gelir, panel kapalıyken de.' : 'Bu tarayıcı desteklemiyor.', (abonem ? dn('push') : '') + an(abonem, 'kanal|push', 'Tarayıcı bildirimi', !itmeVar)], ['Telegram', !VAR.telegram ? 'Telefonuna anında düşer. ' + bag(kilavuz('telegram'), 'Nasıl kurulur?') : !VAR.sohbet ? 'Telegram’da botuna bir mesaj yaz, sonra sohbeti bağla.' : 'Telefonuna anında düşer.', VAR.telegram && !VAR.sohbet ? '<button type="button" class="btn" data-is="sohbet">Sohbeti bağla</button>' : (T.kanal.telegram ? dn('telegram') : '') + an(T.kanal.telegram, 'kanal|telegram', 'Telegram', !VAR.telegram)], ['E-posta', VAR.eposta ? 'Haftalık özet için uygun.' : 'Haftalık özet için uygun. ' + bag(kilavuz('e-posta'), 'Nasıl kurulur?'), (T.kanal.eposta ? dn('eposta') : '') + an(T.kanal.eposta, 'kanal|eposta', 'E-posta', !VAR.eposta)]];
  k.innerHTML = '<div class="sira s2e tam" style="border-top:0"><section class="bolum"><div class="bas"><h2>Ne olunca haberin olsun?</h2></div>' + UY.map((x) => '<div class="kural"><b>' + x[1] + '</b><span class="islem">' + an(T.uyari[x[0]], 'uyari|' + x[0], x[1]) + '</span><p>' + x[2] + '</p></div>').join('') + '</section><section class="bolum"><div class="bas"><h2>Nereye gelsin?</h2></div>' + (acik ? '' : '<p class="acik" style="margin-top:0">Şu an hiçbiri açık değil, haber gelmez.</p>') + kan.map((x) => '<div class="kural"><b>' + x[0] + '</b><span class="islem">' + x[2] + '</span><p>' + x[1] + '</p></div>').join('')
    + '<div class="bas" style="margin-top:26px"><h2>Böyle görünür</h2></div><div class="bildirim"><small>Arka Ofis, şimdi</small><b>Site açılmıyor</b><p>' + esc(SITE) + ' iki denemedir açılmıyor (cevap yok).</p></div></section></div>';
}

// ------------------------------------------------------------------ ekran: güvenlik
const gvAl = () => api('guvenlik').then((d) => { GV = d; if (S.ekran === 'guvenlik' || S.ekran === 'genel') ciz(1); });
function guvenlik(k, tut) {
  if (!tut || !GV) gvAl().catch((e) => tost(e.message)); const D = GV || { cihazlar: [], denemeler: [], oturum: 1 };
  k.innerHTML = '<div><div class="sira s2e" style="border-top:0"><section class="bolum"><div class="bas"><h2>Kapıyı kim açabilir?</h2><p>' + D.oturum + ' açık oturum</p></div><p class="acik">Yalnız aşağıdaki cihazlar. Parola yok. Sunucuda her cihazın yalnız açık anahtarı durur; o anahtarla giriş yapılamaz.</p>' + D.cihazlar.map((x) => '<div class="kural"><b>' + esc(x.ad) + (x.bu ? ' <small class="sol2">bu oturum</small>' : '') + '</b><button type="button" class="btn" data-is="cihazSil" data-kod="' + esc(x.id) + '"' + (D.cihazlar.length < 2 ? ' disabled title="Tek cihaz kaldırılamaz, yoksa sen de giremezsin"' : '') + ' style="grid-row:span 2">Kaldır</button><p>' + trh(x.t) + ' günü tanıtıldı, son kullanım ' + once(x.son) + '.</p></div>').join('') + '<p style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-is="cihazEkle">Cihaz ekle</button><button type="button" class="btn" data-is="hepsiCik">Bütün oturumları kapat</button></p></section>'
    + '<section class="bolum"><div class="bas"><h2>Giriş denemeleri</h2></div>' + (D.denemeler.length ? '<table><tbody>' + D.denemeler.map((x) => '<tr><td class="dar">' + trh(x.t, { day: 'numeric', month: 'short' }) + ', ' + saat(x.t) + '</td><td>' + (x.ok ? esc(x.cihaz) + '<br><small>' + esc(x.yer) + '</small>' : '<small>Kim olduğu tutulmaz</small>') + '</td><td class="sag">' + (x.ok ? '<span class="iyi">' + esc(x.ne) + '</span>' : '<span class="kotu">' + esc(x.ne) + '</span>') + '</td></tr>').join('') + '</tbody></table>' : '<p class="bos">Yükleniyor…</p>') + '</section></div>'
    + '<div class="sira"><section class="bolum"><div class="bas"><h2>Panelde ne duruyor?</h2>' + bag(SITE + '/gizlilik.html', 'Sitenin gizlilik sayfası', ' class="metin"') + '</div><table><tbody>' + [['Ziyaretçiler', 'Hiçbir şey. Site panele istek göndermez, panel de kabul etmez', 1], ['Cihazların', 'Adı, tanıtıldığı gün ve açık anahtarı', 0], ['Senin girişlerin', 'Saat, cihaz ve şehir; son 300 deneme', 0], ['Başkalarının denemeleri', 'Yalnız saat ve neden giremediği', 0], ['Site yoklamaları', '15 dakikada bir cevap süresi, 90 gün', 0], ['Bildirim aboneliğin', 'Açtıysan, tarayıcının bildirim adresi', 0]].map((x) => '<tr><td style="width:34%">' + x[0] + '</td><td class="' + (x[2] ? 'iyi' : 'sol2') + '">' + x[1] + '</td></tr>').join('') + '</tbody></table></section></div></div>';
}

// ------------------------------------------------------------------ düğmelerin işleri
const dene = async (f) => { try { return await f(); } catch (e) { tost(parmakHata(e)); } };
function sor(baslik, metin, tus, ek) { const d = $('#onay'); $('#onayB').textContent = baslik; $('#onayM').textContent = metin; $('#onayE').innerHTML = ek || ''; d.classList.toggle('genis', /<select/.test(ek || '')); $('#onayT').textContent = tus; $('#onayV').onclick = () => d.close(''); d.returnValue = ''; d.showModal(); return new Promise((ok) => { d.onclose = () => { const x = $('#onayE input, #onayE select'); ok(d.returnValue === 'evet' ? (x ? x.value : true) : null); }; }); }
const surumAdi = (r) => { const l = String((r.head_commit && r.head_commit.message) || r.display_title || '').split('\n').map((x) => x.trim()).filter(Boolean), m = /^Merge pull request (#\d+)/.exec(l[0] || ''); return (m ? m[1] + ' ' + (l[1] || '') : l[0] || '').slice(0, 70); };   // birleştirme commit'inde asıl başlık ikinci satırdadır
const baslat = (g, m) => dene(async () => { await api('yayin', g); tost(m); setTimeout(() => githubAl(1).then(yenile, () => {}), 6e3); });
const IS = {
  yayinla: () => baslat({ is: 'yayin' }, 'Yayın başlatıldı, bir iki dakikada biter.'), duman: () => baslat({ is: 'duman' }, 'Duman testi başlatıldı.'),
  geri: async () => { if (!GH || !GH.geri.length) { tost('Son 30 günde dönülecek başka sürüm yok.'); return; } const x = await sor('Önceki sürüme dön', 'Site, seçtiğin sürümle yeniden yayınlanır. Bu geçicidir: her sabah 06.17’deki yayın yine en son sürümü açar. Kalıcı olması için o değişikliği GitHub’da geri alman gerekir.', 'Bu sürüme dön', '<label>Sürüm<select>' + GH.geri.map((r) => '<option value="' + r.head_sha + '">' + esc(trh((r.head_commit && r.head_commit.timestamp) || r.created_at) + ' · ' + surumAdi(r)) + '</option>').join('') + '</select></label>'); if (x) baslat({ is: 'geri', surum: x }, 'Eski sürüm yayınlanıyor, bir iki dakikada açılır.'); },
  dene: (d) => dene(async () => { await api('uyari/dene', { kanal: d.kanal }); tost('Deneme bildirimi gönderildi.'); }), sohbet: () => dene(async () => { const r = await api('telegram/bul', {}); T = r.tercih; VAR.sohbet = true; ciz(1); tost('Telegram bağlandı' + (r.ad ? ': ' + r.ad : '') + '.'); }),
  cihazEkle: async () => { const ad = await sor('Cihaz ekle', 'Açılan pencerede bu bilgisayarı ya da “telefon veya tablet” seçeneğiyle telefonunu tanıtabilirsin. Telefonunu eklersen paneli başka bilgisayarlardan da telefonunla açarsın.', 'Tanıt', '<label>Cihazın adı<input type="text" maxlength="40" placeholder="örneğin İş bilgisayarı" autocomplete="off"></label>'); if (ad === null) return; dene(async () => { await tanit(undefined, ad); await gvAl(); tost('Cihaz tanıtıldı.'); }); },
  cihazSil: async (d) => { const c = GV && GV.cihazlar.find((x) => x.id === d.kod); if (!c || !(await sor('Cihazı kaldır', '“' + c.ad + '” bundan sonra kapıyı açamaz.', 'Kaldır'))) return; dene(async () => { await api('cihaz/sil', { id: c.id }); await gvAl(); }); },
  hepsiCik: async () => { if (await sor('Bütün oturumları kapat', 'Panel her yerde kilitlenir, burada da. Yeniden parmak iziyle girersin.', 'Kapat')) dene(async () => { await api('cikis', { hepsi: 1 }); kilitle(1); }); }
};
async function anahtar(t) {
  const [b, x] = t.dataset.anahtar.split('|'), ac = t.getAttribute('aria-checked') !== 'true'; if (b === 'kanal' && x === 'push') { await dene(() => (ac ? aboneOl() : aboneBirak())); ciz(1); return; } t.setAttribute('aria-checked', String(ac));
  try { T = (await api('ayar', { [b]: { [x]: ac } })).tercih; if (b === 'kanal') ciz(1); } catch (e) { t.setAttribute('aria-checked', String(!ac)); tost(parmakHata(e)); }
}
async function aboneOl() {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('Tarayıcı bildirim izni vermedi. Adres çubuğundaki site ayarlarından açabilirsin.'); await navigator.serviceWorker.register('/bildirim.js', { scope: '/' }); const r = await navigator.serviceWorker.ready, { anahtar: a } = await api('push/anahtar'), s = (await r.pushManager.getSubscription()) || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64c(a) }); T = (await api('push/abone', { abone: s.toJSON() })).tercih; abonem = true; tost('Bu tarayıcıya bildirim gelecek.');
}
async function aboneBirak() { const s = await abonelik(); if (s) { T = (await api('push/birak', { uc: s.endpoint })).tercih; await s.unsubscribe(); } abonem = false; }

// ------------------------------------------------------------------ çerçeve
const EKRAN = { genel: ['Genel bakış', 'genel', genel], icerik: ['İçerik', 'icerik', icerik], yayin: ['Yayın', 'yayin', yayin], uyarilar: ['Uyarılar', 'uyari', uyarilar], guvenlik: ['Güvenlik', 'kilit', guvenlik] };
let rayH = ''; function cerceve() {
  const em = { yayin: GH && GH.acik.length ? '<em class="s">' + GH.acik.length + '</em>' : '' };
  const ray = '<p class="marka">Arka Ofis<small>' + esc(SITE.replace(/^https?:\/\//, '')) + '</small></p>' + Object.entries(EKRAN).map(([a, e], n) => (n === 3 ? '<hr>' : '') + '<button type="button" data-ekran="' + a + '" title="' + e[0] + '"' + (a === S.ekran ? ' aria-current="page"' : '') + '>' + i(e[1]) + '<span>' + e[0] + '</span>' + (em[a] || '') + '</button>').join('') + '<div class="dip"><a class="ry" href="' + esc(SITE) + '/" target="_blank" rel="noopener" title="Siteyi aç">' + i('dis') + '<span>Siteyi aç</span></a><button type="button" data-is2="kilitle" title="Kilitle">' + i('kilit') + '<span>Kilitle</span></button></div>'; if (ray !== rayH) $('#ray').innerHTML = rayH = ray;
  $('#baslik').textContent = EKRAN[S.ekran][0]; $('#donem').className = 'sekme'; $('#donem').hidden = S.ekran !== 'genel'; $('#donem').innerHTML = Object.entries(DONEM).sort((a, b) => a[1][1] - b[1][1]).map(([k, y]) => '<button type="button" data-donem="' + k + '" aria-pressed="' + (S.donem === k) + '">' + y[0] + '</button>').join('');
  $('#araAc').innerHTML = i('ara') + 'Ara <kbd>Ctrl K</kbd>'; $('#nabiz').className = 'nabiz' + (kapali ? ' kotu' : ''); $('#nabiz').innerHTML = '<span class="nokta"></span>' + (kapali ? 'Site cevap vermiyor' : YOK.length ? 'Site ayakta' : 'Yoklanıyor');
}
function ciz(tut) { if (!S.girdi) return; const k = $('#ekran'), y = k.scrollTop; cerceve(); EKRAN[S.ekran][2](k, tut); if (k.firstElementChild && tut) k.firstElementChild.style.animation = 'none'; k.scrollTop = tut ? y : 0; }
function git(e) { if (!EKRAN[e]) e = 'genel'; S.ekran = e; if (location.hash !== '#' + e) history.replaceState(null, '', '#' + e); ipucu(); ciz(); const eski = ghT; githubAl().then(() => { if (ghT !== eski) yenile(); }, yenile); }
const yenile = () => { if (!S.girdi) return; if (S.ekran === 'genel' || S.ekran === 'yayin') ciz(1); else cerceve(); };   // GitHub'dan yeni bilgi gelince: ondan bir şey göstermeyen ekran yeniden çizilmez, tıklama boşa gitmesin

const ip = $('#ipucu');
function ipucu(h, x, y) { if (!h) { ip.hidden = true; return; } if (ip.dataset.h !== h) { ip.innerHTML = h; ip.dataset.h = h; } ip.hidden = false; const w = ip.offsetWidth, b = ip.offsetHeight; ip.style.transform = 'translate(' + Math.round(x + 16 + w > innerWidth ? x - w - 14 : x + 16) + 'px,' + Math.round(Math.max(8, Math.min(innerHeight - b - 8, y - b - 12 < 8 ? y + 18 : y - b - 12))) + 'px)'; }
document.addEventListener('pointermove', (e) => { const t = e.target.closest && e.target.closest('[data-ip]'); if (t) ipucu(t.dataset.ip, e.clientX, e.clientY); else if (!e.target.closest || !e.target.closest('.grafik')) ipucu(); }, { passive: true });
function tost(m) { const d = document.createElement('div'); d.innerHTML = i('uyari') + '<span></span>'; d.lastChild.textContent = m; $('#tost').appendChild(d); while ($('#tost').children.length > 3) $('#tost').firstChild.remove(); setTimeout(() => d.remove(), 5200); }
document.addEventListener('click', (e) => {
  ipucu(); const t = e.target.closest('[data-ekran],[data-donem],[data-is],[data-is2],[data-anahtar]'); if (!t) return; const d = t.dataset;
  if (d.ekran) git(d.ekran); else if (d.donem) { S.donem = d.donem; ciz(1); } else if (d.is) IS[d.is](d); else if (d.anahtar) anahtar(t); else if (d.is2) { cikilacak = true; kilitle(); }
});

// ------------------------------------------------------------------ arama (Ctrl K)
const kutuA = $('#ara'), gir = $('#araGir'), sonuc = $('#araSonuc'), ac = (u) => window.open(u, '_blank', 'noopener'); let bul = [], secili = 0;
const HEPSI = () => [...Object.entries(EKRAN).map(([k, e]) => [e[0], 'bölüm', () => git(k)]), ['Yeni yazı yaz', 'iş', () => ac(ADMIN() + '/new')], ...(VAR.github ? [['Siteyi yeniden yayınla', 'iş', IS.yayinla], ['Duman testini çalıştır', 'iş', IS.duman], ['Önceki sürüme dön', 'iş', IS.geri]] : []), ...(SD.yazilar || []).map((p) => [p.title, p.draft ? 'taslak' : 'yazı', () => ac(p.draft ? ADMIN() + '/entries/' + encodeURIComponent(p.slug) : SITE + '/yazi/' + encodeURIComponent(p.slug) + '.html')]), ...(SD.sayfalar || []).map(([p, a]) => [a, 'sayfa', () => ac(SITE + p)]), ...((GH && [...GH.acik, ...GH.biten]) || []).map((p) => ['#' + p.no + ' ' + p.ad, 'PR', () => ac(p.url)])];
function araYaz() { const q = duz(gir.value); let l = HEPSI(); if (q) { const puan = (x) => { const k = duz(x[0]).indexOf(q); return k < 0 ? -1 : k && !x[0].split(/[\s·,:/#]+/).some((w) => duz(w).startsWith(q)) ? 9 + k : x[1] === 'bölüm' ? 0 : k ? 2 : 1; }; l = l.map((x) => [x, puan(x)]).filter((x) => x[1] >= 0).sort((a, b) => a[1] - b[1]).map((x) => x[0]); } bul = l.slice(0, 9); secili = 0; sonuc.innerHTML = bul.map((x, n) => '<button type="button" role="option" data-n="' + n + '" aria-selected="' + !n + '"><span>' + esc(x[0]) + '</span><small>' + esc(x[1]) + '</small></button>').join('') || '<p class="bos">Sonuç yok.</p>'; }
const araAc = () => { if (!S.girdi || kutuA.open) return; gir.value = ''; ipucu(); araYaz(); kutuA.showModal(); gir.focus(); };
gir.oninput = araYaz; $('#araAc').onclick = araAc; sonuc.onclick = (e) => { const b = e.target.closest('[data-n]'); if (b) { kutuA.close(); bul[+b.dataset.n][2](); } }; kutuA.onclick = (e) => { if (e.target === kutuA) kutuA.close(); };
gir.onkeydown = (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); secili = (secili + (e.key === 'ArrowDown' ? 1 : bul.length - 1)) % Math.max(1, bul.length); $$('[data-n]', sonuc).forEach((b, n) => { b.setAttribute('aria-selected', String(n === secili)); if (n === secili) b.scrollIntoView({ block: 'nearest' }); }); } else if (e.key === 'Enter' && bul[secili]) { e.preventDefault(); kutuA.close(); bul[secili][2](); } };
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); araAc(); } });
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (S.girdi && EKRAN[h] && h !== S.ekran) git(h); });
let boyT; addEventListener('resize', () => { clearTimeout(boyT); boyT = setTimeout(() => { if (S.girdi && S.ekran === 'genel') cizgi($('#g1')); }, 120); });
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', (e) => { if (S.girdi && e.data && EKRAN[e.data.git]) git(e.data.git); });

// ------------------------------------------------------------------ açıkken tazelik: dakikada bir yeni yoklama var mı (oturum kapandıysa da böyle anlaşılır), 10 dakikada bir GitHub
let tazeSon = 0; async function tazele() {
  if (!S.girdi || document.hidden || Date.now() - tazeSon < 5e4) return; tazeSon = Date.now(); const vardi = YOK.length;
  try { const d = await api('saglik?sonra=' + (YOK.length ? Math.round(YOK[YOK.length - 1][0] / DK) : 0)); if (!S.girdi) return; yokEkle(d.yoklama); kapali = d.durum.kac; const eski = ghT; await githubAl().catch(() => {}); if ((YOK.length !== vardi || ghT !== eski) && !$('#onay').open) yenile(); } catch (e) { /* bağlantı yok: bir sonraki turda */ }
}
setInterval(tazele, 6e4); document.addEventListener('visibilitychange', tazele);

// ------------------------------------------------------------------ kapı
const kapi = $('#kapi');
function kapiCiz(d, sorun) {
  const s = sorun ? '<p class="sorun">' + esc(sorun) + '</p>' : '', kodForm = '<form id="kodF"><label>Kurulum kodu<input type="password" id="kodG" autocomplete="off" required></label><button class="ana">' + i('parmak') + 'Bu cihazı tanıt</button></form>';
  if (!window.PublicKeyCredential) kapi.innerHTML = '<p class="sorun">Bu tarayıcı parmak izi ya da PIN ile girişi desteklemiyor. Chrome, Edge, Firefox ya da Safari’nin güncel sürümünü dene.</p>';
  else if (d.kodla || (!d.kurulu && d.kod)) { kapi.innerHTML = (d.kurulu ? '' : '<p class="kucuk" style="margin:0 0 14px">İlk kurulum. Cloudflare’e KURULUM_KODU olarak yazdığın metni gir; bu cihaz kapının anahtarı olacak.</p>') + kodForm + s; $('#kodF').onsubmit = (e) => { e.preventDefault(); const kod = $('#kodG').value; mesgul(async () => { await tanit(kod); await iceri(); }, (h) => kapiCiz(d, h)); }; $('#kodG').focus({ preventScroll: true }); }
  else if (!d.kurulu) kapi.innerHTML = '<p class="sorun">' + (d.kisa ? 'KURULUM_KODU en az 8 karakter olmalı. Cloudflare’de daha uzun bir kod yaz.' : d.kodYok ? 'Kurulum kodu henüz eklenmemiş. Cloudflare’de bu projenin “Variables and Secrets” bölümüne KURULUM_KODU adıyla bir kod ekle, sonra sayfayı yenile.' : 'Bu kurulum kodu kullanılmış. Cloudflare’de KURULUM_KODU’nu değiştirip sayfayı yenile.') + '</p>' + s;
  else { kapi.innerHTML = '<button type="button" class="ana" id="ac">' + i('parmak') + 'Parmak izi ya da PIN ile aç</button>' + (s || '<p class="kucuk">Windows Hello ya da telefonun kullanılır. Parola yok, paylaşılacak bir şey de yok.</p>') + (d.kod ? '<button type="button" class="duz" id="kodla">Yeni kurulum kodum var</button>' : ''); $('#ac').onclick = () => mesgul(async () => { await parmakIzi(); await iceri(); }, (h) => kapiCiz(d, h)); if (d.kod) $('#kodla').onclick = () => kapiCiz({ ...d, kodla: 1 }); }
}
async function mesgul(f, olmadi) { const b = $('.ana', kapi); if (b) b.disabled = true; try { await f(); } catch (e) { olmadi(parmakHata(e)); } }
async function iceri() {
  const [a, y] = await Promise.all([api('ayar'), api('saglik')]); T = a.tercih; VAR = a.var; SITE = a.site; DEPO = a.depo; YOK = []; yokEkle(y.yoklama); kapali = y.durum.kac; tazeSon = Date.now(); S.girdi = 1; ghSakli(); if (GH && Date.now() - ghT > 2 * DK) githubAl(1).then(yenile, yenile);
  git(location.hash.slice(1)); $('#kepenk').classList.add('acik'); $('#ofis').inert = false; const taze = () => { if (S.ekran !== 'uyarilar') ciz(1); };
  siteAl().then(taze); gvAl().catch(() => {}); abonelik().then((s) => { abonem = !!s && !!T.kanal.push; if (S.ekran === 'uyarilar') ciz(1); }, () => {});
}
function kilitle(sessiz) { if (!S.girdi && sessiz) return; S.girdi = 0; if (kutuA.open) kutuA.close(); if ($('#onay').open) $('#onay').close(); $('#kepenk').classList.remove('acik'); $('#ofis').inert = true; setTimeout(() => { if (S.girdi) return; YOK = []; GV = null; $('#ekran').innerHTML = ''; }, 900); kapiAl(); }   // kilitlenince ekran da boşaltılır
let cikilacak = false;   // “Kilitle”ye basıldı, sunucudaki oturum da kapanmalı; önce o, sonra kapı
async function kapiAl() { try { if (cikilacak) { try { await api('cikis', {}); } catch (e) { if (!/süresi doldu/.test(e.message)) throw e; } cikilacak = false; } const d = await api('durum'); if (d.girdi) { await iceri(); return; } kapiCiz(d); } catch (e) { kapi.innerHTML = '<p class="sorun">' + esc(e.message) + '</p><button type="button" class="ana" id="yine" style="margin-top:14px">Yeniden dene</button>'; $('#yine').onclick = () => { kapi.innerHTML = ''; kapiAl(); }; } }
kapiAl();
