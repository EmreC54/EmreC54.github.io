---
title: "Bekçi: her pull request'te siteye benim yerime bakan robot"
date: 2026-12-16
summary: "Görsel fark, boyut bütçesi ve erişilebilirlik: siteyi her değişiklikte ana dalla karşılaştıran bekçiyi nasıl kurdum, aynı sayfanın iki çekimini nasıl birebir aynı yaptım ve bekçi ilk gününde hangi iki hatayı yakaladı."
tags:
  - test
  - ci-cd
  - erisilebilirlik
  - performans
---

Bu site büyüdükçe bir şey fark ettim: her değişiklikten sonra sayfaları tek tek açıp “bir yer kaydı mı, bir şey büyüdü mü?” diye bakıyordum. Bu hem yorucu hem de güvenilmez bir yöntem; insan gözü 17 sayfada küçük bir kaymayı kaçırır. O yüzden bu işi bir robota verdim. Adı **bekçi**: her pull request’te çalışıyor, değişikliği ana dalla karşılaştırıyor ve gördüklerini PR’a tek bir yorum olarak yazıyor.

## Ne yapıyor?

Bekçi GitHub Actions’ta, PR’ı kontrol eden iş akışının içinde çalışıyor. Önce iki derleme hazırlıyor: ana dal ve PR. Sonra her sayfayı Chrome’da açıp üç şeye bakıyor:

- **Görünüm:** sayfanın tam boy ekran görüntüsünü alıp ana dalınkiyle karşılaştırıyor. Değişen bölge önce/sonra olarak yan yana, değişen pikseller kırmızıyla işaretli.
- **Bütçe:** sayfa başına sıkıştırılmış boyut (toplam, JavaScript, CSS) ve istek sayısı. Sınırlar `scripts/butce.json` dosyasında; aşılırsa PR kırmızı olur.
- **Erişilebilirlik:** axe-core ile WCAG 2.1 A/AA taraması. Ana dalda olmayan ciddi bir sorun PR’ı kırmızı yapar.

Görsel fark tek başına PR’ı kırmızı yapmıyor. Değişikliklerin çoğu bilerek yapılır; amaç engellemek değil, birleştirmeden önce **görmek**. Resimler depoda ayrı bir dalda (`gorsel-fark`) duruyor, yorum her push’ta aynı yerde güncelleniyor.

Bağımlılık da yok: Chrome’u DevTools protokolüyle doğrudan yönetiyor, PNG’yi kendisi çözüp yazıyor. Kurulacak tek paket, CI’da indirilen axe-core.

## En zor kısım: aynı sayfayı iki kez aynı çekmek

Görsel karşılaştırmanın bir şartı var: aynı derlemeyi kendisiyle karşılaştırınca fark **sıfır** çıkmalı. Yoksa her raporda sahte farklar olur ve kısa sürede kimse rapora bakmaz. Bu sitede bunu sağlamak, bekçiyi yazmaktan daha uzun sürdü; çünkü site bilerek canlı: saate göre değişen bir garaj, ölçülen süreler, sayaçlar, hava durumu.

Önce kontrol edebildiğim her şeyi sabitledim. Her sayfa temiz bir tarayıcı profilinde, 1440×900’de ve hareket azaltılmış modda açılıyor. Sayfanın kendi betiklerinden önce çalışan küçük bir betik saati ve rastgele sayıları sabitliyor:

```js bekci.mjs
// Saat hep 15 Haziran 12:00 (İstanbul); sayfa yine de ilerleyen bir saat görür
const T = Date.UTC(2026, 5, 15, 9, 0, 0), R = Date, off = T - R.now();
class D extends R {
  constructor(...a) { if (a.length) super(...a); else super(R.now() + off); }
  static now() { return R.now() + off; }
}
window.Date = D;
// Math.random sabit tohumla: her çalıştırmada aynı “rastgele” sayılar
```

Dış ağı tamamen kapattım: Chrome bütün adları “bulunamadı”ya çeviriyor ve isteklerini var olmayan bir vekil sunucuya gönderiyor. Sayaç, hava durumu ve yorum kutusu gibi dış hizmetlere hiç istek gitmiyor; sayfalar da her seferinde aynı “veri yok” durumunu çiziyor.

Sonra bitmeyen işler geldi. Şema sayfasında her birkaç saniyede bir yanıp sönen bir düğüm var; çekim tam o ana denk gelirse resim farklı çıkıyordu. Çözüm: sayfanın zamanlayıcılarını sarmalayıp çekimden hemen önce durdurmak, süren animasyonları bitirmek ve kısa süreli durum sınıflarını kaldırmak. Ölçülen süreler gibi canlı değerler de çekimde gizleniyor; yerleri korunuyor ki sayfanın düzeni aynı kalsın.

En sinsi fark bir örnek komuttaydı: API sayfasındaki `curl` örneği adresi sayfanın kendisinden alıyordu. İki derlemeyi iki ayrı portta sunduğum için adres her çekimde farklıydı. Artık tek bir sunucu var, iki derleme arasında yalnızca kök klasör değişiyor.

Karşılaştırmanın kendisi de iki şeyi tolere etmeli. Bir bölüm yükselip alçalınca altındaki her şey kayar; bekçi yukarıdan ve aşağıdan eşleşen satırları ayıklayıp yalnızca gerçekten değişen bölgeyi gösteriyor. Yazı kenarlarındaki yumuşatma da piksel piksel aynı olmayabiliyor; birkaç düzeylik renk farkı ve 30’dan az değişen piksel gürültü sayılıyor. Sonunda aynı derlemeyi kendisiyle karşılaştırınca 17 sayfanın hepsinde fark sıfır çıktı.

## Bütçe: büyüme kaza değil karar olsun

Performans bütçesi basit bir fikir: her sayfa için bir üst sınır koyuyorsun. Sınır bir sayfanın büyümesini yasaklamıyor; büyümeyi görünür kılıyor. Bir sayfa bilerek büyüyorsa sınırını aynı PR’da yükseltiyorum. Böylece büyüme bir karar oluyor, kaza değil.

```json butce.json
"varsayilan": { "toplam_kb": 320, "js_kb": 60, "css_kb": 40, "istek": 26,
                "lcp_ms": 2500, "cls": 0.1, "uzun_gorev_ms": 400 }
```

Boyutlar ve istek sayısı kesin sınır; açılış süresi (LCP), kayma (CLS) ve uzun görevler yalnızca uyarı. Sebebi ölçüm makinesi: GitHub’ın sunucularında ekran kartı yok. Giriş odasının 3B sahnesi orada işlemcide çiziliyor ve LCP’si iki çalıştırma arasında 148 ms ile 9,8 saniye arasında oynadı. Gerçeği yansıtmayan bir sayıyla uyarı vermek, uyarıları değersizleştirir; giriş odasında bu ikisini ölçmeyi bıraktım. Gerçek ziyaretçilerin değerleri zaten Kontrol Odası’nda.

## Erişilebilirlik: görünen yazı, erişilebilir adın içinde

İlk taramada 17 ciddi bulgu çıktı ve neredeyse hepsi aynı kuraldı: **görünen yazı, düğmenin erişilebilir adının içinde değildi**. Örneğin üst bardaki düğmede “Plan” yazıyor, ama ekran okuyucuya “Garaj planı: neredesin, nereye gidebilirsin” deniyordu. Sesle bilgisayar kullanan biri gördüğü kelimeyi, “Plan”ı söylediğinde düğme bulunamıyordu; çünkü “planı” başka bir kelime.

Düzeltirken axe’ın bu kuralı nasıl uyguladığını da öğrendim. Parantez içindeki kısımları yok sayıyor: “Ara (Ctrl K)” işe yaramadı, “Ara, Ctrl K” yaradı. Aralarında boşluk olmayan iki satır içi öğenin yazısını tek kelime gibi okuyor: “Ara” ve “Ctrl K” bitişik yazılınca “AraCtrl” oluyordu. Bu boşluk gerçekten önemli: bitişik yazılan iki satır içi öğenin metni, erişilebilir ad hesaplanırken de tek kelime gibi birleşir. Görünüm hiç değişmeden bulgu sayısı 17’den 0’a indi.

## İlk gün yakaladıkları

Bekçinin işe yarayıp yaramadığını ilk PR’ında gördüm. GitHub’daki ilk çalışmasında iki gerçek hata buldu; ikisini de benim bilgisayarımdaki denemeler göstermemişti.

**Altbilgi alt satıra kayıyordu.** Altbilgide yayının numarasını ve ne kadar önce yayınlandığını gösteren küçük bir yazı var. Bu yazı yalnızca GitHub’daki derlemede doluyor; benim bilgisayarımda boştu, o yüzden fark etmemiştim. “25 gün önce” kısa, “13 dakika önce” uzun: yazı uzayınca sağdaki bağlantılar satıra sığmayıp alt satıra düşüyordu. Yani canlı sitede, her yayından sonraki ilk saatlerde altbilgi bozuk görünüyordu. Benim eklediğim “Durum” bağlantısıyla her zaman bozuk görünecekti. Telif yazısını üste, sürüm bilgisini altına aldım; bağlantılar artık her genişlikte tek satırda.

**Giriş sahnesi loş kalabiliyordu.** İlk çalışmada giriş sayfasının piksellerinin %71’i “değişmiş” görünüyordu, oysa o sayfaya dokunmamıştım. Sebebi sahnenin çizim mantığıydı: sahne yalnızca bir şey değişince çiziliyor ve açılışta ışık 1,1 saniyede yanıyor. Ekran kartı yavaşsa kareler seyrek geliyor ve son kare ışık rampasının ortasına denk gelebiliyor; sonra çizilecek bir şey olmadığı için sahne öyle, biraz loş kalıyordu. CI’daki ekran kartsız makine bunu her seferinde farklı bir noktada yakaladı. Zayıf ekran kartlı gerçek bir bilgisayarda da aynısı olurdu. Artık ışık rampası bitince sahne bir kez daha, tam ışıkla çiziliyor.

## Öğrendiklerim

- **Ölçüm güvenilir değilse rapor okunmaz.** Bekçinin asıl işi karşılaştırmak değil, karşılaştırmayı tekrarlanabilir kılmaktı.
- **Her şeyi kırmızı yapma.** Yalnızca kesin olanlar (boyut, istek, yeni ciddi erişilebilirlik sorunu) PR’ı durduruyor; gerisi görmek için.
- **CI ortamı bilgisayarındaki gibi değildir.** İki hatanın ikisi de yalnızca orada görünüyordu: biri yayın bilgisi yüzünden, öteki ekran kartı olmadığı için. Bu bir kusur değil, bekçinin en değerli yanıydı.

Bekçi artık her PR’da çalışıyor; bu yazının kendisi de ondan geçti. Kodu merak edersen `scripts/bekci.mjs` dosyasına GitHub’dan bakabilirsin.
