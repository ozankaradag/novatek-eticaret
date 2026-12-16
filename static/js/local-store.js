/* ==========================================================================
   NOVATEK — Static / GitHub Pages Hybrid Local Backend (localStorage)
   Mirrors app.py + db.py contracts, seed data, validations, and error codes.
   ========================================================================== */

(function (global) {
  'use strict';

  const DB_KEY = 'novatek_local_db_v2';
  const SESSION_KEY = 'novatek_local_session_v1';
  const VALID_ORDER_STATUSES = ['Hazırlanıyor', 'Kargoda', 'Teslim Edildi', 'İptal Edildi'];
  const FREE_SHIPPING_THRESHOLD = 2500.0;
  const SHIPPING_FEE = 79.0;

  const PRODUCT_IMAGES = [
    'static/images/products/audio-anc.png',
    'static/images/products/audio-buds.png',
    'static/images/products/audio-mic.png',
    'static/images/products/audio-speaker.png',
    'static/images/products/gaming-controller.png',
    'static/images/products/gaming-headset.png',
    'static/images/products/gaming-keyboard.png',
    'static/images/products/gaming-mouse.png',
    'static/images/products/laptop-air.png',
    'static/images/products/laptop-gaming.png',
    'static/images/products/laptop-pro.png',
    'static/images/products/laptop-studio.png',
    'static/images/products/monitor-4k.png',
    'static/images/products/monitor-6k.png',
    'static/images/products/monitor-esports.png',
    'static/images/products/monitor-ultrawide.png',
    'static/images/products/phone-air.png',
    'static/images/products/phone-flagship.png',
    'static/images/products/phone-fold.png',
    'static/images/products/phone-gaming.png',
    'static/images/products/watch-band.png',
    'static/images/products/watch-classic.png',
    'static/images/products/watch-ring.png',
    'static/images/products/watch-ultra.png',
  ];

  function clone(val) {
    return JSON.parse(JSON.stringify(val));
  }

  function utcNowStr() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return (
      `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ` +
      `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
    );
  }

  function normalizeTurkish(text) {
    return String(text || '')
      .replace(/İ/g, 'i')
      .replace(/I/g, 'i')
      .replace(/ı/g, 'i')
      .replace(/Ş/g, 's')
      .replace(/ş/g, 's')
      .replace(/Ğ/g, 'g')
      .replace(/ğ/g, 'g')
      .replace(/Ü/g, 'u')
      .replace(/ü/g, 'u')
      .replace(/Ö/g, 'o')
      .replace(/ö/g, 'o')
      .replace(/Ç/g, 'c')
      .replace(/ç/g, 'c')
      .toLowerCase();
  }

  function slugify(text) {
    return (
      normalizeTurkish(text)
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'urun'
    );
  }

  function apiError(message, status = 400) {
    const err = new Error(message);
    err.status = status;
    err.data = { error: message };
    return err;
  }

  function createSeedDb() {
    const users = [
      {
        id: 1,
        full_name: 'Ozan Yönetici',
        email: 'admin@novatek.com',
        password: 'Admin123!',
        role: 'admin',
        created_at: '2026-11-01 09:00:00',
      },
      {
        id: 2,
        full_name: 'Ahmet Yılmaz',
        email: 'musteri@novatek.com',
        password: 'Musteri123!',
        role: 'customer',
        created_at: '2026-11-05 14:20:00',
      },
    ];

    const categories = [
      {
        id: 1,
        name: 'Laptoplar',
        slug: 'laptoplar',
        description: 'Yüksek performanslı iş, stüdyo ve oyuncu dizüstü bilgisayarları.',
      },
      {
        id: 2,
        name: 'Akıllı Telefonlar',
        slug: 'telefonlar',
        description: 'Amiral gemisi kameralı ve katlanabilir yeni nesil 5G akıllı telefonlar.',
      },
      {
        id: 3,
        name: 'Ses & Kulaklık',
        slug: 'ses-kulaklik',
        description: 'Aktif gürültü engelleme özellikli stüdyo kulaklıklar ve kablosuz ses sistemleri.',
      },
      {
        id: 4,
        name: 'Monitörler',
        slug: 'monitorler',
        description: 'Renk doğruluğu yüksek 4K tasarım ve yüksek tazeleme hızlı oyuncu monitörleri.',
      },
      {
        id: 5,
        name: 'Giyilebilir Teknoloji',
        slug: 'giyilebilir',
        description: 'Titanyum akıllı saatler ve gelişmiş sağlık takip bileklikleri.',
      },
      {
        id: 6,
        name: 'Oyuncu Ekipmanları',
        slug: 'oyuncu-ekipmanlari',
        description: 'Mekanik klavyeler, ultra hafif kablosuz fareler ve rekabetçi çevre birimleri.',
      },
    ];

    const rawProducts = [
      {
        id: 1,
        category_id: 1,
        name: 'NovaBook Pro 16 M4',
        slug: 'novabook-pro-16-m4',
        brand: 'NOVATEK',
        price: 64999,
        old_price: 71999,
        stock: 12,
        is_featured: true,
        image_url: 'static/images/products/laptop-pro.png',
        description:
          '16 inç Mini-LED Liquid Retina XDR ekranı, yeni nesil M4 Pro mimarisi ve 22 saate varan pil ömrüyle yazılım geliştiriciler, video kurgucular ve yaratıcı profesyoneller için tasarlandı. CNC işlenmiş yekpare alüminyum gövde ile sessiz ve serin çalışma performansı sunar.',
        specs: {
          İşlemci: 'NOVATEK M4 Pro 14 Çekirdek',
          'Bellek (RAM)': '36 GB Birleşik Bellek',
          Depolama: '1 TB NVMe PCIe 4.0 SSD',
          Ekran: '16.2" 3456x2234 Mini-LED 120Hz',
          Batarya: '100 Wh (22 Saate Kadar)',
          Bağlantı: '3x Thunderbolt 5, HDMI 2.1, Wi-Fi 7',
          Ağırlık: '2.1 kg',
        },
        created_at: '2026-11-10 10:00:00',
      },
      {
        id: 2,
        category_id: 1,
        name: 'VoltGaming Blade 15 RTX',
        slug: 'voltgaming-blade-15-rtx',
        brand: 'VoltGaming',
        price: 58499,
        old_price: 63999,
        stock: 8,
        is_featured: true,
        image_url: 'static/images/products/laptop-gaming.png',
        description:
          'RTX 4070 ekran kartı, 240Hz QHD IPS paneli ve buhar odacıklı (Vapor Chamber) soğutma sistemiyle en ağır AAA oyunlarda bile kararlı kare hızları sunar. Mat siyah anodize kasa ve tuş başı RGB klavyesi ile hem arenada hem ofiste iddialı.',
        specs: {
          İşlemci: 'Intel Core i9-14900HX',
          'Ekran Kartı': 'NVIDIA GeForce RTX 4070 8GB (140W)',
          'Bellek (RAM)': '32 GB DDR5 5600MHz',
          Depolama: '1 TB Gen4 NVMe SSD',
          Ekran: '15.6" QHD (2560x1440) 240Hz %100 DCI-P3',
          Soğutma: 'Çift Fanlı Vapor Chamber',
          Ağırlık: '2.05 kg',
        },
        created_at: '2026-11-11 11:00:00',
      },
      {
        id: 3,
        category_id: 2,
        name: 'NovaPhone 16 Pro Max 256GB',
        slug: 'novaphone-16-pro-max-256gb',
        brand: 'NOVATEK',
        price: 54999,
        old_price: 59999,
        stock: 15,
        is_featured: true,
        image_url: 'static/images/products/phone-flagship.png',
        description:
          'Grade 5 titanyum çerçeve, 48 MP üçlü periskop kamera sistemi ve 5x optik yakınlaştırma ile profesyonel stüdyo kalitesini cebinize taşır. 4K 120fps Dolby Vision video kaydı ve 1-120Hz LTPO OLED ekranı ile her an akıcı deneyim.',
        specs: {
          Ekran: '6.9" LTPO Super AMOLED 120Hz',
          İşlemci: 'N16 Bionic 3nm Sekiz Çekirdek',
          Depolama: '256 GB UFS 4.0',
          Kamera: '48 MP Ana + 48 MP Ultra Geniş + 12 MP 5x Telefoto',
          Batarya: '4850 mAh + 45W Hızlı Şarj + MagCharge',
          Dayanıklılık: 'IP68 Su ve Toz Direnci, Titanyum Gövde',
        },
        created_at: '2026-11-12 09:30:00',
      },
      {
        id: 4,
        category_id: 2,
        name: 'AeroFold X 5G 512GB',
        slug: 'aerofold-x-5g-512gb',
        brand: 'AeroTech',
        price: 47999,
        old_price: null,
        stock: 6,
        is_featured: false,
        image_url: 'static/images/products/phone-fold.png',
        description:
          'Açıldığında 7.8 inçlik bir tablete dönüşen ultra ince katlanabilir gövde, sıfır boşluklu karbon fiber menteşe ve 512 GB yüksek hızlı depolama ile çoklu görev verimliliğini yeniden tanımlar. Aynı anda üç uygulamayı yan yana çalıştırın.',
        specs: {
          'İç Ekran': '7.8" Katlanabilir AMOLED 120Hz',
          'Kapak Ekranı': '6.4" AMOLED 120Hz',
          İşlemci: 'Snapdragon 8 Gen 3 for Fold',
          'Bellek / Depolama': '16 GB RAM / 512 GB',
          Menteşe: '300.000 Katlanma Testli Karbon Menteşe',
          Kalınlık: '4.9 mm (Açık) / 10.2 mm (Kapalı)',
        },
        created_at: '2026-11-13 12:15:00',
      },
      {
        id: 5,
        category_id: 3,
        name: 'SonicPro ANC Studio Kulaklık',
        slug: 'sonicpro-anc-studio-kulaklik',
        brand: 'SonicPro',
        price: 9499,
        old_price: 11299,
        stock: 24,
        is_featured: true,
        image_url: 'static/images/products/audio-anc.png',
        description:
          "40 mm berilyum kaplı dinamik sürücüler, 48 dB'e kadar uyarlanabilir aktif gürültü engelleme ve LDAC/aptX Lossless yüksek çözünürlüklü kablosuz ses desteği. Hafızalı protein deri kulak yastıklarıyla uzun uçuşlarda bile baskısız konfor sağlar.",
        specs: {
          Sürücü: '40 mm Berilyum Dinamik Sürücü',
          'Gürültü Engelleme': 'Hibrit Adaptif ANC (-48 dB)',
          'Codec Desteği': 'LDAC, aptX Adaptive, AAC, USB-C Kayıpsız',
          'Pil Ömrü': 'ANC Açık 45 Saat / Kapalı 65 Saat',
          Bağlantı: 'Bluetooth 5.4 Çoklu Cihaz + 3.5mm Jak',
          Ağırlık: '254 g',
        },
        created_at: '2026-11-14 14:00:00',
      },
      {
        id: 6,
        category_id: 3,
        name: 'AirPulse Pods 3 Pro',
        slug: 'airpulse-pods-3-pro',
        brand: 'AirPulse',
        price: 5299,
        old_price: 5999,
        stock: 30,
        is_featured: false,
        image_url: 'static/images/products/audio-buds.png',
        description:
          'Kompakt inci beyazı şarj kutusu, uzamsal ses takibi ve 6 mikrofonlu rüzgar kesici görüşme teknolojisiyle her ortamda kristal netliğinde ses sunar. Suya ve tere karşı IP54 koruması ile antrenmanlarınızda da yanınızda.',
        specs: {
          Sürücü: '11 mm Çift Mıknatıslı Dinamik',
          ANC: 'Akıllı Ortam Algılamalı ANC + Şeffaf Mod',
          'Pil Ömrü': 'Kulaklık 8 Saat / Kutu ile Toplam 36 Saat',
          Şarj: 'USB-C + Qi Kablosuz Şarj',
          Koruma: 'IP54 Toz ve Su Sıçraması Direnci',
        },
        created_at: '2026-11-15 10:30:00',
      },
      {
        id: 7,
        category_id: 4,
        name: 'PixelView 27" 4K IPS Studio',
        slug: 'pixelview-27-4k-ips-studio',
        brand: 'PixelView',
        price: 16799,
        old_price: 18999,
        stock: 10,
        is_featured: false,
        image_url: 'static/images/products/monitor-4k.png',
        description:
          'Fabrika çıkışlı Delta E < 1 renk kalibrasyonu, %99 Adobe RGB kapsamı ve tek kabloyla 96W güç aktarımı sunan USB-C bağlantısı ile tasarım stüdyoları için kusursuz netlik. Yükseklik, eğim ve pivot ayarlı fırçalanmış alüminyum stand ile tam ergonomi.',
        specs: {
          'Ekran Boyutu': '27 inç (3840x2160 4K UHD)',
          'Panel Tipi': 'IPS Black, 400 nit, HDR400',
          'Renk Gamı': '%99 DCI-P3, %99 Adobe RGB (Delta E < 1)',
          Bağlantılar: 'USB-C (96W PD), DisplayPort 1.4, 2x HDMI 2.1, USB Hub',
          Ergonomi: 'Pivot, Yükseklik (130mm), Tilt, Swivel',
        },
        created_at: '2026-11-16 11:45:00',
      },
      {
        id: 8,
        category_id: 4,
        name: 'CurveMax 34" WQHD 165Hz',
        slug: 'curvemax-34-wqhd-165hz',
        brand: 'CurveMax',
        price: 19499,
        old_price: 21999,
        stock: 5,
        is_featured: true,
        image_url: 'static/images/products/monitor-ultrawide.png',
        description:
          '1500R kavisli 21:9 ultra geniş ekranıyla hem simülasyon/FPS oyunlarında görüş alanınızı genişletin hem de birden fazla pencereyi yan yana yönetin. 165Hz yenileme hızı ve 1ms MPRT tepki süresiyle gölgelenmesiz akıcılık.',
        specs: {
          Ekran: '34 inç 21:9 WQHD (3440x1440) 1500R Kavisli',
          'Tazeleme / Tepki': '165Hz / 1ms MPRT',
          Senkronizasyon: 'AMD FreeSync Premium Pro & G-Sync Uyumlu',
          Kontrast: '3500:1 Statik Kontrast (VA Quantum Dot)',
          Bağlantılar: '2x DisplayPort 1.4, 2x HDMI 2.0, Kulaklık Çıkışı',
        },
        created_at: '2026-11-17 15:20:00',
      },
      {
        id: 9,
        category_id: 5,
        name: 'ChronoTech Watch Ultra Titanium',
        slug: 'chronotech-watch-ultra-titanium',
        brand: 'ChronoTech',
        price: 14299,
        old_price: 15999,
        stock: 14,
        is_featured: true,
        image_url: 'static/images/products/watch-ultra.png',
        description:
          'Havacılık sınıfı titanyum kasa, safir kristal cam, çift frekanslı L1+L5 GPS ve 100 metre su geçirmezlik sertifikasıyla ekstrem doğa koşullarına hazır. 7/24 EKG, SpO2, uyku evresi ve toparlanma analiziyle sağlığınızı hassas şekilde takip eder.',
        specs: {
          Kasa: '49 mm Grade 5 Titanyum + Safir Cam',
          Ekran: '1.92" LTPO OLED (3000 nit Tepe Parlaklık)',
          Konum: 'Çift Bant GPS (L1 + L5), Pusula, Altimetre',
          'Pil Ömrü': 'Normal Kullanım 72 Saat / Düşük Güç 7 Gün',
          'Suya Dayanıklılık': '10 ATM / EN13319 Dalış Sertifikalı',
        },
        created_at: '2026-11-18 09:10:00',
      },
      {
        id: 10,
        category_id: 5,
        name: 'PulseBand Fit Pro AMOLED',
        slug: 'pulseband-fit-pro-amol',
        brand: 'PulseBand',
        price: 3499,
        old_price: 4199,
        stock: 22,
        is_featured: false,
        image_url: 'static/images/products/watch-band.png',
        description:
          "Yalnızca 19 gram ağırlığındaki zarif obsidyen gövdesinde 1.62 inç 60Hz AMOLED ekran, 120'den fazla spor modu ve 14 güne kadar kesintisiz pil ömrü barındırır. Günlük adım, kalp ritmi ve stres takibini zahmetsizleştirir.",
        specs: {
          Ekran: '1.62" AMOLED 60Hz Her Zaman Açık',
          Sensörler: 'Optik Nabız, SpO2, 6 Eksenli İvmeölçer',
          'Pil Ömrü': '14 Güne Kadar',
          'Su Direnci': '5 ATM (50 Metre Yüzme Uygun)',
          Ağırlık: '19 g (Kayış Hariç)',
        },
        created_at: '2026-11-19 16:00:00',
      },
      {
        id: 11,
        category_id: 6,
        name: 'MechCore 75% Alüminyum Klavye',
        slug: 'mechcore-75-aluminyum-klavye',
        brand: 'MechCore',
        price: 4699,
        old_price: 5299,
        stock: 18,
        is_featured: false,
        image_url: 'static/images/products/gaming-keyboard.png',
        description:
          "CNC kesim dolu alüminyum gövde, Gasket Mount iç yapı ve önceden yağlanmış (pre-lubed) lineer mekanik switch'lerle tok ve tatmin edici yazım hissi. Hot-swap soketler, PBT tuş kapakları ve üç modlu bağlantı (2.4GHz / Bluetooth / USB-C) ile tam özelleştirme.",
        specs: {
          Dizilim: '%75 Kompakt (82 Tuş + Döner Ses Kontrolü)',
          Gövde: 'CNC Anodize Alüminyum + Gasket Mount',
          Switch: 'MechCore Linear Pro (Hot-Swap 5-Pin)',
          'Tuş Kapakları': 'Double-Shot PBT',
          Bağlantı: '2.4GHz (1000Hz) / Bluetooth 5.1 / USB-C',
          Batarya: '4000 mAh',
        },
        created_at: '2026-11-20 13:00:00',
      },
      {
        id: 12,
        category_id: 6,
        name: 'HyperGlide Pro 8K Kablosuz Mouse',
        slug: 'hyperglide-pro-8k-kablosuz-mouse',
        brand: 'HyperGlide',
        price: 3199,
        old_price: 3799,
        stock: 20,
        is_featured: false,
        image_url: 'static/images/products/gaming-mouse.png',
        description:
          'Yalnızca 49 gram ultra hafif simetrik gövde, PAW3950 amiral gemisi optik sensör ve gerçek 8000Hz kablosuz yoklama hızı ile milisaniyelerin belirleyici olduğu turnuvalar için üretildi. PTFE kaydırma ayakları ve optik mikro anahtarlarla sıfır çift tıklama gecikmesi.',
        specs: {
          Sensör: 'PAW3950 Pro (30.000 DPI, 750 IPS)',
          'Yoklama Hızı': '8000 Hz Kablosuz (8K Dongle Dahil)',
          Ağırlık: '49 g Ultra Hafif Deliksiz Kasa',
          Anahtarlar: 'Omron Optik Mikro Switch (90M Tıklama)',
          'Pil Ömrü': "1000Hz'de 80 Saat",
        },
        created_at: '2026-11-21 17:30:00',
      },
      {
        id: 13,
        category_id: 1,
        name: 'AeroBook Air 14 OLED',
        slug: 'aerobook-air-14-oled',
        brand: 'NOVATEK',
        price: 42999,
        old_price: 46999,
        stock: 16,
        is_featured: false,
        image_url: 'static/images/products/laptop-air.png',
        description:
          'Sadece 1.18 kg ağırlığındaki şampanya-gümüş magnezyum-alüminyum gövdesiyle mobil profesyoneller için üretildi. 14 inç 2.8K 120Hz OLED ekranı, fansız sessiz soğutma mimarisi ve 18 saatlik pil ömrüyle gün boyu yanınızda.',
        specs: {
          İşlemci: 'NOVATEK M4 10 Çekirdek',
          'Bellek (RAM)': '16 GB LPDDR5X',
          Depolama: '512 GB NVMe PCIe 4.0 SSD',
          Ekran: '14.0" 2880x1800 OLED 120Hz %100 DCI-P3',
          Batarya: '72 Wh (18 Saate Kadar)',
          Bağlantı: '2x Thunderbolt 4, USB-A, Wi-Fi 6E',
          Ağırlık: '1.18 kg',
        },
        created_at: '2026-11-22 09:00:00',
      },
      {
        id: 14,
        category_id: 1,
        name: 'WorkStation Z16 Studio RTX',
        slug: 'workstation-z16-studio-rtx',
        brand: 'NovaWork',
        price: 78999,
        old_price: 84999,
        stock: 4,
        is_featured: true,
        image_url: 'static/images/products/laptop-studio.png',
        description:
          '3D modelleme, yerel yapay zeka eğitimi ve 8K renk derecelendirme iş yükleri için ISV sertifikalı mobil iş istasyonu. 64 GB ECC destekli bellek, RTX 4080 Studio GPU ve Pantone onaylı 4K OLED dokunmatik panel bir arada.',
        specs: {
          İşlemci: 'Intel Core Ultra 9 185H',
          'Ekran Kartı': 'NVIDIA GeForce RTX 4080 12GB Studio',
          'Bellek (RAM)': '64 GB DDR5 5600MHz',
          Depolama: '2 TB NVMe RAID0 SSD',
          Ekran: '16.0" 3840x2400 OLED Pantone Onaylı',
          Bağlantı: '2x Thunderbolt 4, SD Express, RJ-45 2.5G',
          Ağırlık: '2.25 kg',
        },
        created_at: '2026-11-22 10:30:00',
      },
      {
        id: 15,
        category_id: 2,
        name: 'NovaPhone 16 Air 128GB',
        slug: 'novaphone-16-air-128gb',
        brand: 'NOVATEK',
        price: 38499,
        old_price: 41999,
        stock: 21,
        is_featured: false,
        image_url: 'static/images/products/phone-air.png',
        description:
          'Yalnızca 5.6 mm inceliği ve buzul mavisi seramik-cam arka yüzeyiyle şıklığı ve ergonomiyi ön planda tutan 5G akıllı telefon. 48 MP optik sabitlenmiş ana kamera ve gün boyu yeten akıllı enerji yönetimiyle akıcı günlük kullanım.',
        specs: {
          Ekran: '6.5" OLED 120Hz HDR10+',
          İşlemci: 'N16 4nm Altı Çekirdek',
          Depolama: '128 GB UFS 4.0',
          Kamera: '48 MP OIS Ana + 12 MP Ultra Geniş',
          Batarya: '4100 mAh + 35W Hızlı Şarj',
          'Kalınlık / Ağırlık': '5.6 mm / 149 g',
        },
        created_at: '2026-11-22 12:00:00',
      },
      {
        id: 16,
        category_id: 2,
        name: 'VoltEdge Gaming Phone 5G',
        slug: 'voltedge-gaming-phone-5g',
        brand: 'VoltGaming',
        price: 44999,
        old_price: 48999,
        stock: 9,
        is_featured: false,
        image_url: 'static/images/products/phone-gaming.png',
        description:
          '165Hz AMOLED e-spor ekranı, ultrasonik omuz tetik tuşları ve aktif grafen-buhar odacıklı soğutmasıyla mobil oyunlarda kesintisiz 120fps performans. Çift USB-C portu sayesinde şarj ederken bile ellerinizi rahatsız etmez.',
        specs: {
          Ekran: '6.8" AMOLED 165Hz (960Hz Dokunma Örnekleme)',
          İşlemci: 'Snapdragon 8 Elite (3nm)',
          'Bellek / Depolama': '16 GB LPDDR5X / 512 GB',
          Batarya: '6000 mAh + 80W Bypass Şarj',
          Kontrol: 'Çift Ultrasonik Omuz Tetik Tuşu',
          Ses: 'Çift Simetrik Stereo Hoparlör + 3.5mm Jak',
        },
        created_at: '2026-11-22 13:30:00',
      },
      {
        id: 17,
        category_id: 3,
        name: 'StudioWave Hi-Res Masaüstü Hoparlör',
        slug: 'studiowave-hi-res-masaustu-hoparlor',
        brand: 'SonicPro',
        price: 12999,
        old_price: 14499,
        stock: 11,
        is_featured: false,
        image_url: 'static/images/products/audio-speaker.png',
        description:
          'Mat antrasit akustik gövde, fırçalanmış alüminyum ön panel ve çift Class-D amplifikatör ile masanızda stüdyo monitörü netliğinde sahne genişliği. USB-C DAC, Bluetooth 5.3 LDAC ve TRS dengeli girişlerle tüm kurulumlara hazır.',
        specs: {
          'Güç Çıkışı': '2x 50W RMS Bi-Amp Class-D',
          Sürücüler: '4" Kevlar Woofer + 1" İpek Dome Tweeter',
          'Frekans Tepkisi': '42 Hz – 40 kHz (Hi-Res Audio)',
          Girişler: 'USB-C (24-bit/192kHz DAC), TRS, AUX, BT 5.3 LDAC',
          Gövde: 'Titreşim Önleyici MDF + Fırçalanmış Alüminyum',
        },
        created_at: '2026-11-22 14:45:00',
      },
      {
        id: 18,
        category_id: 3,
        name: 'ClearCast USB-C Stüdyo Mikrofon',
        slug: 'clearcast-usb-c-studyo-mikrofon',
        brand: 'SonicPro',
        price: 6899,
        old_price: 7699,
        stock: 17,
        is_featured: false,
        image_url: 'static/images/products/audio-mic.png',
        description:
          'Podcast, canlı yayın ve vokal kayıtları için 25 mm altın kaplama kondansatör kapsül ve dahili DSP gürültü filtresi. Dokunmatik sessize alma düğmesi, sıfır gecikmeli kulaklık monitör çıkışı ve ağır metal masa standı kutudan çıktığı anda kullanıma hazır.',
        specs: {
          Kapsül: '25 mm Kondansatör (Kardioid / Çok Yönlü)',
          Örnekleme: '24-bit / 192 kHz Stüdyo Kalitesi',
          'Frekans Tepkisi': '20 Hz – 20 kHz',
          Kontroller: 'Kazanç (Gain), Kulaklık Ses, Dokunmatik Mute',
          Bağlantı: 'USB-C + 3.5mm Sıfır Gecikmeli Monitör',
        },
        created_at: '2026-11-22 16:00:00',
      },
      {
        id: 19,
        category_id: 4,
        name: 'ProColor 32" 6K Referans Monitör',
        slug: 'procolor-32-6k-referans-monitor',
        brand: 'PixelView',
        price: 34999,
        old_price: 38999,
        stock: 6,
        is_featured: true,
        image_url: 'static/images/products/monitor-6k.png',
        description:
          '32 inç 6K (6016x3384) Retina çözünürlük, Nano-Matte yansıma önleyici cam ve 600 nit HDR parlaklıkla sinema post-prodüksiyonu ve üst düzey mühendislik için üretildi. Thunderbolt 4 üzerinden 98W şarj ve papatya dizilimi (daisy-chain) desteği sunar.',
        specs: {
          'Ekran Boyutu': '32 inç 6K UHD+ (6016x3384)',
          Panel: 'IPS Black Nano-Matte, 600 nit, HDR600',
          'Renk Doğruluğu': '%99.8 DCI-P3, 10-bit (Delta E < 0.8)',
          Bağlantılar: '2x Thunderbolt 4 (98W PD), HDMI 2.1, DP 1.4',
          Stand: 'Anodize Alüminyum Yükseklik & Eğim Ayarlı',
        },
        created_at: '2026-11-22 17:15:00',
      },
      {
        id: 20,
        category_id: 4,
        name: 'SwiftPlay 24" 240Hz Esports IPS',
        slug: 'swiftplay-24-240hz-esports-ips',
        brand: 'CurveMax',
        price: 11499,
        old_price: 12999,
        stock: 19,
        is_featured: false,
        image_url: 'static/images/products/monitor-esports.png',
        description:
          'Turnuva standardı 24.5 inç Fast IPS paneli, gerçek 240Hz yenileme hızı ve 0.5ms GtG tepki süresiyle rekabetçi FPS oyuncularına sıfır hareket bulanıklığı sağlar. Kompakt köşeli ayak tasarımı klavye ve mouse pad için ekstra alan bırakır.',
        specs: {
          Ekran: '24.5 inç Full HD (1920x1080) Fast IPS',
          'Tazeleme / Tepki': '240Hz / 0.5ms GtG',
          Senkronizasyon: 'G-Sync Compatible & FreeSync Premium',
          'Parlaklık / Renk': '400 nit, %99 sRGB, Siyah Dengeleyici',
          Ergonomi: '130mm Yükseklik, Pivot, -5°/+20° Eğim',
        },
        created_at: '2026-11-22 18:30:00',
      },
      {
        id: 21,
        category_id: 5,
        name: 'NovaWatch Classic 44mm Çelik',
        slug: 'novawatch-classic-44mm-celik',
        brand: 'ChronoTech',
        price: 9899,
        old_price: 10999,
        stock: 15,
        is_featured: false,
        image_url: 'static/images/products/watch-classic.png',
        description:
          'Fırçalanmış 316L paslanmaz çelik yuvarlak kasa, döner kronograf çerçeve ve lacivert hakiki İtalyan deri kayış ile klasik saat zarafetini akıllı bildirimler, NFC ödeme ve gelişmiş kalp sağlığı takibiyle buluşturur.',
        specs: {
          'Kasa & Kayış': '44 mm 316L Paslanmaz Çelik + Lacivert Deri Kayış',
          Ekran: '1.47" Yuvarlak AMOLED Safir Cam',
          Sağlık: 'EKG, Nabız, Stres & Uyku Analizi',
          'Pil Ömrü': '5 Güne Kadar + Hızlı Manyetik Şarj',
          'Su Direnci': '5 ATM (50 Metre)',
        },
        created_at: '2026-11-22 19:45:00',
      },
      {
        id: 22,
        category_id: 5,
        name: 'SmartRing Horizon Titanyum',
        slug: 'smartring-horizon-titanyum',
        brand: 'PulseBand',
        price: 8499,
        old_price: null,
        stock: 13,
        is_featured: true,
        image_url: 'static/images/products/watch-ring.png',
        description:
          'Ekran dikkat dağıtıcısı olmadan yalnızca 3.2 gramlık fırçalanmış Grade 5 titanyum yüzük formunda 7/24 uyku kalitesi, kalp hızı değişkenliği (HRV), vücut ısısı ve hazırlık skoru takibi. Şık taşınabilir şarj kutusuyla tek şarjda 7 gün kesintisiz.',
        specs: {
          Malzeme: 'Grade 5 Fırçalanmış Titanyum (PVD Kaplama)',
          Sensörler: 'Kızılötesi PPG, NTC Sıcaklık, 3D İvmeölçer',
          'Pil Ömrü': '7 Gün (Şarj Kutusu ile 30 Gün)',
          'Su Dayanıklılık': '10 ATM (100 Metre)',
          Ağırlık: '2.8 – 3.4 g (Numaraya Göre)',
        },
        created_at: '2026-11-22 21:00:00',
      },
      {
        id: 23,
        category_id: 6,
        name: 'ProAim Kablosuz Oyun Kontrolcüsü',
        slug: 'proaim-kablosuz-oyun-kontrolcusu',
        brand: 'HyperGlide',
        price: 3899,
        old_price: 4399,
        stock: 25,
        is_featured: false,
        image_url: 'static/images/products/gaming-controller.png',
        description:
          'Drift sorununu tarihe gömen Hall-Effect manyetik analog çubuklar, tetik kilidi anahtarları ve arkada 4 adet programlanabilir metal pedal ile PC ve konsollarda milimetrik nişan hassasiyeti. 1000Hz düşük gecikmeli 2.4GHz alıcı kutuya dahildir.',
        specs: {
          'Analog Çubuk': 'Hall-Effect Manyetik (Sıfır Drift)',
          Tetikler: 'Kademeli Hair-Trigger Kilitli Hall Tetik',
          'Arka Tuşlar': '4x Programlanabilir Metal Pedal',
          Bağlantı: '2.4GHz (1000Hz), Bluetooth 5.2, USB-C',
          Batarya: '1200 mAh (28 Saat Pil Ömrü)',
        },
        created_at: '2026-11-23 10:00:00',
      },
      {
        id: 24,
        category_id: 6,
        name: 'ZeroLag 7.1 Kablosuz Oyuncu Kulaklığı',
        slug: 'zerolag-7-1-kablosuz-oyuncu-kulakligi',
        brand: 'MechCore',
        price: 5799,
        old_price: 6499,
        stock: 14,
        is_featured: false,
        image_url: 'static/images/products/gaming-headset.png',
        description:
          '12 ms ultra düşük gecikmeli 2.4GHz kablosuz bağlantı + eşzamanlı Bluetooth desteği, 50 mm neodim sürücüler ve çıkarılabilir gürültü engelleyici boom mikrofon. Nefes alan soğutucu kumaş kulak pedleriyle uzun turnuva maratonlarında serin kalın.',
        specs: {
          Sürücü: '50 mm Neodim + Uzamsal 7.1 Ses',
          Kablosuz: '2.4GHz (12ms) + Eşzamanlı Bluetooth 5.3',
          Mikrofon: 'Çıkarılabilir Kardioid AI Gürültü Engelleyici',
          'Pil Ömrü': '60 Saate Kadar (USB-C Hızlı Şarj)',
          Ağırlık: '268 g',
        },
        created_at: '2026-11-23 11:30:00',
      },
    ];

    const reviews = [
      {
        id: 1,
        product_id: 1,
        user_id: 2,
        user_name: 'Ahmet Yılmaz',
        rating: 5,
        comment:
          '4K ProRes kurgularda bile fan sesi neredeyse hiç duyulmuyor. Ekran parlaklığı ve pil süresi iş akışımı tamamen değiştirdi.',
        created_at: '2026-11-25 11:10:00',
      },
      {
        id: 2,
        product_id: 2,
        user_id: null,
        user_name: 'Emre Demir',
        rating: 5,
        comment:
          "Cyberpunk ve Valorant'ta 240Hz ekranın akıcılığı muazzam. Kasa malzemesi çok tok, plastik hissi yok.",
        created_at: '2026-11-26 14:40:00',
      },
      {
        id: 3,
        product_id: 3,
        user_id: 2,
        user_name: 'Ahmet Yılmaz',
        rating: 5,
        comment:
          'Titanyum kasa beklediğimden çok daha hafif. 5x telefoto kamerasıyla gece çekimleri bile net çıkıyor.',
        created_at: '2026-11-27 09:20:00',
      },
      {
        id: 4,
        product_id: 4,
        user_id: null,
        user_name: 'Selin Kaya',
        rating: 4,
        comment:
          'İnce menteşe tasarımı harika, kat izi gün ışığında bile zor fark ediliyor. Çoklu ekran çalışmak büyük konfor.',
        created_at: '2026-11-28 16:05:00',
      },
      {
        id: 5,
        product_id: 5,
        user_id: null,
        user_name: 'Mert Aksoy',
        rating: 5,
        comment:
          'Uçak ve metro gürültüsünü bıçak gibi kesiyor. Bas dengesi stüdyo referansına çok yakın, kulakları sıkmıyor.',
        created_at: '2026-11-29 12:30:00',
      },
      {
        id: 6,
        product_id: 6,
        user_id: null,
        user_name: 'Zeynep Arslan',
        rating: 4,
        comment:
          'Rüzgarlı havada telefon görüşmelerinde karşı taraf sesimin çok net geldiğini söyledi. Şarj kutusu cebe rahat sığıyor.',
        created_at: '2026-11-30 18:15:00',
      },
      {
        id: 7,
        product_id: 7,
        user_id: null,
        user_name: 'Burak Şahin',
        rating: 5,
        comment:
          'Tek USB-C kablosuyla laptopu hem şarj edip hem 4K görüntü almak masamı derledi topladı. Renkler baskı ile birebir.',
        created_at: '2026-12-01 10:50:00',
      },
      {
        id: 8,
        product_id: 8,
        user_id: null,
        user_name: 'Kaan Yıldız',
        rating: 5,
        comment:
          '34 inç kavisli ekranın görüş açısı yarış simülasyonlarında ve kod yazarken iki dosyayı yan yana açmada harika.',
        created_at: '2026-12-02 20:00:00',
      },
      {
        id: 9,
        product_id: 9,
        user_id: null,
        user_name: 'Deniz Çelik',
        rating: 5,
        comment:
          'Safir camda haftalarca dağ yürüyüşü sonrası tek bir çizik yok. Çift bant GPS ormanlık alanda bile sapmıyor.',
        created_at: '2026-12-03 08:45:00',
      },
      {
        id: 10,
        product_id: 10,
        user_id: null,
        user_name: 'Elif Koç',
        rating: 4,
        comment:
          'Kolda yokmuş gibi hafif ve ekranı güneş altında rahat okunuyor. Pilini iki haftada bir şarj etmek yetiyor.',
        created_at: '2026-12-04 17:10:00',
      },
      {
        id: 11,
        product_id: 11,
        user_id: null,
        user_name: 'Kerem Aydın',
        rating: 5,
        comment:
          "Gasket mount ve yağlı switch'ler sayesinde yazma sesi inanılmaz tok. Alüminyum gövdesi masada kaya gibi duruyor.",
        created_at: '2026-12-05 21:25:00',
      },
      {
        id: 12,
        product_id: 12,
        user_id: null,
        user_name: 'Tuna Özkan',
        rating: 5,
        comment:
          '49 gram olduğuna inanamadım, kablosuz 8K dongle ile tepki süresi kabloludan farksız.',
        created_at: '2026-12-06 15:55:00',
      },
      {
        id: 13,
        product_id: 13,
        user_id: 2,
        user_name: 'Ahmet Yılmaz',
        rating: 5,
        comment:
          'Çantada taşındığını bile hissetmiyorsunuz. OLED ekranın siyah derinliği ve fansız sessizliği harika.',
        created_at: '2026-12-07 10:15:00',
      },
      {
        id: 14,
        product_id: 14,
        user_id: null,
        user_name: 'Sinan Karaca',
        rating: 5,
        comment:
          'Blender ve DaVinci Resolve render sürelerim yarıya düştü. 64 GB RAM ağır sahnelerde büyük rahatlık.',
        created_at: '2026-12-07 14:20:00',
      },
      {
        id: 15,
        product_id: 15,
        user_id: null,
        user_name: 'İrem Yalçın',
        rating: 4,
        comment:
          'İnanılmaz ince ve ele tam oturuyor, rengi gün ışığında çok zarif duruyor.',
        created_at: '2026-12-08 09:40:00',
      },
      {
        id: 16,
        product_id: 16,
        user_id: null,
        user_name: 'Arda Keskin',
        rating: 5,
        comment:
          'Omuz tetik tuşları ve bypass şarj özelliği sayesinde uzun oyun seanslarında telefon hiç ısınmıyor.',
        created_at: '2026-12-08 18:10:00',
      },
      {
        id: 17,
        product_id: 17,
        user_id: null,
        user_name: 'Cemre Polat',
        rating: 5,
        comment:
          'Küçük boyutuna rağmen alt frekanslar çok temiz. USB-C DAC üzerinden kayıpsız müzik dinlemek keyifli.',
        created_at: '2026-12-09 11:05:00',
      },
      {
        id: 18,
        product_id: 18,
        user_id: null,
        user_name: 'Oğuzhan Tekin',
        rating: 4,
        comment:
          'Klavye sesini arka planda gerçekten bastırıyor. Tak-çalıştır kurulumu çok pratik.',
        created_at: '2026-12-09 16:30:00',
      },
      {
        id: 19,
        product_id: 19,
        user_id: null,
        user_name: 'Melis Uçar',
        rating: 5,
        comment:
          '6K çözünürlükte metin keskinliği ve Nano-Matte kaplama gün boyu stüdyo ışığında göz yormuyor.',
        created_at: '2026-12-10 13:25:00',
      },
      {
        id: 20,
        product_id: 20,
        user_id: null,
        user_name: 'Berkay Tunç',
        rating: 5,
        comment:
          "CS2'de 240Hz ve 0.5ms tepki farkı anında hissediliyor, renkleri de TN paneller gibi soluk değil.",
        created_at: '2026-12-10 20:50:00',
      },
      {
        id: 21,
        product_id: 21,
        user_id: null,
        user_name: 'Hakan Soylu',
        rating: 4,
        comment:
          'Takım elbiseyle de spor kıyafetle de çok şık duruyor. Çelik kasa çizilmelere karşı oldukça dirençli.',
        created_at: '2026-12-11 08:30:00',
      },
      {
        id: 22,
        product_id: 22,
        user_id: null,
        user_name: 'Defne Akın',
        rating: 5,
        comment:
          'Gece kolumda saatle uyumayı sevmediğim için aldım, uyku ve nabız verileri çok tutarlı.',
        created_at: '2026-12-11 19:15:00',
      },
      {
        id: 23,
        product_id: 23,
        user_id: null,
        user_name: 'Yusuf Erdem',
        rating: 5,
        comment:
          'Hall-Effect analoglar ölü bölgede bile sıfır kayma yapıyor, arka pedallara makro atamak çok kullanışlı.',
        created_at: '2026-12-12 15:40:00',
      },
      {
        id: 24,
        product_id: 24,
        user_id: null,
        user_name: 'Eren Başar',
        rating: 4,
        comment:
          "Hem PC dongle'ına hem telefona aynı anda bağlı kalabilmek oyun ortasında arama gelince çok işe yarıyor.",
        created_at: '2026-12-12 22:00:00',
      },
    ];

    const products = rawProducts.map((p) => {
      const pRevs = reviews.filter((r) => r.product_id === p.id);
      const count = pRevs.length;
      const avg =
        count > 0
          ? Math.round((pRevs.reduce((s, r) => s + r.rating, 0) / count) * 10) / 10
          : 0;
      return { ...p, rating: avg, review_count: count };
    });

    const orders = [
      {
        id: 1,
        order_code: 'NVT-2026-1001',
        user_id: 2,
        customer_name: 'Ahmet Yılmaz',
        email: 'musteri@novatek.com',
        phone: '0532 410 22 88',
        address: 'Bağdat Caddesi No: 214 Daire: 6, Kadıköy',
        city: 'İstanbul',
        payment_last4: '4242',
        coupon_code: 'NOVATEK10',
        subtotal: 12698.0,
        shipping: 0.0,
        discount: 1269.8,
        total: 11428.2,
        status: 'Teslim Edildi',
        created_at: '2026-12-01 13:45:00',
        items: [
          {
            id: 1,
            order_id: 1,
            product_id: 5,
            product_name: 'SonicPro ANC Studio Kulaklık',
            image_url: 'static/images/products/audio-anc.png',
            unit_price: 9499,
            quantity: 1,
          },
          {
            id: 2,
            order_id: 1,
            product_id: 12,
            product_name: 'HyperGlide Pro 8K Kablosuz Mouse',
            image_url: 'static/images/products/gaming-mouse.png',
            unit_price: 3199,
            quantity: 1,
          },
        ],
      },
      {
        id: 2,
        order_code: 'NVT-2026-1002',
        user_id: 2,
        customer_name: 'Ahmet Yılmaz',
        email: 'musteri@novatek.com',
        phone: '0532 410 22 88',
        address: 'Bağdat Caddesi No: 214 Daire: 6, Kadıköy',
        city: 'İstanbul',
        payment_last4: '8819',
        coupon_code: null,
        subtotal: 4699.0,
        shipping: 0.0,
        discount: 0.0,
        total: 4699.0,
        status: 'Kargoda',
        created_at: '2026-12-10 10:15:00',
        items: [
          {
            id: 3,
            order_id: 2,
            product_id: 11,
            product_name: 'MechCore 75% Alüminyum Klavye',
            image_url: 'static/images/products/gaming-keyboard.png',
            unit_price: 4699,
            quantity: 1,
          },
        ],
      },
    ];

    return {
      users,
      categories,
      products,
      reviews,
      orders,
      nextIds: {
        users: 3,
        products: 25,
        reviews: 25,
        orders: 3,
        order_items: 4,
      },
    };
  }

  function loadDb() {
    try {
      const raw = localStorage.getItem(DB_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.products) && Array.isArray(parsed.categories)) {
          return parsed;
        }
      }
    } catch (_err) {
      // Fallback to fresh seed
    }
    const seed = createSeedDb();
    saveDb(seed);
    return seed;
  }

  function saveDb(db) {
    try {
      localStorage.setItem(DB_KEY, JSON.stringify(db));
    } catch (_err) {
      // Ignore quota errors
    }
  }

  function getSessionUserId() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? Number(raw) : null;
    } catch (_err) {
      return null;
    }
  }

  function setSessionUserId(uid) {
    try {
      if (uid === null || uid === undefined) {
        localStorage.removeItem(SESSION_KEY);
      } else {
        localStorage.setItem(SESSION_KEY, String(uid));
      }
    } catch (_err) {
      // ignore
    }
  }

  function serializeUser(u) {
    if (!u) return null;
    return {
      id: u.id,
      full_name: u.full_name,
      email: u.email,
      role: u.role,
      created_at: u.created_at,
    };
  }

  function currentUser(db) {
    const uid = getSessionUserId();
    if (!uid) return null;
    const found = db.users.find((u) => u.id === uid);
    if (!found) {
      setSessionUserId(null);
      return null;
    }
    return found;
  }

  function enrichProduct(db, p) {
    const cat = db.categories.find((c) => c.id === p.category_id);
    return {
      ...clone(p),
      category_name: cat ? cat.name : '',
      category_slug: cat ? cat.slug : '',
      is_featured: Boolean(p.is_featured),
    };
  }

  function evaluateCoupon(code, subtotal) {
    const normCode = String(code || '').trim().toUpperCase();
    if (!normCode) {
      return { valid: false, code: '', discount: 0, description: '', error: 'Kupon kodu boş olamaz.' };
    }
    if (normCode === 'NOVATEK10') {
      const discount = Math.round(subtotal * 0.1 * 100) / 100;
      return {
        valid: true,
        code: normCode,
        discount,
        description: '%10 NOVATEK indirimi uygulandı.',
        error: '',
      };
    }
    if (normCode === 'HOSGELDIN500') {
      if (subtotal < 5000) {
        return {
          valid: false,
          code: normCode,
          discount: 0,
          description: '',
          error: 'HOSGELDIN500 kuponu en az 5.000 ₺ sepet tutarında geçerlidir.',
        };
      }
      return {
        valid: true,
        code: normCode,
        discount: 500.0,
        description: '500 ₺ hoş geldin indirimi uygulandı.',
        error: '',
      };
    }
    return { valid: false, code: normCode, discount: 0, description: '', error: 'Geçersiz kupon kodu.' };
  }

  function uniqueProductSlug(db, baseText, excludeId = null) {
    const base = slugify(baseText);
    let candidate = base;
    let suffix = 2;
    while (
      db.products.some((p) => p.slug === candidate && (excludeId === null || p.id !== excludeId))
    ) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }
    return candidate;
  }

  function nextOrderCode(db) {
    const maxId = db.orders.reduce((m, o) => Math.max(m, Number(o.id) || 0), 0);
    let seq = 1001 + maxId;
    while (db.orders.some((o) => o.order_code === `NVT-2026-${seq}`)) {
      seq += 1;
    }
    return `NVT-2026-${seq}`;
  }

  function recalculateProductRating(db, pid) {
    const prod = db.products.find((p) => p.id === pid);
    if (!prod) return;
    const revs = db.reviews.filter((r) => r.product_id === pid);
    prod.review_count = revs.length;
    prod.rating =
      revs.length > 0
        ? Math.round((revs.reduce((s, r) => s + Number(r.rating), 0) / revs.length) * 10) / 10
        : 0.0;
  }

  function parseSpecsInput(data, defaultSpecs = {}) {
    if (data.specs !== undefined && data.specs !== null) {
      if (typeof data.specs === 'object' && !Array.isArray(data.specs)) {
        return clone(data.specs);
      }
      if (typeof data.specs === 'string') {
        try {
          const parsed = JSON.parse(data.specs);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
        } catch (_err) {
          throw apiError('Teknik özellikler geçerli bir JSON olmalıdır.', 400);
        }
        throw apiError('Teknik özellikler JSON nesnesi olmalıdır.', 400);
      }
      throw apiError('Teknik özellikler formatı geçersiz.', 400);
    }
    if (data.specs_json !== undefined && data.specs_json !== null) {
      if (typeof data.specs_json === 'object' && !Array.isArray(data.specs_json)) {
        return clone(data.specs_json);
      }
      if (typeof data.specs_json === 'string') {
        try {
          const parsed = JSON.parse(data.specs_json.trim() || '{}');
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
        } catch (_err) {
          throw apiError('specs_json geçerli bir JSON olmalıdır.', 400);
        }
        throw apiError('specs_json bir JSON nesnesi olmalıdır.', 400);
      }
    }
    return clone(defaultSpecs);
  }

  function stripLeadingStaticSlash(url) {
    const s = String(url || '').trim();
    if (s.startsWith('/static/')) return s.slice(1);
    return s;
  }

  function requireAdmin(db) {
    const u = currentUser(db);
    if (!u || u.role !== 'admin') {
      throw apiError('Bu işlem için yönetici yetkisi gerekiyor.', 403);
    }
    return u;
  }

  const LocalAPI = {
    async getMe() {
      const db = loadDb();
      return { user: serializeUser(currentUser(db)) };
    },

    async login(payload = {}) {
      const db = loadDb();
      const email = String(payload.email || '').trim().toLowerCase();
      const password = String(payload.password || '');
      if (!email || !password) {
        throw apiError('E-posta ve şifre gereklidir.', 400);
      }
      const user = db.users.find(
        (u) => u.email.toLowerCase() === email && u.password === password
      );
      if (!user) {
        throw apiError('E-posta veya şifre hatalı.', 401);
      }
      setSessionUserId(user.id);
      return { user: serializeUser(user) };
    },

    async register(payload = {}) {
      const db = loadDb();
      const full_name = String(payload.full_name || '').trim();
      const email = String(payload.email || '').trim().toLowerCase();
      const password = String(payload.password || '');

      if (full_name.length < 2) {
        throw apiError('Ad soyad en az 2 karakter olmalıdır.', 400);
      }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        throw apiError('Geçerli bir e-posta adresi giriniz.', 400);
      }
      if (password.length < 6) {
        throw apiError('Şifre en az 6 karakter olmalıdır.', 400);
      }
      if (db.users.some((u) => u.email.toLowerCase() === email)) {
        throw apiError('Bu e-posta adresi ile kayıtlı bir hesap zaten var.', 409);
      }

      const newUser = {
        id: db.nextIds.users++,
        full_name,
        email,
        password,
        role: 'customer',
        created_at: utcNowStr(),
      };
      db.users.push(newUser);
      saveDb(db);
      setSessionUserId(newUser.id);
      return { user: serializeUser(newUser) };
    },

    async logout() {
      setSessionUserId(null);
      return { ok: true };
    },

    async getCategories() {
      const db = loadDb();
      const categories = db.categories.map((c) => ({
        ...clone(c),
        product_count: db.products.filter((p) => p.category_id === c.id).length,
      }));
      return { categories };
    },

    async getProducts(params = {}) {
      const db = loadDb();
      const category = String(params.category || '').trim();
      const q = String(params.q || '').trim();
      const minPriceRaw = params.min_price !== undefined && params.min_price !== null ? String(params.min_price).trim() : '';
      const maxPriceRaw = params.max_price !== undefined && params.max_price !== null ? String(params.max_price).trim() : '';
      const sort = String(params.sort || 'featured').trim();
      const inStockRaw = String(params.in_stock ?? '').trim().toLowerCase();

      let list = db.products.map((p) => enrichProduct(db, p));

      if (category && !['all', 'tumu'].includes(category.toLowerCase())) {
        if (/^\d+$/.test(category)) {
          const cid = Number(category);
          list = list.filter((p) => p.category_id === cid);
        } else {
          list = list.filter((p) => p.category_slug === category);
        }
      }

      if (minPriceRaw !== '') {
        const minPrice = Number(minPriceRaw);
        if (Number.isNaN(minPrice)) throw apiError('min_price geçerli bir sayı olmalıdır.', 400);
        list = list.filter((p) => Number(p.price) >= minPrice);
      }

      if (maxPriceRaw !== '') {
        const maxPrice = Number(maxPriceRaw);
        if (Number.isNaN(maxPrice)) throw apiError('max_price geçerli bir sayı olmalıdır.', 400);
        list = list.filter((p) => Number(p.price) <= maxPrice);
      }

      if (['1', 'true', 'yes', 'evet'].includes(inStockRaw)) {
        list = list.filter((p) => Number(p.stock) > 0);
      }

      if (q) {
        const needle = normalizeTurkish(q);
        list = list.filter(
          (p) =>
            normalizeTurkish(p.name).includes(needle) ||
            normalizeTurkish(p.brand).includes(needle) ||
            normalizeTurkish(p.description).includes(needle) ||
            normalizeTurkish(p.category_name).includes(needle)
        );
      }

      const sorters = {
        featured: (a, b) =>
          Number(b.is_featured) - Number(a.is_featured) ||
          Number(b.rating) - Number(a.rating) ||
          a.id - b.id,
        price_asc: (a, b) => Number(a.price) - Number(b.price) || a.id - b.id,
        price_desc: (a, b) => Number(b.price) - Number(a.price) || a.id - b.id,
        rating: (a, b) =>
          Number(b.rating) - Number(a.rating) ||
          Number(b.review_count) - Number(a.review_count) ||
          a.id - b.id,
        newest: (a, b) =>
          String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id,
      };
      list.sort(sorters[sort] || sorters.featured);

      return { products: list };
    },

    async getProductDetail(id) {
      const db = loadDb();
      const pid = Number(id);
      const prod = db.products.find((p) => p.id === pid);
      if (!prod) throw apiError('Ürün bulunamadı.', 404);

      const reviews = db.reviews
        .filter((r) => r.product_id === pid)
        .sort(
          (a, b) =>
            String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id
        )
        .map(clone);

      return {
        product: enrichProduct(db, prod),
        reviews,
      };
    },

    async postReview(productId, payload = {}) {
      const db = loadDb();
      const user = currentUser(db);
      if (!user) throw apiError('Değerlendirme yazmak için giriş yapmalısınız.', 401);

      const pid = Number(productId);
      const prod = db.products.find((p) => p.id === pid);
      if (!prod) throw apiError('Ürün bulunamadı.', 404);

      const rating = Number(payload.rating);
      if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        throw apiError('Puan 1 ile 5 arasında olmalıdır.', 400);
      }

      const comment = String(payload.comment || '').trim();
      if (comment.length < 3) {
        throw apiError('Yorum en az 3 karakter olmalıdır.', 400);
      }

      const newRev = {
        id: db.nextIds.reviews++,
        product_id: pid,
        user_id: user.id,
        user_name: user.full_name,
        rating,
        comment,
        created_at: utcNowStr(),
      };
      db.reviews.push(newRev);
      recalculateProductRating(db, pid);
      saveDb(db);

      return {
        review: clone(newRev),
        product: enrichProduct(db, prod),
      };
    },

    async validateCoupon(payload = {}) {
      const code = String(payload.code || '');
      const subtotal = Number(payload.subtotal ?? 0);
      if (Number.isNaN(subtotal) || subtotal < 0) {
        throw apiError('Geçersiz sepet tutarı.', 400);
      }
      const res = evaluateCoupon(code, subtotal);
      if (!res.valid) {
        throw apiError(res.error, 400);
      }
      return {
        valid: true,
        code: res.code,
        discount: res.discount,
        description: res.description,
      };
    },

    async createOrder(payload = {}) {
      const db = loadDb();
      const customer_name = String(payload.customer_name || '').trim();
      const email = String(payload.email || '').trim();
      const phone = String(payload.phone || '').trim();
      const city = String(payload.city || '').trim();
      const address = String(payload.address || '').trim();
      const couponRaw = String(payload.coupon_code || '').trim();

      if (!customer_name || !email || !phone || !city || !address) {
        throw apiError('Tüm teslimat bilgilerini eksiksiz doldurunuz.', 400);
      }
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        throw apiError('Geçerli bir e-posta adresi giriniz.', 400);
      }

      const cardDigits = String(payload.card_number || '').replace(/[\s-]+/g, '');
      if (!/^\d{16}$/.test(cardDigits)) {
        throw apiError('Kart numarası 16 haneli olmalıdır.', 400);
      }
      const payment_last4 = cardDigits.slice(-4);

      const cardExpiry = String(payload.card_expiry || '').replace(/\s+/g, '');
      if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(cardExpiry)) {
        throw apiError('Son kullanma tarihi AA/YY formatında olmalıdır.', 400);
      }

      const cardCvv = String(payload.card_cvv || '').trim();
      if (!/^\d{3,4}$/.test(cardCvv)) {
        throw apiError('CVV kodu 3 veya 4 haneli olmalıdır.', 400);
      }

      const rawItems = payload.items;
      if (!Array.isArray(rawItems) || rawItems.length === 0) {
        throw apiError('Sepetinizde en az bir ürün olmalıdır.', 400);
      }

      const merged = new Map();
      for (const entry of rawItems) {
        const pid = Number(entry && entry.product_id);
        const qty = Number(entry && entry.quantity);
        if (!Number.isInteger(pid) || !Number.isInteger(qty) || pid <= 0 || qty <= 0) {
          throw apiError('Geçersiz ürün ID veya adet.', 400);
        }
        merged.set(pid, (merged.get(pid) || 0) + qty);
      }

      const resolved = [];
      let subtotal = 0;
      for (const [pid, qty] of merged.entries()) {
        const prod = db.products.find((p) => p.id === pid);
        if (!prod) throw apiError(`Ürün bulunamadı (ID: ${pid}).`, 404);
        if (Number(prod.stock) < qty) {
          throw apiError(
            `'${prod.name}' için yeterli stok yok (Mevcut: ${prod.stock}).`,
            400
          );
        }
        subtotal += Number(prod.price) * qty;
        resolved.push([prod, qty]);
      }

      subtotal = Math.round(subtotal * 100) / 100;
      const shipping = subtotal >= FREE_SHIPPING_THRESHOLD ? 0.0 : SHIPPING_FEE;

      let appliedCoupon = null;
      let discount = 0.0;
      if (couponRaw) {
        const cRes = evaluateCoupon(couponRaw, subtotal);
        if (!cRes.valid) throw apiError(cRes.error, 400);
        appliedCoupon = cRes.code;
        discount = Math.min(cRes.discount, subtotal);
      }

      const total = Math.round(Math.max(0, subtotal + shipping - discount) * 100) / 100;
      const user = currentUser(db);
      const orderId = db.nextIds.orders++;
      const orderCode = nextOrderCode(db);
      const now = utcNowStr();

      const orderItems = resolved.map(([prod, qty]) => {
        prod.stock = Number(prod.stock) - qty;
        return {
          id: db.nextIds.order_items++,
          order_id: orderId,
          product_id: prod.id,
          product_name: prod.name,
          image_url: prod.image_url,
          unit_price: Number(prod.price),
          quantity: qty,
        };
      });

      const newOrder = {
        id: orderId,
        order_code: orderCode,
        user_id: user ? user.id : null,
        customer_name,
        email,
        phone,
        address,
        city,
        payment_last4,
        coupon_code: appliedCoupon,
        subtotal,
        shipping,
        discount,
        total,
        status: 'Hazırlanıyor',
        created_at: now,
        items: orderItems,
      };

      db.orders.push(newOrder);
      saveDb(db);
      return { order: clone(newOrder) };
    },

    async getMyOrders() {
      const db = loadDb();
      const user = currentUser(db);
      if (!user) throw apiError('Siparişlerinizi görüntülemek için giriş yapmalısınız.', 401);

      const orders = db.orders
        .filter((o) => o.user_id === user.id)
        .sort(
          (a, b) =>
            String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id
        )
        .map(clone);
      return { orders };
    },

    async adminGetStats() {
      const db = loadDb();
      requireAdmin(db);

      const total_revenue =
        Math.round(
          db.orders
            .filter((o) => o.status !== 'İptal Edildi')
            .reduce((s, o) => s + Number(o.total || 0), 0) * 100
        ) / 100;

      const low_stock_products = db.products
        .filter((p) => Number(p.stock) <= 10)
        .sort((a, b) => Number(a.stock) - Number(b.stock) || a.id - b.id)
        .map((p) => enrichProduct(db, p));

      const status_counts = {};
      VALID_ORDER_STATUSES.forEach((st) => {
        status_counts[st] = 0;
      });
      db.orders.forEach((o) => {
        status_counts[o.status] = (status_counts[o.status] || 0) + 1;
      });

      return {
        total_revenue,
        total_orders: db.orders.length,
        total_products: db.products.length,
        total_users: db.users.length,
        low_stock_products,
        status_counts,
      };
    },

    async adminGetOrders() {
      const db = loadDb();
      requireAdmin(db);
      const orders = db.orders
        .slice()
        .sort(
          (a, b) =>
            String(b.created_at).localeCompare(String(a.created_at)) || b.id - a.id
        )
        .map(clone);
      return { orders };
    },

    async adminUpdateOrderStatus(id, status) {
      const db = loadDb();
      requireAdmin(db);
      const oid = Number(id);
      const order = db.orders.find((o) => o.id === oid);
      if (!order) throw apiError('Sipariş bulunamadı.', 404);

      const normStatus = String(status || '').trim();
      if (!VALID_ORDER_STATUSES.includes(normStatus)) {
        throw apiError(
          `Geçersiz sipariş durumu. İzin verilenler: ${VALID_ORDER_STATUSES.join(', ')}`,
          400
        );
      }

      order.status = normStatus;
      saveDb(db);
      return { order: clone(order) };
    },

    async adminCreateProduct(payload = {}) {
      const db = loadDb();
      requireAdmin(db);

      const name = String(payload.name || '').trim();
      const brand = String(payload.brand || '').trim();
      const description = String(payload.description || '').trim();
      const image_url = stripLeadingStaticSlash(
        payload.image_url || 'static/images/products/laptop-pro.png'
      );
      const is_featured = Boolean(payload.is_featured);

      if (!name || !brand) throw apiError('Ürün adı ve marka zorunludur.', 400);

      let cat = null;
      if (payload.category_id !== undefined && payload.category_id !== null && String(payload.category_id).trim() !== '') {
        const cid = Number(payload.category_id);
        cat = db.categories.find((c) => c.id === cid);
      } else if (payload.category_slug) {
        cat = db.categories.find((c) => c.slug === String(payload.category_slug).trim());
      }
      if (!cat) throw apiError('Geçerli bir kategori seçiniz.', 400);

      const price = Number(payload.price);
      if (Number.isNaN(price) || price < 0) throw apiError('Geçerli bir fiyat giriniz.', 400);

      let old_price = null;
      if (payload.old_price !== undefined && payload.old_price !== null && payload.old_price !== '' && payload.old_price !== 'null') {
        old_price = Number(payload.old_price);
        if (Number.isNaN(old_price) || old_price < 0) {
          throw apiError('Eski fiyat geçerli bir sayı olmalıdır.', 400);
        }
      }

      const stock = Number(payload.stock ?? 0);
      if (!Number.isInteger(stock) || stock < 0) {
        throw apiError('Stok miktarı negatif olmayan bir tam sayı olmalıdır.', 400);
      }

      const specs = parseSpecsInput(payload, {});
      const slug = uniqueProductSlug(db, String(payload.slug || '').trim() || name);

      const created = {
        id: db.nextIds.products++,
        category_id: cat.id,
        name,
        slug,
        brand,
        price,
        old_price,
        stock,
        rating: 0,
        review_count: 0,
        description,
        specs,
        image_url,
        is_featured,
        created_at: utcNowStr(),
      };
      db.products.push(created);
      saveDb(db);
      return { product: enrichProduct(db, created) };
    },

    async adminUpdateProduct(id, payload = {}) {
      const db = loadDb();
      requireAdmin(db);
      const pid = Number(id);
      const existing = db.products.find((p) => p.id === pid);
      if (!existing) throw apiError('Ürün bulunamadı.', 404);

      const name = payload.name !== undefined ? String(payload.name).trim() : existing.name;
      const brand = payload.brand !== undefined ? String(payload.brand).trim() : existing.brand;
      if (!name || !brand) throw apiError('Ürün adı ve marka boş olamaz.', 400);

      if (payload.category_id !== undefined && payload.category_id !== null && String(payload.category_id) !== '') {
        const cid = Number(payload.category_id);
        if (!db.categories.some((c) => c.id === cid)) throw apiError('Kategori bulunamadı.', 400);
        existing.category_id = cid;
      } else if (payload.category_slug) {
        const cat = db.categories.find((c) => c.slug === String(payload.category_slug).trim());
        if (!cat) throw apiError('Kategori bulunamadı.', 400);
        existing.category_id = cat.id;
      }

      if (payload.price !== undefined) {
        const price = Number(payload.price);
        if (Number.isNaN(price) || price < 0) throw apiError('Geçerli bir fiyat giriniz.', 400);
        existing.price = price;
      }

      if (payload.old_price !== undefined) {
        if (payload.old_price === null || payload.old_price === '' || payload.old_price === 'null') {
          existing.old_price = null;
        } else {
          const op = Number(payload.old_price);
          if (Number.isNaN(op) || op < 0) throw apiError('Eski fiyat geçerli bir sayı olmalıdır.', 400);
          existing.old_price = op;
        }
      }

      if (payload.stock !== undefined) {
        const st = Number(payload.stock);
        if (!Number.isInteger(st) || st < 0) throw apiError('Stok miktarı tam sayı olmalıdır.', 400);
        existing.stock = st;
      }

      existing.name = name;
      existing.brand = brand;
      if (payload.description !== undefined && payload.description !== null) {
        existing.description = String(payload.description).trim();
      }
      if (payload.image_url) {
        existing.image_url = stripLeadingStaticSlash(payload.image_url);
      }
      if (payload.is_featured !== undefined) {
        existing.is_featured = Boolean(payload.is_featured);
      }
      if (payload.specs !== undefined || payload.specs_json !== undefined) {
        existing.specs = parseSpecsInput(payload, existing.specs);
      }
      if (payload.slug && String(payload.slug).trim()) {
        existing.slug = uniqueProductSlug(db, String(payload.slug), pid);
      }

      saveDb(db);
      return { product: enrichProduct(db, existing) };
    },

    async adminDeleteProduct(id) {
      const db = loadDb();
      requireAdmin(db);
      const pid = Number(id);
      const idx = db.products.findIndex((p) => p.id === pid);
      if (idx === -1) throw apiError('Ürün bulunamadı.', 404);
      db.products.splice(idx, 1);
      saveDb(db);
      return { ok: true, deleted_id: pid };
    },

    async adminGetImages() {
      const db = loadDb();
      requireAdmin(db);
      return { images: PRODUCT_IMAGES.slice() };
    },
  };

  global.NovatekLocalAPI = LocalAPI;
})(window);
