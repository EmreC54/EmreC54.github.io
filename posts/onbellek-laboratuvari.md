---
title: "Önbellek laboratuvarı: tek isteğin gösteremediği dört şey"
date: 2026-12-22
summary: "Şema’nın altına bir önbellek laboratuvarı kurdum: yazma stratejileri, LRU ile LFU, bayat veri ve aynı anda dolan TTL’ler. Tahliyeyi Redis’in yöntemiyle yazdım, sayacını Redis belgeleriyle karşılaştırdım. Ölçünce çıkanlar bazen beklediğimin tersiydi."
tags:
  - redis
  - onbellek
  - simulasyon
  - performans
---

Şema sayfasında tek bir isteğin önbelleğe uğrayıp veritabanına gidişini izleyebiliyordun. Önbelleğin ne işe yaradığını anlatmaya bu yetiyor. Zor soruları ise tek istekte görünmüyor: yazarken kopyayı silmeli mi, güncellemeli mi? Bellek dolunca kim gitmeli? Eski veri nereden geliyor? Binlerce anahtarın süresi aynı anda dolarsa ne olur? Bunların cevabı on binlerce istekte ortaya çıkıyor. O yüzden Şema’nın altına bir **önbellek laboratuvarı** kurdum.

## Redis yok, yöntemi var

Bu sitenin arkasında çalışan bir sunucu yok, dolayısıyla Redis de yok. Deneyler tarayıcıda, ayrı bir iş parçacığında (Web Worker) çalışan simülasyonlar. Böyle bir simülasyon ancak gerçeğe benzediği kadar değerli; bu yüzden bellek dolunca anahtar atma işini (tahliye) Redis’in yaptığı gibi yazdım:

- **LRU** en uzun süredir okunmayan anahtarı atar. Redis bunun için bütün anahtarları sıralamaz: rastgele 5 anahtar örnekler, en iyi adayları küçük bir havuzda biriktirir ve oradan atar.
- **LFU** en seyrek okunanı atar. Her anahtarın 8 bitlik bir sayacı var ve sayaç her okumada artmıyor: büyüdükçe artma olasılığı düşüyor. Böylece en çok 255’e kadar sayabilen bir sayaç, bir milyon okumaya kadar ayrım yapabiliyor.

Sayacımı [Redis belgelerindeki](https://redis.io/docs/latest/develop/reference/eviction/) tabloyla karşılaştırdım:

| Okuma sayısı | Redis belgeleri | Simülasyon (ortalama) |
|---|---|---|
| 100 | 10 | 9,7 |
| 1.000 | 18 | 19,3 |
| 100.000 | 142 | 148,7 |
| 1 milyon | 255 | 255 |

Bir de üst sınıra baktım. Geleceği bilen ideal bir önbellek (Belady’nin algoritması) 100 anahtarlık bellekte, aynı trafikte en çok %75 isabet alabiliyor. Hiçbir politika bunu geçemez; geçseydi simülasyonda bir hata var demekti. Üçü de altında kaldı.

## Yazmak: aynı işi yapmanın üç yolu

12.000 istek, beşte biri yazma:

| | Yazma süresi (p95) | İsabet oranı | Güncellenen satır | Çökmede kayıp |
|---|---|---|---|---|
| cache-aside | 64 ms | %72,9 | 2.417 | 0 |
| write-through | 64 ms | %94,0 | 2.417 | 0 |
| write-behind | 2,1 ms | %94,0 | 1.758 | 51 yazma |

**Cache-aside** veritabanını güncelleyip kopyayı siliyor, bu yüzden her yazmadan sonraki ilk okuma veritabanına gidiyor. **Write-through** kopyayı da güncelliyor ve isabeti koruyor. **Write-behind** yalnız Redis’e yazıp hemen dönüyor, veritabanını arkadan topluca güncelliyor. 30 kat hızlı görünüyor, ama bu hız bedava değil: Redis en kötü anda çökerse kullanıcıya “kaydettim” dediğin 51 yazma yok oluyor.

Süreler temsilî, Şema’daki simülasyonla aynı aralıklardan geliyor. Bakılacak yer mutlak sayılar değil, oranlar. Laboratuvardaki **Şemada izle** düğmesi aynı yazmayı yukarıdaki şemada oynatıyor; write-behind’da cevap hemen dönüyor, veritabanına giden paket sonradan yola çıkıyor.

## Bellek dolunca: LRU mu, LFU mu?

Tek bir cevap yok, trafiğe bağlı. Dört trafik denedim:

- **Popüler anahtarlar** (belleğe 100 anahtar sığarken): LFU %61,7, LRU %56,9, rastgele %51,8.
- **Toplu iş:** arada bir rapor 3.000 soğuk kaydı birer kez okuyor. Rapor sürerken LRU’nun isabeti %39’a kadar iniyor, LFU’nunki %52’ye. Bir kez okunan kayıt LRU için “en son okunan” demek; sıcak anahtarları yerinden ediyor.
- **Kayan ilgi:** 10. dakikada popüler anahtarlar değişiyor. Bu kez zorlanan LFU: %62’den %49’a düşüyor, LRU %56’dan %53’e. Eski gözdelerin sayacı yüksek ve yavaş sönüyor.
- **Döngü:** bir iş 250 kaydı baştan sona, tekrar tekrar okuyor; bellek 200 kayıtlık. LFU %64, rastgele %62, LRU %18.

Döngü en şaşırtıcısıydı. LRU burada birazdan gerekecek kaydı atıyor, çünkü en uzun süredir okunmayan hep o. Üstelik %18’i de kusuruna borçlu: Redis’in LRU’su yaklaşık olduğu için bazen “yanlış” anahtarı atıyor. Hatasız bir LRU aynı döngüde sıfır alıyor.

Bir şey daha: popüler trafikte belleği 100 anahtardan 200’e çıkarmak LRU’yu %57’den %69’a taşıyor. LFU’ya geçmek ise %62’ye. Politikayı değiştirmeden önce belleğe bakmak gerekiyor.

## Eski veri: sıra önemli

Veritabanı değişti, önbellekteki kopya eski kaldı. Tek bir sıcak anahtara 1.000 yazma ve saniyede 20 okuma gönderdim:

- **Önce sil, sonra güncelle:** okumaların %32’si eski veri döndürdü. İkisinin arasında gelen bir okuma, eski değeri önbelleğe geri koyuyor ve kopya TTL bitene kadar orada kalıyor.
- **Önce güncelle, sonra sil:** %0,2. Yarış hâlâ mümkün ama nadir: 1.000 yazmanın 2’sinde oldu.
- **Kiralama (lease):** sıfır. Iska alan istek anahtara bir belirteç bırakıyor ve değeri yalnız belirteç hâlâ yerindeyse yazıyor. Araya bir silme girdiyse yazma boşa düşüyor.
- **Yalnız TTL:** %82. Hiç silmeyince her yazmanın ardından kopya, süresi dolana kadar eski kalıyor.

Kiralama fikri Facebook’un [Scaling Memcache](https://www.usenix.org/conference/nsdi13/technical-sessions/presentation/nishtala) makalesinden. Redis’te bunun için genelde küçük bir Lua betiği yazılıyordu; Redis 8.4’ten beri `SET` komutunun [`IFEQ`](https://redis.io/docs/latest/commands/set/) seçeneği yetiyor:

```csharp
var token = "kira:" + Guid.NewGuid().ToString("N");
if (await redis.StringSetAsync(key, token, TimeSpan.FromSeconds(5), When.NotExists))
{
    var user = await LoadUserAsync(id);                       // veritabanı
    await redis.StringSetAsync(key, JsonSerializer.Serialize(user),
        expiry: TimeSpan.FromSeconds(30), when: ValueCondition.Equal(token));
}
```

## Aynı anda dolan TTL’ler

Yayından sonra önbelleği tek seferde ısıtmak iyi bir fikir gibi görünüyor: 1.000 anahtar, hepsi 60 saniyelik TTL ile. Bir dakika sonra hepsi birlikte siliniyor ve veritabanına saniyede 277 sorgu biniyor. Her anahtarın süresine ±%20 rastgelelik (**jitter**) ekleyince tepe 47’ye iniyor. Toplam sorgu neredeyse aynı kalıyor (4.000 ve 4.210): jitter işi azaltmıyor, zamana yayıyor.

## Sonuç tesadüf mü?

Simülasyonda rastgelelik var, ama tohumlu: aynı ayar herkeste aynı sonucu veriyor. **Başka dizi** düğmesi tohumu değiştiriyor ki bir sonucun şans olup olmadığına kendin bakabilesin.

Panelin altındaki yorumları da bir betikle sınadım: her ayarda ve sekiz farklı tohumda hâlâ doğrular mı? İki cümlem tutmadı. Döngü deneyinde bellek çok küçükken politikaların farkı kalmıyor; ilgi kayınca da LFU her bellek boyunda LRU’nun altına inmiyor, yalnız daha çok düşüyor. İkisini de yeniden yazdım. Ölçüm yapan bir sayfada en tehlikeli şey, sayılar değişirken yerinde duran bir cümle.

## Öğrendiklerim

- **Önbellekte zor olan okumak değil, yazmak.** Üç stratejide de okuma aynı yoldan geçiyor; fark yazarken, sırada ve çökmede çıkıyor.
- **“LFU daha iyi” diye bir cümle yok.** Hangi trafikte daha iyi olduğu var. Kendi trafiğini `INFO stats` ile ölç: `keyspace_hits` ve `keyspace_misses`.
- **Önce veritabanını güncelle, sonra kopyayı sil ve yine de bir TTL koy.** Nadir yarışın zararını TTL sınırlıyor.
- **Simülasyonu da sınamak gerekiyor.** Bilinen bir tabloyla ve aşılamaz bir üst sınırla karşılaştırmak, sonuçlara güvenmemi sağladı.

Laboratuvarın betikleri sayfa açılırken inmiyor; bölüme yaklaşınca yükleniyor ve deneyler işçide çalıştığı için sayfa akıcı kalıyor. Altında dört yeni ders var: önbellek desenleri, tahliye, geçersiz kılma ve izdiham. Kodu merak edersen `assets/js/onbellek-motor.js` (simülasyon) ve `assets/js/onbellek.js` (arayüz) dosyalarına GitHub’dan bakabilirsin.
