# sql.js 1.17.0 (SQLite 3.54.1, WebAssembly)

Veri Odası'ndaki SQL konsolu bu iki dosyayla çalışır. Elle değiştirilmez; yükseltirken ikisi birlikte değiştirilir
ve aşağıdaki parmak izleri güncellenir.

| Dosya | Boyut | SHA-256 |
|---|---|---|
| `sql-wasm.js` | 63.692 bayt | `d6a9cc234ef1104c49d5c3756bc5c85e312213e9d072fdcdb4523089a51d0fcd` |
| `sql-wasm.wasm` | 688.280 bayt | `6918fd54c1192011b85af0365a819411285bb5579b9ae6a7308778a1750a2765` |

- **Kaynak:** [sql-js/sql.js](https://github.com/sql-js/sql.js), `gh-pages` dalının `dist/` klasörü,
  commit `3067bdf1a0e292d5ad2bf2835358a5379fe878b4` (sql.js@848ebd0a derlemesi, 19 Kasım 2026).
- **Lisans:** sql.js MIT (`LICENSE.txt`, siteyle birlikte yayınlanır). SQLite'ın kendisi kamu malıdır (public domain).
- **Nasıl yüklenir:** yalnız `veri-odasi.html` kullanır ve sayfa açılırken indirilmez. Ziyaretçi konsolla ya da Dizin
  laboratuvarıyla ilk kez etkileşince `assets/js/veri-isci.js` (Web Worker) bu dosyaları yükler; SQLite sayfanın
  ana iş parçacığında değil, işçide çalışır. Service worker dosyaları sürüm önbelleğinde tutar (`sw.js`, `STATIC`).

Doğrulamak için:

```sh
sha256sum assets/vendor/sqljs/sql-wasm.js assets/vendor/sqljs/sql-wasm.wasm
```
