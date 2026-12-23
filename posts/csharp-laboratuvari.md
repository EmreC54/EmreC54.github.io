---
title: "Burak, Ayşe’nin siparişini nasıl gördü?"
date: 2026-12-23
saat: "17:00"
summary: "Siteye gerçek C# çalıştıran bir laboratuvar ekledim: beş küçük deney, .NET’i tarayıcıya indirip orada çalıştırıyor. İlkinde kod doğru, testler yeşil, ama bir kullanıcı başkasının siparişini görüyor."
tags:
  - csharp
  - dotnet
  - webassembly
---

Bir API düşün. İstekler sırayla dört katmandan geçiyor: günlük, hata yakalama, yetki, önbellek. Hiçbirinin kodunda hata yok. Şimdi yalnız ikisinin yerini değiştir ve önbelleği yetkinin önüne al:

| İstek | Doğru sıra | Önbellek yetkiden önce |
|---|---|---|
| Ayşe kendi siparişini açıyor | 200 | 200 |
| Burak, Ayşe’nin siparişini açıyor | 403 | **200, Ayşe’nin siparişiyle** |
| Günlükte Burak’ın satırı | 403 | 200 |

Önbelleğin anahtarı yalnız adres olduğu için Ayşe’ye hazırlanan cevap Burak’a da gidiyor. Derleyici uyarmıyor, istisna fırlamıyor, günlükte başarılı bir istek duruyor. Microsoft’un belgesi de `UseOutputCache`’in `UseAuthentication` ve `UseAuthorization`’dan sonra gelmesini istiyor; yoksa önbellek, içeriği yanlış kullanıcıya verebiliyor.

Bu deneyi [C# Laboratuvarı](csharp.html#lab-boru:sizinti)’nda kendin yapabilirsin: katmanları oklarla taşıyorsun, aynı üç istek yeniden gönderiliyor.

## Neden JavaScript ile taklit etmedim?

Sitedeki öbür laboratuvarlar JavaScript ile yazılmış simülasyonlar. Önbellek ya da kuyruk için bu yetiyor, çünkü orada anlatılan şey bir davranış modeli. Konu C#’ın kendisi olunca taklit işe yaramıyor: bağımlılık kapsayıcısının verdiği hata, LINQ’in kaç satır okuduğu ya da bir nesnenin kaç bayt tuttuğu ancak .NET’in kendisinde ölçülür.

Bu yüzden deneyleri C# ile yazdım ve **Blazor WebAssembly** ile tarayıcıya taşıdım. Beş deneyden çıkan birer sayı:

| Deney | Sonuç |
|---|---|
| Beş servise sırayla ve birlikte sormak | 1,8 sn ve 0,5 sn |
| Singleton’ın içinde unutulan `DbContext` benzeri bir nesne | üç istekte 300 satır birikiyor |
| Bir LINQ sorgusunu `Any()`, `Count()` ve `foreach` ile okumak | 8 satırlık listeden 18 satır okunuyor |
| 1.000 parçayı `+=` ve `StringBuilder` ile birleştirmek | 6 MB ve 29 KB |
| Önbelleği yetkinin önüne koymak | Burak, Ayşe’nin siparişini görüyor |

## Sitenin geri kalanı ağırlaşmadı

.NET’in bedeli indirme. İlk derlemede 40 dosya, sıkıştırılmış **2,71 MB** çıktı. Çalışma zamanını da kullanılmayan parçaları atarak yeniden derleyince (.NET’in `wasm-tools` iş yükü) **2,01 MB**’a indi. En büyük iki dosya temel kütüphane (647 KB) ve çalışma zamanı (501 KB); laboratuvarın kendi kodu 51 KB.

Bu 2 MB sayfayla birlikte inmiyor. Sayfa açılırken .NET için tek bir istek yok; **Başlat** deyince iniyor. GitHub’ın test makinesinde, ağ gecikmesi olmadan, bir saniyeden kısa sürede açılıyor. Dosyaların klasörü adını içeriğinin özetinden alıyor; bu sayede ikinci açılışta .NET yeniden inmiyor, tarayıcı onu önbellekten okuyor ve açılış yarım saniye dolayına iniyor.

Site bir Blazor uygulamasına da dönüşmedi. Sayfalar hâlâ düz HTML; Blazor yalnız beş küçük bileşeni, sayfanın gösterdiği yere çiziyor:

```js csharp.js (kısaltılmış)
await Blazor.start({ loadBootResource: indir });
await hazir;
await Blazor.rootComponents.add(oge, 'cs-boru', { lang: 'tr' });
```

## Gördüğün kod, çalışan kod

Her deneyin altında bir kod kutusu var. İçini elle doldurmuyorum: derleme sırasında, çalışan dosyanın ilgili bölümünden okunuyor. Kodu değiştirip kutuyu güncellemeyi unutmam mümkün değil.

Deneylerin çekirdeği ekrandan bağımsız düz C# olduğu için tarayıcı olmadan da test edilebiliyor. Her pull request’te 46 kontrol çalışıyor: Transient gerçekten her isteyene yeni mi, `Task.WhenAll` hata olunca öbürlerini bekliyor mu, sızıntı gerçekten oluyor mu.

## Yolda çıkanlar

- **`global.json` çalıştığın klasöre göre aranıyor.** Dosya `csharp/` içindeydi, derleme komutu bir üst klasörden çalışıyordu; GitHub’ın makinesi .NET 10 yerine kurulu en yeni sürümü, .NET 11’i seçti.
- **`Blazor.start()` bitince bileşenler hazır olmuyor.** Döndürdüğü `Promise`, çalışma zamanı açılınca tamamlanıyor; uygulamanın kendisi biraz sonra başlıyor. Doğru işaret, bileşenleri kaydederken verilen başlangıç işlevi.
- **Bir dosya inmezse Blazor sessizce bekliyor.** Bağlantı koparsa ziyaretçi dönüp duran bir çubuk görmesin diye indirmeyi kendim izliyorum; bir dosya düşünce kart hangisinin inmediğini yazıyor ve “Yeniden dene” düğmesi çıkıyor.

## Öğrendiklerim

- **Sıra da koddur.** Dört doğru parça yanlış dizilince yanlış bir program oluyor ve bunu en iyi, ikinci bir kullanıcıyla yapılan test yakalıyor.
- **Tarayıcıdaki .NET’in süresine değil, davranışına bak.** Tarayıcıda kod büyük ölçüde yorumlanıyor; aynı `+=` döngüsü burada milisaniyeler, sunucuda bir milisaniyeden az sürüyor. Ayrılan bellek ve okunan satır ise iki yerde de aynı dersi veriyor.
- **2 MB, isteyene 2 MB olmalı.** Laboratuvarı açmayan ziyaretçi onun bedelini ödemiyor.

Deneylerin anlattığı altı konu [Öğren rotasında](ogren.html#dotnet) yeni bir durak oldu: “Kodun içi: .NET”. Kaynak kod depoda, `csharp/` klasöründe.
