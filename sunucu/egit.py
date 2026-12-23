# =========================================================
# AudioSense - Kendi sınıflandırıcımızı eğitme (transfer öğrenme)
#
# Fikir: YAMNet her ses için 521 sayılık bir "parmak izi" (puan
# vektörü) çıkarıyor. ESC-50 veri setindeki 2000 etiketli sesin
# parmak izlerini çıkarıp, bunları doğru sınıfla eşleştiren basit
# bir model (lojistik regresyon) eğitiyoruz.
#
# Çalıştırma (sunucu klasöründe):  python egit.py
# Sonuç: ozel_model.joblib dosyası + ekranda doğruluk oranı
# =========================================================

import csv
import time
from pathlib import Path

import joblib
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score

import model   # YAMNet'i ve ses hazırlama fonksiyonunu buradan kullanıyoruz

VERI_KLASORU = Path(__file__).parent.parent / "veri" / "ESC-50-master"
CIKTI_DOSYASI = Path(__file__).parent / "ozel_model.joblib"

# ESC-50'deki 50 sınıfın Türkçe adları
TURKCE = {
    "dog": "Köpek", "rooster": "Horoz", "pig": "Domuz", "cow": "İnek", "frog": "Kurbağa",
    "cat": "Kedi", "hen": "Tavuk", "insects": "Böcek", "sheep": "Koyun", "crow": "Karga",
    "rain": "Yağmur", "sea_waves": "Deniz dalgası", "crackling_fire": "Çıtırdayan ateş",
    "crickets": "Cırcır böceği", "chirping_birds": "Kuş cıvıltısı", "water_drops": "Su damlası",
    "wind": "Rüzgâr", "pouring_water": "Su dökme", "toilet_flush": "Sifon",
    "thunderstorm": "Fırtına", "crying_baby": "Bebek ağlaması", "sneezing": "Hapşırma",
    "clapping": "Alkış", "breathing": "Nefes", "coughing": "Öksürük", "footsteps": "Ayak sesi",
    "laughing": "Gülme", "brushing_teeth": "Diş fırçalama", "snoring": "Horlama",
    "drinking_sipping": "Yudumlama", "door_wood_knock": "Kapı çalma", "mouse_click": "Fare tıklaması",
    "keyboard_typing": "Klavye", "door_wood_creaks": "Kapı gıcırtısı", "can_opening": "Kutu açma",
    "washing_machine": "Çamaşır makinesi", "vacuum_cleaner": "Elektrik süpürgesi",
    "clock_alarm": "Çalar saat", "clock_tick": "Saat tik-takı", "glass_breaking": "Cam kırılması",
    "helicopter": "Helikopter", "chainsaw": "Motorlu testere", "siren": "Siren",
    "car_horn": "Araba kornası", "engine": "Motor", "train": "Tren", "church_bells": "Kilise çanı",
    "airplane": "Uçak", "fireworks": "Havai fişek", "hand_saw": "El testeresi",
}

# --- 1) Etiket dosyasını oku: hangi ses dosyası hangi sınıf, hangi grupta (fold) ---
satirlar = list(csv.DictReader(open(VERI_KLASORU / "meta" / "esc50.csv", encoding="utf-8")))
print(len(satirlar), "ses dosyası bulundu. Parmak izleri çıkarılıyor...")

# --- 2) Her ses için YAMNet parmak izini (521 puan) çıkar ---
X, y, gruplar = [], [], []
baslangic = time.time()
for sira, satir in enumerate(satirlar, start=1):
    ses_verisi = (VERI_KLASORU / "audio" / satir["filename"]).read_bytes()
    ornekler = model.sesi_hazirla(ses_verisi)
    X.append(model.yamnet_puanlari(ornekler))
    y.append(TURKCE[satir["category"]])
    gruplar.append(int(satir["fold"]))
    if sira % 200 == 0:
        print(f"  {sira}/{len(satirlar)}  ({time.time() - baslangic:.0f} sn)")

X, y, gruplar = np.array(X), np.array(y), np.array(gruplar)

# --- 3) Doğruluğu ölç: 5 katlı çapraz doğrulama ---
# ESC-50 sesleri 5 gruba ayrılmış. Her seferinde 4 grupla eğitip
# modelin HİÇ GÖRMEDİĞİ 5. grupla test ediyoruz.
print("\nDoğruluk ölçülüyor (5 katlı çapraz doğrulama):")
dogruluklar = []
for test_grubu in range(1, 6):
    egitim = gruplar != test_grubu
    test = gruplar == test_grubu
    siniflandirici = LogisticRegression(max_iter=3000, alpha=0.1)
    siniflandirici.fit(X[egitim], y[egitim])
    dogruluk = accuracy_score(y[test], siniflandirici.predict(X[test]))
    dogruluklar.append(dogruluk)
    print(f"  Grup {test_grubu} test: %{dogruluk * 100:.1f}")
print(f"Ortalama doğruluk: %{np.mean(dogruluklar) * 100:.1f}")

# --- 4) Son modeli tüm verilerle eğit ve kaydet ---
siniflandirici = LogisticRegression(max_iter=3000, alpha=0.1)
siniflandirici.fit(X, y)
joblib.dump(siniflandirici, CIKTI_DOSYASI)
print("\nModel kaydedildi:", CIKTI_DOSYASI.name)
