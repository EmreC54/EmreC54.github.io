# Arka Ofis: kurulum

Arka Ofis, sitenin ziyaret kayıtlarını tutan ve yalnız sana gösteren paneldir. Site GitHub Pages'te kalır. Panel ayrı bir adreste, senin Cloudflare hesabının ücretsiz planında çalışır.

Cloudflare ekranlarındaki adlar zaman zaman değişiyor. Bir düğmenin adı burada yazandan biraz farklıysa aynı işi yapanı seç.

## 1. Hesap

1. https://dash.cloudflare.com/sign-up adresinde ücretsiz hesap aç, gelen e-postadaki bağlantıyla doğrula.
2. Sağ üstte profil → **Authentication** → iki adımlı doğrulamayı aç. Kayıtlar bu hesapta duracağı için hesaba giren biri kayıtlara da ulaşabilir.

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
| Protect with Cloudflare Access | kapalı (açılırsa site kayıt gönderemez) |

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

1. `https://garaj-ofis.….workers.dev` adresini aç, kurulum kodunu yaz, **Bu cihazı tanıt**'a bas. Adres gizli değildir (sitenin kodunda da görünür); kapıyı adres değil, tanıttığın cihaz açar.
2. Windows Hello (parmak izi, yüz ya da PIN) sorar. Onaylayınca kepenk açılır ve o cihaz kapının anahtarı olur.
3. Telefonunu da ekle: **Güvenlik ve gizlilik** → **Cihaz ekle** → açılan pencerede "telefon veya tablet" seçeneği. Bilgisayarını değiştirirsen telefonunla girebilirsin.

## 5. Siteyi bağla

`config.js` → `analytics` → `ofis` satırına panelin adresini yaz (sonunda `/` olmadan) ve siteyi yayınla:

```js
analytics: { goatcounter: 'emrec54', ofis: 'https://garaj-ofis.….workers.dev' },
```

Bu satır doluyken üç şey birden değişir: sayfalar kayıt göndermeye başlar, güvenlik kuralı (CSP) o adrese izin verir ve Gizlilik sayfasında kayıtları anlatan metin görünür. Satırı boşaltırsan üçü de eski hâline döner.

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

- **Bütün cihazlarımı kaybettim:** Cloudflare'de `KURULUM_KODU` değerini değiştir. Panelin kapısında **Yeni kurulum kodum var** düğmesi çıkar; yeni kodla yeni cihazını tanıt, sonra **Güvenlik ve gizlilik** ekranından eskilerini kaldır.
- **Kendi ziyaretlerim sayılıyor:** her tarayıcında bir kez **Güvenlik ve gizlilik** → **Bu tarayıcı benim** düğmesine bas. Geri açmak için sitedeki Gizlilik sayfasının altındaki düğme.
- **Yayın "name … must match" diyor:** Cloudflare'deki proje adı `garaj-ofis` olmalı.
- **Ücretsiz sınır:** günde 100.000 istek. Aşılırsa site etkilenmez, yalnız o günün geri kalanı kaydedilmez; sınır her gece 03.00'te sıfırlanır.

## Kapatmak

Kaydı durdurmak için `config.js` → `ofis: ''` yeter. Eski kayıtları silmek için panelde **Güvenlik ve gizlilik** → **Bütün kayıtları sil**. Her şeyi kaldırmak için Cloudflare'de `garaj-ofis` → **Settings** → **Delete**.

## Nasıl çalışıyor?

| Dosya | Görevi |
|---|---|
| `../assets/js/iz.js` | Sitede çalışan küçük betik: hangi sayfa, ne kadar süre, hangi olay |
| `src/index.js` | Cloudflare'in giriş kapısı: adresler, boyut ve hız sınırları, canlı bağlantı |
| `src/ofis.js` | Asıl mantık: kayıt, ziyaretleri birleştirme, giriş, ayarlar, uyarılar |
| `src/gecis.js` | Parmak izi ve PIN doğrulaması (WebAuthn) |
| `src/itme.js` | Tarayıcı bildirimlerinin şifrelenmesi (Web Push) |
| `src/tani.js`, `public/ortak.js` | Tarayıcı, kaynak, internet ağı ve şehir adları |
| `public/` | Panelin kendisi: düz HTML, CSS, JavaScript |

Kayıtlar tek bir Durable Object'in SQLite veritabanında durur. **IP adresi hiçbir tabloya yazılmaz**, şirket ve okul ağlarının adı da. Tek tek ziyaretler 30 gün sonra silinir, yalnız günlük sayılar ve aylık dağılımlar kalır. Aynı kişinin arka arkaya açtığı sayfaları tek ziyarette toplamak için IP ve tarayıcı bilgisi her gün değişen rastgele bir değerle karıştırılıp özetlenir; değer değişince eski özetler de silinir.

Geliştirirken:

```
node panel/deneme/sunucu.mjs      # paneli bu bilgisayarda açar (kurulum kodu: deneme-kodu)
cd panel && node --test           # sunucu testleri
```

GitHub'da `Arka Ofis` iş akışı, panele dokunan her PR'da testleri çalıştırır ve paneli Cloudflare'in gerçek çalışma ortamında (`wrangler dev`) baştan sona dener.
