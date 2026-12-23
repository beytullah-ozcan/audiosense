# =========================================================
# AudioSense - Veritabanı
#
# Analiz geçmişini kalıcı olarak saklar. İki çalışma şekli var:
#  1) Kendi bilgisayarımızda: SQLite (tek dosya: gecmis.db)
#  2) İnternette (Render): Neon PostgreSQL veritabanı
#     Render'ın ücretsiz planında dosyalar geçici olduğu için
#     geçmiş ayrı bir veritabanı hizmetinde (Neon) tutuluyor.
#
# Hangisinin kullanılacağına DATABASE_URL ortam değişkeni karar verir:
#  - Tanımlıysa  -> PostgreSQL (Neon)
#  - Tanımlı değilse -> SQLite
# Bağlantı adresi gizli bilgi (şifre içerir); koda YAZILMAZ,
# sadece Render'ın ayarlarına girilir.
# =========================================================

import json
import os
import sqlite3
from pathlib import Path

VERITABANI_ADRESI = os.environ.get("DATABASE_URL")     # Neon adresi (yoksa None)
POSTGRES_MI = bool(VERITABANI_ADRESI)
SQLITE_DOSYASI = Path(__file__).parent / "gecmis.db"

if POSTGRES_MI:
    import psycopg                  # PostgreSQL'e bağlanan kütüphane
    from psycopg.rows import dict_row

# SQLite soru işareti (?), PostgreSQL %s kullanır
YER = "%s" if POSTGRES_MI else "?"


def baglan():
    """Veritabanına bağlanır."""
    if POSTGRES_MI:
        return psycopg.connect(VERITABANI_ADRESI, row_factory=dict_row)
    baglanti = sqlite3.connect(SQLITE_DOSYASI)
    baglanti.row_factory = sqlite3.Row      # sonuçlara sütun adıyla erişebilmek için
    return baglanti


def tabloyu_hazirla():
    """'analizler' tablosu yoksa oluşturur. Sunucu açılırken bir kez çalışır."""
    # Otomatik artan sıra numarası iki veritabanında farklı yazılıyor
    id_sutunu = "SERIAL PRIMARY KEY" if POSTGRES_MI else "INTEGER PRIMARY KEY AUTOINCREMENT"
    with baglan() as baglanti:
        baglanti.execute(f"""
            CREATE TABLE IF NOT EXISTS analizler (
                id              {id_sutunu},
                zaman           TEXT,
                dosya_adi       TEXT,
                ses             TEXT,
                guven           REAL,
                frekans_hz      INTEGER,
                dosya_boyutu_kb REAL,
                olasiliklar     TEXT
            )
        """)
        # Sonradan eklenen sütun: sesin İngilizce adı (eski veritabanında yoksa ekle)
        if POSTGRES_MI:
            baglanti.execute("ALTER TABLE analizler ADD COLUMN IF NOT EXISTS ses_en TEXT")
        else:
            sutunlar = [satir["name"] for satir in baglanti.execute("PRAGMA table_info(analizler)")]
            if "ses_en" not in sutunlar:
                baglanti.execute("ALTER TABLE analizler ADD COLUMN ses_en TEXT")


def kaydet(sonuc: dict) -> int:
    """Bir analiz sonucunu tabloya ekler, verilen sıra numarasını (id) döndürür."""
    degerler = (
        sonuc["zaman"],
        sonuc["dosya_adi"],
        sonuc["ses"],
        sonuc.get("ses_en", ""),
        sonuc["guven"],
        sonuc["frekans_hz"],
        sonuc["dosya_boyutu_kb"],
        json.dumps(sonuc["olasiliklar"], ensure_ascii=False),  # listeyi metne çevir
    )
    sorgu = f"""INSERT INTO analizler
                (zaman, dosya_adi, ses, ses_en, guven, frekans_hz, dosya_boyutu_kb, olasiliklar)
                VALUES ({", ".join([YER] * 8)})"""

    with baglan() as baglanti:
        if POSTGRES_MI:
            # PostgreSQL: eklenen satırın id'sini RETURNING ile geri al
            return baglanti.execute(sorgu + " RETURNING id", degerler).fetchone()["id"]
        return baglanti.execute(sorgu, degerler).lastrowid


def gecmisi_getir(limit: int = 100) -> list:
    """Son analizleri en yeniden eskiye doğru döndürür."""
    with baglan() as baglanti:
        satirlar = baglanti.execute(
            f"SELECT * FROM analizler ORDER BY id DESC LIMIT {YER}", (limit,)
        ).fetchall()

    gecmis = []
    for satir in satirlar:
        kayit = dict(satir)
        kayit["olasiliklar"] = json.loads(kayit["olasiliklar"])  # metni tekrar listeye çevir
        gecmis.append(kayit)
    return gecmis


# Bu dosya ilk kez yüklendiğinde tabloyu hazırla
tabloyu_hazirla()
