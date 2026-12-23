# AudioSense – Ortam Sesi Tanıma Sistemi

Ortamdaki sesleri (köpek havlaması, siren, korna, bebek ağlaması, konuşma vb.) yapay zekâ ile tanıyan
ve sonuçları web arayüzünde ayrıntılı biçimde gösteren bir bitirme projesi.

**Hazırlayan:** Beytullah ÖZCAN – Elektrik-Elektronik Mühendisliği, İzmir Katip Çelebi Üniversitesi
**Danışman:** Doç. Dr. Mehmet Erdal Özbek

## Özellikler
- Ses dosyası yükleme, sürükle-bırak, mikrofondan 5 saniyelik kayıt ve hazır örnek sesler
- **YAMNet** (Google, 521 ses sınıfı) ile genel ses tanıma
- **ESC-50** veri setiyle eğitilmiş uzman sınıflandırıcı (transfer öğrenme, 5 katlı çapraz doğrulamada %82,6 doğruluk)
- İki modelin güvene dayalı birleştirilmesi ve reddetme eşiği ("Tanınamadı")
- Frekans spektrumu (DFT), RMS / tepe genliği / dBFS ölçümleri, dalga şekli
- Kalıcı analiz geçmişi ve istatistikler (SQLite / PostgreSQL)
- Türkçe / İngilizce arayüz

## Klasör yapısı
```
sunucu/   Python + FastAPI sunucusu, yapay zekâ modelleri, veritabanı
web/      HTML, CSS, JavaScript arayüzü ve örnek sesler
```

## Bilgisayarda çalıştırma
```
cd sunucu
python -m pip install -r requirements.txt
python -m uvicorn main:app
```
Ardından tarayıcıda `http://localhost:8000` adresi açılır (Windows'ta `baslat.bat` da kullanılabilir).
`DATABASE_URL` ortam değişkeni tanımlıysa geçmiş PostgreSQL'de, değilse `sunucu/gecmis.db` (SQLite) dosyasında tutulur.

## Kaynaklar ve lisanslar
- YAMNet – Google, TensorFlow Hub (Apache 2.0)
- ESC-50 – K. J. Piczak, 2015 (CC BY-NC 3.0); `web/ornekler` içindeki ses dosyaları bu veri setindendir
- Geliştirme sürecinde Claude (Anthropic) yapay zekâ asistanından destek alınmıştır.
