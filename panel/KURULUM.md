# Arka Ofis: kurulum

Arka Ofis, siteyi yönettiğin ve yalnız sana açılan paneldir: site ayakta mı, son yayın geçti mi, hangi PR bekliyor, yazılar, bildirimler. **Ziyaretçiyle ilgili hiçbir şey tutmaz**; site ona istek göndermez, o da kabul etmez.

Site GitHub Pages'te kalır. Panel ayrı bir adreste, senin Cloudflare hesabının ücretsiz planında çalışır.

Cloudflare ekranlarındaki adlar zaman zaman değişiyor. Bir düğmenin adı burada yazandan biraz farklıysa aynı işi yapanı seç.

## 1. Hesap

1. https://dash.cloudflare.com/sign-up adresinde ücretsiz hesap aç, gelen e-postadaki bağlantıyla doğrula.
2. Sağ üstte profil → **Authentication** → iki adımlı doğrulamayı aç. Kurulum kodu bu hesapta durur; hesaba giren biri kodu değiştirip panele de girebilir.

## 2. Depoyu bağla

1. Sol menüde **Workers & Pages** → **Create application** → **GitHub** (bazı hesaplarda önce **Import a repository** yazısının yanındaki **Get started**).
2. GitHub'ın izin ekranında **Only select repositories** seç, yalnız `EmreC54.github.io` deposunu işaretle.
3. Depoyu seç ve ayarları şöyle bırak:

| Ayar | Değer |
|---|---|
| Project name | `garaj-ofis` (başka bir ad yazarsan yayın hata verir) |
| Production branch | `main` |
| Build command | boş |
| Deploy command | `npx wrangler deploy` |
| Path ya da Root directory (**Advanced settings** altında olabilir) | `panel` |
| Enable Preview builds | kapalı |
| Protect with Cloudflare Access | kapalı (panelin kendi kilidi var) |

4. **Deploy** (ya da **Save and Deploy**). Bitince Cloudflare sana `https://garaj-ofis.….workers.dev` biçiminde bir adres verir.
5. Adres kapalıysa (**Overview**'da "No URLs enabled" yazar): **Domains** sekmesinde **Production** satırının anahtarını aç, **Preview** kapalı kalsın.
6. Adresin ortasındaki hesap adını beğenmezsen şimdi değiştir: **Workers & Pages** → **Your subdomain** → **Change**. Parmak izi kaydı adrese bağlıdır; adres sonradan değişirse cihazlarını yeniden tanıtman gerekir.

Bundan sonra `main` dalına giren her değişiklikte panel kendiliğinden yeniden yayınlanır. Yalnız panel değişince yayınlansın istersen: **Settings** → **Build** → **Build watch paths** → `panel/*`.

## 3. Kurulum kodu

1. Cloudflare'de `garaj-ofis` → **Settings** → **Variables and Secrets** → **Add**.
2. Type: **Secret**. Variable name: `KURULUM_KODU`. Value: senin uydurduğun, tahmin edilemeyecek uzun bir metin (en az 8 karakter; birbiriyle ilgisiz dört beş kelime iyi olur).
3. **Deploy**.

Kodu kimseyle paylaşma, depoya da yazma. Kod yalnız bir cihazı tanıtmaya yarar ve bir kez kullanılır.

## 4. Kapıyı aç

1. `https://garaj-ofis.….workers.dev` adresini aç, kurulum kodunu yaz, **Bu cihazı tanıt**'a bas. Adres gizli değildir; kapıyı adres değil, tanıttığın cihaz açar.
2. Windows Hello (parmak izi, yüz ya da PIN) sorar. Onaylayınca kepenk açılır ve o cihaz kapının anahtarı olur.
3. Telefonunu da ekle: **Güvenlik** → **Cihaz ekle** → açılan pencerede "telefon veya tablet" seçeneği. Bilgisayarını değiştirirsen telefonunla girebilirsin.

---

## İsteğe bağlı parçalar

Hepsi aynı yere eklenir: Cloudflare'de `garaj-ofis` → **Settings** → **Variables and Secrets** → **Add** → Type **Secret** → **Deploy**. Panel bu değerleri göstermez, yalnız var olup olmadıklarını bilir.

### GitHub

**Yayın** ekranındaki düğmeler (yeniden yayınla, duman testi, önceki sürüme dön) için.

1. GitHub → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
2. Repository access: **Only select repositories** → `EmreC54.github.io`. Permissions → Repository permissions → **Actions: Read and write**. Başka izin verme.
3. Anahtarı kopyala, Cloudflare'e `GITHUB_JETON` adıyla ekle. Süresi dolunca yenisini aynı ada yaz.

Bu anahtar yazıları düzenlediğin `/admin` panelinin anahtarı değildir; onu buraya koyma.

### Telegram

1. Telegram'da **@BotFather** → `/newbot` → bir ad ve `bot` ile biten bir kullanıcı adı ver. Sana bir anahtar yazar.
2. Anahtarı Cloudflare'e `TELEGRAM_JETON` adıyla ekle.
3. Telegram'da kendi botunu aç, bir mesaj yaz. Sonra panelde **Uyarılar** → **Sohbeti bağla**. Bağlanan kişinin adı ekranda yazar; sen değilsen tekrar dene.

### E-posta

1. https://resend.com adresinde, bildirimlerin gelmesini istediğin e-posta adresiyle ücretsiz hesap aç. Kendi alan adın yokken Resend yalnız hesabın kendi adresine gönderir.
2. **API Keys** → **Create API Key** (izin: Sending access). Anahtarı Cloudflare'e `RESEND_JETON`, e-posta adresini `EPOSTA` adıyla ekle.

### Tarayıcı bildirimi

Kurulum istemez: panelde **Uyarılar** → **Tarayıcı bildirimi**. Panel kapalıyken de gelir, tarayıcı açık olmalı.

---

## Sorun çıkarsa

- **Bütün cihazlarımı kaybettim:** Cloudflare'de `KURULUM_KODU` değerini değiştir. Panelin kapısında **Yeni kurulum kodum var** düğmesi çıkar; yeni kodla yeni cihazını tanıt, sonra **Güvenlik** ekranından eskilerini kaldır.
- **Yayın "name … must match" diyor:** Cloudflare'deki proje adı `garaj-ofis` olmalı.
- **“Site cevap vermiyor” yazıyor ama site açık:** panel siteye kendi sunucusundan bakar. GitHub Pages bazı bölgelerde takılmış olabilir; https://www.githubstatus.com adresine bak.
- **Yayın geçmişi görünmüyor:** panel geçmişi GitHub'ın herkese açık adresinden okur. GitHub aynı bağlantıya saatte 60 okuma hakkı verir; dolarsa bir saat içinde kendiliğinden açılır.

## Kapatmak

Cloudflare'de `garaj-ofis` → **Settings** → **Delete**. İçindeki her şey silinir, site bundan etkilenmez.

## Nasıl çalışıyor?

| Dosya | Görevi |
|---|---|
| `src/index.js` | Cloudflare'in giriş kapısı: adresler, boyut ve hız sınırları, 15 dakikalık zamanlayıcı |
| `src/ofis.js` | Asıl mantık: siteyi yoklama, uyarılar, giriş, ayarlar, yayın düğmeleri |
| `src/gecis.js` | Parmak izi ve PIN doğrulaması (WebAuthn) |
| `src/itme.js` | Tarayıcı bildirimlerinin şifrelenmesi (Web Push) |
| `src/tani.js` | Panele giren cihazın okunur adı |
| `public/` | Panelin kendisi: düz HTML, CSS, JavaScript |

Panelin veritabanı tek bir Durable Object'in SQLite'ıdır. İçinde yalnız şunlar durur:

- tanıttığın cihazların adı ve açık anahtarı, açık oturumlar, ayarların,
- son 300 giriş denemesi: seninkilerde saat, cihaz ve şehir; başarısız olanlarda yalnız saat ve neden,
- siteyi 15 dakikada bir yoklamanın sonucu, 90 gün,
- tarayıcı bildirimini açtıysan o tarayıcının bildirim adresi.

Yazılar, PR'lar ve yayın geçmişi saklanmaz; panel açıkken siteden ve GitHub'dan okunur.

30 Aralık 2026'ya kadar panel kısa bir ziyaret kaydı da tutuyordu. Bu sürüm ilk çalıştığında o kayıtların hepsini siler. Cloudflare veritabanının son 30 gününü kurtarma için ayrıca sakladığından oradan da en geç 30 gün içinde kalkar.

Geliştirirken:

```
node panel/deneme/sunucu.mjs      # paneli bu bilgisayarda açar (kurulum kodu: deneme-kodu)
cd panel && node --test           # sunucu testleri
node scripts/build.mjs && node panel/deneme/tarayici.mjs   # tarayıcıyla baştan sona
```

GitHub'da `Arka Ofis` iş akışı, panele dokunan her PR'da testleri çalıştırır ve paneli Cloudflare'in gerçek çalışma ortamında (`wrangler dev`) baştan sona dener.
