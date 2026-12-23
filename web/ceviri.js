// =========================================================
// AudioSense - Türkçe / İngilizce dil desteği
//
// Fikir: Sayfadaki sabit yazıların Türkçe ve İngilizce hallerini
// bir listede tutuyoruz. Dil düğmesine basılınca her yazı seçilen
// dildekiyle değiştiriliyor. Seçim tarayıcıda hatırlanıyor.
// Bu dosya app.js'ten ÖNCE yüklenmeli (app.js, t() fonksiyonunu kullanıyor).
// =========================================================

let dil = localStorage.getItem("dil") || "tr";   // son seçilen dil (yoksa Türkçe)
let sonSonuc = null;                               // son analiz sonucu (dil değişince yeniden göstermek için)

// Kısa yardımcı: seçili dile göre iki metinden birini döndür
function t(tr, en) {
    return dil === "en" ? en : tr;
}

// Oranı yüzde olarak yaz: Türkçede "%87", İngilizcede "87%"
function yuzdeYaz(oran) {
    const sayi = Math.round(oran * 100);
    return t("%" + sayi, sayi + "%");
}

// Geçmişteki bir kaydın adını seçili dilde döndür
function sesAdi(kayit) {
    return dil === "en" && kayit.ses_en ? kayit.ses_en : kayit.ses;
}

// Sunucudan gelen Türkçe metinlerin İngilizce karşılıkları
function modelAdi(metin) {
    return t(metin, metin.replace("ses sınıfı", "sound classes"));
}

function kaynakAdi(metin) {
    const sozluk = {
        "Genel model (YAMNet)": "General model (YAMNet)",
        "Uzman model (ESC-50 ile eğitildi)": "Expert model (trained on ESC-50)",
    };
    return dil === "en" && sozluk[metin] ? sozluk[metin] : metin;
}

// Bir değerin yanındaki etiket (ör. "Süre  —" satırındaki "Süre")
const etiket = id => () => document.getElementById(id).previousElementSibling;        // solundaki
const altEtiket = id => () => document.getElementById(id).nextElementSibling;         // altındaki
const kartBasligi = id => () => document.getElementById(id).closest(".card").querySelector("h2");

// Sayfadaki sabit yazılar: [CSS seçici, Türkçe, İngilizce]
// (HTML etiketi içeren metinler innerHTML ile yazılıyor)
const SABIT_YAZILAR = [
    // Menü ve giriş
    ['.menu a[data-sekme="sekmeAnaliz"]', "🎙️ Ses Analizi", "🎙️ Sound Analysis"],
    ['.menu a[data-sekme="sekmeGecmis"]', "🕒 Geçmiş ve İstatistikler", "🕒 History & Statistics"],
    ['.menu a[data-sekme="sekmeHakkinda"]', "ℹ️ Hakkında", "ℹ️ About"],
    ["header h1", "Ortamdaki sesleri dinler, yapay zekâ ile tanır.", "Listens to your surroundings, recognizes sounds with AI."],
    ["header .subtitle", "Bir ses dosyası yükleyin ya da mikrofonla 5 saniye dinletin. Sistem sesi iki yapay zekâ modeliyle analiz eder; sonucu, güven skorunu ve frekans spektrumunu gösterir.",
        "Upload an audio file or let the microphone listen for 5 seconds. The system analyzes the sound with two AI models and shows the result, confidence score and frequency spectrum."],
    [".adimlar span:nth-child(1)", "<b>1</b> Sesi al", "<b>1</b> Capture sound"],
    [".adimlar span:nth-child(2)", "<b>2</b> Parmak izini çıkar (YAMNet)", "<b>2</b> Extract fingerprint (YAMNet)"],
    [".adimlar span:nth-child(3)", "<b>3</b> İki model karar versin", "<b>3</b> Two models decide"],
    [".adimlar span:nth-child(4)", "<b>4</b> Sonucu göster", "<b>4</b> Show the result"],

    // Ses analizi kartı
    ["#analysis h2", "🎙️ Ses Analizi", "🎙️ Sound Analysis"],
    ["#analysis > p.muted", "Analiz etmek istediğiniz ses dosyasını seçin.", "Choose the audio file you want to analyze."],
    [".upload-area > p:first-child", "Ses dosyanızı seçin ya da buraya sürükleyip bırakın.", "Choose an audio file or drag and drop it here."],
    [".dosya-dugme", "📁 Dosya Seç", "📁 Choose File"],
    ["#analyzeButton", "Sesi Analiz Et", "Analyze Sound"],
    ["#micButton", "🎤 5 Saniye Dinle", "🎤 Listen 5 Seconds"],
    [".ornekler > span", "Hazır örnek sesler:", "Example sounds:"],
    ['button.ornek[data-dosya="kopek.wav"]', "🐕 Köpek", "🐕 Dog"],
    ['button.ornek[data-dosya="siren.wav"]', "🚨 Siren", "🚨 Siren"],
    ['button.ornek[data-dosya="yagmur.wav"]', "🌧️ Yağmur", "🌧️ Rain"],
    ['button.ornek[data-dosya="bebek.wav"]', "👶 Bebek ağlaması", "👶 Crying baby"],
    [".kucuk", "Örnek sesler ESC-50 veri setinden alınmıştır (K. J. Piczak, CC BY-NC 3.0).",
        "Example sounds are from the ESC-50 dataset (K. J. Piczak, CC BY-NC 3.0)."],

    // Sonuç kartı
    ["#results h2", "🔎 Sınıflandırma Sonucu", "🔎 Classification Result"],
    ["#results > p.muted", "Yapay zekâ modelinin tahmini", "AI model prediction"],
    [etiket("customResult"), "Kararı veren model", "Decided by"],
    [etiket("dominantFreq"), "Baskın frekans", "Dominant frequency"],
    [etiket("resultTime"), "Analiz zamanı", "Analysis time"],
    ["#results h3", "Ayrıntılı olasılıklar (YAMNet)", "Detailed probabilities (YAMNet)"],

    // Spektrum, sinyal ve dosya kartları
    ["#spectrumCard h2", "🎚️ Frekans Spektrumu", "🎚️ Frequency Spectrum"],
    ["#spectrumCard > p.muted", "Sesin hangi frekanslarda yoğunlaştığını gösterir (Fourier dönüşümü ile hesaplanır).",
        "Shows which frequencies the sound is concentrated in (computed with the Fourier transform)."],
    [etiket("realPeakFreq"), "Ölçülen baskın frekans", "Measured dominant frequency"],
    [kartBasligi("duration"), "📈 Sinyal Analiz Sonuçları", "📈 Signal Analysis"],
    [etiket("duration"), "Süre", "Duration"],
    [etiket("sampleRate"), "Örnekleme frekansı", "Sample rate"],
    [etiket("channels"), "Kanal sayısı", "Channels"],
    [etiket("rms"), "RMS genliği", "RMS amplitude"],
    [etiket("peak"), "Tepe genliği", "Peak amplitude"],
    [etiket("peakDb"), "Tepe seviyesi", "Peak level"],
    [kartBasligi("audioName"), "📊 Dosya Bilgileri", "📊 File Information"],
    [etiket("audioName"), "Dosya adı", "File name"],
    [etiket("audioSize"), "Dosya boyutu", "File size"],
    [etiket("audioType"), "Format", "Format"],

    // Geçmiş sekmesi
    ["#statsCard h2", "📋 İstatistikler", "📋 Statistics"],
    [altEtiket("statTotal"), "Toplam analiz", "Total analyses"],
    [altEtiket("statAvg"), "Ortalama güven", "Average confidence"],
    [altEtiket("statLast"), "En son duyulan", "Last heard"],
    ["#statsCard h3", "En sık duyulan sesler", "Most frequent sounds"],
    ["#history h2", "🕒 Analiz Geçmişi", "🕒 Analysis History"],

    // Hakkında sekmesi
    ["#sekmeHakkinda .card:nth-child(1) h2", "🎯 Projenin Amacı", "🎯 Project Goal"],
    ["#sekmeHakkinda .card:nth-child(1) p",
        "AudioSense, ortamdaki sesleri (köpek havlaması, siren, korna, bebek ağlaması, konuşma vb.) yapay zekâ ile tanıyan ve sonuçları web arayüzünde ayrıntılı biçimde gösteren bir sistemdir. Ses bir dosyadan ya da doğrudan mikrofondan alınabilir. Sistem sesin ne olduğunu, ne kadar emin olduğunu, frekans spektrumunu ve sinyal ölçümlerini gösterir; tüm analizleri geçmişte saklar.",
        "AudioSense is a system that recognizes environmental sounds (dog barking, sirens, car horns, crying babies, speech, etc.) with artificial intelligence and presents the results in detail on a web interface. Sound can come from a file or directly from the microphone. The system shows what the sound is, how confident it is, the frequency spectrum and signal measurements, and keeps every analysis in its history."],
    ["#sekmeHakkinda .card:nth-child(2) h2", "🧠 Kullanılan Modeller", "🧠 Models"],
    ["#sekmeHakkinda .card:nth-child(2) li:nth-child(1)",
        "<b>YAMNet (Google):</b> Milyonlarca ses kaydıyla önceden eğitilmiş, 521 ses türünü tanıyan derin öğrenme modeli. Geniş kapsam sağlar.",
        "<b>YAMNet (Google):</b> A deep learning model pre-trained on millions of recordings that recognizes 521 sound classes. Provides broad coverage."],
    ["#sekmeHakkinda .card:nth-child(2) li:nth-child(2)",
        "<b>Uzman model (ESC-50):</b> YAMNet'in çıkardığı ses \"parmak izleri\" üzerine, ESC-50 veri setindeki 2000 kayıtla tarafımızca eğitilen sınıflandırıcı (transfer öğrenme). 5 katlı çapraz doğrulamada <b>%82,6</b> doğruluk.",
        "<b>Expert model (ESC-50):</b> A classifier we trained on YAMNet's sound \"fingerprints\" using the 2,000 recordings of the ESC-50 dataset (transfer learning). <b>82.6%</b> accuracy in 5-fold cross-validation."],
    ["#sekmeHakkinda .card:nth-child(2) li:nth-child(3)",
        "<b>Birleştirme kuralı:</b> Uzman model hem %80'den emin hem de YAMNet'ten daha eminse onun kararı, değilse YAMNet'in kararı geçerlidir.",
        "<b>Fusion rule:</b> The expert model's decision is used if it is at least 80% confident and more confident than YAMNet; otherwise YAMNet's decision is used."],
    ["#sekmeHakkinda .card:nth-child(3) h2", "🛠️ Kullanılan Teknolojiler", "🛠️ Technologies"],
    ["#sekmeHakkinda .card:nth-child(3) li:nth-child(1)", "<b>Arka yüz:</b> Python, FastAPI, SQLite", "<b>Back end:</b> Python, FastAPI, SQLite"],
    ["#sekmeHakkinda .card:nth-child(3) li:nth-child(2)", "<b>Yapay zekâ:</b> TensorFlow Lite (YAMNet), scikit-learn", "<b>AI:</b> TensorFlow Lite (YAMNet), scikit-learn"],
    ["#sekmeHakkinda .card:nth-child(3) li:nth-child(3)", "<b>Ön yüz:</b> HTML, CSS, JavaScript, Web Audio API", "<b>Front end:</b> HTML, CSS, JavaScript, Web Audio API"],
    ["#sekmeHakkinda .card:nth-child(3) li:nth-child(4)", "<b>Sinyal işleme:</b> Ayrık Fourier Dönüşümü (DFT), Hann penceresi, RMS / dBFS ölçümü",
        "<b>Signal processing:</b> Discrete Fourier Transform (DFT), Hann window, RMS / dBFS measurement"],
    ["#sekmeHakkinda .card:nth-child(4) h2", "👤 Hazırlayan", "👤 Author"],
    ["#sekmeHakkinda .card:nth-child(4) li:nth-child(1) b", "Öğrenci:", "Student:"],
       ["#sekmeHakkinda .card:nth-child(4) li:nth-child(2)", "<b>Bölüm:</b> Elektrik-Elektronik Mühendisliği", "<b>Department:</b> Electrical and Electronics Engineering"],
    ["#sekmeHakkinda .card:nth-child(4) li:nth-child(3)", "<b>Üniversite:</b> İzmir Katip Çelebi Üniversitesi", "<b>University:</b> Izmir Katip Celebi University"],
    ["#sekmeHakkinda .card:nth-child(4) li:nth-child(4)", "<b>Danışman:</b> Doç. Dr. Mehmet Erdal Özbek", "<b>Supervisor:</b> Assoc. Prof. Dr. Mehmet Erdal Özbek"],
    ["#sekmeHakkinda .card:nth-child(4) p.muted", "Bitirme Projesi · 2026–2027", "Graduation Project · 2026–2027"],
    ["#sekmeHakkinda .card:nth-child(5) h2", "📚 Kaynaklar ve Lisanslar", "📚 Sources & Licenses"],
    ["#sekmeHakkinda .card:nth-child(5) li:nth-child(1)", "YAMNet – Google, TensorFlow Hub (Apache 2.0 lisansı)", "YAMNet – Google, TensorFlow Hub (Apache 2.0 license)"],
    ["#sekmeHakkinda .card:nth-child(5) li:nth-child(2)", "ESC-50 veri seti – K. J. Piczak, 2015 (CC BY-NC 3.0 lisansı)", "ESC-50 dataset – K. J. Piczak, 2015 (CC BY-NC 3.0 license)"],
    ["#sekmeHakkinda .card:nth-child(5) li:nth-child(3)", "Geliştirme sürecinde Claude (Anthropic) yapay zekâ asistanından destek alınmıştır.",
        "Claude (Anthropic) AI assistant was used for support during development."],
    ["footer", "Ortam Sesi Tanıma · Bitirme Projesi · Web Arayüzü", "Environmental Sound Recognition · Graduation Project · Web Interface"],
];

// Sayfadaki bütün sabit yazıları seçili dile çevir
function sayfayiCevir() {
    document.documentElement.lang = dil;
    for (const [secici, tr, en] of SABIT_YAZILAR) {
        // Seçici bir metin ya da öğeyi bulan küçük bir fonksiyon olabilir
        const oge = typeof secici === "function" ? secici() : document.querySelector(secici);
        if (oge) oge.innerHTML = t(tr, en);
    }
    // Dil düğmelerinden seçili olanı vurgula
    document.querySelectorAll(".dil-secici button").forEach(d => {
        d.classList.toggle("secili", d.dataset.dil === dil);
    });
}

// Dil düğmeleri: TR / EN
document.querySelectorAll(".dil-secici button").forEach(dugme => {
    dugme.addEventListener("click", function () {
        dil = dugme.dataset.dil;
        localStorage.setItem("dil", dil);     // seçimi hatırla
        sayfayiCevir();
        dilDegisti();                          // app.js'teki değişen yazıları da yenile
    });
});
