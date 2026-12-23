# Kütüphaneler
import random                      # rastgele sayı üretmek için
from datetime import datetime      # şu anki tarih ve saati almak için
from fastapi import FastAPI, UploadFile, Form
from fastapi.staticfiles import StaticFiles
from model import tahmin_et  # gerçek yapay zekâ modeli (model.py)
from veritabani import kaydet, gecmisi_getir   # kalıcı geçmiş (veritabani.py)
app = FastAPI()
# Yapılan analizler burada tutulur (sunucu kapanınca silinir)
gecmis = []
# Modelin tanıyacağı sesler ve yaklaşık frekans aralıkları (Hz)
SES_SINIFLARI = {
    "Köpek havlaması": (400, 1200),
    "Siren": (600, 1500),
    "Araba kornası": (300, 800),
    "Cam kırılması": (2000, 6000),
    "Bebek ağlaması": (300, 600),
    "Kapı çalma": (100, 400),
    "Yağmur": (1000, 4000),
    "Konuşma": (85, 255),
}


def sahte_tahmin():
    """Gerçek model gelene kadar rastgele bir tanıma sonucu üretir."""
    # 1) Her sese rastgele bir puan ver
    puanlar = {}
    for ses in SES_SINIFLARI:
        puanlar[ses] = random.random() ** 5

    # 2) Puanları orana çevir (hepsinin toplamı 1 olsun)
    toplam = sum(puanlar.values())
    olasiliklar = []
    for ses, puan in puanlar.items():
        olasiliklar.append({"ses": ses, "oran": round(puan / toplam, 3)})

    # 3) En yüksek oran en üstte olacak şekilde sırala
    olasiliklar.sort(key=lambda x: x["oran"], reverse=True)

    # 4) Kazanan ses ve onun frekans aralığından rastgele bir frekans
    en_iyi = olasiliklar[0]
    alt, ust = SES_SINIFLARI[en_iyi["ses"]]

    return {
        "zaman": datetime.now().isoformat(timespec="seconds"),
        "ses": en_iyi["ses"],
        "guven": en_iyi["oran"],
        "frekans_hz": random.randint(alt, ust),
        "olasiliklar": olasiliklar[:5],   # ilk 5 tahmin
        "sahte_veri": True,
    }


@app.get("/api/durum")
def durum():
       return {"calisiyor": True, "model": "YAMNet (Google, 521 ses sınıfı)"}


# Deneme adresi: tarayıcıdan sahte tahmini görmek için
@app.get("/api/deneme")
def deneme():
    return sahte_tahmin()# Ses dosyasını alır, tahmin yapar, geçmişe kaydeder
@app.post("/api/analiz")
async def analiz(dosya: UploadFile, frekans_hz: int = Form(0)):
    ses_verisi = await dosya.read()      # dosyanın içeriği (gerçek model bunu kullanacak)

    sonuc = tahmin_et(ses_verisi)                     # gerçek model: YAMNet
    sonuc["zaman"] = datetime.now().isoformat(timespec="seconds")
    sonuc["dosya_adi"] = dosya.filename               # yüklenen dosyanın adı
    sonuc["frekans_hz"] = frekans_hz                  # tarayıcının ölçtüğü gerçek frekans
    sonuc["dosya_boyutu_kb"] = round(len(ses_verisi) / 1024, 1)

    sonuc["id"] = kaydet(sonuc)          # veritabanına kaydet, sıra numarasını al
    return sonuc


# Tüm analizleri en yeniden eskiye doğru verir
@app.get("/api/gecmis")
def gecmis_listesi():
    return gecmisi_getir()
# web klasöründeki sayfayı ana adreste göster (en altta kalmalı)
app.mount("/", StaticFiles(directory="../web", html=True), name="web")