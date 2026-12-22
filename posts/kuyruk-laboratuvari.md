---
title: "Kuyruk sorunu çözmez, erteler: kuyruk laboratuvarı"
date: 2026-12-22
saat: "12:45"
summary: "Kontrol Odası’na beş deneylik bir kuyruk laboratuvarı kurdum: ani yük, işçi doluluğu, kaybolan ve iki kez gelen mesajlar, zehirli mesaj, mesaj sırası. Dokuz “gönder / al” birleşiminden yalnız biri hatasız çıktı; binde bir bozuk mesaj altı dakikada bütün işçileri durdurdu."
tags:
  - dotnet
  - dayaniklilik
  - simulasyon
  - performans
---

“Araya bir kuyruk koyarız” söylemesi kolay bir cümle. Kuyruk gerçekten işe yarıyor, ama kazandırdığı şey sanılandan farklı ve yanında yeni sorunlar getiriyor. İkisini de ölçebilmek için Kontrol Odası’nın altına bir **kuyruk laboratuvarı** kurdum: aynı mesajları farklı düzenlerden geçiriyor, sonuçları yan yana koyuyor.

## Bir dakikalık yük, sekiz dakikalık iz

İlk deneyde saniyede 20 iş geliyor, 4 işçi saniyede 40 iş bitirebiliyor. Bir dakikalığına yük 10 katına çıkıyor:

| | Hata alan istek | Kullanıcının beklediği (p95) | İşin bitmesi (p95) | Yük bitince normale dönüş |
|---|---|---|---|---|
| Kuyruk yok | 9.277 (%37) | 5,1 sn | 5,1 sn | 9 sn |
| Kuyruk, 4 işçi | 0 | 5 ms | 3,7 dk | 7,8 dk |
| Kuyruk, otomatik 4–16 işçi | 0 | 5 ms | 50 sn | 58 sn |

Kuyruk hataları sıfırladı, ama işi ortadan kaldırmadı; sonraya taşıdı. Ne kadar süreceği baştan hesaplanabiliyor: 9.600 birikmiş iş ÷ (saniyede 40 biten − 20 gelen) = 480 saniye.

Aynı deneyi yük **kalıcı** olarak 3 katına çıkacak şekilde kurunca kuyruk hiç kısalmıyor: 12 dakikanın sonunda 13.072 iş bekliyor. Kullanıcı hâlâ hata görmüyor, hata grafiği dümdüz. Kuyruk, kapasite sorununu hata olmaktan çıkarıp **gecikmeye** çeviriyor. Bu yüzden uyarıyı kuyruğun uzunluğuna değil, en eski mesajın yaşına kurmak gerekiyor.

## %95 dolu işçi verimli değil, yavaş

İşçiler hiç boş durmasın istiyoruz. Ama 100 ms’lik işler için 4 işçi %80 doluyken ortalama 70 ms bekleniyor, %95 doluyken **480 ms**. Son 15 puanlık verim, beklemeyi 7 katına yakın artırıyor.

Beklemeyi azaltmanın en ucuz yolu işçileri tek kuyrukta toplamak: %90 dolulukta tek işçinin kendi kuyruğunda 840 ms, 16 işçinin **ortak** kuyruğunda 37 ms bekleniyor. Her birine düşen iş aynı.

Bu deneyin iyi yanı, sağlamasının olması: kuyruk kuramında bunun formülü var (Erlang C). Grafikteki çizgiler formül, noktalar simülasyonun ölçtüğü; 4 işçi ve %90 dolulukta formül 197 ms diyor, simülasyon 198 ms ölçtü.

## Dokuz birleşimden biri doğru

Sipariş veritabanına, haberi kuyruğa yazılıyor. İki ayrı sistem ve aralarında bir boşluk var; süreç tam orada çökebilir. Alan tarafta da aynı boşluk işi bitirmek ile onay (ack) göndermek arasında. Her boşlukta %1 çökmeyle 10.000 sipariş:

| Gönderen \ Alan | Otomatik onay | İşten sonra onay | Onay + mesaj kimliği |
|---|---|---|---|
| Önce veritabanı | 209 kayıp | 86 kayıp, 91 iki kez | 108 kayıp |
| Önce kuyruk | 108 kayıp, 89 hayalet | 88 hayalet, 132 iki kez | 109 hayalet |
| Outbox tablosu | 107 kayıp, 107 iki kez | 202 iki kez | **sorun yok** |

“Hayalet”, veritabanında olmayan bir sipariş için kargo hazırlanması demek. Temiz çıkan tek köşede iki desen birlikte: mesajı siparişle aynı işlemde bir tabloya yazan [outbox](https://microservices.io/patterns/data/transactional-outbox.html) ve işlenen mesajın kimliğini işle aynı işlemde saklayan alıcı. “Tam bir kez teslim” diye bir garanti yok; en az bir kez teslim edip tekrarları elemek aynı sonucu veriyor.

## Binde bir bozuk mesaj

Dördüncü deneyde mesajların binde biri hiçbir zaman işlenemiyor (bozuk JSON gibi). Hata veren mesajı `requeue: true` ile geri koymak masum görünüyor. Ama RabbitMQ geri konan mesajı [mümkünse eski yerine](https://www.rabbitmq.com/docs/nack), yani kuyruğun başına koyuyor; boşalan işçi hemen onu yeniden alıyor. Her bozuk mesaj bir işçiyi tutsak ediyor. 5,6 dakikada 8 işçinin hepsi bozuk mesajlarla uğraşıyordu, 10. dakikada 22.349 mesaj bekliyordu.

Bilinen çare, birkaç denemeden sonra mesajı bir kenara (DLQ, dead letter queue) ayırmak. Çalışıyor; ta ki sorun mesajda değil veritabanında olana kadar. 30 saniyelik bir kesintide art arda yapılan üç deneme hemen tükendi ve **806 sağlam mesaj** DLQ’ya düştü. İki durumda da iyi çalışan tek yol, denemelerin arasını açmak oldu: 5 saniye, 30 saniye, 2 dakika, sonra DLQ.

RabbitMQ kullananlar için bir not: 4.0’dan beri quorum kuyruklarda [varsayılan bir sınır var](https://www.rabbitmq.com/docs/quorum-queues), 20 teslimi aşan mesaj kuyruktan çıkarılıyor. Dead letter exchange tanımlıysa oraya gidiyor, değilse siliniyor. 4.3’ten beri de `nack` ile geri konanlar bu sınıra sayılmıyor. Kısacası deneme sayısını kendin tut.

## “Kargolandı” neden “ödendi”den önce?

Kuyruk mesajları sırayla veriyor, ama iki işçi aynı anda çalışınca sırayla bitmiyorlar. Bir siparişin dört olayı art arda geldiğinde 8 işçiyle siparişlerin **%65**’inde sıra bozuldu. Olayların arasını ortalama 1 saniye yapınca %9, 10 saniye yapınca %1. En önemli sayı bence bu %1: testte görünmeyecek kadar az, canlıda görünecek kadar çok.

Çözüm, aynı siparişin olaylarını hep aynı bölüme (partition) göndermek; o zaman sıra hiç bozulmuyor. Bu kez de anahtar seçimi önem kazanıyor. Anahtar sipariş değil müşteri olunca, trafiğin %40’ını yapan tek müşteri tek bir bölümü tıkadı: orada 2.663 mesaj beklerken en boş işçi %26 doluydu. İşçi eklemek buna çare değil.

## Doğru mu ölçüyorum?

Yine gerçek bir sunucu yok; deneyler tarayıcıda, bir Web Worker’da çalışan simülasyonlar. Kuralları RabbitMQ, Kafka ve KEDA belgelerinden aldım. Doluluk deneyini formülle karşılaştırdım. Paneldeki yorum cümlelerini de bütün ayarlarda ve sekiz farklı tohumda, 2.700’den fazla denetimle sınadım. Bir kusur böyle çıktı: seyrek olaylarda şema, sırası bozulan sipariş yerine bazen düzgün bir siparişi örnek seçiyordu.

Rakamları gerçek bir sisteme taşımamak lazım; çökme olasılığı da mesaj süreleri de benim seçimim. Taşınabilecek olan, hangi düzenin hangi hatayı ürettiği.

## Öğrendiklerim

- **Kuyruk koymadan önce şunu sor:** yük geçici mi, kalıcı mı? Kalıcıysa ihtiyacın olan şey kuyruk değil, kapasite.
- **Kuyruğun uzunluğunu değil, en eski mesajın yaşını izle.** 1.000 mesaj hızlı bir işte saniyeler, yavaş bir işte yarım saat demek.
- **Aynı mesajın iki kez geleceğini baştan kabul et.** Gönderende outbox, alanda mesaj kimliği.
- **Geçici hata ile bozuk mesajı ayır.** Birincisi beklemeyle geçer, ikincisi yalnız DLQ ile. DLQ’ya da birinin bakması gerekiyor.
- **Sıra gerekiyorsa anahtarı dikkatli seç.** Büyük bir müşteri tek başına bir bölümü doldurabilir.

Kontrol Odası’nda beş yeni ders de var: kuyruk, doluluk, teslim garantileri, zehirli mesaj ve mesaj sırası. Her deneyin altında C# karşılığı duruyor (RabbitMQ, KEDA, Kafka, Azure Service Bus). Kodu merak edersen `assets/js/kuyruk-motor.js` (simülasyon) ve `assets/js/kuyruk.js` (arayüz) dosyalarına GitHub’dan bakabilirsin.
