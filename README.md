# Garage by Emre Çuhadar

Kişisel site: https://emrec54.github.io — framework yok; düz HTML, CSS ve JavaScript.

## Klasörler
- `index.html` giriş sahnesi **Lit Garaj**: WebGL2 ile çizilen bir garaj odası (`assets/js/intro.js`). Duvardaki monitörde sitenin kendisi görünür (garaj sayfasının ekran görüntüleri); monitöre tıklayınca kamera ekrana dalar ve garaj sayfası açılır. Tıklanabilir nesneler: mavi çizim (şema), kırmızı takım dolabı, sunucu dolabı (üstü kontrol odası, altı veri odası), mengene (API), defter, klavye (terminal), asansör (atölye katı), sarkıt lambalar (garajın zamanı), floresan (ışıklar); masa lambası, neon ve kepenk açılıp kapanır. Oda ışığı sitenin zaman dilimini izler. Sürükleyerek etrafa bakılır, tekerlekle yaklaşılır.
- `garaj.html` iki katlı ana sayfa: zemin kat (Hakkımda, Takım Çantası, Seyir Defteri, İletişim) + alt kat atölye (Şema, Kontrol Odası, Veri Odası, API), `1`–`8` tuşları, asansör paneli ve üç rota (Tanış / Kurcala / Öğren) · `hakkimda`, `takim-cantasi`, `seyir-defteri`, `iletisim` bölmeler
- `yazi/<slug>.html` her yazının statik sayfası (yayında üretilir; arama motoru ve paylaşım önizlemesi için başlık, özet, canonical, JSON-LD) · `yazi.html#slug` eski bağlantılar ve taslaklar için
- `sema.html` bir isteğin API → Redis → MSSQL/MongoDB yolculuğu (Graylog / Prometheus / Grafana simülasyonu; kaos: yavaş / kapalı / dalgalı veritabanı; Polly tarzı yeniden deneme ve devre kesici, tek uçuş, token bucket hız sınırı; PUT ile önbellek geçersiz kılma ve önbellek fırtınası senaryoları; cache-aside / write-through / write-behind yazma; her isteğin iz (trace) zaman çizelgesi). Altında **Önbellek laboratuvarı**: yazma stratejileri, bellek dolunca LRU / LFU / rastgele tahliye ve isabet oranı grafiği, bayat veri yarışları, birlikte dolan TTL'ler ve jitter
- `kontrol-odasi.html` sitenin kendi canlı metrikleri: zaman aralığı seçici, ortak artı imleçli grafikler, olay işaretleri, sayfa yükleme şelalesi (Resource Timing), Graylog sözdizimiyle log arama + histogram, GitHub Actions yayın geçmişi, `/metrics` çıktısı. Altında **Kuyruk laboratuvarı**: ani yük ve otomatik ölçekleme, işçi doluluğu ve bekleme (Erlang C ile karşılaştırmalı), teslim garantileri (ack, outbox, mesaj kimliği), zehirli mesaj ve DLQ, mesaj sırası ve bölümler
- `veri-odasi.html` **gerçek SQLite** (3.54, WebAssembly) ve salt okunur **MongoDB** konsolu: sitenin içeriği, bu ziyaretin ölçümleri ve 100.000 satırlık sentetik erişim kaydı (`access_log`). Yazılabilir, bellekte (Sıfırla ilk hâline döndürür); her sorgunun planı **Plan** sekmesinde (`EXPLAIN QUERY PLAN`, her adım açıklamalı); **Dizin laboratuvarı** aynı sorguyu dizinli/dizinsiz ölçer (plan, ortanca süre, dizin boyutu, yazmanın bedeli)
- `api.html` gerçek JSON uçlarının Swagger tarzı belgesi (`api/openapi.json`). Altında **Dayanıklılık laboratuvarı**: yeniden deneme fırtınası, devre kesici, süre sınırı ve yedek istek, bölme (bulkhead), kendi Polly boru hattını kurma
- `csharp.html` **C# Laboratuvarı**: gerçek C# ile yazılmış beş deney, Blazor WebAssembly ile ziyaretçinin tarayıcısında çalışır (bağımlılık ömürleri, async/await, middleware sırası, LINQ, bellek ve çöp toplama). .NET sayfayla birlikte inmez, “Başlat” deyince iner (yaklaşık 2 MB). Kaynağı `csharp/` klasöründe
- `ogren.html` **Öğren rotası**: bütün dersler dokuz durakta, sırayla; kaldığın yer, okuduklarının haritası, durağı ya da yalnız sorularını slayt olarak açan düğmeler (`assets/js/ogren.js`)
- `rapor.html` **haftalık rapor**: bir haftada ne yayına çıktı, yayın hattı ve kontroller nasıl çalıştı, ziyaretçiler siteyi ne hızla gördü (`assets/js/rapor.js`; veriyi yayında `scripts/canli.mjs` üretir). Altında örneklem deneyi: "Kaç ölçüm yeter?"
- `sozluk.html` **TR–EN terim sözlüğü**: sitede geçen yazılım terimleri, tanım, örnek, sitede nerede görüldüğü ve dersin bağlantısı (arama, kategori, harf; `assets/js/sozluk.js`)
- `icerik.json` **kişisel metinlerin hepsi**: hakkımda, garaj selamı, deneyim, eğitim, diller, takım çantası, CV — sayfalar, API ve terminal buradan beslenir
- `config.js` ayarlar: bağlantılar, atölye saatleri, hava durumu, gün döngüsü, giscus, terminal komutları
- `posts/` Seyir Defteri yazıları (nasıl yazı ekleneceği: `docs/yazi-ekleme.md`) · `admin/` yönetim paneli
- `panel/` **Arka Ofis**: ziyaret kayıtlarını tutan ve yalnız sahibine gösteren panel (Cloudflare'de çalışır; `panel/KURULUM.md`)
- `assets/` CSS, JS, fontlar, görseller · `sw.js` + `manifest.webmanifest` çevrimdışı çalışma
- `assets/js/query.js` elle yazılmış SQL (GarageSQL, salt okunur T-SQL alt kümesi) ve mongosh ayrıştırıcıları; `eval` yok. Terminalin `sqlcmd`/`mongosh`'u, Veri Odası'nın MongoDB tarafı ve SQLite yüklenemezse SQL'in yedeği
- `assets/js/veri-sqlite.js` + `assets/js/veri-isci.js` Veri Odası'nın SQLite tarafı: sayfa açılışında indirilmez, konsola ya da laboratuvara yönelince yüklenir; sorgular bir Web Worker'da çalışır (sayfa donmaz; 10 saniyeyi aşan sorgu işçi durdurularak kesilir). Sentetik erişim kaydı satır numarasından hesaplanır, her açılışta aynıdır
- **Laboratuvarlar:** `assets/js/lab.js` + `assets/css/lab.css` ortak kabuk (sekmeler, ayarlar, tablo, çizgi grafiği, motorla konuşma). Her laboratuvarın bir arayüzü ve ekrandan bağımsız bir motoru var; motor bir Web Worker'da ve Node'da aynı çalışır. Sayfada `<section class="lab" data-lab="onbellek">` yazması yeter: `ders.js` ilgili dosyaları açılışta değil, bölüme yaklaşınca yükler. Rastgelelik tohumludur, aynı ayar herkeste aynı sonucu verir
  - `onbellek.js` + `onbellek-motor.js` (Şema): tahliye Redis'in yöntemiyle yapılır (5 örnek, 16'lık aday havuzu, logaritmik LFU sayacı)
  - `dayaniklilik.js` + `dayaniklilik-motor.js` (API): yeniden deneme beklemesi ve devre kesici Polly v8'in kaynak kodundaki gibi davranır; strateji sırası `AddStandardResilienceHandler`'ınki
- **`csharp/`** C# Laboratuvarı'nın projesi (.NET 10, Blazor WebAssembly):
  - `app/Experiments/` deneylerin çekirdeği: ekrandan bağımsız, düz C#. Sayfadaki kod kutuları bu dosyalardaki `#region`'lardan her derlemede yeniden doldurulur (`scripts/csharp-kod.mjs`), yani görünen kod çalışan koddur. Yorumlar iki dillidir: `// Türkçesi | English`
  - `app/Components/` deneylerin arayüzü (Razor bileşenleri) · `test/` çekirdeğin testleri (küçük bir konsol programı)
  - `node scripts/csharp.mjs` testleri çalıştırır, derler ve çıktıyı `assets/csharp/`'a koyar (`--test`: yalnız testler). .NET 10 SDK ister; bilgisayarında yoksa dert değil, GitHub her PR'da ve yayında kendisi derler (`.github/actions/csharp`). Çıktı depoya girmez, C# kodu değişmedikçe Actions önbelleğinden gelir
  - `assets/js/csharp.js` sayfa tarafı: sekmeler, .NET'in istek üzerine indirilmesi, adresler (`csharp.html#lab-di:tuzak`)
- `assets/vendor/sqljs/` sql.js 1.17.0 (SQLite'ın WebAssembly derlemesi, MIT): kaynağı ve SHA-256 parmak izleri `assets/vendor/sqljs/README.md`'de; elle değiştirilmez
- `assets/js/sunum.js` + `assets/css/sunum.css` sunum modu (ihtiyaç anında yüklenir); slaytların metni `assets/data/sunum/<durak>.json`
- `assets/js/plan.js` garajın kat planı (`M` tuşu) · `assets/js/xray.js` röntgen modu (`X` tuşu: bölümleri yapan dosyalar, GitHub bağlantılarıyla)
- `scripts/build.mjs` yayın öncesi kontrol (kırık bağlantı, yazı listesi) + RSS, site haritası, **API dosyaları**, **yazı sayfaları**
- `scripts/smoke.mjs` duman testi: yayındaki siteyi gerçekten dolaşır (sayfalar, API, RSS, 404, sürüm tutarlılığı)
- `assets/js/qr.js` bağımlılıksız QR kod üreticisi (paylaş penceresi ve CV'deki kod)

## İçerik: metinleri değiştirmek
Kişisel metinlerin hepsi `icerik.json`'da. GitHub'da dosyayı aç → kalem → tırnak içindeki yazıyı değiştir → Commit. 1–2 dakikada site güncellenir.

- Her metin iki dilli: `"tr": "…"`, `"en": "…"`. İkisini birlikte güncelle.
- Sadece tırnak içini değiştir; virgül, tırnak ve süslü parantezlere dokunma. Bir yeri bozarsan yayın durur ve hata mesajı satır numarasını söyler — canlı site bozulmaz.
- `texts`: tek tek metinler (garaj selamı, hakkımda başlığı ve metni, defter girişi, CV profili). Sayfada `data-icerik="anahtar"` olan öğeler buradan dolar.
- `experience`: iş geçmişi (en yeni en üstte). `start`/`end`: `"2026"` ya da `"2026-10"`; hâlâ sürüyorsa `"end": null`. `highlights` CV'deki maddeler.
- `education`, `languages`, `toolbox`: eğitim, diller, takım çantası çekmeceleri (Hakkımda, CV ve terminal bunları kullanır).
- Yerelde önizlemek için `node scripts/build.mjs --write`: sayfalar ve `assets/js/icerik.js` güncellenir (`icerik.js`'i elle değiştirme, üretilir).

## Yönetim paneli (yazılar ve metinler)
https://emrec54.github.io/admin/ — yazıları ve `icerik.json`'daki metinleri form gibi düzenlersin (Sveltia CMS). Sunucu yok: panel tarayıcında çalışır, kaydettiğin her şey depoya commit olarak gider ve GitHub Actions siteyi 1–2 dakikada yayınlar.

**Giriş anahtarı (bir kez):** GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token. Repository access: **Only select repositories → EmreC54.github.io**. Permissions → Repository permissions → **Contents: Read and write**. Oluşan anahtarı panelde **Sign In with Token**'a yapıştır. Anahtar sadece senin tarayıcında saklanır; kaybedersen ya da süresi dolarsa yenisini oluşturursun.

- Ayarlar: `admin/config.yml`. Panel arama motorlarına kapalı (`robots.txt`).
- Yazı dosyaları `posts/*.md`: en üstte başlık bölümü (title, date, summary, tags), altında metin. `posts/index.json` bunlardan üretilir. Elle yazmak için: `docs/yazi-ekleme.md`.

## Arka Ofis (ziyaret kayıtları)
`panel/` klasörü: siteye kim, nereden, hangi sayfadan geldi, ne kadar kaldı; canlı dünya, hız ve hatalar, yayın düğmeleri, uyarılar. Siteyle değil, kendi Cloudflare hesabında ayrı bir adreste yayınlanır ve yalnız tanıtılmış cihazlar parmak iziyle girer. Kurulum adım adım: `panel/KURULUM.md`.

- **Açma kapama:** `config.js` → `analytics.ofis`. Boşken site kayıt göndermez ve Gizlilik sayfası eski hâliyle yayınlanır; adres yazılınca kayıt başlar, Gizlilik sayfasının kayıtları anlatan metni görünür (`gizlilik.html` içindeki `ofis:yok` ve `ofis:var` bölümleri).
- **Siteden ne gider:** `assets/js/iz.js`. IP adresi, şirket ve okul adı kaydedilmez, çerez yoktur, yazılan metin gönderilmez. Tek tek ziyaretler 30 gün sonra silinir, günlük sayılar ve aylık dağılımlar kalır (`panel/src/ofis.js` → `SAKLA`; değişirse Gizlilik sayfası da değişmeli). Gizlilik sayfasındaki düğme sayacı da kaydı da kapatır.
- **Denetim:** panele dokunan PR'larda `Arka Ofis` iş akışı (`.github/workflows/ofis.yml`) testleri ve gerçek tarayıcıyla uçtan uca denemeyi çalıştırır.

## Güvenlik, gizlilik, lisans
- **İçerik güvenlik politikası (CSP):** yayında her sayfaya eklenir. Sayfa sadece kendi dosyalarını ve izinli birkaç hizmeti (GoatCounter, giscus, Open-Meteo, GitHub API) yükleyebilir; satır içi betikler parmak iziyle tek tek izinlidir. Yeni bir dış hizmet eklersen `scripts/build.mjs` → `CSP_BASE`'e ekle. Yalnız `veri-odasi.html` ve `csharp.html`'de `'wasm-unsafe-eval'` var: SQLite'ın ve .NET'in WebAssembly'si derlenebilsin diye (JavaScript `eval`'ine izin vermez).
- **Pull request kontrolü:** `.github/workflows/kontrol.yml` her pull request'te siteyi derler, C# deneylerinin testlerini çalıştırır; kırmızıysa merge etme. **Dependabot** (`.github/dependabot.yml`) yayın araçlarının yeni sürümleri için haftalık, C# Laboratuvarı'nın .NET paketleri için aylık pull request açar.
- **Bekçi (her pull request'te):** aynı iş akışındaki `bekci` işi PR'ı ana dalla karşılaştırır ve sonucu PR'a tek bir yorum olarak yazar (her push'ta tazelenir):
  - **Görünüm:** her sayfanın tam boy ekran görüntüsü ana dalınkiyle kıyaslanır; değişen bölge önce/sonra yan yana, değişen pikseller kırmızıyla işaretli. Ölçüm sabit koşullarda yapılır (1440×900, hareket azaltılmış, saat 15 Haziran 12:00, rastgele sayılar sabit, dış ağ kapalı, canlı değerler gizli) ki fark sadece kodun farkı olsun.
  - **Bütçe:** sayfa başına sıkıştırılmış boyut (toplam, JS, CSS) ve istek sayısı; sınırlar `scripts/butce.json`'da. Aşılırsa PR kırmızı olur. Bir sayfa bilerek büyüyorsa sınırı aynı PR'da yükselt: büyüme bir karar olsun, kaza değil.
  - **Erişilebilirlik:** axe-core ile WCAG 2.1 A/AA taraması; ana dalda olmayan ciddi bir sorun PR'ı kırmızı yapar.
  - **Sunum modu:** `ogren.html` taranırken bir sunum açılır ve her slaydı (soruda cevabıyla) erişilebilirlik için gezilir (`SUNUM` listesi).
  - **Örnek veri:** yalnız yayında üretilen `api/haftalik.json` PR derlemesinde yoktur; bekçi yerine `scripts/ornek/haftalik.json`'daki sabit örneği sunar ki rapor sayfası dolu hâliyle kontrol edilsin.
  - **Sonradan yüklenen bölümler** (kaydırınca yüklenen laboratuvarlar ve “Başlat” deyince inen C# Laboratuvarı; onun inen .NET boyutunun kendi sınırı var, `dotnet_kb`): açılış ölçüldükten sonra yüklenir; boyuta ve istek sayısına karışmaz ama görüntüde ve erişilebilirlik taramasında (her sekmesiyle) yer alır. Yenisi `scripts/bekci.mjs`'deki `TEMBEL` listesine eklenir.
  - Görsel fark tek başına kırmızı yapmaz (değişiklik çoğu zaman bilerek yapılır). Yorumdaki resimler `gorsel-fark` dalında durur; dal kendiliğinden yönetilir, yalnızca açık PR'ların resimlerini tutar. Tam boy ekran görüntüleri: Actions → çalıştırma → Artifacts → `bekci`.
  - Yerelde: `node scripts/build.mjs && node scripts/bekci.mjs` (rapor `.bekci/` altında; `--ana <ana dalın _site'ı>` ile karşılaştırır, `--axe <axe.min.js>` ile tarar).
- **Ana dalı koru (önerilir, bir kez):** Settings → Rules → Rulesets → New branch ruleset → Target: `main` → "Require a pull request before merging" + "Require status checks to pass" (Kontrol / build).
- **Gizlilik:** `gizlilik.html` — site çerez kullanmaz; dışarıya giden istekler listelidir. Ziyaretçi sayacı bu sayfadan tarayıcı bazında kapatılabilir.
- **Ziyaret sayacı (GoatCounter):** goatcounter.com → Sign up → Code: **emrec54** (adres `emrec54.goatcounter.com` olur). Sayaç yayındaki sitede kendiliğinden çalışır; panelden ziyaretleri görürsün. Kapatmak: `config.js` → `analytics.goatcounter: ''`.
  Gerçek hız ölçümü için bir kez: GoatCounter → **Settings** → **"Allow adding visitor counts on your website"** açık olmalı (yayındaki özet sayaçları buradan okur). Panelde `hiz-…` ile başlayan olaylar hız ölçümleridir.
- **Lisans:** kod MIT (`LICENSE`); yazılar, `icerik.json` ve görseller kapsam dışı, hakları saklı.
- **Yönetim paneli sürümü sabit:** `admin/index.html` Sveltia CMS'in belirli bir sürümünü bütünlük özetiyle (integrity) yükler; paketin ileride bozuk ya da kötü niyetli bir sürümü çıksa bile anahtarını girdiğin sayfa onu çalıştırmaz. Güncellemek için sürüm ve özet birlikte değişmeli.
- **Yazı paylaşım görseli:** yayında her yazı için `assets/img/og/<slug>.png` çizilir (GitHub Actions'taki Chrome ile); LinkedIn'de yazının kendi başlığı görünür.

## Garajını kur (şablon)

Ziyaretçiler `kur.html` sayfasında bu siteyi kendi bilgileriyle kişiselleştirip kendi garajlarını kurabilir. Bu siteye hiçbir şey yazılmaz; her şey ziyaretçinin tarayıcısında olur.

- `scripts/sablon.mjs` — bu sitenin kaynağından kişisel olmayan bir kopya üretir: ad, kullanıcı adı, e-posta, şehir, şirket ve okul örnek bir kişiyle ("Deniz Örnek") değişir; yazılar, kişisel metinler, kişisel görseller, ziyaretçi defteri ve sayaç ayarları çıkarılır. Her yayında `_site/kur/sablon.json` olarak paketlenir (sihirbaz bunu okur). `node scripts/sablon.mjs klasör` aynı şablonu bir klasöre yazar (EmreC54/garage-sablon deposunu güncellemek için).
- `assets/js/kisilik.js` — kimlik değiştirme kütüphanesi (Türkçe ekler dahil: Emre’nin → Ayşe’nin, Çuhadar’ın → Kaya’nın).
- `scripts/kisisellestir.mjs` + `.github/workflows/kisisellestir.yml` — sadece şablondan kurulan sitelerde: `icerik.json` içindeki `kisi` değişince bütün dosyalardaki kimliği günceller.
- `scripts/ekran.mjs` — her yayında açılış monitöründeki ekran görüntülerini ve paylaşım görselini (`og.jpg`) Chrome ile yeniden çeker; site değiştikçe kareler de güncel kalır.

## API
`scripts/build.mjs` her yayında `config.js` ve `posts/index.json`'dan şu dosyaları üretir (Türkçe `api/`, İngilizce `api/en/`):
`index.json`, `emre.json`, `stack.json`, `experience.json`, `posts.json`, `cv.json` (JSON Resume v1.0.0), `health.json` ve `api/openapi.json`.
`scripts/canli.mjs` ayrıca `api/activity.json` (son çalışmalar), `api/vitals.json` (gerçek hız özeti), `api/hatalar.json` (ziyaretçi hataları), `api/gunluk.json` (garaj günlüğü), `api/durum.json` (kontrol geçmişi) ve `api/haftalik.json` (haftalık rapor) yazar; bunlar sadece yayında üretilir, depoda yoktur.
Yerelde önizlerken (ve her yeni yazıdan sonra) bir kez `node scripts/build.mjs --write` çalıştır; API dosyaları ve `yazi/<slug>.html` sayfaları kök klasöre yazılır. Yayında GitHub Actions hep tazesini üretir.

```
curl -s https://emrec54.github.io/api/emre.json
```

## Öğrenme: dersler ve sözlük
- **Öğren rotası (`ogren.html`):** dersler sekiz durakta sıralıdır: HTTP → Veritabanı → Önbellek → Dayanıklılık → Kuyruk → Ölçmek → Sayfa hızı → Yayında tutmak. Her dersin altındaki çubuk rotayı izler: önceki ders, **Okudum**, **Sunum** ve "Okudum, sıradaki" (sıradaki ders başka odadaysa oraya götürür). Okunanlar yalnız bu tarayıcıda durur (`garage-ders`); komut paletindeki "kaldığın yerden devam et" ve terminaldeki `ogren devam` sıradaki derse gider, sayfanın altındaki düğme kaydı siler. `ogren.html#kuyruk` bir durağı açar.
- **Sunum modu:** her ders, durak ("Sunum") ve durağın soruları ("Sorularla tekrar") tam ekran slayta dönüşür. `→` ya da boşluk ileri, `←` geri, `O` genel bakış, `N` konuşmacı notları, `S` konuşmacı penceresi (sıradaki slayt, not, süre), `F` tam ekran, `B` kara ekran, `Z` açık/koyu zemin, `P` yazdır ya da PDF, `?` tuşlar. "Canlı dene" laboratuvarı açar, köşede kalan **Sunuma dön** düğmesi aynı slayda getirir. Derin bağlantı: `ogren.html#sunum-izdiham:4`, `ogren.html#sunum-durak-kuyruk`. Slaytlar derslerin içeriğinden üretilir.
- **Ders kartları:** Şema, Kontrol Odası, Veri Odası, Durum, Haftalık rapor ve API sayfalarının altında "Bu odanın dersleri" bölümü var. Her ders aynı kalıpta: **Bu ne?**, **Neden önemli?**, **Gerçek hayatta**, **Kodda** (C#, PromQL, YAML…), **Burada dene** (ilgili paneli gösterip vurgulayan düğme; log dersinde arama kutusuna örnek sorgu yazar, Veri Odası'nda sorguyu konsola koyup çalıştırır ya da laboratuvarın senaryosunu açar; Şema'da, API'de ve Kontrol Odası'nda laboratuvarı o deneyin ayarıyla açar), **kısa soru** ve terim etiketleri (sözlüğe gider, üzerine gelince tanımı gösterir). Panel başlıklarındaki **ders** düğmesi aynı dersi sağdan açılan çekmecede gösterir: içerik sayfadaki karttan kopyalanır, tek kaynak. Derin bağlantı: `kontrol-odasi.html#ders-slo`; laboratuvar için `sema.html#lab-tahliye:tarama`, `api.html#lab-deneme:donma`, `kontrol-odasi.html#lab-zehir:kesinti` (deney ve ayarı). Açılan dersler bu oturumun metriklerinde sayılır (`garage_lessons_opened_total`).
- **Sözlük:** `sozluk.html` (altbilgide "Sözlük"). Terimler sayfada düz HTML olarak durur; arama Türkçe harfleri katlar ("onbellek" → "önbellek"), dil değişince sıralama o dilin alfabesine göre yenilenir. `sozluk.html#t-slo` terime götürür, `sozluk.html?q=cache` aramayla açar.
- **Komut paletinde:** `Ctrl K` (ya da `/`) dersleri ve terimleri de arar; dizin `assets/data/ogren.json` (palet ilk açıldığında bir kez yüklenir).
- **Metinleri değiştirmek:** dersler ve terimler iki dillidir: Türkçesi öğenin içeriği, İngilizcesi `data-en` özniteliği (sitenin geri kalanı gibi). Palet dizini aynı içerikten üretilir.

## Hız ve canlı veriler
- **Anında açılış:** her sayfada (giriş hariç) `<script type="speculationrules">` var. Chrome ve Edge'de imleç bir iç bağlantının üstünde kısa bir süre durunca hedef sayfa arkada hazırlanır (prerender); tıklayınca bekleme olmaz. Hazırlanan sayfada açılış perdesi bekler ve sayfa gösterilince hızlı sürümü oynar; ölçümler sayfanın gösterildiği andan sayılır; hazırlanıp hiç açılmayan sayfa sayaca girmez. `data-no-prerender` özniteliği bir bağlantıyı dışarıda bırakır. Kapatmak: sayfalardaki `speculationrules` satırını silmek yeterli.
- **Gerçek hız ölçümü (RUM):** `site.js` sayfa kapanırken o sayfanın açılış süresini (LCP), en yavaş tıklama tepkisini (INP) ve giriş odasının hazır olma süresini kaba aralıklar (kovalar) hâlinde GoatCounter'a kimliksiz olay olarak gönderir (`hiz-lcp-250` = 250–500 ms). Yayında `scripts/canli.mjs` son 30 günün sayılarını okur, dağılımı ve p75'i hesaplar → `/api/vitals.json`. Kontrol Odası'ndaki **Gerçek ziyaretçiler** paneli bunu grafik olarak gösterir (Web Vitals eşikleriyle: iyi / iyileştirilmeli / kötü). Ziyaretçi sayacı kapatılınca bunlar da gitmez.
- **Canlı garaj:** `scripts/canli.mjs` GitHub'daki herkese açık depoların son 28 gününü de okur → `/api/activity.json` (son commit'ler, günlük commit sayısı, son güncellenen projeler). Garaj sayfasında başlığın altındaki **son çalışmalar** şeridi ve giriş odasındaki sunucu dolabının üst ünitesi (14×2 LED: her LED bir gün, parlaklık o günün commit sayısı) bunu gösterir; dolabın ipucunda son commit yazar.
- **Ziyaretçi hataları:** bir ziyarette bu sitenin kendi kodunda hata olursa (yakalanmamış hata, yüklenemeyen bir dosya, karşılanmamış Promise) `site.js` sayfa kapanırken bunu da kimliksiz olay olarak sayar: `hata-<sayfa>-<tür>` ve ziyaret başına bir `hata-toplam`. Tarayıcı eklentilerinin ve başka sitelerin hataları sayılmaz; mesajdaki adresler dosya adına indirgenir, uzun sayılar silinir. Yayında `canli.mjs` toplar → `/api/hatalar.json`; Kontrol Odası'nda **Ziyaretçilerde hatalar** paneli. Hata mesajlarını da görmek istersen (isteğe bağlı): GoatCounter → sağ üstte kullanıcı adın → **API** → yalnızca okuma izinli bir anahtar oluştur → GitHub'da Settings → Secrets and variables → Actions → **New repository secret**, adı `GOATCOUNTER_TOKEN`. Anahtar yalnızca yayın iş akışında kullanılır, siteye yazılmaz.
- **Hizmet hedefleri (SLO, Kontrol Odası):** sitenin dört hedefi ve son 30 günü: **site açılıyor** (duman testi kontrollerinin %99'u geçer), **hızlı açılış** (ziyaretlerin %95'inde LCP < 2,5 sn), **akıcı etkileşim** (ziyaretlerin %95'inde INP < 200 ms), **hatasız ziyaret** (ziyaretlerin %99'unda sitenin kendi kodunda hata yok). Her biri için gösterge (SLI), gerçekleşen oran, kalan **hata bütçesi** ve durum; ulaşılabilirlik için 30 günlük bütçe grafiği ve son 7 günün yanma hızı. Ölçüm az olunca (20 kontrol / 50 ziyaretin altı) "az veri" yazar. Hesap `assets/js/slo.js`'te; Durum sayfasındaki duman testi şeridinin altındaki SLO satırı da aynı hesabı kullanır. Hedefleri değiştirmek: `slo.js` → `HEDEFLER`.
- **Durum sayfası (`durum.html`, altbilgide "Durum"):** canlı site, yayın hattı, canlı veriler, ziyaretçi ölçümleri, açılış hızı ve ziyaretçi hataları; son 30 günün kontrolleri (gün başına en kötü sonuç) ve olaylar (takılan kontroller ve ne kadar sürede düzeldikleri). Kontrolleri `Duman testi` yapar: her yayından sonra ve 6 saatte bir canlı siteyi dolaşır. Sayfa çalıştırma geçmişini tarayıcıdan GitHub API'sinden okur; istek sınırına takılırsa yayında alınmış anlık görüntüye (`/api/durum.json`) döner.
- **Haftalık rapor (`rapor.html`, altbilgide "Rapor"):** hafta pazartesiden pazara, sitenin saat diliminde. Yayına çıkan değişiklikler (ana dala giren her PR), **değişiklik süresi** (ilk commit'ten canlıya, ortanca), yayın hattının süresi, **değişiklik hata oranı**, takılınca düzelme süresi, canlı kontroller, açılış hızı (LCP, p75) ve hatalı ziyaretler; olaylar ve o hafta çıkan yazılar. Kaynak yalnız GitHub'ın ve ziyaret sayacının kendi kayıtlarıdır; haftada 20 ölçümün altında hız yorumlanmaz ("az veri"). Biten haftalar canlıdaki dosyadan taşınır, yalnız yeni haftalar hesaplanır (en çok 26 hafta). Hafta adresle seçilir (`rapor.html#2026-51`); **Sunum** aynı raporu slaytlara çevirir, **Markdown kopyala** yapıştırılabilir özet verir.
- **Garaj günlüğü (Seyir Defteri'nin altında):** birleştirilen her pull request bir kayıt: başlık, tarih, öne çıkanlar ve açıklamanın kendisi (açılır). Dependabot'un bakım PR'ları aynı günde tek satırda toplanır. Kaynak `/api/gunluk.json`; PR'sız çalışılan depolarda son commit'ler.
- **Ne zaman güncellenir:** her yayında ve günde bir kez (`deploy.yml` → `schedule`, 06:17 için ayarlı; GitHub zamanlanmış işleri yoğunlukta saatlerce geciktirebiliyor). GitHub, 60 gün boyunca depoda hiçbir hareket olmazsa zamanlanmış işleri durdurur; bir push ya da Actions → Yayınla → Run workflow yeniden başlatır. Ağ ya da ayar sorununda yayın durmaz; dosyalar "veri yok" durumuyla yazılır ve sayfalar bunu sessizce geçer.
- **Odada zamana göre ayrıntılar:** giriş odasında sabahları kupadan buhar yükselir, gece masa lambası yanarken ışığında toz süzülür. Yalnızca CSS (transform ve opacity): sahne yeniden çizilmez; hareket azaltılmışsa, hafif modda ve 3 dk hareketsizlikte durur.

## Yayın (GitHub Pages)
1. Bütün dosyaları `EmreC54/EmreC54.github.io` deposunun köküne yükle. Gizli `.github` klasörü ve `.nojekyll` dosyası da yüklenmeli.
2. Ayarlar → Pages → Source: **GitHub Actions**.
3. Her push'ta `.github/workflows/deploy.yml` siteyi kontrol eder ve yayınlar. Hata varsa Actions sekmesinde Türkçe açıklamasıyla görünür.

4. Yayından sonra `.github/workflows/smoke.yml` canlı siteyi dolaşır (her pazartesi de). Yayını engellemez; sorun bulursa iş kırmızı olur ve GitHub e-posta atar. Sonuç tablosu: Actions → Duman testi → Summary.

Yerelde kontrol: `node scripts/build.mjs --check` · canlı siteyi test: `node scripts/smoke.mjs`

## Kısayollar
`Ctrl/⌘ K` komut paleti · `M` garaj planı · `X` röntgen · `"` veya `` ` `` terminal · garajda `1–8` kapılar, `L` ışıklar · Şema'da `R` istek, `B` yük testi · Veri Odası'nda `Ctrl/⌘ Enter` çalıştır (seçiliyse yalnız seçimi) · `?` liste

## Terminal
`help` tüm komutlar, `man <komut>` ayrıntı. Borular desteklenir:
```
curl /api/stack.json | jq '.drawers[].name'
logs | grep -ic info
sql SELECT category, COUNT(*) AS n FROM skills GROUP BY category
mongosh --eval "db.posts.find({}, { _id: 0, title: 1 })"
map · route · plan
ogren · sunum izdiham · rapor
```

## Küçük ayrıntılar
- Üç rota: **Tanış** (Hakkımda → Takım Çantası → Seyir Defteri → İletişim), **Kurcala** (Şema → Kontrol Odası → Veri Odası → API) ve **Öğren** (sekiz durakta dersler). Tanış ve Kurcala odalarının altında rota çubuğu, üst barda "buradasın" mini planı var; gezilen odalar işaretlenir.
- Teknik odalarda **Basit / Teknik** anlatım düğmesi: seçim hatırlanır.
- Alt bilgideki **Paylaş · QR** ve İletişim'deki tuşlar: QR kod, bağlantıyı kopyala, rehbere ekle (vCard, `config.js`'ten üretilir).
- Sayfalar arası geçişler yumuşak (View Transitions; destekleyen tarayıcılarda, hareket azaltılmışsa ve hafif modda kapalı). Kartlarda imleci izleyen hafif ışık (sadece fare). Kontrol Odası'ndaki ve garaj tabelasındaki sayılar kilometre saati gibi döner.
- Garaj tabelasında atölye durumu (açıkken buharı tüten kupa, gece ay) ve Kocaeli'nin anlık havası: **Open-Meteo**'dan gelir, anahtar ve çerez yok, 30 dakika sekmede saklanır. İstek ziyaretçinin tarayıcısından gider; istemezsen `config.js` → `weather.enabled: false`.
- Gezilen bölmelerin kepenk şeridinde küçük yeşil durum ışığı yanar.
- Kare hızı uzun süre 24'ün altında kalırsa **hafif mod** kendiliğinden açılır (toz, ışık animasyonları, yansıma ve bulanıklık kapanır). Komut paletinde "hafif" ya da "efekt" yazarak elle açıp kapatılır; elle yapılan seçim hatırlanır.
- **Katlar arası asansör:** kat başlığındaki çağırma ünitesi ("atölyeye in" / "garaja çık"), sağdaki asansör paneli ya da başka kattaki bir kapının tuşu (1–8) asansörü çağırır: çelik kapılar kapanır, gösterge kat sayar, kapılar yeni katta açılır (~1,4 sn). Sağdaki panelin kabini sayfa kaydırıldıkça katlar arasında süzülür. Hareket azaltılmışsa doğrudan geçilir.
- **Açılış perdeleri:** her sayfanın temasına uygun kısa bir açılışı var (garaj kepenk, hakkımda `whoami`, takım çantası çekmeceler, seyir defteri pusula, kontrol odası göstergeler, veri odası raf, şema mavi çizim, iletişim interkom, API `200 OK`, CV yazıcı, 404 neon). Perde sayfa hazır olunca kalkar: oturumdaki ilk ziyarette sahnesi bitene kadar (~0,6 sn), sonra 0,3 sn; en fazla 1 sn. Girişten dalarak gelince, geri dönünce ve hareket azaltılmışsa çıkmaz. `?perde=tut` perdeyi ekranda tutar (tasarım için), `?perde=0` kapatır.
- **Hız ve görüntü notları:** giriş odası yalnızca bir şey değişince çizilir (boşta 0 kare); gölgeler ve ortam kapanması açılışta bir kez hesaplanır; kareler uzarsa çözünürlük kendiliğinden düşer. Monitör gerçek HTML'dir ve 3B ekranın köşelerine izdüşümle oturur, slayt geçişi sahneyi yeniden çizdirmez. WebGL2 yoksa düz bir monitör görünür. Monitör kareleri 2700×1519 (16:9) çekilir. Garajda kapılar tek düzlemde, ışık konileri sabit. Sayfa 3 dk boyunca kullanılmazsa süs animasyonları (lambalar, toz, kamera) durur, ilk harekette devam eder. Fontlar WOFF2. Yeni bir efekt eklerken `filter`, `backdrop-filter`, `mask`, `clip-path` ve iç içe `preserve-3d`'den kaçın: her biri her karede ek bir çizim geçişi demek.

## Ziyaretçi defteri
https://giscus.app üzerinden `repoId` ve `categoryId` değerlerini alıp `config.js` → `giscus` bölümüne yaz.
