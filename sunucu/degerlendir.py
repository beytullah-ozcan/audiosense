# =========================================================
# AudioSense - Uzman modelin ayrıntılı değerlendirmesi
#
# egit.py ile aynı yöntemi (5 katlı çapraz doğrulama) kullanır,
# ama sadece "doğruluk" değil, her ses sınıfı için:
#   - Kesinlik (precision), Duyarlılık (recall), F1-skoru
#   - Karışıklık matrisi (confusion matrix)
# hesaplar ve rapor için dosyalara kaydeder.
#
# Çalıştırma (sunucu klasöründe):  python degerlendir.py
# Çıktılar: ../degerlendirme/ klasörü
#   - sinif_basarilari.csv      (her sınıfın precision / recall / F1 değeri)
#   - ozet.txt                  (genel sonuçlar)
#   - karisiklik_matrisi.png    (50x50 karışıklık matrisi görseli)
# =========================================================

import csv
import time
from pathlib import Path

import matplotlib
matplotlib.use("Agg")                      # pencere açmadan dosyaya çiz
import matplotlib.pyplot as plt
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (accuracy_score, confusion_matrix,
                             precision_recall_fscore_support)

import model


VERI_KLASORU = Path(__file__).parent.parent / "veri" / "ESC-50-master"
CIKTI_KLASORU = Path(__file__).parent.parent / "degerlendirme"
CIKTI_KLASORU.mkdir(exist_ok=True)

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

# --- 1) Parmak izlerini çıkar (egit.py ile aynı) ---
satirlar = list(csv.DictReader(open(VERI_KLASORU / "meta" / "esc50.csv", encoding="utf-8")))
print(len(satirlar), "ses işleniyor (yaklaşık 2 dakika)...")
X, y, gruplar = [], [], []
baslangic = time.time()
for satir in satirlar:
    ornekler = model.sesi_hazirla((VERI_KLASORU / "audio" / satir["filename"]).read_bytes())
    X.append(model.yamnet_puanlari(ornekler))
    y.append(TURKCE[satir["category"]])
    gruplar.append(int(satir["fold"]))
X, y, gruplar = np.array(X), np.array(y), np.array(gruplar)
print(f"Bitti ({time.time() - baslangic:.0f} sn)")

# --- 2) 5 katlı çapraz doğrulama: her ses, modelin onu HİÇ GÖRMEDİĞİ turda tahmin edilir ---
tahminler = np.empty(len(y), dtype=object)
for test_grubu in range(1, 6):
    egitim = gruplar != test_grubu
    test = gruplar == test_grubu
    siniflandirici = LogisticRegression(max_iter=3000, alpha=0.1)
    siniflandirici.fit(X[egitim], y[egitim])
    tahminler[test] = siniflandirici.predict(X[test])

# --- 3) Ölçütler ---
siniflar = sorted(set(y))
kesinlik, duyarlilik, f1, adet = precision_recall_fscore_support(
    y, tahminler, labels=siniflar, average=None, zero_division=0)
dogruluk = accuracy_score(y, tahminler)

# Sınıf bazında tablo (F1'e göre en iyiden en kötüye)
sira = np.argsort(f1)[::-1]
with open(CIKTI_KLASORU / "sinif_basarilari.csv", "w", newline="", encoding="utf-8-sig") as dosya:
    yazici = csv.writer(dosya, delimiter=";")
    yazici.writerow(["Ses sınıfı", "Kesinlik (Precision)", "Duyarlılık (Recall)", "F1-skoru", "Örnek sayısı"])
    for i in sira:
        yazici.writerow([siniflar[i], f"{kesinlik[i]:.3f}", f"{duyarlilik[i]:.3f}", f"{f1[i]:.3f}", adet[i]])

# Genel özet: makro ortalama = her sınıfa eşit ağırlık
ozet = [
    f"Toplam ses: {len(y)}  |  Sınıf sayısı: {len(siniflar)}",
    f"Doğruluk (accuracy):        %{dogruluk * 100:.1f}",
    f"Makro kesinlik (precision): %{kesinlik.mean() * 100:.1f}",
    f"Makro duyarlılık (recall):  %{duyarlilik.mean() * 100:.1f}",
    f"Makro F1-skoru:             %{f1.mean() * 100:.1f}",
    "",
    "En başarılı 5 sınıf (F1): " + ", ".join(f"{siniflar[i]} ({f1[i]:.2f})" for i in sira[:5]),
    "En zor 5 sınıf (F1):      " + ", ".join(f"{siniflar[i]} ({f1[i]:.2f})" for i in sira[-5:]),
]

# En çok karıştırılan ses çiftleri
km = confusion_matrix(y, tahminler, labels=siniflar)
karisiklar = []
for a in range(len(siniflar)):
    for b in range(len(siniflar)):
        if a != b and km[a, b] > 0:
            karisiklar.append((km[a, b], siniflar[a], siniflar[b]))
karisiklar.sort(reverse=True)
ozet.append("")
ozet.append("En çok karıştırılan çiftler (gerçek -> tahmin):")
for sayi, gercek, tahmin in karisiklar[:8]:
    ozet.append(f"  {gercek} -> {tahmin}: {sayi} kez (40 örnekten)")

(CIKTI_KLASORU / "ozet.txt").write_text("\n".join(ozet), encoding="utf-8")
print("\n".join(ozet))

# --- 4) Karışıklık matrisi görseli ---
# Satır: gerçek sınıf, sütun: tahmin. Köşegen (sol üstten sağ alta) = doğru tahminler.
fig, ax = plt.subplots(figsize=(16, 14))
goruntu = ax.imshow(km, cmap="Blues")
ax.set_xticks(range(len(siniflar)))
ax.set_yticks(range(len(siniflar)))
ax.set_xticklabels(siniflar, rotation=90, fontsize=8)
ax.set_yticklabels(siniflar, fontsize=8)
ax.set_xlabel("Tahmin edilen sınıf")
ax.set_ylabel("Gerçek sınıf")
ax.set_title(f"Uzman model karışıklık matrisi (ESC-50, 5 katlı çapraz doğrulama, doğruluk %{dogruluk * 100:.1f})")
fig.colorbar(goruntu, ax=ax, fraction=0.03, label="Örnek sayısı")
fig.tight_layout()
fig.savefig(CIKTI_KLASORU / "karisiklik_matrisi.png", dpi=150)
print("\nKaydedildi:", CIKTI_KLASORU)
