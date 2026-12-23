---
title: "24 kontrolün 24’ü geçti. Bu ne kadar iyi haber?"
date: 2026-12-23
saat: "11:00"
summary: "Siteye haftalık rapor, sırayla okunan bir Öğren rotası, derslerden üretilen sunumlar ve yüksek kontrast görünümü ekledim. Rapordaki sayılar az olunca ortalama yanıltıyor, “hepsi geçti” sanıldığı kadar şey söylemiyor, beş ölçümle hız konuşulmuyor."
tags:
  - ci-cd
  - performans
  - erisilebilirlik
---

Siteye bu kez dört şey ekledim: haftalık rapor, dersleri sıraya dizen Öğren rotası, derslerden üretilen sunumlar ve yüksek kontrast görünümü. En çok rapordan söz edeceğim, çünkü elimdeki veri az ve az veri insanı kolayca yanıltıyor.

## Bir haftada ne oldu?

[Haftalık rapor](rapor.html) tek soruya cevap veriyor: bu hafta sitede ne değişti, değişirken bir şey bozuldu mu? Sayılar GitHub’ın ve ziyaret sayacının kayıtlarından çıkıyor, elle yazılan bir satır yok. Son dört biten hafta:

| Hafta | Yayına çıkan değişiklik | İlk commit’ten canlıya (ortanca) | Hatalı değişiklik | Duman testi |
|---|---|---|---|---|
| 23–29 Kasım | 6 | 2 dk | 1 | 4/4 |
| 30 Kasım – 6 Aralık | 0 | — | — | 1/1 |
| 7–13 Aralık | 16 | 15 dk | 0 | 18/18 |
| 14–20 Aralık | 2 | 25 dk | 0 | 24/24 |

Ölçütler [DORA](https://dora.dev/guides/dora-metrics/)’nın, yani yazılım ekiplerinin teslim performansını yıllardır inceleyen araştırmanın tanımladıkları: ne sıklıkla yayın yapıyorsun, bir değişiklik ne kadar sürede canlıya çıkıyor, kaçı bir şey bozuyor, bozulunca ne kadar sürede düzeliyor. Kasım’daki tek hata takılan bir yayındı ve yaklaşık 6 dakikada düzeldi.

## Ortalama 44 saat, ortanca 15 dakika

7–13 Aralık haftasındaki 16 değişikliğin ikisi Kasım’da yazılmış, neredeyse 13 gün sonra yayına çıkmış. O haftanın süresini ortalamayla hesaplasam **44 saat** çıkacaktı; ortancası **15 dakika**.

İkisi de doğru hesap, ama ortalama o hafta yaşanan hiçbir şeye benzemiyor: değişikliklerin yarısı 11 dakika içinde canlıydı, ikisi 13 güne yakın bekledi. Bu yüzden raporda ortanca var, uzun bekleyenler de listede kendi süreleriyle duruyor.

## 24/24 aslında ne söylüyor?

Duman testi canlı siteyi günde dört kez ve her yayından sonra dolaşıyor. Geçen hafta 24 kez dolaştı, 24’ünde de sorun bulmadı. Buradan “site hiç bozulmuyor” sonucu çıkmıyor.

İstatistikte bunun kolay bir hesabı var, adı [üç kuralı](https://en.wikipedia.org/wiki/Rule_of_three_%28statistics%29): n denemede hiç hata görmediysen, gerçek hata oranı %95 güvenle en fazla **3/n**. 24 kontrol için bu %12,5 demek. “Hata oranı %1’in altında” diyebilmek için hiç takılmamış 300 kontrol gerekiyor; haftada 28 kontrolle neredeyse 11 hafta.

## Beş ölçümle hız konuşulmaz

Rapor açılış hızını da gösteriyor: ziyaretlerin dörtte üçünün altında kaldığı süre (p75). Raporun altına bunun için bir deney koydum. Hiç değişmeyen bir sayfa düşün, gerçek p75’i hep 899 ms. Her hafta belli sayıda ziyareti ölçüp p75’i yeniden hesaplayınca haftaların %95’i şu aralıkta kalıyor:

| Haftada ölçüm | Görülen p75 |
|---|---|
| 5 | 429–1.584 ms |
| 20 | 627–1.249 ms |
| 200 | 803–1.010 ms |
| 1.000 | 852–945 ms |

Beş ölçümle bir hafta “site iki kat hızlandı”, öbür hafta “yavaşladı” yazabilirdim, oysa sayfa aynı sayfa. Onun için raporda 20 ölçümün altında hız sayısı yok; yerinde “az veri” yazıyor.

## Dersler sıraya girdi, slayt oldu

Sitede artık 32 kısa ders var, ama altı ayrı sayfaya dağılmış hâldeler. [Öğren](ogren.html) sayfası onları bir isteğin yolunu izleyen sekiz durağa diziyor: HTTP’nin kuralları, veritabanı, önbellek, dayanıklılık, kuyruk, ölçmek, sayfa hızı, yayında tutmak. Okudum dediğin dersler yalnız senin tarayıcında duruyor; üyelik yok, sayfa yine de kaldığın yeri biliyor.

Her ders ve her durak aynı zamanda bir **sunum**. Konuşmacı notları, ikinci ekran için ayrı bir pencere ve PDF çıktısı var. “Canlı dene” slayttan laboratuvara götürüyor, köşede kalan düğme aynı slayda geri getiriyor. Yazı taşmasın diye bütün sunumları iki dilde ve üç ekran boyutunda bir betiğe baştan sona gezdirdim: 2.050 kare, taşan yok.

## Yüksek kontrast, renkleri değiştirmekten fazlası

Yeni görünümde zemin siyah, yazı beyaz ve her yazının karşıtlığı en az 7:1 (WCAG’nin AAA düzeyi). Işık, toz, yansıma gibi süsler kalkıyor. Ama her desen süs değil: rapordaki taralı çubuk “hafta sürüyor” demek, o yüzden kalıyor.

İki şey öğretti. Birincisi, Windows’un karşıtlık temaları sayfadaki renk geçişlerini siliyor. Garaj kapılarının rengi bir geçişti; silinince kapılar saydamlaştı ve arkalarındaki yazılar üstlerine bindi. Düz bir zemin rengi eklemek yetti.

İkincisi, gözle bakmak yetmiyor. [Bekçi](yazi/bekci.html) artık her pull request’te bütün sayfaları, laboratuvarların her sekmesiyle birlikte bu görünümde de tarıyor. İlk denemelerde gözümden kaçan üç yer buldu: giriş odasında karşıtlığı 1,12:1’e düşen bir düğme (yazısı hiç okunmuyordu), bir laboratuvar notu (6,68:1) ve önbellek çubuklarının üstündeki sayılar (6,09:1).

## Öğrendiklerim

- **Sayının yanına kaç ölçümden çıktığını yaz.** Okuyan, ona ne kadar güveneceğini ancak böyle bilir.
- **Sıfır hatanın da bir üst sınırı var: 3/n.** “Hiç görmedik” ile “olmuyor” aynı şey değil.
- **Ortalama ile ortanca birbirinden uzaksa nedenine bak.** Çoğu zaman arada birkaç uç değer var ve asıl hikâye onlarda.
- **Ölçütü hedef yapma.** DORA da bu konuda uyarıyor: hedefe dönüşen ölçütü iyileştirmenin en kısa yolu, işi değil sayıyı değiştirmek.
- **Taranmayan yer temiz sayılmaz.** Kapalı sekmeler, açılır pencereler, slaytlar; kontrole hepsini kat.

Yüksek kontrastı denemek için klavyede `?` tuşuna bas, alttaki **Görünüm** bölümünden aç. Kodu merak edersen: raporun verisini `scripts/canli.mjs` topluyor, sayfası `assets/js/rapor.js`, sunumlar `assets/js/sunum.js`, yeni görünüm `assets/css/kontrast.css`.
