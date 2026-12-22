---
title: "10 saniyelik arıza neden bitmiyor? Dayanıklılık laboratuvarı"
date: 2026-12-22
saat: "11:30"
summary: "API sayfasına bir dayanıklılık laboratuvarı kurdum: yeniden deneme, devre kesici, süre sınırı, yedek istek ve bölme. Polly’nin davranışını kaynak kodundan alıp on binlerce istekle ölçtüm. En şaşırtıcı sonuç: üstel geri çekilme, yeniden deneme fırtınasını durdurmuyor."
tags:
  - dotnet
  - dayaniklilik
  - simulasyon
  - performans
---

Şema sayfasında “Yeniden dene” ve “Devre kesici” düğmeleri vardı; veritabanını bozup tek bir isteğin ne yaptığını izleyebiliyordun. Ama bu stratejilerin asıl etkisi tek istekte görünmüyor. Binlerce kullanıcı aynı anda yeniden denerse ne olur? Devre kesici ne zaman yanlışlıkla açılır? Ne kadar beklemek doğru? Bunları ölçmek için API sayfasının altına bir **dayanıklılık laboratuvarı** kurdum.

## 10 saniye süren, ama bitmeyen arıza

Deney basit: bir sunucu, saniyede 100 istek, kapasitesinin yarısı boş. 40. saniyede sunucu 10 saniyeliğine donuyor, sonra eskisi gibi çalışıyor. İstemciler 1 saniye bekleyip vazgeçiyor. Tek fark, vazgeçince ne yaptıkları:

| | Başarı (3 dakika) | İstek başına çağrı | Donmadan sonra toparlanma |
|---|---|---|---|
| Yeniden deneme yok | %90,2 | 1,00 | 8 sn |
| Hemen, 3 kez | %22,3 | 3,33 | toparlanamadı |
| Üstel + jitter, 3 kez | %22,3 | 3,33 | toparlanamadı |
| Üstel + jitter + bütçe | %89,1 | 1,01 | 10 sn |
| Üstel + jitter + devre kesici | %91,6 | 0,96 | 6 sn |

Donma bittikten iki dakika sonra bile yeniden deneyen istemciler hiçbir cevap alamıyor. Sunucu sağlam ve tam hızda çalışıyor, ama deney boyunca yaptığı işin %93’ü çöpe gidiyor: kuyruktan aldığı isteği bitirdiğinde istemci çoktan vazgeçmiş ve yenisini göndermiş oluyor. Yük, kendini ayakta tutan bir döngüye dönüşmüş. Buna **kendini besleyen arıza** (metastable failure) deniyor. [Büyük bulut kesintilerini inceleyen bir yazıya](https://www.usenix.org/publications/loginonline/metastable-failures-wild) göre böyle arızaların yarısından fazlasını ayakta tutan şey yeniden denemeler.

Beni en çok şaşırtan, **üstel geri çekilmenin** hiçbir şeyi değiştirmemesiydi. Sebebi sonradan bariz geliyor: beklemek çağrıların sayısını azaltmıyor, yalnız erteliyor. Yeni kullanıcılar gelmeye devam ettiği sürece saniyede yine 4 × 100 çağrı var. Kaba bir kural çıktı: **doluluk × deneme sayısı %100’ü geçiyorsa** sunucu kendi başına toparlanamaz. Doluluğu %20 yapınca (4 × %20 = %80) fırtına gerçekten kendiliğinden sönüyor.

İşe yarayan iki şey var ve ikisi de çağrıyı gerçekten azaltıyor: yeniden denemeye bir **bütçe** koymak (Google’ın [SRE kitabında](https://sre.google/sre-book/handling-overload/) isteklerin en çok %10’u) ya da bir **devre kesici**.

## Zaman aşımı “olmadı” demek değil

Laboratuvardaki tabloda bir sütun daha var: iki kez işlenen istekler. Aynı deneyde üstel bekleyen istemciler 18 bin isteğin 12.654’ünü sunucuya en az iki kez yaptırdı. İlk istek kuyrukta beklerken ikincisi gönderiliyor, sonunda ikisi de işleniyor. Okuma isteğinde bu yalnız israf; ödeme isteğinde müşteriden iki kez para çekmek demek. Zaman aşımı “olmadı” değil, “bilmiyorum” demek. Bu yüzden laboratuvarın yanına eş etkililik (idempotency) dersini de koydum.

## Devre kesicinin iki sessiz tuzağı

Polly’nin varsayılan ayarlarıyla deneyince iki şey çıktı:

- **Hiç açılmayabilir.** Devre kesici karar vermek için 30 saniyede en az 100 çağrı istiyor. Saniyede 2 istek alan bir iç serviste bu sayıya hiç ulaşılmıyor; 60 saniyelik kesinti boyunca devre kapalı kalıyor.
- **Gereksiz yere açılabilir.** Varsayılan eşik %10. Zaten %10 hata veren bir serviste devre sürekli açılıp kapanıyor ve sağlam isteklerin de önünü kesiyor: başarı %90’dan %56’ya iniyor. Mola 30 saniye olunca %19’a.

Sık yapılan bir yanılgı da burada ortaya çıkıyor: devre kesici başarı oranını artırmıyor. 60 saniyelik kesintide başarı %60’tan %56’ya **iniyor**, çünkü servis düzeldikten sonra da mola bitene kadar istek geçmiyor. Kazandırdığı başka bir şey: ortalama bekleyiş 2 saniyeden 0,16 saniyeye, arızalı servise giden çağrı 2.982’den 242’ye düşüyor.

## Ne kadar beklemeli?

Çağrıların %3’ü yavaşsa ne yapmalı? İki yol denedim: 100 ms’de kesip yeniden denemek ya da ilkini bırakmadan bir **yedek istek** göndermek. İkisi de p99’u 922 ms’den 150 ms civarına indirdi ve bedeli yalnız %4 fazla çağrı oldu. Eşiği 50 ms’ye çekince ek yük %37’ye fırladı, çünkü artık sağlam çağrılar da kesiliyordu.

Ama yavaş olan sunucu değil **isteğin kendisiyse** (ağır bir sorguysa) ikisi de işe yaramıyor. Yedek istek aynı ağır sorguyu bir daha çalıştırıyor; kesip yeniden denemek ise o isteği hiç bitiremiyor. Süre sınırı koymadan önce yavaşlığın nedenine bakmak gerekiyor.

## Öneri bozulunca ödeme neden çöker?

Son deneyde bir API’nin 100 yerlik bir bağlantı havuzu var; ödeme ve öneri onu paylaşıyor. Öneri servisi cevap vermeyi bırakınca takılan çağrılar havuzu saniyeler içinde dolduruyor ve hiç arızası olmayan ödemenin başarısı **%10**’a düşüyor. Öneriye en çok 20 yer verince (**bölme**, bulkhead) ödeme %100’de kalıyor.

Kaç yer gerektiğini hesaplamak kolay: saniyedeki istek × süre. Saniyede 20 istek 30 saniye takılırsa 600 yer ister; 2 saniyede kesilirse 40. Kısa bir süre sınırı bu yüzden ilk savunma.

## Polly gibi davransın

Yine gerçek bir servis yok: deneyler tarayıcıda, bir Web Worker’da çalışan bir simülasyon. Gerçeğe benzesin diye stratejilerin kurallarını Polly’nin kaynak kodundan aldım. Yeniden deneme beklemesinde aynı jitter formülü var; taban 1 saniyeyken ortalama bekleme 0,9, 1,2 ve 2,1 saniye çıkıyor. Devre kesici 10 dilimlik kayan bir pencereyle sayıyor, molanın sonunda tek bir deneme çağrısı geçiriyor ve kapanınca sayaçlarını sıfırlıyor.

Paneldeki yorum cümlelerini de bir betikle sınadım: bütün ayarlarda, sekiz farklı tohumda, 1.800’den fazla denetim. İki durumda bir cümle tutmadı (devre kesicinin hiç bedeli olmadığı, şanslı bir dizi); onu da ayrı yazdım.

Son sekmede stratejileri açıp kapatarak **kendi boru hattını** kurabiliyorsun: sonuç ve C# kodu birlikte değişiyor, kodu kopyalayıp projene koyabilirsin.

## Öğrendiklerim

- **Yeniden denemenin sayısını sınırla, yalnız aralığını değil.** Bütçe ya da devre kesici olmadan yeniden deneme, arızayı uzatan şeyin kendisi olabiliyor.
- **Varsayılan ayarlar senin trafiğini bilmiyor.** Devre kesicinin eşiğini ve en az çağrı sayısını servisine göre ayarla; açıldığını da görünür yap.
- **Süre sınırı iki tane olmalı:** her deneme için kısa, toplam için kullanıcının sabrı kadar.
- **Yeniden denenen her şey eş etkili olmalı.** Değilse yeniden denemeyi kapat (`DisableForUnsafeHttpMethods`).

API sayfasında beş yeni ders de var: yeniden deneme, devre kesici, zaman aşımı, bölme ve eş etkililik. Kodu merak edersen `assets/js/dayaniklilik-motor.js` (simülasyon) ve `assets/js/dayaniklilik.js` (arayüz) dosyalarına GitHub’dan bakabilirsin.
