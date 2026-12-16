"""Database layer and initial seed data for the NOVATEK e-commerce backend."""

from __future__ import annotations

import json
import os
import re
import sqlite3
from datetime import datetime, timezone
from typing import Any

from werkzeug.security import generate_password_hash

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_DB_PATH = os.path.join(BASE_DIR, "eticaret.db")

VALID_ORDER_STATUSES = (
    "Hazırlanıyor",
    "Kargoda",
    "Teslim Edildi",
    "İptal Edildi",
)

TURKISH_CHAR_MAP = str.maketrans(
    {
        "ç": "c",
        "Ç": "c",
        "ğ": "g",
        "Ğ": "g",
        "ı": "i",
        "İ": "i",
        "ö": "o",
        "Ö": "o",
        "ş": "s",
        "Ş": "s",
        "ü": "u",
        "Ü": "u",
    }
)


def get_db_path() -> str:
    """Return the active SQLite database file path."""
    env_path = os.environ.get("DB_PATH", "").strip()
    return env_path if env_path else DEFAULT_DB_PATH


def get_db(db_path: str | None = None) -> sqlite3.Connection:
    """Open a SQLite connection with row factory and foreign keys enabled."""
    path = db_path or get_db_path()
    parent = os.path.dirname(os.path.abspath(path))
    if parent and not os.path.exists(parent):
        os.makedirs(parent, exist_ok=True)
    conn = sqlite3.connect(path, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def utc_now_str() -> str:
    """Return current UTC timestamp formatted consistently for SQLite."""
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")


def slugify(text: str) -> str:
    """Convert Turkish text into a clean URL-safe slug."""
    normalized = text.translate(TURKISH_CHAR_MAP).lower().strip()
    normalized = re.sub(r"[^a-z0-9]+", "-", normalized)
    return normalized.strip("-") or "urun"


def normalize_turkish(text: str) -> str:
    """Lowercase text with Turkish dotted/dotless I handled consistently for search."""
    return (
        text.replace("İ", "i")
        .replace("I", "i")
        .replace("ı", "i")
        .lower()
    )


def create_schema(conn: sqlite3.Connection) -> None:
    """Create all 6 normalized tables and helpful indexes if they do not exist."""
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            full_name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'customer' CHECK(role IN ('customer', 'admin')),
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS categories (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            slug TEXT NOT NULL UNIQUE,
            description TEXT NOT NULL DEFAULT ''
        );

        CREATE TABLE IF NOT EXISTS products (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
            name TEXT NOT NULL,
            slug TEXT NOT NULL UNIQUE,
            brand TEXT NOT NULL,
            price REAL NOT NULL CHECK(price >= 0),
            old_price REAL CHECK(old_price IS NULL OR old_price >= 0),
            stock INTEGER NOT NULL DEFAULT 0 CHECK(stock >= 0),
            rating REAL NOT NULL DEFAULT 0,
            review_count INTEGER NOT NULL DEFAULT 0,
            description TEXT NOT NULL DEFAULT '',
            specs_json TEXT NOT NULL DEFAULT '{}',
            image_url TEXT NOT NULL,
            is_featured INTEGER NOT NULL DEFAULT 0 CHECK(is_featured IN (0, 1)),
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_code TEXT NOT NULL UNIQUE,
            user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
            customer_name TEXT NOT NULL,
            email TEXT NOT NULL,
            phone TEXT NOT NULL,
            address TEXT NOT NULL,
            city TEXT NOT NULL,
            payment_last4 TEXT NOT NULL,
            coupon_code TEXT,
            subtotal REAL NOT NULL CHECK(subtotal >= 0),
            shipping REAL NOT NULL CHECK(shipping >= 0),
            discount REAL NOT NULL DEFAULT 0 CHECK(discount >= 0),
            total REAL NOT NULL CHECK(total >= 0),
            status TEXT NOT NULL DEFAULT 'Hazırlanıyor'
                CHECK(status IN ('Hazırlanıyor', 'Kargoda', 'Teslim Edildi', 'İptal Edildi')),
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS order_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
            product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
            product_name TEXT NOT NULL,
            image_url TEXT NOT NULL DEFAULT '',
            unit_price REAL NOT NULL CHECK(unit_price >= 0),
            quantity INTEGER NOT NULL CHECK(quantity > 0)
        );

        CREATE TABLE IF NOT EXISTS reviews (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
            user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
            user_name TEXT NOT NULL,
            rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
            comment TEXT NOT NULL,
            created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
        CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
        CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
        CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id);
        """
    )


def recalculate_product_rating(conn: sqlite3.Connection, product_id: int) -> None:
    """Recalculate and persist rating average and review count for a product."""
    row = conn.execute(
        """
        SELECT COUNT(*) AS cnt, COALESCE(AVG(rating), 0) AS avg_rating
        FROM reviews
        WHERE product_id = ?
        """,
        (product_id,),
    ).fetchone()
    count = int(row["cnt"]) if row else 0
    avg_rating = round(float(row["avg_rating"]), 1) if count > 0 else 0.0
    conn.execute(
        "UPDATE products SET rating = ?, review_count = ? WHERE id = ?",
        (avg_rating, count, product_id),
    )


def _seed_data(conn: sqlite3.Connection) -> None:
    """Populate initial demo users, categories, products, reviews, and orders."""
    # 1. Users
    admin_hash = generate_password_hash("Admin123!")
    customer_hash = generate_password_hash("Musteri123!")
    conn.execute(
        """
        INSERT INTO users (full_name, email, password_hash, role, created_at)
        VALUES (?, ?, ?, ?, ?)
        """,
        ("Ozan Yönetici", "admin@novatek.com", admin_hash, "admin", "2026-11-01 09:00:00"),
    )
    cur_cust = conn.execute(
        """
        INSERT INTO users (full_name, email, password_hash, role, created_at)
        VALUES (?, ?, ?, ?, ?)
        """,
        ("Ahmet Yılmaz", "musteri@novatek.com", customer_hash, "customer", "2026-11-05 14:20:00"),
    )
    customer_id = cur_cust.lastrowid

    # 2. Categories
    categories_seed = [
        (
            "Laptoplar",
            "laptoplar",
            "Yüksek performanslı iş, stüdyo ve oyuncu dizüstü bilgisayarları.",
        ),
        (
            "Akıllı Telefonlar",
            "telefonlar",
            "Amiral gemisi kameralı ve katlanabilir yeni nesil 5G akıllı telefonlar.",
        ),
        (
            "Ses & Kulaklık",
            "ses-kulaklik",
            "Aktif gürültü engelleme özellikli stüdyo kulaklıklar ve kablosuz ses sistemleri.",
        ),
        (
            "Monitörler",
            "monitorler",
            "Renk doğruluğu yüksek 4K tasarım ve yüksek tazeleme hızlı oyuncu monitörleri.",
        ),
        (
            "Giyilebilir Teknoloji",
            "giyilebilir",
            "Titanyum akıllı saatler ve gelişmiş sağlık takip bileklikleri.",
        ),
        (
            "Oyuncu Ekipmanları",
            "oyuncu-ekipmanlari",
            "Mekanik klavyeler, ultra hafif kablosuz fareler ve rekabetçi çevre birimleri.",
        ),
    ]
    cat_ids: dict[str, int] = {}
    for name, slug, desc in categories_seed:
        cur = conn.execute(
            "INSERT INTO categories (name, slug, description) VALUES (?, ?, ?)",
            (name, slug, desc),
        )
        cat_ids[slug] = int(cur.lastrowid)

    # 3. Products
    products_seed = [
        {
            "category_slug": "laptoplar",
            "name": "NovaBook Pro 16 M4",
            "slug": "novabook-pro-16-m4",
            "brand": "NOVATEK",
            "price": 64999,
            "old_price": 71999,
            "stock": 12,
            "is_featured": 1,
            "image_url": "/static/images/products/laptop-pro.png",
            "description": (
                "16 inç Mini-LED Liquid Retina XDR ekranı, yeni nesil M4 Pro mimarisi ve "
                "22 saate varan pil ömrüyle yazılım geliştiriciler, video kurgucular ve "
                "yaratıcı profesyoneller için tasarlandı. CNC işlenmiş yekpare alüminyum gövde "
                "ile sessiz ve serin çalışma performansı sunar."
            ),
            "specs": {
                "İşlemci": "NOVATEK M4 Pro 14 Çekirdek",
                "Bellek (RAM)": "36 GB Birleşik Bellek",
                "Depolama": "1 TB NVMe PCIe 4.0 SSD",
                "Ekran": "16.2\" 3456x2234 Mini-LED 120Hz",
                "Batarya": "100 Wh (22 Saate Kadar)",
                "Bağlantı": "3x Thunderbolt 5, HDMI 2.1, Wi-Fi 7",
                "Ağırlık": "2.1 kg",
            },
            "created_at": "2026-11-10 10:00:00",
        },
        {
            "category_slug": "laptoplar",
            "name": "VoltGaming Blade 15 RTX",
            "slug": "voltgaming-blade-15-rtx",
            "brand": "VoltGaming",
            "price": 58499,
            "old_price": 63999,
            "stock": 8,
            "is_featured": 1,
            "image_url": "/static/images/products/laptop-gaming.png",
            "description": (
                "RTX 4070 ekran kartı, 240Hz QHD IPS paneli ve buhar odacıklı (Vapor Chamber) "
                "soğutma sistemiyle en ağır AAA oyunlarda bile kararlı kare hızları sunar. "
                "Mat siyah anodize kasa ve tuş başı RGB klavyesi ile hem arenada hem ofiste iddialı."
            ),
            "specs": {
                "İşlemci": "Intel Core i9-14900HX",
                "Ekran Kartı": "NVIDIA GeForce RTX 4070 8GB (140W)",
                "Bellek (RAM)": "32 GB DDR5 5600MHz",
                "Depolama": "1 TB Gen4 NVMe SSD",
                "Ekran": "15.6\" QHD (2560x1440) 240Hz %100 DCI-P3",
                "Soğutma": "Çift Fanlı Vapor Chamber",
                "Ağırlık": "2.05 kg",
            },
            "created_at": "2026-11-11 11:00:00",
        },
        {
            "category_slug": "telefonlar",
            "name": "NovaPhone 16 Pro Max 256GB",
            "slug": "novaphone-16-pro-max-256gb",
            "brand": "NOVATEK",
            "price": 54999,
            "old_price": 59999,
            "stock": 15,
            "is_featured": 1,
            "image_url": "/static/images/products/phone-flagship.png",
            "description": (
                "Grade 5 titanyum çerçeve, 48 MP üçlü periskop kamera sistemi ve 5x optik yakınlaştırma "
                "ile profesyonel stüdyo kalitesini cebinize taşır. 4K 120fps Dolby Vision video kaydı "
                "ve 1-120Hz LTPO OLED ekranı ile her an akıcı deneyim."
            ),
            "specs": {
                "Ekran": "6.9\" LTPO Super AMOLED 120Hz",
                "İşlemci": "N16 Bionic 3nm Sekiz Çekirdek",
                "Depolama": "256 GB UFS 4.0",
                "Kamera": "48 MP Ana + 48 MP Ultra Geniş + 12 MP 5x Telefoto",
                "Batarya": "4850 mAh + 45W Hızlı Şarj + MagCharge",
                "Dayanıklılık": "IP68 Su ve Toz Direnci, Titanyum Gövde",
            },
            "created_at": "2026-11-12 09:30:00",
        },
        {
            "category_slug": "telefonlar",
            "name": "AeroFold X 5G 512GB",
            "slug": "aerofold-x-5g-512gb",
            "brand": "AeroTech",
            "price": 47999,
            "old_price": None,
            "stock": 6,
            "is_featured": 0,
            "image_url": "/static/images/products/phone-fold.png",
            "description": (
                "Açıldığında 7.8 inçlik bir tablete dönüşen ultra ince katlanabilir gövde, sıfır boşluklu "
                "karbon fiber menteşe ve 512 GB yüksek hızlı depolama ile çoklu görev verimliliğini yeniden "
                "tanımlar. Aynı anda üç uygulamayı yan yana çalıştırın."
            ),
            "specs": {
                "İç Ekran": "7.8\" Katlanabilir AMOLED 120Hz",
                "Kapak Ekranı": "6.4\" AMOLED 120Hz",
                "İşlemci": "Snapdragon 8 Gen 3 for Fold",
                "Bellek / Depolama": "16 GB RAM / 512 GB",
                "Menteşe": "300.000 Katlanma Testli Karbon Menteşe",
                "Kalınlık": "4.9 mm (Açık) / 10.2 mm (Kapalı)",
            },
            "created_at": "2026-11-13 12:15:00",
        },
        {
            "category_slug": "ses-kulaklik",
            "name": "SonicPro ANC Studio Kulaklık",
            "slug": "sonicpro-anc-studio-kulaklik",
            "brand": "SonicPro",
            "price": 9499,
            "old_price": 11299,
            "stock": 24,
            "is_featured": 1,
            "image_url": "/static/images/products/audio-anc.png",
            "description": (
                "40 mm berilyum kaplı dinamik sürücüler, 48 dB'e kadar uyarlanabilir aktif gürültü engelleme "
                "ve LDAC/aptX Lossless yüksek çözünürlüklü kablosuz ses desteği. Hafızalı protein deri "
                "kulak yastıklarıyla uzun uçuşlarda bile baskısız konfor sağlar."
            ),
            "specs": {
                "Sürücü": "40 mm Berilyum Dinamik Sürücü",
                "Gürültü Engelleme": "Hibrit Adaptif ANC (-48 dB)",
                "Codec Desteği": "LDAC, aptX Adaptive, AAC, USB-C Kayıpsız",
                "Pil Ömrü": "ANC Açık 45 Saat / Kapalı 65 Saat",
                "Bağlantı": "Bluetooth 5.4 Çoklu Cihaz + 3.5mm Jak",
                "Ağırlık": "254 g",
            },
            "created_at": "2026-11-14 14:00:00",
        },
        {
            "category_slug": "ses-kulaklik",
            "name": "AirPulse Pods 3 Pro",
            "slug": "airpulse-pods-3-pro",
            "brand": "AirPulse",
            "price": 5299,
            "old_price": 5999,
            "stock": 30,
            "is_featured": 0,
            "image_url": "/static/images/products/audio-buds.png",
            "description": (
                "Kompakt inci beyazı şarj kutusu, uzamsal ses takibi ve 6 mikrofonlu rüzgar kesici görüşme "
                "teknolojisiyle her ortamda kristal netliğinde ses sunar. Suya ve tere karşı IP54 koruması "
                "ile antrenmanlarınızda da yanınızda."
            ),
            "specs": {
                "Sürücü": "11 mm Çift Mıknatıslı Dinamik",
                "ANC": "Akıllı Ortam Algılamalı ANC + Şeffaf Mod",
                "Pil Ömrü": "Kulaklık 8 Saat / Kutu ile Toplam 36 Saat",
                "Şarj": "USB-C + Qi Kablosuz Şarj",
                "Koruma": "IP54 Toz ve Su Sıçraması Direnci",
            },
            "created_at": "2026-11-15 10:30:00",
        },
        {
            "category_slug": "monitorler",
            "name": "PixelView 27\" 4K IPS Studio",
            "slug": "pixelview-27-4k-ips-studio",
            "brand": "PixelView",
            "price": 16799,
            "old_price": 18999,
            "stock": 10,
            "is_featured": 0,
            "image_url": "/static/images/products/monitor-4k.png",
            "description": (
                "Fabrika çıkışlı Delta E < 1 renk kalibrasyonu, %99 Adobe RGB kapsamı ve tek kabloyla "
                "96W güç aktarımı sunan USB-C bağlantısı ile tasarım stüdyoları için kusursuz netlik. "
                "Yükseklik, eğim ve pivot ayarlı fırçalanmış alüminyum stand ile tam ergonomi."
            ),
            "specs": {
                "Ekran Boyutu": "27 inç (3840x2160 4K UHD)",
                "Panel Tipi": "IPS Black, 400 nit, HDR400",
                "Renk Gamı": "%99 DCI-P3, %99 Adobe RGB (Delta E < 1)",
                "Bağlantılar": "USB-C (96W PD), DisplayPort 1.4, 2x HDMI 2.1, USB Hub",
                "Ergonomi": "Pivot, Yükseklik (130mm), Tilt, Swivel",
            },
            "created_at": "2026-11-16 11:45:00",
        },
        {
            "category_slug": "monitorler",
            "name": "CurveMax 34\" WQHD 165Hz",
            "slug": "curvemax-34-wqhd-165hz",
            "brand": "CurveMax",
            "price": 19499,
            "old_price": 21999,
            "stock": 5,
            "is_featured": 1,
            "image_url": "/static/images/products/monitor-ultrawide.png",
            "description": (
                "1500R kavisli 21:9 ultra geniş ekranıyla hem simülasyon/FPS oyunlarında görüş alanınızı "
                "genişletin hem de birden fazla pencereyi yan yana yönetin. 165Hz yenileme hızı ve 1ms MPRT "
                "tepki süresiyle gölgelenmesiz akıcılık."
            ),
            "specs": {
                "Ekran": "34 inç 21:9 WQHD (3440x1440) 1500R Kavisli",
                "Tazeleme / Tepki": "165Hz / 1ms MPRT",
                "Senkronizasyon": "AMD FreeSync Premium Pro & G-Sync Uyumlu",
                "Kontrast": "3500:1 Statik Kontrast (VA Quantum Dot)",
                "Bağlantılar": "2x DisplayPort 1.4, 2x HDMI 2.0, Kulaklık Çıkışı",
            },
            "created_at": "2026-11-17 15:20:00",
        },
        {
            "category_slug": "giyilebilir",
            "name": "ChronoTech Watch Ultra Titanium",
            "slug": "chronotech-watch-ultra-titanium",
            "brand": "ChronoTech",
            "price": 14299,
            "old_price": 15999,
            "stock": 14,
            "is_featured": 1,
            "image_url": "/static/images/products/watch-ultra.png",
            "description": (
                "Havacılık sınıfı titanyum kasa, safir kristal cam, çift frekanslı L1+L5 GPS ve 100 metre "
                "su geçirmezlik sertifikasıyla ekstrem doğa koşullarına hazır. 7/24 EKG, SpO2, uyku evresi "
                "ve toparlanma analiziyle sağlığınızı hassas şekilde takip eder."
            ),
            "specs": {
                "Kasa": "49 mm Grade 5 Titanyum + Safir Cam",
                "Ekran": "1.92\" LTPO OLED (3000 nit Tepe Parlaklık)",
                "Konum": "Çift Bant GPS (L1 + L5), Pusula, Altimetre",
                "Pil Ömrü": "Normal Kullanım 72 Saat / Düşük Güç 7 Gün",
                "Suya Dayanıklılık": "10 ATM / EN13319 Dalış Sertifikalı",
            },
            "created_at": "2026-11-18 09:10:00",
        },
        {
            "category_slug": "giyilebilir",
            "name": "PulseBand Fit Pro AMOLED",
            "slug": "pulseband-fit-pro-amol",
            "brand": "PulseBand",
            "price": 3499,
            "old_price": 4199,
            "stock": 22,
            "is_featured": 0,
            "image_url": "/static/images/products/watch-band.png",
            "description": (
                "Yalnızca 19 gram ağırlığındaki zarif obsidyen gövdesinde 1.62 inç 60Hz AMOLED ekran, "
                "120'den fazla spor modu ve 14 güne kadar kesintisiz pil ömrü barındırır. Günlük adım, "
                "kalp ritmi ve stres takibini zahmetsizleştirir."
            ),
            "specs": {
                "Ekran": "1.62\" AMOLED 60Hz Her Zaman Açık",
                "Sensörler": "Optik Nabız, SpO2, 6 Eksenli İvmeölçer",
                "Pil Ömrü": "14 Güne Kadar",
                "Su Direnci": "5 ATM (50 Metre Yüzme Uygun)",
                "Ağırlık": "19 g (Kayış Hariç)",
            },
            "created_at": "2026-11-19 16:00:00",
        },
        {
            "category_slug": "oyuncu-ekipmanlari",
            "name": "MechCore 75% Alüminyum Klavye",
            "slug": "mechcore-75-aluminyum-klavye",
            "brand": "MechCore",
            "price": 4699,
            "old_price": 5299,
            "stock": 18,
            "is_featured": 0,
            "image_url": "/static/images/products/gaming-keyboard.png",
            "description": (
                "CNC kesim dolu alüminyum gövde, Gasket Mount iç yapı ve önceden yağlanmış (pre-lubed) "
                "lineer mekanik switch'lerle tok ve tatmin edici yazım hissi. Hot-swap soketler, PBT tuş "
                "kapakları ve üç modlu bağlantı (2.4GHz / Bluetooth / USB-C) ile tam özelleştirme."
            ),
            "specs": {
                "Dizilim": "%75 Kompakt (82 Tuş + Döner Ses Kontrolü)",
                "Gövde": "CNC Anodize Alüminyum + Gasket Mount",
                "Switch": "MechCore Linear Pro (Hot-Swap 5-Pin)",
                "Tuş Kapakları": "Double-Shot PBT",
                "Bağlantı": "2.4GHz (1000Hz) / Bluetooth 5.1 / USB-C",
                "Batarya": "4000 mAh",
            },
            "created_at": "2026-11-20 13:00:00",
        },
        {
            "category_slug": "oyuncu-ekipmanlari",
            "name": "HyperGlide Pro 8K Kablosuz Mouse",
            "slug": "hyperglide-pro-8k-kablosuz-mouse",
            "brand": "HyperGlide",
            "price": 3199,
            "old_price": 3799,
            "stock": 20,
            "is_featured": 0,
            "image_url": "/static/images/products/gaming-mouse.png",
            "description": (
                "Yalnızca 49 gram ultra hafif simetrik gövde, PAW3950 amiral gemisi optik sensör ve "
                "gerçek 8000Hz kablosuz yoklama hızı ile milisaniyelerin belirleyici olduğu turnuvalar için "
                "üretildi. PTFE kaydırma ayakları ve optik mikro anahtarlarla sıfır çift tıklama gecikmesi."
            ),
            "specs": {
                "Sensör": "PAW3950 Pro (30.000 DPI, 750 IPS)",
                "Yoklama Hızı": "8000 Hz Kablosuz (8K Dongle Dahil)",
                "Ağırlık": "49 g Ultra Hafif Deliksiz Kasa",
                "Anahtarlar": "Omron Optik Mikro Switch (90M Tıklama)",
                "Pil Ömrü": "1000Hz'de 80 Saat",
            },
            "created_at": "2026-11-21 17:30:00",
        },
        {
            "category_slug": "laptoplar",
            "name": "AeroBook Air 14 OLED",
            "slug": "aerobook-air-14-oled",
            "brand": "NOVATEK",
            "price": 42999,
            "old_price": 46999,
            "stock": 16,
            "is_featured": 0,
            "image_url": "/static/images/products/laptop-air.png",
            "description": (
                "Sadece 1.18 kg ağırlığındaki şampanya-gümüş magnezyum-alüminyum gövdesiyle mobil "
                "profesyoneller için üretildi. 14 inç 2.8K 120Hz OLED ekranı, fansız sessiz soğutma "
                "mimarisi ve 18 saatlik pil ömrüyle gün boyu yanınızda."
            ),
            "specs": {
                "İşlemci": "NOVATEK M4 10 Çekirdek",
                "Bellek (RAM)": "16 GB LPDDR5X",
                "Depolama": "512 GB NVMe PCIe 4.0 SSD",
                "Ekran": "14.0\" 2880x1800 OLED 120Hz %100 DCI-P3",
                "Batarya": "72 Wh (18 Saate Kadar)",
                "Bağlantı": "2x Thunderbolt 4, USB-A, Wi-Fi 6E",
                "Ağırlık": "1.18 kg",
            },
            "created_at": "2026-11-22 09:00:00",
        },
        {
            "category_slug": "laptoplar",
            "name": "WorkStation Z16 Studio RTX",
            "slug": "workstation-z16-studio-rtx",
            "brand": "NovaWork",
            "price": 78999,
            "old_price": 84999,
            "stock": 4,
            "is_featured": 1,
            "image_url": "/static/images/products/laptop-studio.png",
            "description": (
                "3D modelleme, yerel yapay zeka eğitimi ve 8K renk derecelendirme iş yükleri için "
                "ISV sertifikalı mobil iş istasyonu. 64 GB ECC destekli bellek, RTX 4080 Studio GPU "
                "ve Pantone onaylı 4K OLED dokunmatik panel bir arada."
            ),
            "specs": {
                "İşlemci": "Intel Core Ultra 9 185H",
                "Ekran Kartı": "NVIDIA GeForce RTX 4080 12GB Studio",
                "Bellek (RAM)": "64 GB DDR5 5600MHz",
                "Depolama": "2 TB NVMe RAID0 SSD",
                "Ekran": "16.0\" 3840x2400 OLED Pantone Onaylı",
                "Bağlantı": "2x Thunderbolt 4, SD Express, RJ-45 2.5G",
                "Ağırlık": "2.25 kg",
            },
            "created_at": "2026-11-22 10:30:00",
        },
        {
            "category_slug": "telefonlar",
            "name": "NovaPhone 16 Air 128GB",
            "slug": "novaphone-16-air-128gb",
            "brand": "NOVATEK",
            "price": 38499,
            "old_price": 41999,
            "stock": 21,
            "is_featured": 0,
            "image_url": "/static/images/products/phone-air.png",
            "description": (
                "Yalnızca 5.6 mm inceliği ve buzul mavisi seramik-cam arka yüzeyiyle şıklığı ve "
                "ergonomiyi ön planda tutan 5G akıllı telefon. 48 MP optik sabitlenmiş ana kamera ve "
                "gün boyu yeten akıllı enerji yönetimiyle akıcı günlük kullanım."
            ),
            "specs": {
                "Ekran": "6.5\" OLED 120Hz HDR10+",
                "İşlemci": "N16 4nm Altı Çekirdek",
                "Depolama": "128 GB UFS 4.0",
                "Kamera": "48 MP OIS Ana + 12 MP Ultra Geniş",
                "Batarya": "4100 mAh + 35W Hızlı Şarj",
                "Kalınlık / Ağırlık": "5.6 mm / 149 g",
            },
            "created_at": "2026-11-22 12:00:00",
        },
        {
            "category_slug": "telefonlar",
            "name": "VoltEdge Gaming Phone 5G",
            "slug": "voltedge-gaming-phone-5g",
            "brand": "VoltGaming",
            "price": 44999,
            "old_price": 48999,
            "stock": 9,
            "is_featured": 0,
            "image_url": "/static/images/products/phone-gaming.png",
            "description": (
                "165Hz AMOLED e-spor ekranı, ultrasonik omuz tetik tuşları ve aktif grafen-buhar "
                "odacıklı soğutmasıyla mobil oyunlarda kesintisiz 120fps performans. Çift USB-C portu "
                "sayesinde şarj ederken bile ellerinizi rahatsız etmez."
            ),
            "specs": {
                "Ekran": "6.8\" AMOLED 165Hz (960Hz Dokunma Örnekleme)",
                "İşlemci": "Snapdragon 8 Elite (3nm)",
                "Bellek / Depolama": "16 GB LPDDR5X / 512 GB",
                "Batarya": "6000 mAh + 80W Bypass Şarj",
                "Kontrol": "Çift Ultrasonik Omuz Tetik Tuşu",
                "Ses": "Çift Simetrik Stereo Hoparlör + 3.5mm Jak",
            },
            "created_at": "2026-11-22 13:30:00",
        },
        {
            "category_slug": "ses-kulaklik",
            "name": "StudioWave Hi-Res Masaüstü Hoparlör",
            "slug": "studiowave-hi-res-masaustu-hoparlor",
            "brand": "SonicPro",
            "price": 12999,
            "old_price": 14499,
            "stock": 11,
            "is_featured": 0,
            "image_url": "/static/images/products/audio-speaker.png",
            "description": (
                "Mat antrasit akustik gövde, fırçalanmış alüminyum ön panel ve çift Class-D amplifikatör "
                "ile masanızda stüdyo monitörü netliğinde sahne genişliği. USB-C DAC, Bluetooth 5.3 LDAC "
                "ve TRS dengeli girişlerle tüm kurulumlara hazır."
            ),
            "specs": {
                "Güç Çıkışı": "2x 50W RMS Bi-Amp Class-D",
                "Sürücüler": "4\" Kevlar Woofer + 1\" İpek Dome Tweeter",
                "Frekans Tepkisi": "42 Hz – 40 kHz (Hi-Res Audio)",
                "Girişler": "USB-C (24-bit/192kHz DAC), TRS, AUX, BT 5.3 LDAC",
                "Gövde": "Titreşim Önleyici MDF + Fırçalanmış Alüminyum",
            },
            "created_at": "2026-11-22 14:45:00",
        },
        {
            "category_slug": "ses-kulaklik",
            "name": "ClearCast USB-C Stüdyo Mikrofon",
            "slug": "clearcast-usb-c-studyo-mikrofon",
            "brand": "SonicPro",
            "price": 6899,
            "old_price": 7699,
            "stock": 17,
            "is_featured": 0,
            "image_url": "/static/images/products/audio-mic.png",
            "description": (
                "Podcast, canlı yayın ve vokal kayıtları için 25 mm altın kaplama kondansatör kapsül ve "
                "dahili DSP gürültü filtresi. Dokunmatik sessize alma düğmesi, sıfır gecikmeli kulaklık "
                "monitör çıkışı ve ağır metal masa standı kutudan çıktığı anda kullanıma hazır."
            ),
            "specs": {
                "Kapsül": "25 mm Kondansatör (Kardioid / Çok Yönlü)",
                "Örnekleme": "24-bit / 192 kHz Stüdyo Kalitesi",
                "Frekans Tepkisi": "20 Hz – 20 kHz",
                "Kontroller": "Kazanç (Gain), Kulaklık Ses, Dokunmatik Mute",
                "Bağlantı": "USB-C + 3.5mm Sıfır Gecikmeli Monitör",
            },
            "created_at": "2026-11-22 16:00:00",
        },
        {
            "category_slug": "monitorler",
            "name": "ProColor 32\" 6K Referans Monitör",
            "slug": "procolor-32-6k-referans-monitor",
            "brand": "PixelView",
            "price": 34999,
            "old_price": 38999,
            "stock": 6,
            "is_featured": 1,
            "image_url": "/static/images/products/monitor-6k.png",
            "description": (
                "32 inç 6K (6016x3384) Retina çözünürlük, Nano-Matte yansıma önleyici cam ve 600 nit "
                "HDR parlaklıkla sinema post-prodüksiyonu ve üst düzey mühendislik için üretildi. "
                "Thunderbolt 4 üzerinden 98W şarj ve papatya dizilimi (daisy-chain) desteği sunar."
            ),
            "specs": {
                "Ekran Boyutu": "32 inç 6K UHD+ (6016x3384)",
                "Panel": "IPS Black Nano-Matte, 600 nit, HDR600",
                "Renk Doğruluğu": "%99.8 DCI-P3, 10-bit (Delta E < 0.8)",
                "Bağlantılar": "2x Thunderbolt 4 (98W PD), HDMI 2.1, DP 1.4",
                "Stand": "Anodize Alüminyum Yükseklik & Eğim Ayarlı",
            },
            "created_at": "2026-11-22 17:15:00",
        },
        {
            "category_slug": "monitorler",
            "name": "SwiftPlay 24\" 240Hz Esports IPS",
            "slug": "swiftplay-24-240hz-esports-ips",
            "brand": "CurveMax",
            "price": 11499,
            "old_price": 12999,
            "stock": 19,
            "is_featured": 0,
            "image_url": "/static/images/products/monitor-esports.png",
            "description": (
                "Turnuva standardı 24.5 inç Fast IPS paneli, gerçek 240Hz yenileme hızı ve 0.5ms GtG "
                "tepki süresiyle rekabetçi FPS oyuncularına sıfır hareket bulanıklığı sağlar. Kompakt "
                "köşeli ayak tasarımı klavye ve mouse pad için ekstra alan bırakır."
            ),
            "specs": {
                "Ekran": "24.5 inç Full HD (1920x1080) Fast IPS",
                "Tazeleme / Tepki": "240Hz / 0.5ms GtG",
                "Senkronizasyon": "G-Sync Compatible & FreeSync Premium",
                "Parlaklık / Renk": "400 nit, %99 sRGB, Siyah Dengeleyici",
                "Ergonomi": "130mm Yükseklik, Pivot, -5°/+20° Eğim",
            },
            "created_at": "2026-11-22 18:30:00",
        },
        {
            "category_slug": "giyilebilir",
            "name": "NovaWatch Classic 44mm Çelik",
            "slug": "novawatch-classic-44mm-celik",
            "brand": "ChronoTech",
            "price": 9899,
            "old_price": 10999,
            "stock": 15,
            "is_featured": 0,
            "image_url": "/static/images/products/watch-classic.png",
            "description": (
                "Fırçalanmış 316L paslanmaz çelik yuvarlak kasa, döner kronograf çerçeve ve lacivert "
                "hakiki İtalyan deri kayış ile klasik saat zarafetini akıllı bildirimler, NFC ödeme "
                "ve gelişmiş kalp sağlığı takibiyle buluşturur."
            ),
            "specs": {
                "Kasa & Kayış": "44 mm 316L Paslanmaz Çelik + Lacivert Deri Kayış",
                "Ekran": "1.47\" Yuvarlak AMOLED Safir Cam",
                "Sağlık": "EKG, Nabız, Stres & Uyku Analizi",
                "Pil Ömrü": "5 Güne Kadar + Hızlı Manyetik Şarj",
                "Su Direnci": "5 ATM (50 Metre)",
            },
            "created_at": "2026-11-22 19:45:00",
        },
        {
            "category_slug": "giyilebilir",
            "name": "SmartRing Horizon Titanyum",
            "slug": "smartring-horizon-titanyum",
            "brand": "PulseBand",
            "price": 8499,
            "old_price": None,
            "stock": 13,
            "is_featured": 1,
            "image_url": "/static/images/products/watch-ring.png",
            "description": (
                "Ekran dikkat dağıtıcısı olmadan yalnızca 3.2 gramlık fırçalanmış Grade 5 titanyum "
                "yüzük formunda 7/24 uyku kalitesi, kalp hızı değişkenliği (HRV), vücut ısısı ve "
                "hazırlık skoru takibi. Şık taşınabilir şarj kutusuyla tek şarjda 7 gün kesintisiz."
            ),
            "specs": {
                "Malzeme": "Grade 5 Fırçalanmış Titanyum (PVD Kaplama)",
                "Sensörler": "Kızılötesi PPG, NTC Sıcaklık, 3D İvmeölçer",
                "Pil Ömrü": "7 Gün (Şarj Kutusu ile 30 Gün)",
                "Su Dayanıklılık": "10 ATM (100 Metre)",
                "Ağırlık": "2.8 – 3.4 g (Numaraya Göre)",
            },
            "created_at": "2026-11-22 21:00:00",
        },
        {
            "category_slug": "oyuncu-ekipmanlari",
            "name": "ProAim Kablosuz Oyun Kontrolcüsü",
            "slug": "proaim-kablosuz-oyun-kontrolcusu",
            "brand": "HyperGlide",
            "price": 3899,
            "old_price": 4399,
            "stock": 25,
            "is_featured": 0,
            "image_url": "/static/images/products/gaming-controller.png",
            "description": (
                "Drift sorununu tarihe gömen Hall-Effect manyetik analog çubuklar, tetik kilidi "
                "anahtarları ve arkada 4 adet programlanabilir metal pedal ile PC ve konsollarda "
                "milimetrik nişan hassasiyeti. 1000Hz düşük gecikmeli 2.4GHz alıcı kutuya dahildir."
            ),
            "specs": {
                "Analog Çubuk": "Hall-Effect Manyetik (Sıfır Drift)",
                "Tetikler": "Kademeli Hair-Trigger Kilitli Hall Tetik",
                "Arka Tuşlar": "4x Programlanabilir Metal Pedal",
                "Bağlantı": "2.4GHz (1000Hz), Bluetooth 5.2, USB-C",
                "Batarya": "1200 mAh (28 Saat Pil Ömrü)",
            },
            "created_at": "2026-11-23 10:00:00",
        },
        {
            "category_slug": "oyuncu-ekipmanlari",
            "name": "ZeroLag 7.1 Kablosuz Oyuncu Kulaklığı",
            "slug": "zerolag-7-1-kablosuz-oyuncu-kulakligi",
            "brand": "MechCore",
            "price": 5799,
            "old_price": 6499,
            "stock": 14,
            "is_featured": 0,
            "image_url": "/static/images/products/gaming-headset.png",
            "description": (
                "12 ms ultra düşük gecikmeli 2.4GHz kablosuz bağlantı + eşzamanlı Bluetooth desteği, "
                "50 mm neodim sürücüler ve çıkarılabilir gürültü engelleyici boom mikrofon. Nefes alan "
                "soğutucu kumaş kulak pedleriyle uzun turnuva maratonlarında serin kalın."
            ),
            "specs": {
                "Sürücü": "50 mm Neodim + Uzamsal 7.1 Ses",
                "Kablosuz": "2.4GHz (12ms) + Eşzamanlı Bluetooth 5.3",
                "Mikrofon": "Çıkarılabilir Kardioid AI Gürültü Engelleyici",
                "Pil Ömrü": "60 Saate Kadar (USB-C Hızlı Şarj)",
                "Ağırlık": "268 g",
            },
            "created_at": "2026-11-23 11:30:00",
        },
    ]

    product_ids: dict[str, int] = {}
    for item in products_seed:
        cur = conn.execute(
            """
            INSERT INTO products (
                category_id, name, slug, brand, price, old_price, stock,
                rating, review_count, description, specs_json, image_url,
                is_featured, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?)
            """,
            (
                cat_ids[item["category_slug"]],
                item["name"],
                item["slug"],
                item["brand"],
                item["price"],
                item["old_price"],
                item["stock"],
                item["description"],
                json.dumps(item["specs"], ensure_ascii=False),
                item["image_url"],
                item["is_featured"],
                item["created_at"],
            ),
        )
        product_ids[item["slug"]] = int(cur.lastrowid)

    # 4. 12 Realistic Turkish Reviews (1 per product -> recalculates rating & review_count)
    reviews_seed = [
        (
            "novabook-pro-16-m4",
            customer_id,
            "Ahmet Yılmaz",
            5,
            "4K ProRes kurgularda bile fan sesi neredeyse hiç duyulmuyor. Ekran parlaklığı ve pil süresi iş akışımı tamamen değiştirdi.",
            "2026-11-25 11:10:00",
        ),
        (
            "voltgaming-blade-15-rtx",
            None,
            "Emre Demir",
            5,
            "Cyberpunk ve Valorant'ta 240Hz ekranın akıcılığı muazzam. Kasa malzemesi çok tok, plastik hissi yok.",
            "2026-11-26 14:40:00",
        ),
        (
            "novaphone-16-pro-max-256gb",
            customer_id,
            "Ahmet Yılmaz",
            5,
            "Titanyum kasa beklediğimden çok daha hafif. 5x telefoto kamerasıyla gece çekimleri bile net çıkıyor.",
            "2026-11-27 09:20:00",
        ),
        (
            "aerofold-x-5g-512gb",
            None,
            "Selin Kaya",
            4,
            "İnce menteşe tasarımı harika, kat izi gün ışığında bile zor fark ediliyor. Çoklu ekran çalışmak büyük konfor.",
            "2026-11-28 16:05:00",
        ),
        (
            "sonicpro-anc-studio-kulaklik",
            None,
            "Mert Aksoy",
            5,
            "Uçak ve metro gürültüsünü bıçak gibi kesiyor. Bas dengesi stüdyo referansına çok yakın, kulakları sıkmıyor.",
            "2026-11-29 12:30:00",
        ),
        (
            "airpulse-pods-3-pro",
            None,
            "Zeynep Arslan",
            4,
            "Rüzgarlı havada telefon görüşmelerinde karşı taraf sesimin çok net geldiğini söyledi. Şarj kutusu cebe rahat sığıyor.",
            "2026-11-30 18:15:00",
        ),
        (
            "pixelview-27-4k-ips-studio",
            None,
            "Burak Şahin",
            5,
            "Tek USB-C kablosuyla laptopu hem şarj edip hem 4K görüntü almak masamı derledi topladı. Renkler baskı ile birebir.",
            "2026-12-01 10:50:00",
        ),
        (
            "curvemax-34-wqhd-165hz",
            None,
            "Kaan Yıldız",
            5,
            "34 inç kavisli ekranın görüş açısı yarış simülasyonlarında ve kod yazarken iki dosyayı yan yana açmada harika.",
            "2026-12-02 20:00:00",
        ),
        (
            "chronotech-watch-ultra-titanium",
            None,
            "Deniz Çelik",
            5,
            "Safir camda haftalarca dağ yürüyüşü sonrası tek bir çizik yok. Çift bant GPS ormanlık alanda bile sapmıyor.",
            "2026-12-03 08:45:00",
        ),
        (
            "pulseband-fit-pro-amol",
            None,
            "Elif Koç",
            4,
            "Kolda yokmuş gibi hafif ve ekranı güneş altında rahat okunuyor. Pilini iki haftada bir şarj etmek yetiyor.",
            "2026-12-04 17:10:00",
        ),
        (
            "mechcore-75-aluminyum-klavye",
            None,
            "Kerem Aydın",
            5,
            "Gasket mount ve yağlı switch'ler sayesinde yazma sesi inanılmaz tok. Alüminyum gövdesi masada kaya gibi duruyor.",
            "2026-12-05 21:25:00",
        ),
        (
            "hyperglide-pro-8k-kablosuz-mouse",
            None,
            "Tuna Özkan",
            5,
            "49 gram olduğuna inanamadım, kablosuz 8K dongle ile tepki süresi kabloludan farksız.",
            "2026-12-06 15:55:00",
        ),
        (
            "aerobook-air-14-oled",
            customer_id,
            "Ahmet Yılmaz",
            5,
            "Çantada taşındığını bile hissetmiyorsunuz. OLED ekranın siyah derinliği ve fansız sessizliği harika.",
            "2026-12-07 10:15:00",
        ),
        (
            "workstation-z16-studio-rtx",
            None,
            "Sinan Karaca",
            5,
            "Blender ve DaVinci Resolve render sürelerim yarıya düştü. 64 GB RAM ağır sahnelerde büyük rahatlık.",
            "2026-12-07 14:20:00",
        ),
        (
            "novaphone-16-air-128gb",
            None,
            "İrem Yalçın",
            4,
            "İnanılmaz ince ve ele tam oturuyor, rengi gün ışığında çok zarif duruyor.",
            "2026-12-08 09:40:00",
        ),
        (
            "voltedge-gaming-phone-5g",
            None,
            "Arda Keskin",
            5,
            "Omuz tetik tuşları ve bypass şarj özelliği sayesinde uzun oyun seanslarında telefon hiç ısınmıyor.",
            "2026-12-08 18:10:00",
        ),
        (
            "studiowave-hi-res-masaustu-hoparlor",
            None,
            "Cemre Polat",
            5,
            "Küçük boyutuna rağmen alt frekanslar çok temiz. USB-C DAC üzerinden kayıpsız müzik dinlemek keyifli.",
            "2026-12-09 11:05:00",
        ),
        (
            "clearcast-usb-c-studyo-mikrofon",
            None,
            "Oğuzhan Tekin",
            4,
            "Klavye sesini arka planda gerçekten bastırıyor. Tak-çalıştır kurulumu çok pratik.",
            "2026-12-09 16:30:00",
        ),
        (
            "procolor-32-6k-referans-monitor",
            None,
            "Melis Uçar",
            5,
            "6K çözünürlükte metin keskinliği ve Nano-Matte kaplama gün boyu stüdyo ışığında göz yormuyor.",
            "2026-12-10 13:25:00",
        ),
        (
            "swiftplay-24-240hz-esports-ips",
            None,
            "Berkay Tunç",
            5,
            "CS2'de 240Hz ve 0.5ms tepki farkı anında hissediliyor, renkleri de TN paneller gibi soluk değil.",
            "2026-12-10 20:50:00",
        ),
        (
            "novawatch-classic-44mm-celik",
            None,
            "Hakan Soylu",
            4,
            "Takım elbiseyle de spor kıyafetle de çok şık duruyor. Çelik kasa çizilmelere karşı oldukça dirençli.",
            "2026-12-11 08:30:00",
        ),
        (
            "smartring-horizon-titanyum",
            None,
            "Defne Akın",
            5,
            "Gece kolumda saatle uyumayı sevmediğim için aldım, uyku ve nabız verileri çok tutarlı.",
            "2026-12-11 19:15:00",
        ),
        (
            "proaim-kablosuz-oyun-kontrolcusu",
            None,
            "Yusuf Erdem",
            5,
            "Hall-Effect analoglar ölü bölgede bile sıfır kayma yapıyor, arka pedallara makro atamak çok kullanışlı.",
            "2026-12-12 15:40:00",
        ),
        (
            "zerolag-7-1-kablosuz-oyuncu-kulakligi",
            None,
            "Eren Başar",
            4,
            "Hem PC dongle'ına hem telefona aynı anda bağlı kalabilmek oyun ortasında arama gelince çok işe yarıyor.",
            "2026-12-12 22:00:00",
        ),
    ]

    for slug, uid, uname, rating, comment, created_at in reviews_seed:
        conn.execute(
            """
            INSERT INTO reviews (product_id, user_id, user_name, rating, comment, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (product_ids[slug], uid, uname, rating, comment, created_at),
        )

    for pid in product_ids.values():
        recalculate_product_rating(conn, pid)

    # 5. 2 Sample Orders for musteri@novatek.com
    # Order 1: NVT-2026-1001 (Teslim Edildi) -> SonicPro ANC (9499) + HyperGlide Mouse (3199) = 12698, free shipping
    cur_o1 = conn.execute(
        """
        INSERT INTO orders (
            order_code, user_id, customer_name, email, phone, address, city,
            payment_last4, coupon_code, subtotal, shipping, discount, total,
            status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "NVT-2026-1001",
            customer_id,
            "Ahmet Yılmaz",
            "musteri@novatek.com",
            "0532 410 22 88",
            "Bağdat Caddesi No: 214 Daire: 6, Kadıköy",
            "İstanbul",
            "4242",
            "NOVATEK10",
            12698.0,
            0.0,
            1269.8,
            11428.2,
            "Teslim Edildi",
            "2026-12-01 13:45:00",
        ),
    )
    o1_id = int(cur_o1.lastrowid)
    for slug, qty in (("sonicpro-anc-studio-kulaklik", 1), ("hyperglide-pro-8k-kablosuz-mouse", 1)):
        p = conn.execute(
            "SELECT id, name, image_url, price FROM products WHERE slug = ?", (slug,)
        ).fetchone()
        conn.execute(
            """
            INSERT INTO order_items (order_id, product_id, product_name, image_url, unit_price, quantity)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (o1_id, p["id"], p["name"], p["image_url"], p["price"], qty),
        )

    # Order 2: NVT-2026-1002 (Kargoda) -> MechCore 75% Klavye (4699)
    cur_o2 = conn.execute(
        """
        INSERT INTO orders (
            order_code, user_id, customer_name, email, phone, address, city,
            payment_last4, coupon_code, subtotal, shipping, discount, total,
            status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "NVT-2026-1002",
            customer_id,
            "Ahmet Yılmaz",
            "musteri@novatek.com",
            "0532 410 22 88",
            "Bağdat Caddesi No: 214 Daire: 6, Kadıköy",
            "İstanbul",
            "8819",
            None,
            4699.0,
            0.0,
            0.0,
            4699.0,
            "Kargoda",
            "2026-12-10 10:15:00",
        ),
    )
    o2_id = int(cur_o2.lastrowid)
    p2 = conn.execute(
        "SELECT id, name, image_url, price FROM products WHERE slug = ?",
        ("mechcore-75-aluminyum-klavye",),
    ).fetchone()
    conn.execute(
        """
        INSERT INTO order_items (order_id, product_id, product_name, image_url, unit_price, quantity)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (o2_id, p2["id"], p2["name"], p2["image_url"], p2["price"], 1),
    )


def init_db(db_path: str | None = None) -> None:
    """Create schema and auto-seed demo data if the database is empty."""
    conn = get_db(db_path)
    try:
        create_schema(conn)
        user_count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        cat_count = conn.execute("SELECT COUNT(*) FROM categories").fetchone()[0]
        prod_count = conn.execute("SELECT COUNT(*) FROM products").fetchone()[0]
        if user_count == 0 and cat_count == 0 and prod_count == 0:
            _seed_data(conn)
        conn.commit()
    finally:
        conn.close()


def serialize_product(row: sqlite3.Row) -> dict[str, Any]:
    """Convert a product row (joined with optional category info) into API JSON."""
    specs: dict[str, Any]
    try:
        parsed = json.loads(row["specs_json"] or "{}")
        specs = parsed if isinstance(parsed, dict) else {}
    except (ValueError, TypeError):
        specs = {}

    data: dict[str, Any] = {
        "id": row["id"],
        "category_id": row["category_id"],
        "name": row["name"],
        "slug": row["slug"],
        "brand": row["brand"],
        "price": row["price"],
        "old_price": row["old_price"],
        "stock": row["stock"],
        "rating": row["rating"],
        "review_count": row["review_count"],
        "description": row["description"],
        "specs": specs,
        "image_url": row["image_url"],
        "is_featured": bool(row["is_featured"]),
        "created_at": row["created_at"],
    }
    keys = row.keys()
    if "category_name" in keys:
        data["category_name"] = row["category_name"]
    if "category_slug" in keys:
        data["category_slug"] = row["category_slug"]
    return data


def serialize_user(row: sqlite3.Row) -> dict[str, Any]:
    """Convert a user row into safe public JSON (omitting password_hash)."""
    return {
        "id": row["id"],
        "full_name": row["full_name"],
        "email": row["email"],
        "role": row["role"],
        "created_at": row["created_at"],
    }


def serialize_order(conn: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
    """Convert an order row into API JSON with nested order_items."""
    items_rows = conn.execute(
        """
        SELECT id, order_id, product_id, product_name, image_url, unit_price, quantity
        FROM order_items
        WHERE order_id = ?
        ORDER BY id ASC
        """,
        (row["id"],),
    ).fetchall()
    return {
        "id": row["id"],
        "order_code": row["order_code"],
        "user_id": row["user_id"],
        "customer_name": row["customer_name"],
        "email": row["email"],
        "phone": row["phone"],
        "address": row["address"],
        "city": row["city"],
        "payment_last4": row["payment_last4"],
        "coupon_code": row["coupon_code"],
        "subtotal": row["subtotal"],
        "shipping": row["shipping"],
        "discount": row["discount"],
        "total": row["total"],
        "status": row["status"],
        "created_at": row["created_at"],
        "items": [dict(r) for r in items_rows],
    }
