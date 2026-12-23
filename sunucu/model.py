# =========================================================
# AudioSense - Gerçek yapay zekâ modeli (YAMNet)
#
# YAMNet: Google'ın önceden eğitilmiş ses tanıma modeli.
# 521 farklı sesi tanır. Girdi olarak 16 000 Hz, tek kanallı
# (mono) ve 15 600 örnekten (0,975 saniye) oluşan ses parçası ister.
# =========================================================

import io
import zipfile
from pathlib import Path

import joblib
import numpy as np
import soundfile as sf
from ai_edge_litert.interpreter import Interpreter

KLASOR = Path(__file__).parent
MODEL_DOSYASI = KLASOR / "yamnet.tflite"
TURKCE_DOSYASI = KLASOR / "yamnet_tr.txt"
HEDEF_FREKANS = 16000      # YAMNet 16 kHz ses ister
PARCA_BOYU = 15600         # bir parça = 0,975 saniye
RED_ESIGI = 0.30           # güven bunun altındaysa "Tanınamadı" denir
OZEL_ESIK = 0.80           # kendi modelimiz için reddetme eşiği

# Çok genel etiketler: sonuç olarak gösterilmez ("Hayvan" yerine "Köpek" görelim)
GENEL_ETIKETLER = {
    "Animal", "Domestic animals, pets", "Livestock, farm animals, working animals",
    "Wild animals", "Vehicle", "Music", "Sound effect",
    "Inside, small room", "Inside, large room or hall", "Inside, public space",
    "Outside, urban or manmade", "Outside, rural or natural",
}

# --- Modeli ve etiket listelerini sunucu açılırken bir kez yükle ---
yorumlayici = Interpreter(model_path=str(MODEL_DOSYASI))
yorumlayici.allocate_tensors()
girdi = yorumlayici.get_input_details()[0]
cikti = yorumlayici.get_output_details()[0]

# İngilizce etiket listesi model dosyasının içinde gömülü duruyor
with zipfile.ZipFile(MODEL_DOSYASI) as z:
    ETIKETLER = z.read("yamnet_label_list.txt").decode("utf-8").strip().splitlines()

# Türkçe karşılıkları: aynı sırada, her satırda bir ses (521 satır)
TURKCE_ETIKETLER = TURKCE_DOSYASI.read_text(encoding="utf-8").strip().splitlines()

# Kendi eğittiğimiz model (egit.py ile ESC-50 verisinden). Dosya yoksa atlanır.
OZEL_MODEL_DOSYASI = KLASOR / "ozel_model.joblib"
ozel_model = joblib.load(OZEL_MODEL_DOSYASI) if OZEL_MODEL_DOSYASI.exists() else None

# Uzman modelin (ESC-50) 50 sesinin İngilizce adları (veri setindeki orijinal adlar)
ESC50_INGILIZCE = {
    "Köpek": "Dog", "Horoz": "Rooster", "Domuz": "Pig", "İnek": "Cow", "Kurbağa": "Frog",
    "Kedi": "Cat", "Tavuk": "Hen", "Böcek": "Insects", "Koyun": "Sheep", "Karga": "Crow",
    "Yağmur": "Rain", "Deniz dalgası": "Sea waves", "Çıtırdayan ateş": "Crackling fire",
    "Cırcır böceği": "Crickets", "Kuş cıvıltısı": "Chirping birds", "Su damlası": "Water drops",
    "Rüzgâr": "Wind", "Su dökme": "Pouring water", "Sifon": "Toilet flush",
    "Fırtına": "Thunderstorm", "Bebek ağlaması": "Crying baby", "Hapşırma": "Sneezing",
    "Alkış": "Clapping", "Nefes": "Breathing", "Öksürük": "Coughing", "Ayak sesi": "Footsteps",
    "Gülme": "Laughing", "Diş fırçalama": "Brushing teeth", "Horlama": "Snoring",
    "Yudumlama": "Drinking, sipping", "Kapı çalma": "Door wood knock", "Fare tıklaması": "Mouse click",
    "Klavye": "Keyboard typing", "Kapı gıcırtısı": "Door wood creaks", "Kutu açma": "Can opening",
    "Çamaşır makinesi": "Washing machine", "Elektrik süpürgesi": "Vacuum cleaner",
    "Çalar saat": "Clock alarm", "Saat tik-takı": "Clock tick", "Cam kırılması": "Glass breaking",
    "Helikopter": "Helicopter", "Motorlu testere": "Chainsaw", "Siren": "Siren",
    "Araba kornası": "Car horn", "Motor": "Engine", "Tren": "Train", "Kilise çanı": "Church bells",
    "Uçak": "Airplane", "Havai fişek": "Fireworks", "El testeresi": "Hand saw",
}


def sesi_hazirla(ses_verisi: bytes) -> np.ndarray:
    """Dosyayı okur; tek kanal ve 16 kHz'e çevirir."""
    ornekler, fs = sf.read(io.BytesIO(ses_verisi), dtype="float32")

    # Stereo ise iki kanalın ortalamasını al (mono yap)
    if ornekler.ndim > 1:
        ornekler = ornekler.mean(axis=1)

    # Örnekleme frekansını 16 kHz'e çevir (doğrusal ara değerleme)
    if fs != HEDEF_FREKANS:
        yeni_uzunluk = int(len(ornekler) * HEDEF_FREKANS / fs)
        eski_zaman = np.linspace(0, 1, len(ornekler))
        yeni_zaman = np.linspace(0, 1, yeni_uzunluk)
        ornekler = np.interp(yeni_zaman, eski_zaman, ornekler).astype("float32")

    # Ses seviyesini normalleştir: en yüksek nokta 0,9 olsun (kısık kayıtlar için)
    tepe = np.abs(ornekler).max()
    if tepe > 0:
        ornekler = ornekler / tepe * 0.9

    return ornekler


def yamnet_puanlari(ornekler: np.ndarray) -> np.ndarray:
    """Hazırlanmış (16 kHz, mono) sesi YAMNet'e verir, 521 sesin puanını döndürür."""
    # Ses kısa ise sonuna sessizlik ekle
    if len(ornekler) < PARCA_BOYU:
        ornekler = np.pad(ornekler, (0, PARCA_BOYU - len(ornekler)))

    # Sesi 0,975 saniyelik parçalara böl (yarı yarıya örtüşerek),
    # her parçayı modele ver, sonuçların ortalamasını al
    tum_puanlar = []
    enerjiler = []
    for bas in range(0, len(ornekler) - PARCA_BOYU + 1, PARCA_BOYU // 2):
        parca = ornekler[bas:bas + PARCA_BOYU]
        enerjiler.append(np.sqrt(np.mean(parca ** 2)))   # parçanın RMS değeri
        yorumlayici.set_tensor(girdi["index"], parca)
        yorumlayici.invoke()
        tum_puanlar.append(yorumlayici.get_tensor(cikti["index"])[0])
        if len(tum_puanlar) >= 20:      # en fazla ~10 saniye incele
            break
    # Sadece sesin olduğu parçaların ortalamasını al (sessiz parçalar sonucu düşürmesin)
    enerjiler = np.array(enerjiler)
    sesli_parcalar = enerjiler >= 0.3 * enerjiler.max()
    return np.mean(np.array(tum_puanlar)[sesli_parcalar], axis=0)


def tahmin_et(ses_verisi: bytes) -> dict:
    """Ses dosyasını YAMNet ile sınıflandırır."""
    ornekler = sesi_hazirla(ses_verisi)
    ortalama = yamnet_puanlari(ornekler)

    # Puanı en yüksekten düşüğe sırala, ilk 5 farklı sesi seç
    olasiliklar = []
    gorulenler = set()
    for i in np.argsort(ortalama)[::-1]:
        if ETIKETLER[i] in GENEL_ETIKETLER:   # "Hayvan" gibi çok genel adları atla
            continue
        turkce_ad = TURKCE_ETIKETLER[i]
        if turkce_ad in gorulenler:           # aynı ad iki kez çıkmasın
            continue
        gorulenler.add(turkce_ad)
        olasiliklar.append({
            "ses": turkce_ad,
            "ses_en": ETIKETLER[i],              # modelin orijinal (İngilizce) adı
            "oran": round(float(ortalama[i]), 3),
        })
        if len(olasiliklar) == 5:
            break

    # Reddetme eşiği: model yeterince emin değilse tahmin yerine "Tanınamadı" yaz
    ana_ses = olasiliklar[0]["ses"]
    ana_ses_en = olasiliklar[0]["ses_en"]
    if olasiliklar[0]["oran"] < RED_ESIGI:
        ana_ses = "Tanınamadı"
        ana_ses_en = "Unknown"

    sonuc = {
        "ses": ana_ses,
        "ses_en": ana_ses_en,
        "guven": olasiliklar[0]["oran"],
        "olasiliklar": olasiliklar,
        "kaynak": "Genel model (YAMNet)",
        "sahte_veri": False,
    }

    # İki modeli birleştir: kendi modelimiz (ESC-50) eminse onun kararı geçerli,
    # değilse (ses eğitim verisinde yoksa) geniş kapsamlı YAMNet'in kararı geçerli.
    if ozel_model is not None:
        oranlar = ozel_model.predict_proba([ortalama])[0]
        en_iyi = int(np.argmax(oranlar))
        # Uzman model hem eşiği geçmeli hem de YAMNet'ten daha emin olmalı
        # (ör. konuşma ESC-50'de yok; YAMNet %95 eminken uzmanın "gülme" demesi geçersiz)
        if oranlar[en_iyi] >= OZEL_ESIK and oranlar[en_iyi] > sonuc["guven"]:
            sonuc["ses"] = str(ozel_model.classes_[en_iyi])
            sonuc["ses_en"] = ESC50_INGILIZCE.get(sonuc["ses"], "")
            sonuc["guven"] = round(float(oranlar[en_iyi]), 3)
            sonuc["kaynak"] = "Uzman model (ESC-50 ile eğitildi)"

    return sonuc
