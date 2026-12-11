# SkyShift

### Havalimanı Uçuş ve Pist Planlama Simülatörü

SkyShift, tek pistin iniş ve kalkış taleplerini farklı veri yapılarıyla yöneten web tabanlı bir eğitim simülatörüdür. Three.js ile oluşturulan havalimanı sahnesi, Python'daki kuyruk işlemlerini kulede canlı olarak görünür hale getirir.

![SkyShift açılış ekranı](docs/images/acilis.jpg)

## Simülasyon

Havadaki uçaklar, yerde kalkış bekleyen uçaklarla aynı pisti paylaşır. Pist için izin verilen bir uçuş tamamlanana kadar pist ayrılmış kalır. Acil durum, kritik yakıt ve talep zamanı öncelik sırasını belirler. Bekleyen uçuşların yakıtı ve önceliği zamanla güncellenir.

- Kaydırmaya bağlı açılış geçişi ve fareyle gezilebilen 3B havalimanı
- Uçağa tıklayarak açılan kokpit, yakıt, pist sırası ve uçuş göstergeleri
- Kontrol kulesinde canlı radar, uçuş tablosu ve pist durumu
- Heap, sırasız dizi, sıralı çift bağlı liste ve FIFO arasında seçim
- Ekleme, tarama, takas ve çıkarma adımlarının görselleştirilmesi
- Gerçek hash indeksinde kova ve çakışma zinciri üzerinden uçuş araması
- Ortalama bekleme süresi ve pist doluluk oranı
- 100 ve 10.000 uçuş için karşılaştırma sayısı ve CPU süresi ölçümü

![3B pist ve havalimanı çevresi](docs/images/pist.jpg)

## Veri yapıları

| Yapı | Projedeki görevi | Uygulama |
|---|---|---|
| İndeksli min-heap | En yüksek öncelikli uçuşu seçmek, değişen önceliği onarmak | `backend/heap_queue.py` |
| Sırasız dizi | Her çıkarma işleminde en iyi adayı taramak | `backend/array_queue.py` |
| Sıralı çift bağlı liste | Uçuşları öncelik sırasıyla tutmak, baştan çıkarmak | `backend/linked_queue.py` |
| FIFO kuyruğu | Talepleri geliş sırasıyla işlemek | `backend/fifo_queue.py` |
| Hash tablosu | Uçuş kodunu heap indisine veya bağlı liste düğümüne eşlemek | `backend/hash_table.py` |

Heap, dizi, çift bağlı liste ve hash tablosu Python'da yazılmıştır. FIFO, Python standart kütüphanesindeki `collections.deque` kullanır. Hash tablosu çakışmaları ayrı zincirleme ile çözer ve yük faktörü 0,75'i aşınca büyür.

### Öncelik kuralı

1. Acil durumdaki iniş talebi
2. Yakıtı 2.300 kg ve altında olan iniş talebi, bu grup içinde daha az yakıt
3. Diğer talepler için daha erken talep zamanı

Eşitlikler talep zamanıyla çözülür. FIFO, geliş sırasını korur. Senaryoda SS412'nin motor arızası 16. saniyede başlar. SS306, 45. saniyede pist kuyruğuna katılır. Önceden verilmiş pist izni, veri yapısı değiştirildiğinde korunur.

## Kontrol kulesi

Kulede pist sırası, uçağın işlemi, yakıtı, beklemesi ve öncelik nedeni birlikte görünür. Heap'in kökü ve takasları, dizide gezilen hücreler, çift bağlı listenin bağlantıları ve FIFO'nun baş/son işlemleri adım adım izlenebilir.

![Kontrol kulesi ve canlı radar](docs/images/kule.jpg)

**Hash araması** penceresi, arama anındaki Python indeksini gösterir. Kodun karakterleri `h = (h × 31 + karakter_kodu) mod kova_sayısı` hesabından geçer. İlgili kovanın kayıtları karşılaştırılır ve bulunan heap indisi veya düğüm bağlantıları gösterilir. Pencere, görüntünün ait olduğu simülasyon saniyesini belirtir.

![Hash kovaları ve uçuş koduyla arama](docs/images/hash-arama.jpg)

## Kurulum ve çalıştırma

Node.js 22.12+ veya uyumlu daha yeni bir sürüm, npm, Python 3.10+ ve WebGL destekli güncel bir tarayıcı gerekir. Python tarafı standart kütüphane kullanır.

```bash
git clone https://github.com/Hisimsek1/SkyShift.git
cd SkyShift
npm ci
npm run dev
```

Terminalin gösterdiği yerel adresi açın. Vite, Python servisini otomatik başlatır. Windows'ta Python Launcher için `py`, macOS/Linux'ta `python3` komutunun çalışması gerekir. Windows'ta `Baslat.cmd` dosyası da kullanılabilir.

### Kontroller

| İşlem | Kontrol |
|---|---|
| Simülasyona geçiş | Açılıştan aşağı kaydırma |
| Kamerayı döndürme | Fareyle sürükleme |
| Yakınlaşma / uzaklaşma | Tekerlek veya ekrandaki + / − düğmeleri |
| Bir konuma gitme | Zemine çift tıklama |
| Kokpite girme | Uçağa tıklama |
| Kuleyi açma | Kuleye tıklama veya Kule düğmesi |
| Kamerayı sıfırlama | Genel görünüm |
| Kokpitten / kuleden çıkma | Dış görünüme dön |

## Performans karşılaştırması

Kulede **Karşılaştır** düğmesini açın, 100 ve 10.000 uçuşluk ölçümleri sırayla çalıştırın. İki satırın sonuçları aynı tabloda tutulur.

Her yapıya aynı tohumla üretilmiş uçuşlar eklenir, taleplerin %20'si güncellenir ve bütün talepler çıkarılır. Öncelik karşılaştırmaları ayrı bir çalıştırmada sayılır. CPU süresi, üç ölçümün ortanca değeridir. Kısa işlerde zamanlayıcı çözünürlüğü için toplu çalıştırma kullanılır ve süre tek senaryoya bölünür.

Heap, dizi ve bağlı liste aynı öncelik sırasına karşı doğrulanır. FIFO geliş sırasına karşı doğrulanır ve öncelik karşılaştırması yapmadığı için sayacı 0'dır. CPU sonuçları donanıma ve çalışma ortamına bağlıdır. Son örnek ölçüm ve ortam bilgileri [benchmark-results.json](docs/benchmark-results.json) dosyasındadır.

## Mimari ve kaynak kodu

```text
Tarayıcı / Three.js
        |
        | HTTP /api/traffic ve /api/benchmark
        v
Vite yerel API geçidi
        |
        v
Python HTTP servisi
        |
        +-- traffic.py        pist planlama ve senaryo
        +-- heap_queue.py     indeksli heap
        +-- array_queue.py    taramalı dizi
        +-- linked_queue.py   sıralı çift bağlı liste
        +-- fifo_queue.py     geliş sırası kuyruğu
        +-- hash_table.py     uçuş kodu indeksi
        +-- benchmark.py      ortak iş yükü ve ölçüm
```

`js/airport/` sahneyi, kokpiti, kuleyi, radarı ve işlem animasyonlarını içerir. `js/hero.js` ile `js/scroll-flight.js` açılış ve kaydırma geçişini yönetir. Arayüzün kullandığı sıralama kararları Python servisinden gelir.

### Doğrulama ve üretim derlemesi

```bash
# Windows
py -m unittest discover -s backend -v

# macOS / Linux
python3 -m unittest discover -s backend -v

npm run build
npm run preview
```

Python testleri pistin ayrılmasını, strateji değişikliklerini, öncelik güncellemelerini, kuyruk izlerini, metrikleri ve hash aramasını kapsar. Önizleme komutu da Python servisini başlatır. Uygulama yerel Python servisiyle çalıştırılır.

## Teknik rapor ve sunum

YZM0205 Veri Yapıları dönem projesi için hazırlanmıştır. Rapor ve sunumu hazırlayan ekip üyeleri için bölüm planı, maliyet tablosu, ölçüm yöntemi ve demo akışı içeren rehber aşağıdadır.

[Teknik rapor ve sunum hazırlama rehberi](docs/SkyShift_Rapor_ve_Sunum_Rehberi.pdf)

## Görsel kaynaklar

- A320 modeli, Andres Morfin / amvlab tarafından sağlanmıştır. [aircraft-models](https://github.com/amvlab/aircraft-models) deposundaki model [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) kapsamındadır. Dosya korunur, kaplama renkleri sahnede değiştirilir.
- Asfalt dokuları [Poly Haven Asphalt 01](https://polyhaven.com/a/asphalt_01) kaynağından, CC0 kapsamındadır.
- Kokpit ve kule iç mekân görselleri OpenAI ImageGen ile üretilmiştir.
- Ayrıntılı kaynak ve değişiklik bilgileri `assets/` altındaki `CREDITS.txt` dosyalarında bulunur.

SkyShift, veri yapılarının davranışlarını incelemek için hazırlanmış eğitim amaçlı bir simülasyondur.
