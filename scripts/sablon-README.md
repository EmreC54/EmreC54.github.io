# Garage — kişisel site şablonu

Kapıları açılan bir garaj gibi tasarlanmış, iki dilli (TR/EN) kişisel site. Sade HTML, CSS ve JavaScript ile yazıldı; sayfalarda çatı (framework) yok. Bilgisayarına bir şey kurman gerekmez: C# ile yazılan tek bölümü (C# Laboratuvarı) GitHub kendisi derler, Veri Odası'nın SQLite'ı hazır gelir. GitHub Pages'te ücretsiz yayınlanır.

Şablonu hazırlayan: [Emre Çuhadar](https://emrec54.github.io) · Kolay kurulum sihirbazı: **[emrec54.github.io/kur.html](https://emrec54.github.io/kur.html)**

## Kurulum (5 dakika)

1. Sağ üstteki **Use this template → Create a new repository** düğmesine bas.
   Depo adını **`kullanıcı-adın.github.io`** yap (ör. `deniz.github.io`). Böylece site doğrudan `https://kullanıcı-adın.github.io` adresinde açılır.
2. Yeni depoda **Settings → Pages → Build and deployment → Source: GitHub Actions** seç.
3. **Settings → Actions → General → Workflow permissions** bölümünde **Read and write permissions** seç ve kaydet
   (Kişiselleştir iş akışı adını dosyalara yazabilsin diye).
4. `icerik.json` dosyasını aç (kalem simgesi) ve kendi bilgilerinle değiştir.
   En kolayı: [sihirbazda](https://emrec54.github.io/kur.html) formu doldur, **icerik.json'u kopyala** de ve dosyanın içeriğini onunla değiştir.
5. **Commit changes**. Birkaç dakika içinde:
   - **Kişiselleştir** iş akışı sayfalardaki adı, kullanıcı adını, e-postayı, şehri ve bağlantıları senin bilgilerinle değiştirir,
   - **Yayınla** iş akışı siteyi yayınlar ve monitördeki ekran görüntülerini senin garajınla yeniden çeker.

İlerlemeyi **Actions** sekmesinden izleyebilirsin. İkisi de yeşil olunca siten hazır.

## Sonra

- **Yazı eklemek ve metinleri değiştirmek:** `https://kullanıcı-adın.github.io/admin/` adresindeki yönetim paneli (kurulumu: `docs/yazi-ekleme.md`). Panelin anahtarı (token) sadece sende kalmalı.
- **Ziyaretçi defteri (isteğe bağlı):** [giscus.app](https://giscus.app) üzerinden kendi deponu bağla, çıkan `repoId` ve `categoryId` değerlerini `config.js` içindeki `giscus` bölümüne yaz.
- **Ziyaret sayacı (isteğe bağlı):** [GoatCounter](https://www.goatcounter.com) hesabı aç, kodunu `config.js` içindeki `analytics.goatcounter` alanına yaz. Kontrol Odası'ndaki **Gerçek ziyaretçiler** paneli (sitenin ziyaretçilerde ne kadar hızlı açıldığı) için GoatCounter → Settings → **"Allow adding visitor counts on your website"** ayarını da aç.
- **Durum sayfası:** `durum.html` (altbilgide "Durum") sitenin ve yayın hattının durumunu, son 30 günün kontrollerini gösterir; ayar gerekmez.
- **Haftalık rapor:** `rapor.html` (altbilgide "Rapor") her hafta ne yayına çıktığını, yayın hattının ve kontrollerin nasıl çalıştığını GitHub'daki kendi kayıtlarından çıkarır; ayar gerekmez, ilk yayından sonra dolar. Ziyaret sayacın varsa açılış hızını da ekler.
- **Öğren rotası ve sunum:** `ogren.html` bütün dersleri dokuz durakta sıralar, okuduklarını tarayıcıda hatırlar; her ders ve durak tam ekran slayta dönüşür (`?` tuşu kısayolları gösterir).
- **Dersler ve sözlük:** Şema, Kontrol Odası, Veri Odası, Durum, Haftalık rapor, API ve C# Laboratuvarı sayfalarında kısa dersler (bu ne, neden önemli, gerçek hayatta, kodda, burada dene) ve `sozluk.html`'de Türkçe–İngilizce terim sözlüğü var; ayar gerekmez. Kontrol Odası'ndaki **Hizmet hedefleri (SLO)** paneli sitenin hedeflerini ve kalan hata bütçesini gösterir.
- **Laboratuvarlar:** Şema sayfasının altında önbellek (yazma stratejileri, LRU / LFU, bayat veri, jitter), API sayfasının altında dayanıklılık (yeniden deneme, devre kesici, süre sınırı, yedek istek, bölme ve kendi Polly boru hattın), Kontrol Odası'nın altında kuyruk (ani yük, işçi doluluğu, teslim garantileri, zehirli mesaj, mesaj sırası). Tarayıcıda simülasyonla ölçerler; ayar gerekmez.
- **C# Laboratuvarı:** `csharp.html`, tarayıcıda gerçek C# çalıştıran beş deney (Blazor WebAssembly). Kaynağı `csharp/`; GitHub her yayında hazırlar, C# kodu değişmedikçe önbellekten alır. Ayar gerekmez. Bilgisayarında derlemek istersen .NET 10 SDK ve `node scripts/csharp.mjs`.
- **Bekçi:** pull request açarsan `Kontrol` iş akışı değişikliğin görünümünü ana dalla karşılaştırır, boyut bütçesine (`scripts/butce.json`) ve erişilebilirliğe bakar, sonucu PR'a yorum olarak yazar.
- **Son çalışmalar:** garaj sayfasındaki şerit ve giriş odasındaki dolabın LED'leri GitHub'daki herkese açık depolarının son 28 gününü gösterir. Ayar gerekmez; her yayında ve her sabah kendiliğinden güncellenir.
- **Bilgisayarda denemek:** `node scripts/build.mjs` sonra `_site` klasörünü herhangi bir sunucuyla aç (ör. `npx serve _site`).

## Lisans

Kod MIT lisanslıdır (`LICENSE`). Garaj görselleri bu şablonla kurulan kişisel sitelerde kullanılabilir; ayrıca satılamaz ve başka bir şablon olarak dağıtılamaz.
Altbilgideki küçük **"Garage şablonu · Emre Çuhadar"** bağlantısını bırakman rica edilir (zorunlu değil).

---

# Garage — personal site template (English)

A bilingual (TR/EN) personal site designed like a garage whose doors open. Plain HTML, CSS and JavaScript pages with no framework. Nothing to install: the one part written in C# (the C# Lab) is compiled by GitHub, and the Data Room's SQLite comes ready-made. Free hosting on GitHub Pages.
Easiest setup: the wizard at **[emrec54.github.io/kur.html](https://emrec54.github.io/kur.html)**.

1. **Use this template → Create a new repository**, named **`your-username.github.io`**.
2. **Settings → Pages → Source: GitHub Actions**.
3. **Settings → Actions → General → Workflow permissions → Read and write permissions**.
4. Replace `icerik.json` with your own (the wizard's **Copy icerik.json** button makes this easy) and commit.
5. The **Kişiselleştir** (personalize) workflow puts your name and links into every page, then **Yayınla** (publish) deploys the site.

Code is MIT licensed. The garage images may be used in personal sites built from this template; please keep the small "Garage template · Emre Çuhadar" footer link if you can (not required).
