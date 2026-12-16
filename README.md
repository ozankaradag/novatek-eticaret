# NOVATEK — Teknoloji E-Ticaret Platformu

Modern teknoloji ürünleri için **Flask + SQLite** arka ucu ve **GitHub Pages Hibrit Modu** (statik modda `localStorage` tabanlı tam simülasyon motoru) ile geliştirilmiş, **6 kategoride 24 ürün (kategori başına 4 ürün)** sunan tam kapsamlı e-ticaret platformu.

## Canlı Demo (GitHub Pages)

- **Canlı Adres:** https://ozankaradag.github.io/novatek-eticaret/
- GitHub Pages üzerinde `static/js/local-store.js` üzerinden çalışan hibrit mod ile ürün filtreleme, sepet, kupon doğrulama (`NOVATEK10`, `HOSGELDIN500`), simüle ödeme, yorum ekleme ve yönetici paneli eksiksiz çalışır.

## Yerel Kurulum ve Çalıştırma (Flask + SQLite)

1. Bağımlılıkları yükleyin:
   ```bash
   pip install -r requirements.txt
   ```
2. Uygulamayı başlatın (`baslat.bat` dosyasına çift tıklayarak veya terminalden):
   ```bash
   python app.py
   ```
3. Tarayıcıda `http://127.0.0.1:5000` adresini açın. İlk açılışta `eticaret.db` otomatik olarak oluşturulur ve örnek verilerle doldurulur.

## Demo Hesaplar

| Rol | E-posta | Şifre |
| --- | --- | --- |
| **Müşteri** | `musteri@novatek.com` | `Musteri123!` |
| **Yönetici (Admin)** | `admin@novatek.com` | `Admin123!` |

## Veritabanı Mimarisi (6 Normalleştirilmiş SQLite Tablosu)

`PRAGMA foreign_keys = ON` ile ilişkisel bütünlüğü korunan tablolar (`db.py`):

1. `users` — Müşteri ve yönetici hesapları (`werkzeug.security` parola özetleri)
2. `categories` — 6 teknoloji ürün kategorisi (kategori başına 4 ürün)
3. `products` — 24 teknoloji ürünü, teknik özellikler (`specs_json`), stok, indirim ve ortalama puan
4. `orders` — Sipariş özeti, kupon, kargo, ödeme son 4 hanesi ve durum takibi
5. `order_items` — Sipariş kalemleri (`ON DELETE CASCADE` / `ON DELETE SET NULL`)
6. `reviews` — Müşteri değerlendirmeleri ve otomatik puan hesaplama
