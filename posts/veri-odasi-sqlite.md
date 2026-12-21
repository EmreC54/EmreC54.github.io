---
title: "Veri Odası: tarayıcıda gerçek bir SQLite"
date: 2026-12-21
summary: "Veri Odası’nın SQL konsolunu, elle yazdığım salt okunur bir alt kümeden gerçek SQLite’a taşıdım: WebAssembly ile tarayıcıda, sayfayı dondurmadan. Sorgu planını açıklayan bir sekme, dizinleri ölçen bir laboratuvar ve ölçünce ortaya çıkanlar."
tags:
  - veritabani
  - sqlite
  - webassembly
  - performans
---

Veri Odası’nda siteyi SQL ile sorgulayabiliyordun, ama arkadaki motor benim yazdığım küçük bir T-SQL alt kümesiydi. `SELECT`, `JOIN`, `GROUP BY` biliyordu; pencere fonksiyonları, alt sorgular, dizinler, işlemler ve sorgu planı yoktu. Bir veritabanı odasında en öğretici konular, yani bir dizinin neden hızlandırdığı ve bir planın nasıl okunduğu, tam da eksik olanlardı. Kendi motorumu büyütmek yerine gerçeğini getirdim: **SQLite**.

## Tarayıcıda SQLite

SQLite C ile yazılmış bir veritabanı. [sql.js](https://github.com/sql-js/sql.js) onu WebAssembly’ye derliyor; sonuç iki dosya: 64 KB’lık bir JavaScript yapıştırıcısı ve 690 KB’lık bir `.wasm`. İkisi sıkıştırılınca yaklaşık 360 KB tutuyor. Konsoldaki her şey gerçek SQLite 3.54: pencere fonksiyonları, `WITH RECURSIVE`, JSON fonksiyonları, `CREATE INDEX`, `BEGIN … ROLLBACK`.

Dosyaları bir CDN’den değil, sitenin kendisinden sunuyorum. Sürüm sabit, parmak izleri (SHA-256) depoda yazılı ve sitenin güvenlik politikası zaten dışarıdan betik yüklemeye izin vermiyor. Tek bir izin eklemem gerekti: WebAssembly’yi derlemek için `'wasm-unsafe-eval'`. Bu izin yalnız Veri Odası’nda var ve JavaScript’in `eval`’ine değil, yalnız WebAssembly derlemesine izin veriyor.

## Sayfa donmasın: Web Worker

SQLite sayfanın kendisinde değil, ayrı bir iş parçacığında (Web Worker) çalışıyor. Sayfa yalnız sorguyu gönderiyor ve gelen sonucu çiziyor.

Bunun nedeni basit: bir ziyaretçi bitmeyen bir sorgu yazabilir. `WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c)` sonsuza kadar satır üretir. SQLite sayfanın içinde çalışsaydı sekme donardı. İşçide çalıştığı için sayfa akmaya devam ediyor; 10 saniye dolunca da işçiyi durdurup yenisini açıyorum. Bu, veritabanlarındaki sorgu zaman aşımının (statement timeout) tarayıcıdaki karşılığı:

```js veri-sqlite.js
// Her istek bir zaman aşımıyla gider; süre dolarsa işçi durdurulur
const t = setTimeout(() => {
  bekleyen.delete(id);
  const err = hata('timeout', { zaman: true });
  kapat(err);   // isci.terminate(): bitmeyen sorgu da onunla gider
  no(err);
}, sure || ZAMAN);
```

Bedeli de var: veritabanı işçinin belleğinde durduğu için onunla birlikte gidiyor. Bir sonraki çalıştırmada temiz bir veritabanı açılıyor ve mesajlarda yapılan değişikliklerin sıfırlandığı yazıyor.

## Sayfayla birlikte inmiyor

360 KB’lık motor sayfa açılırken indirilmiyor. Fare konsolun ya da laboratuvarın üstüne gelince ya da klavyeyle oraya geçince arkada yüklenmeye başlıyor; çoğu zaman Çalıştır’a basıldığında hazır oluyor. Bilgisayarımda ilk açılış, indirme ve veritabanının kurulması dahil, bir saniye kadar sürüyor. Durum çubuğu bu sırada ne yaptığını yazıyor: indiriliyor, tablolar yükleniyor, erişim kaydı üretiliyor.

Bekçi de bunu doğruladı: sayfa açılışında SQLite için tek bir istek yok. Açılışta inen JavaScript yine de 11 KB büyüdü (dersler, Plan sekmesi ve laboratuvarın arayüzü). Bütçeyi aynı PR’da bilerek yükselttim.

## 100.000 satırlık sahte bir kayıt

Bir dizinin farkını görmek için büyük bir tablo gerekiyor. Sitenin içeriği küçük; en büyük tablo birkaç düzine satır. Bu yüzden bir erişim kaydı ürettim: `access_log`, sitenin API’sine 13 haftada gelmiş gibi 100.000 istek.

Bu kayıt rastgele değil: her satır kendi numarasından hesaplanıyor, bu yüzden her açılışta aynı veri çıkıyor ve derslerdeki sayılar herkeste tutuyor. Gerçekçi olsun diye her saate düşen istek sayısı bir ağırlıkla orantılı: gece az, akşam çok, hafta sonu daha az. İçine bir de olay sakladım: 18 Kasım akşamı trafik dört katına çıkıyor, cevaplar yavaşlıyor ve 500’ler çoğalıyor. Örneklerdeki “Olay incelemesi” sorgusu onu buluyor.

Üretim tek bir `INSERT … SELECT`. İlk denemem 14 ila 23 saniye sürdü. Her satırın hangi saate düştüğünü `BETWEEN` ile buluyordum. SQLite da her satır için 2.184 saatlik tabloyu baştan sona okudu: 100.000 × 2.184 karşılaştırma. Dizin laboratuvarı hazırlarken kendim bir tam taramaya yakalandım. Çözüm işi tersine çevirmekti: satıra saat aramak yerine her saat için o saatin satırlarını üretmek. Süre yarım saniyeye indi.

## Plan sekmesi

Her sorgudan önce `EXPLAIN QUERY PLAN` çalışıyor ve plan, Plan sekmesinde ağaç olarak görünüyor. Her adımın yanında ne anlama geldiği Türkçe yazıyor: `SCAN` tablonun baştan sona okunması, `SEARCH … USING INDEX` dizinle arama, `USING COVERING INDEX` cevabın dizinden okunup tabloya hiç gidilmemesi, `USE TEMP B-TREE` sonuçların ayrıca sıralanması. Uygun dizin yoksa SQLite her çalıştırmada geçici bir dizin kuruyor (`AUTOMATIC COVERING INDEX`); plan bunu da söylüyor. Büyük bir tablo taranıyorsa en üstte bir uyarı çıkıyor. Adımlar yazıyla etiketli (TAM TARAMA, DİZİN ARAMASI…); renk yalnız destekliyor.

## Dizin laboratuvarı: ölçünce ortaya çıkanlar

Laboratuvar aynı sorguyu dizinsiz ve dizinli çalıştırıp planı ve süreyi yan yana koyuyor. Ölçmek sandığımdan zor çıktı. Tarayıcının zamanlayıcısı kaba: bu sitede yaklaşık 0,1 ms. Bu yüzden 0,02 ms süren bir sorgu tek başına ölçülemiyor. Sorguyu en az 30 ms dolana kadar art arda çalıştırıp toplam süreyi sayıya bölüyorum. Bunu beş kez yapıp ortancayı alıyorum.

Benim bilgisayarımda çıkanlar:

- **Az satır seçen bir koşul** (`status = 500`, satırların %0,5’i): tam tarama 6 ms civarında. `status` dizini 15–20 kat, `(status, ms)` kapsayan dizini 40–50 kat hızlı.
- **İki eşitlik ve bir sıralama** (`route`, `status`, `ORDER BY ts`): yalnız `route` dizini sonucu yine sıralamak zorunda kalıyor ve tam taramadan bile yavaş. `(route, status, ts)` bileşik dizini doğru 20 satıra iniyor ve 50 kattan fazla hızlı.
- **Çok satır seçen bir koşul** (`country = 'TR'`, satırların %58’i): dizin 1,5 kat **yavaşlatıyor**. Her eşleşme için tabloya ayrı bir atlama yapmak, tabloyu sırayla okumaktan pahalı.
- **Yazmanın bedeli:** 2.000 satırlık bir ekleme dizinsiz 1,8 ms, altı dizinle 33 ms sürüyor.

Bir de beklemediğim bir şey öğrendim: dizinler birbirini etkiliyor. İlk taslakta “yavaş istekler” senaryosu, başka bir senaryodan kalan dizini seçip 0,2 ms yerine 30 ms sürdü. Planlayıcı, sıralamayı hazır vereceğini düşündüğü yanlış dizine gitmişti. Bu yüzden laboratuvar artık senaryonun adayı olmayan dizinleri listeliyor ve temiz bir karşılaştırma için hepsini kaldırmayı öneriyor.

## SQL Server alışkanlıkları

Ben SQL Server’dan geliyorum ve parmaklarım `SELECT TOP 5` yazıyor. SQLite’ta `TOP`, `ISNULL`, `GETDATE` yok. Hata mesajlarının altına bir ipucu satırı ekledim: “SQLite’ta TOP yok; satır sınırı sorgunun sonuna yazılır: … LIMIT 5”. Burada küçük bir tuzak çıktı: `ISNULL` SQLite’ta bir anahtar kelime (`x ISNULL` geçerli bir ifade). Bu yüzden hata “böyle bir fonksiyon yok” değil, “sözdizimi hatası” olarak geliyor; ipucu ikisini de tanıyor.

## Öğrendiklerim

- **Gerçeğini getirmek, taklidini büyütmekten kolay olabilir.** Elle yazdığım motora pencere fonksiyonları eklemek haftalar sürerdi; SQLite hepsiyle birlikte geldi.
- **Ağır işi sayfanın iş parçacığından çıkar.** İşçide çalışan bir veritabanında zaman aşımı tek satır: işçiyi durdurmak.
- **Ölçmeden “dizin ekle” deme.** Aynı dizin bir sorguyu 50 kat hızlandırırken öbürünü yavaşlatabilir; yazmanın da bir bedeli var.
- **Plan önce gelir.** Kendi üretim sorgum 20 saniye sürünce planına bakmak yetti: yine tam tarama.

Veri Odası’nda dört yeni ders de var: dizin, sorgu planı, JOIN ve işlem. Her birinin “Burada dene” düğmesi sorguyu konsola koyuyor ya da laboratuvarı açıyor. Kodu merak edersen `assets/js/veri-isci.js` (işçi) ve `assets/js/veri-sqlite.js` (plan ve laboratuvar) dosyalarına GitHub’dan bakabilirsin.
