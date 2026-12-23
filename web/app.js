// =========================================================
// AudioSense - Sayfanın davranışı (JavaScript)
//
// Bu dosya iki iş yapar:
//  1) Seçilen ses dosyasını tarayıcıda okur, dalga şeklini çizer
//     ve basit sinyal ölçümlerini (süre, RMS, tepe) hesaplar.
//  2) Dosyayı sunucuya (FastAPI) gönderir, yapay zekâ sonucunu
//     ve analiz geçmişini sunucudan alıp ekranda gösterir.
// =========================================================

// Sunucunun adresi. Sayfa sunucunun kendisinden açıldığı için
// boş bırakmak yeterli ("/api/..." aynı adrese gider).
const SUNUCU = "";

// Kısayol: id ile HTML elemanı bulma
const $ = id => document.getElementById(id);

const audioFile = $("audioFile");
const audioPlayer = $("audioPlayer");
const analyzeButton = $("analyzeButton");
const message = $("message");
const waveform = $("waveform");
const waveformInfo = $("waveformInfo");

let audioBufferData = null;   // çözümlenmiş ses verisi
let currentAudioUrl = null;   // oynatıcı için geçici adres
let selectionNumber = 0;      // üst üste dosya seçilirse karışmasın diye sayaç
let audioContext = null;      // tarayıcının ses işleme motoru
let olculenFrekans = 0;       // spektrumdan ölçülen baskın frekans (Hz)
let sesCokKisik = false;      // kayıt çok kısık mı (uyarı göstermek için)


// ---------------------------------------------------------
// Sayfa açılınca: sunucu çalışıyor mu? Geçmişi getir.
// ---------------------------------------------------------
checkServer();
loadHistory();

async function checkServer() {
    const status = $("serverStatus");
    try {
        const cevap = await fetch(SUNUCU + "/api/durum");
        const veri = await cevap.json();
        status.textContent = t("● Sunucu bağlı · ", "● Server connected · ") + modelAdi(veri.model);
        status.className = "status online";
    } catch (hata) {
        status.textContent = t("● Sunucuya bağlanılamadı (baslat.bat çalışıyor mu?)", "● Cannot reach the server (is baslat.bat running?)");
        status.className = "status offline";
    }
}


// ---------------------------------------------------------
// 1) Dosya seçilince: oku, dalga şeklini çiz
// ---------------------------------------------------------
async function dosyaSecildi() {
    const file = audioFile.files[0];
    if (!file) return;

    selectionNumber++;
    const thisSelection = selectionNumber;

    audioBufferData = null;
    analyzeButton.disabled = true;

    // Oynatıcıya dosyayı ver
    if (currentAudioUrl) URL.revokeObjectURL(currentAudioUrl);
    currentAudioUrl = URL.createObjectURL(file);
    audioPlayer.src = currentAudioUrl;
    audioPlayer.hidden = false;
    audioPlayer.load();

    // Dosya bilgileri
    $("fileInfo").textContent = t("Seçilen dosya: ", "Selected file: ") + file.name;
    $("audioName").textContent = file.name;
    $("audioSize").textContent = (file.size / 1024).toFixed(2) + " KB";
    $("audioType").textContent = file.type || t("Tarayıcı türü belirleyemedi", "Unknown type");

    clearResult();
    clearMetrics();
    message.textContent = t("Ses dosyası okunuyor...", "Reading the audio file...");
    waveformInfo.textContent = t("Dalga şekli hazırlanıyor...", "Preparing waveform...");

    try {
        if (!audioContext || audioContext.state === "closed") {
            audioContext = new AudioContext();
        }

        const arrayBuffer = await file.arrayBuffer();
        const decoded = await audioContext.decodeAudioData(arrayBuffer);

        if (thisSelection !== selectionNumber) return;

        audioBufferData = decoded;
        drawWaveform(decoded);

        waveformInfo.textContent =
            t("Dalga şekli · ", "Waveform · ") + decoded.sampleRate + " Hz · " +
            decoded.numberOfChannels + t(" kanal", " channel(s)");
        message.textContent =
            t("Dosya hazır. Sesi dinleyebilir veya Sesi Analiz Et butonuna basabilirsin.", "File ready. You can listen to it or press Analyze Sound.");
    } catch (error) {
        if (thisSelection !== selectionNumber) return;

        waveform.style.display = "none";
        waveformInfo.textContent = "";
        message.textContent =
            t("Dosya okunamadı. Lütfen tarayıcının desteklediği bir WAV veya MP3 dosyası dene.", "Could not read the file. Please try a WAV or MP3 file.");
        audioBufferData = null;
    }

    analyzeButton.disabled = false;
}
audioFile.addEventListener("change", dosyaSecildi);

function clearMetrics() {
    ["duration", "sampleRate", "channels", "rms", "peak", "peakDb"]
        .forEach(id => $(id).textContent = "—");
}

function clearResult() {
    $("soundResult").textContent = t("Henüz sonuç yok", "No result yet");
    $("confidence").textContent = t("Güven skoru: Hesaplanmadı", "Confidence: not calculated");
    $("confidenceBar").style.width = "0";
    $("dominantFreq").textContent = "—";
    $("resultTime").textContent = "—";
    $("probList").innerHTML = '<p class="muted">—</p>';
}

// Ses örneklerinden dalga şekli çizimi
function drawWaveform(buffer) {
    const ctx = waveform.getContext("2d");
    const width = waveform.width;
    const height = waveform.height;
    const samples = buffer.getChannelData(0);
    const step = Math.max(1, Math.floor(samples.length / width));
    const middle = height / 2;

    waveform.style.display = "block";

    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#0b1120";
    ctx.fillRect(0, 0, width, height);

    // Orta çizgi
    ctx.strokeStyle = "#334155";
    ctx.beginPath();
    ctx.moveTo(0, middle);
    ctx.lineTo(width, middle);
    ctx.stroke();

    // Her piksel sütunu için o aralıktaki en küçük ve en büyük değer
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x < width; x++) {
        const start = x * step;
        const end = Math.min(start + step, samples.length);
        let min = 1;
        let max = -1;
        for (let i = start; i < end; i++) {
            min = Math.min(min, samples[i]);
            max = Math.max(max, samples[i]);
        }
        ctx.moveTo(x, middle - max * middle);
        ctx.lineTo(x, middle - min * middle);
    }
    ctx.stroke();
}


// ---------------------------------------------------------
// 2) "Sesi Analiz Et" butonu
// ---------------------------------------------------------
analyzeButton.addEventListener("click", async function () {
    if (!audioFile.files.length) {
        alert(t("Lütfen önce bir ses dosyası seç.", "Please choose an audio file first."));
        return;
    }
    if (!audioBufferData) {
        alert(t("Ses henüz çözümlenemedi. Lütfen desteklenen bir WAV veya MP3 dosyası seç.", "The audio could not be decoded. Please choose a WAV or MP3 file."));
        return;
    }

    // a) Sinyal ölçümlerini tarayıcıda hesapla (gerçek değerler)
    showSignalMetrics(audioBufferData);
    showSpectrum(audioBufferData);

    // b) Dosyayı sunucuya gönder, yapay zekâ sonucunu al
    analyzeButton.disabled = true;
    analyzeButton.classList.add("loading");             // dönen simgeyi göster
    analyzeButton.textContent = t("Analiz ediliyor...", "Analyzing...");
    message.textContent = t("Ses sunucuya gönderiliyor...", "Sending audio to the server...");

    try {
        // FormData: dosyayı internet formu gibi paketler
        const form = new FormData();
        form.append("dosya", audioFile.files[0]);
        form.append("frekans_hz", olculenFrekans);   // ölçtüğümüz frekansı da gönder

        const cevap = await fetch(SUNUCU + "/api/analiz", {
            method: "POST",
            body: form
        });

        if (!cevap.ok) throw new Error("Sunucu hata verdi: " + cevap.status);

        const sonuc = await cevap.json();
        showResult(sonuc);
        message.textContent = t("Analiz tamamlandı.", "Analysis complete.");
        if (sesCokKisik) {
            message.textContent += t(" ⚠️ Ses çok kısık kaydedildi; sonuç güvenilir olmayabilir. Ses kaynağını mikrofona yaklaştır.", " ⚠️ The recording is very quiet; the result may be unreliable. Move the sound source closer to the microphone.");
        }
        loadHistory();
    } catch (hata) {
        message.textContent =
            t("Sunucuya ulaşılamadı. Sinyal ölçümleri hesaplandı ama yapay zekâ sonucu alınamadı.", "Server unreachable. Signal measurements were calculated but no AI result was received.");
    }

    analyzeButton.disabled = false;
    analyzeButton.classList.remove("loading");          // simgeyi kaldır
    analyzeButton.textContent = t("Sesi Analiz Et", "Analyze Sound");
});

// Süre, RMS, tepe gibi ölçümleri hesaplayıp yazar
function showSignalMetrics(buffer) {
    const channels = buffer.numberOfChannels;
    let sumSquares = 0;
    let peak = 0;
    let totalSamples = 0;

    for (let channel = 0; channel < channels; channel++) {
        const samples = buffer.getChannelData(channel);
        for (let i = 0; i < samples.length; i++) {
            sumSquares += samples[i] * samples[i];
            peak = Math.max(peak, Math.abs(samples[i]));
            totalSamples++;
        }
    }

    const rms = Math.sqrt(sumSquares / totalSamples);
    const peakDb = peak > 0 ? 20 * Math.log10(peak) : -Infinity;
    sesCokKisik = peak < 0.05;                   // tepe -26 dBFS'in altındaysa kayıt çok kısık

    $("duration").textContent = buffer.duration.toFixed(2) + t(" saniye", " s");
    $("sampleRate").textContent = buffer.sampleRate.toLocaleString("tr-TR") + " Hz";
    $("channels").textContent =
        channels + (channels === 1 ? " (Mono)" : channels === 2 ? " (Stereo)" : t(" (çok kanallı)", " (multichannel)"));
    $("rms").textContent = rms.toFixed(6);
    $("peak").textContent = peak.toFixed(6);
    $("peakDb").textContent =
        Number.isFinite(peakDb) ? peakDb.toFixed(2) + " dBFS" : "Sessiz sinyal";
}

// Sunucudan gelen sonucu ekrana yazar
function showResult(sonuc) {
    sonSonuc = sonuc;                  // dil değişince yeniden göstermek için sakla
    const yuzde = Math.round(sonuc.guven * 100);

    // Seçili dildeki ad büyük, diğer dildeki ad yanında küçük gri
    $("soundResult").innerHTML = "";
    $("soundResult").textContent = t(sonuc.ses, sonuc.ses_en || sonuc.ses);
    if (sonuc.ses_en) {
        const ikinciAd = document.createElement("span");
        ikinciAd.className = "en-buyuk";
        ikinciAd.textContent = "(" + t(sonuc.ses_en, sonuc.ses) + ")";
        $("soundResult").appendChild(ikinciAd);
    }
    if (sonuc.sahte_veri) {
        const etiket = document.createElement("span");
        etiket.className = "badge";
        etiket.textContent = "sahte veri";
        $("soundResult").appendChild(etiket);
    }

    // Güven seviyesine göre renk: yüksek yeşil, orta sarı, düşük kırmızı
    const seviye = guvenSeviyesi(sonuc.guven);
    $("confidenceBar").style.width = yuzde + "%";
    $("confidenceBar").className = "bar-fill " + seviye.sinif;
    $("confidence").textContent = t("Güven skoru: %", "Confidence: ") + yuzde + t("", "%") + " (" + seviye.ad + ")";
    $("dominantFreq").textContent = sonuc.frekans_hz + " Hz";
    $("resultTime").textContent = formatTime(sonuc.zaman);

    // Kararı hangi model verdi (uzman model mi, genel model mi)
    $("customResult").textContent = kaynakAdi(sonuc.kaynak) || "—";

    // Tüm olasılıkları çubuk olarak çiz
    const liste = $("probList");
    liste.innerHTML = "";
    sonuc.olasiliklar.forEach((item, sira) => {
        const satir = document.createElement("div");
        satir.className = "prob-row" + (sira === 0 ? " top" : "");

        const ad = document.createElement("span");
        ad.textContent = t(item.ses, item.ses_en || item.ses);
        if (item.ses_en) {
            const ikinciAd = document.createElement("small");   // altına küçük gri diğer dildeki ad
            ikinciAd.className = "en";
            ikinciAd.textContent = t(item.ses_en, item.ses);
            ad.appendChild(ikinciAd);
        }

        const bar = document.createElement("div");
        bar.className = "bar";
        const dolgu = document.createElement("div");
        dolgu.className = "bar-fill";
        dolgu.style.width = Math.round(item.oran * 100) + "%";
        bar.appendChild(dolgu);

        const oran = document.createElement("span");
        oran.textContent = yuzdeYaz(item.oran);

        satir.append(ad, bar, oran);
        liste.appendChild(satir);
    });
}


// ---------------------------------------------------------
// 4) Frekans spektrumu (Ayrık Fourier Dönüşümü - DFT)
// ---------------------------------------------------------
function showSpectrum(buffer) {
    const N = 2048;                              // incelenecek örnek sayısı
    const ornekler = buffer.getChannelData(0);   // ilk kanal
    const fs = buffer.sampleRate;                // örnekleme frekansı

    // a) Hız için cos/sin tablolarını ve Hann penceresini bir kez hesapla
    const cosT = [], sinT = [], pencere = [];
    for (let n = 0; n < N; n++) {
        cosT.push(Math.cos(2 * Math.PI * n / N));
        sinT.push(Math.sin(2 * Math.PI * n / N));
        pencere.push(0.5 - 0.5 * Math.cos(2 * Math.PI * n / (N - 1)));   // Hann penceresi
    }

    // b) Sesi N örneklik parçalara böl, en güçlü 20 parçayı seç
    //    (sessiz kısımlar hesaba girmesin)
    const parcalar = [];
    for (let bas = 0; bas + N <= ornekler.length; bas += N / 2) {
        let enerji = 0;
        for (let n = 0; n < N; n++) enerji += ornekler[bas + n] ** 2;
        parcalar.push({ bas: bas, enerji: enerji });
    }
    if (parcalar.length === 0) parcalar.push({ bas: 0, enerji: 0 });   // çok kısa ses
    parcalar.sort((a, b) => b.enerji - a.enerji);
    const secilenler = parcalar.slice(0, 20);

    // c) Her parçanın DFT'sini al: X[k] = Σ x[n]·e^(-j2πkn/N)
    const spektrumlar = [];
    for (const p of secilenler) {
        // Parçanın ortalamasını (DC bileşeni, 0 Hz) çıkar: mikrofonun kayması sonucu bozmasın
        let ortalama = 0;
        for (let n = 0; n < N; n++) ortalama += (ornekler[p.bas + n] || 0) / N;

        const spektrum = [];
        for (let k = 0; k < N / 2; k++) {
            let gercek = 0, sanal = 0;
            for (let n = 0; n < N; n++) {
                const x = ((ornekler[p.bas + n] || 0) - ortalama) * pencere[n];
                const i = (k * n) % N;
                gercek += x * cosT[i];
                sanal -= x * sinT[i];
            }
            spektrum.push(Math.sqrt(gercek * gercek + sanal * sanal));
        }
        spektrumlar.push(spektrum);
    }

    // d) Her frekans için parçaların ORTANCASINI (medyan) al.
    //    Tek bir çıtırtı ya da mikrofona nefes ("pof" sesi) sonucu bozmasın.
    const genlikler = [];
    for (let k = 0; k < N / 2; k++) {
        const degerler = spektrumlar.map(s => s[k]).sort((a, b) => a - b);
        genlikler.push(degerler[Math.floor(degerler.length / 2)]);
    }

    // e) En büyük genlikli frekans = baskın frekans.
    //    40 Hz'in altını atla: orası duyulabilir ses değil, mikrofon darbesi ve titreşim bölgesi.
    const cozunurluk = fs / N;                   // bir çubuğun genişliği (Hz)
    const enAltK = Math.ceil(40 / cozunurluk);
    let enIyiK = enAltK;
    for (let k = enAltK; k < genlikler.length - 1; k++) {
        if (genlikler[k] > genlikler[enIyiK]) enIyiK = k;
    }

    // f) Parabolik ara değerleme: tepe ve iki komşusundan daha hassas frekans
    //    (kayma en fazla yarım çubuk olabilir)
    const a = genlikler[enIyiK - 1], b = genlikler[enIyiK], c = genlikler[enIyiK + 1];
    const payda = a - 2 * b + c;
    let kayma = payda !== 0 ? 0.5 * (a - c) / payda : 0;
    kayma = Math.max(-0.5, Math.min(0.5, kayma));
    const baskin = Math.round((enIyiK + kayma) * cozunurluk);
    $("realPeakFreq").textContent = baskin + " Hz";
    olculenFrekans = baskin;                     // sunucuya göndermek için sakla

    drawSpectrum(genlikler, cozunurluk, enIyiK);
}

// Spektrumu çizer: yatay eksen frekans (Hz), dikey eksen genlik (dB)
function drawSpectrum(genlikler, cozunurluk, enIyiK) {
    const canvas = $("spectrum");
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    const altBosluk = 28;                       // eksen yazıları için
    const maxHz = Math.min(8000, genlikler.length * cozunurluk);  // 0-8 kHz göster
    const kSayisi = Math.floor(maxHz / cozunurluk);

    // Genliği desibele çevir: dB = 20·log10(genlik / en büyük genlik)
    const enBuyuk = genlikler[enIyiK] || 1;
    const dB = genlikler.map(g => 20 * Math.log10(g / enBuyuk + 1e-9));
    const minDb = -80;                           // -80 dB altını gösterme

    ctx.fillStyle = "#0b1120";
    ctx.fillRect(0, 0, W, H);

    // Eksen çizgileri ve yazıları (her 1000 Hz'de bir)
    ctx.font = "22px Segoe UI";
    ctx.fillStyle = "#64748b";
    ctx.strokeStyle = "#1e293b";
    for (let hz = 0; hz <= maxHz; hz += 1000) {
        const x = hz / maxHz * W;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H - altBosluk);
        ctx.stroke();
        ctx.fillText(hz === 0 ? "0" : (hz / 1000) + " kHz", x + 4, H - 7);
    }

    // Spektrum eğrisi
    ctx.beginPath();
    ctx.moveTo(0, H - altBosluk);
    for (let k = 0; k <= kSayisi; k++) {
        const x = k / kSayisi * W;
        const oran = Math.max(0, (dB[k] - minDb) / -minDb);   // 0 ile 1 arası
        const y = (H - altBosluk) * (1 - oran);
        ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H - altBosluk);
    ctx.closePath();
    ctx.fillStyle = "rgba(56, 189, 248, 0.25)";
    ctx.fill();
    ctx.strokeStyle = "#38bdf8";
    ctx.stroke();

    // Baskın frekansı işaretle
    if (enIyiK <= kSayisi) {
        const x = enIyiK / kSayisi * W;
        ctx.strokeStyle = "#fbbf24";
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H - altBosluk);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#fbbf24";
        ctx.fillText(olculenFrekans + " Hz", x + 6, 24);   // ölçülen (hassas) değer
    }
}


// ---------------------------------------------------------
// 3) Analiz geçmişini sunucudan getir
// ---------------------------------------------------------
async function loadHistory() {
    try {
        const cevap = await fetch(SUNUCU + "/api/gecmis");
        const gecmis = await cevap.json();
        showStats(gecmis);
        const liste = $("historyList");

        if (gecmis.length === 0) {
            liste.innerHTML = '<p class="muted">' + t("Henüz analiz kaydı bulunmuyor.", "No analyses yet.") + '</p>';
            return;
        }

        liste.innerHTML = "";
        gecmis.forEach(kayit => {
            const satir = document.createElement("div");
            satir.className = "history-item";

            const baslik = document.createElement("strong");
            baslik.textContent = sesAdi(kayit) + " · " + yuzdeYaz(kayit.guven);

            const detay = document.createElement("p");
            detay.className = "muted";
            detay.textContent =
                kayit.dosya_adi + " · " + kayit.frekans_hz + " Hz · " + formatTime(kayit.zaman);

            satir.append(baslik, detay);
            liste.appendChild(satir);
        });
    } catch (hata) {
        // Sunucu kapalıysa geçmiş boş kalır, sorun değil
    }
}

// "2026-11-28T17:20:05" -> "28.11.2026 17:20:05"
function formatTime(isoText) {
    return new Date(isoText).toLocaleString("tr-TR");
}

// Sayfa kapanırken kaynakları temizle
window.addEventListener("beforeunload", function () {
    if (currentAudioUrl) URL.revokeObjectURL(currentAudioUrl);
    if (audioContext && audioContext.state !== "closed") audioContext.close();
});


// ---------------------------------------------------------
// 6) Güven skorunu üç seviyeye ayırır
// ---------------------------------------------------------
function guvenSeviyesi(guven) {
    if (guven >= 0.7) return { sinif: "yuksek", ad: t("Yüksek", "High") };
    if (guven >= 0.4) return { sinif: "orta", ad: t("Orta", "Medium") };
    return { sinif: "dusuk", ad: t("Düşük", "Low") };
}


// ---------------------------------------------------------
// 5) İstatistikler (analiz geçmişinden hesaplanır)
// ---------------------------------------------------------
function showStats(gecmis) {
    $("statTotal").textContent = gecmis.length;

    const liste = $("topSounds");
    if (gecmis.length === 0) {
        $("statAvg").textContent = "—";
        $("statLast").textContent = "—";
        liste.innerHTML = '<p class="muted">' + t("Henüz veri yok.", "No data yet.") + '</p>';
        return;
    }

    // a) Ortalama güven: tüm güven skorlarını topla, kayıt sayısına böl
    let toplamGuven = 0;
    gecmis.forEach(kayit => toplamGuven += kayit.guven);
    $("statAvg").textContent = yuzdeYaz(toplamGuven / gecmis.length);

    // b) En son duyulan ses (liste en yeniden eskiye sıralı, ilki en yeni)
    $("statLast").textContent = sesAdi(gecmis[0]);

    // c) Her sesin kaç kez duyulduğunu say: { "Siren": 3, "Yağmur": 1, ... }
    const sayilar = {};
    gecmis.forEach(kayit => {
        if (kayit.ses === "Tanınamadı") return;   // tanınamayanlar bir "ses" değil, sayma
        sayilar[sesAdi(kayit)] = (sayilar[sesAdi(kayit)] || 0) + 1;
    });

    // d) Çoktan aza sırala, ilk 5'i çubuk olarak çiz
    const sirali = Object.entries(sayilar).sort((a, b) => b[1] - a[1]);
    if (sirali.length === 0) {
        liste.innerHTML = '<p class="muted">' + t("Henüz tanınan ses yok.", "No recognized sounds yet.") + '</p>';
        return;
    }
    const enCok = sirali[0][1];

    liste.innerHTML = "";
    sirali.slice(0, 5).forEach(([ses, adet], sira) => {
        const satir = document.createElement("div");
        satir.className = "prob-row" + (sira === 0 ? " top" : "");

        const ad = document.createElement("span");
        ad.textContent = ses;

        const bar = document.createElement("div");
        bar.className = "bar";
        const dolgu = document.createElement("div");
        dolgu.className = "bar-fill";
        dolgu.style.width = Math.round(adet / enCok * 100) + "%";
        bar.appendChild(dolgu);

        const sayi = document.createElement("span");
        sayi.textContent = adet + t(" kez", "×");

        satir.append(ad, bar, sayi);
        liste.appendChild(satir);
    });
}


// ---------------------------------------------------------
// 7) Mikrofondan dinleme
// ---------------------------------------------------------
const KAYIT_SURESI = 5;                     // kaç saniye dinlenecek
const micButton = $("micButton");

micButton.addEventListener("click", async function () {
    // a) Mikrofon izni iste
    let akis;
    try {
        akis = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
        });
    } catch (hata) {
        message.textContent = t("Mikrofona erişilemedi. Tarayıcıda mikrofon iznini kontrol et.", "Cannot access the microphone. Check the browser permission.");
        return;
    }

    // b) Kaydı başlat, geri sayım göster
    const kaydedici = new MediaRecorder(akis);
    const parcalar = [];
    kaydedici.ondataavailable = olay => parcalar.push(olay.data);
    kaydedici.start();

    micButton.disabled = true;
    analyzeButton.disabled = true;
    for (let s = KAYIT_SURESI; s > 0; s--) {
        micButton.textContent = t("🔴 Dinleniyor... ", "🔴 Listening... ") + s;
        message.textContent = t("Ortam dinleniyor, " + s + " saniye kaldı...", "Listening, " + s + " s left...");
        await new Promise(bitti => setTimeout(bitti, 1000));
    }

    // c) Kaydı durdur, mikrofonu kapat
    const durdu = new Promise(bitti => kaydedici.onstop = bitti);
    kaydedici.stop();
    await durdu;
    akis.getTracks().forEach(iz => iz.stop());
    micButton.textContent = t("🎤 5 Saniye Dinle", "🎤 Listen 5 Seconds");
    micButton.disabled = false;

    // d) Kaydı çöz ve WAV dosyasına çevir (sunucu WAV okuyabiliyor)
    if (!audioContext || audioContext.state === "closed") audioContext = new AudioContext();
    const kayit = await new Blob(parcalar).arrayBuffer();
    const buffer = await audioContext.decodeAudioData(kayit);
    const saat = new Date().toLocaleTimeString("tr-TR").replaceAll(":", "-");
    const dosya = new File([wavYap(buffer)], "mikrofon_" + saat + ".wav", { type: "audio/wav" });

    // e) Dosya seçilmiş gibi davran: mevcut adımları aynen kullan
    const kutu = new DataTransfer();
    kutu.items.add(dosya);
    audioFile.files = kutu.files;
    await dosyaSecildi();        // dalga şekli, dosya bilgileri
    analyzeButton.click();       // sinyal ölçümü, spektrum, yapay zekâ
});

// Ses verisini 16 bit, tek kanallı WAV dosyasına çevirir
function wavYap(buffer) {
    // Kaydın ilk 0,3 saniyesini at: mikrofon açılırken oluşan darbe analizi bozmasın
    const atla = Math.floor(0.3 * buffer.sampleRate);
    const ornekler = buffer.getChannelData(0).slice(atla);
    const fs = buffer.sampleRate;
    const veri = new DataView(new ArrayBuffer(44 + ornekler.length * 2));
    const yaz = (konum, metin) => {
        for (let i = 0; i < metin.length; i++) veri.setUint8(konum + i, metin.charCodeAt(i));
    };

    // WAV başlığı (44 bayt): dosya türü, kanal sayısı, örnekleme frekansı vb.
    yaz(0, "RIFF");
    veri.setUint32(4, 36 + ornekler.length * 2, true);
    yaz(8, "WAVE");
    yaz(12, "fmt ");
    veri.setUint32(16, 16, true);       // başlık parçasının boyu
    veri.setUint16(20, 1, true);        // 1 = PCM (sıkıştırmasız)
    veri.setUint16(22, 1, true);        // 1 kanal (mono)
    veri.setUint32(24, fs, true);       // örnekleme frekansı
    veri.setUint32(28, fs * 2, true);   // saniyedeki bayt sayısı
    veri.setUint16(32, 2, true);        // bir örnek = 2 bayt
    veri.setUint16(34, 16, true);       // 16 bit
    yaz(36, "data");
    veri.setUint32(40, ornekler.length * 2, true);

    // Örnekler: -1..+1 arasındaki sayıları -32767..+32767 tam sayılarına çevir
    for (let i = 0; i < ornekler.length; i++) {
        const s = Math.max(-1, Math.min(1, ornekler[i]));
        veri.setInt16(44 + i * 2, s * 32767, true);
    }
    return veri.buffer;
}


// ---------------------------------------------------------
// 8) Sekmeler: menüdeki bağlantıya tıklanınca ilgili bölümü göster
// ---------------------------------------------------------
document.querySelectorAll(".menu a").forEach(baglanti => {
    baglanti.addEventListener("click", function (olay) {
        olay.preventDefault();                       // sayfa başa zıplamasın

        // Tıklanan bağlantıyı seçili göster
        document.querySelectorAll(".menu a").forEach(b => b.classList.remove("active"));
        baglanti.classList.add("active");

        // Sadece seçilen sekmeyi göster, diğerlerini gizle
        document.querySelectorAll(".sekme").forEach(sekme => {
            sekme.hidden = sekme.id !== baglanti.dataset.sekme;
        });
    });
});

// ---------------------------------------------------------
// 9) Arka planda hareketli ses dalgası (sadece görsel süs)
// ---------------------------------------------------------
const dalgaTuvali = $("arkaPlanDalga");
const dalgaCtx = dalgaTuvali.getContext("2d");

function dalgaBoyutla() {
    dalgaTuvali.width = window.innerWidth;
    dalgaTuvali.height = 360;              // giriş bölümünün yüksekliği
}
dalgaBoyutla();
window.addEventListener("resize", dalgaBoyutla);

function dalgaCiz(zaman) {
    const W = dalgaTuvali.width, H = dalgaTuvali.height;
    dalgaCtx.clearRect(0, 0, W, H);

    // Farklı frekans ve hızda 3 sinüs dalgası üst üste
    const dalgalar = [
        { genlik: 40, dalgaBoyu: 300, hiz: 0.0004, renk: "rgba(56, 189, 248, 0.10)" },
        { genlik: 25, dalgaBoyu: 180, hiz: 0.0007, renk: "rgba(56, 189, 248, 0.07)" },
        { genlik: 60, dalgaBoyu: 520, hiz: 0.0002, renk: "rgba(99, 102, 241, 0.07)" },
    ];

    for (const d of dalgalar) {
        dalgaCtx.beginPath();
        for (let x = 0; x <= W; x += 4) {
            const y = 170 + d.genlik * Math.sin(2 * Math.PI * x / d.dalgaBoyu + zaman * d.hiz);
            if (x === 0) dalgaCtx.moveTo(x, y);
            else dalgaCtx.lineTo(x, y);
        }
        dalgaCtx.strokeStyle = d.renk;
        dalgaCtx.lineWidth = 2;
        dalgaCtx.stroke();
    }
    requestAnimationFrame(dalgaCiz);     // bir sonraki karede tekrar çiz (saniyede ~60 kez)
}

// Hareket hassasiyeti ayarı açık olan kullanıcılarda animasyonu başlatma
if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    requestAnimationFrame(dalgaCiz);
}

// ---------------------------------------------------------
// 10) Hazır örnek sesler: düğmeye basınca o dosyayı analiz et
// ---------------------------------------------------------
document.querySelectorAll("button.ornek").forEach(dugme => {
    dugme.addEventListener("click", async function () {
        message.textContent = t("Örnek ses yükleniyor...", "Loading example sound...");

        // a) Ses dosyasını sunucudan indir (web/ornekler klasöründe duruyor)
        const cevap = await fetch("ornekler/" + dugme.dataset.dosya);
        const veri = await cevap.blob();
        const dosya = new File([veri], dugme.dataset.dosya, { type: "audio/wav" });

        // b) Dosya seçilmiş gibi davran ve mevcut adımları aynen çalıştır
        const kutu = new DataTransfer();
        kutu.items.add(dosya);
        audioFile.files = kutu.files;
        await dosyaSecildi();        // dalga şekli, dosya bilgileri
        analyzeButton.click();       // sinyal ölçümü, spektrum, yapay zekâ
    });
});

// ---------------------------------------------------------
// 11) Dil değişince: JavaScript'in yazdığı (değişen) yazıları yenile
//     (Sabit yazıları ceviri.js içindeki sayfayiCevir() çeviriyor)
// ---------------------------------------------------------
function dilDegisti() {
    checkServer();                           // durum rozeti
    loadHistory();                           // geçmiş ve istatistikler
    if (sonSonuc) showResult(sonSonuc);      // son analiz sonucu
    else clearResult();
    message.textContent = t("Analiz için bir ses dosyası seçin.", "Choose an audio file to analyze.");
    
    // Seçili dosya bilgisi
    const secili = audioFile.files[0];
    $("fileInfo").textContent = secili
        ? t("Seçilen dosya: ", "Selected file: ") + secili.name
        : t("Henüz dosya seçilmedi.", "No file selected yet.");
}

// Sayfa ilk açıldığında seçili dili uygula
sayfayiCevir();
if (dil === "en") dilDegisti();


// ---------------------------------------------------------
// 12) Sürükle-bırak: ses dosyasını yükleme alanına bırakınca analiz için hazırla
// ---------------------------------------------------------
const yuklemeAlani = document.querySelector(".upload-area");

yuklemeAlani.addEventListener("dragover", function (olay) {
    olay.preventDefault();                       // tarayıcı dosyayı kendisi açmasın
    yuklemeAlani.classList.add("surukleniyor");
});

yuklemeAlani.addEventListener("dragleave", function () {
    yuklemeAlani.classList.remove("surukleniyor");
});

yuklemeAlani.addEventListener("drop", function (olay) {
    olay.preventDefault();
    yuklemeAlani.classList.remove("surukleniyor");
    if (olay.dataTransfer.files.length === 0) return;
    audioFile.files = olay.dataTransfer.files;   // bırakılan dosyayı seçilmiş gibi yap
    dosyaSecildi();
});
