<p align="center">
  <img src="assets/logo.svg" alt="Hesaplayıcı Logosu" width="76" />
</p>

<h1 align="center">⚡ Hesaplayıcı</h1>

<p align="center">
  <b>Google Antigravity İçin Tamamen Yerel Çoklu AI Kota, Tükenme Tahmini, Maliyet &amp; Paralel AI Arena Eklentisi</b><br/>
  <sub>%100 yerel · Harici sunucu gerektirmez · Sol menü ve sağ yan panele entegre MCP App</sub>
</p>

<p align="center">
  <a href="README.md">🇬🇧 English</a> · <a href="README.tr.md">🇹🇷 Türkçe</a>
</p>

<p align="center">
  <img src="assets/screenshot.png" alt="Hesaplayıcı Arayüz Önizlemesi" width="900" />
</p>

---

## ✨ Öne Çıkan Özellikler

- **Sol Menü Canlı Kota Rozeti:** Aktif hesabın durumunu yeşil / turuncu / kırmızı noktalarla gösterir (`Hesaplayıcı 🟢 83% · 🟠 20%`).
- **4 Kutulu Telemetri Panosu:** Aktif hesap (5 saatlik + haftalık kotalar ve yenilenme saatleri), kullanıma hazır hesap sayısı, en yakın açılacak sayaç ve ortalama kalan kota.
- **Halka Grafikler & 24 Saatlik Tüketim Geçmişi:** Gemini (turkuaz) & Claude (turuncu) halka grafikleri, yatay karşılaştırma şeridi ve 24s sparkline çizgi grafiği.
- **Tükenme Hızı Tahmini & Anlık Rota:** Mevcut harcama hızında kotanın tahmini kaç dakika yeteceğini hesaplar ve en müsait Gemini / Claude hesabını üst şeritte önerir.
- **Resmi `agy` CLI OAuth Doğrulama & Canlı Takip:** Resmi `agy login` ve `agy usage --json` üzerinden gerçek limitleri ölçer; pencere odağında ve 10 saniyede bir (`10sn / 30sn / 60sn`) otomatik günceller.
- **Çoklu API Sağlayıcıları & Yan Yana Arena:** **OpenAI (ChatGPT)**, **Anthropic (Claude API)**, **Google (Gemini API)** ve yerel **Ollama** için aylık `$` bütçe takibi yapar; tek soruyu hepsine paralel gönderip süre (`ms`) ve maliyeti (`$`) yan yana karşılaştırır.
- **Çalışan MCP Köprü Araçları:** Antigravity ajanlarının doğrudan çağırabileceği `get_quota_status`, `ask_claude`, `ask_chatgpt` ve `ask_ollama` MCP araçlarını sunar.
- **Özel Tema & Vurgu Rengi Seçici:** 4 tema (`Gece`, `Uzay`, `Antrasit`, `Açık`), 5 vurgu rengi, dar yan panel için **Kompakt Mod**, favori sabitleme (`⭐`), yenilenme ses zili (`🔔`) ve **TR / EN** anlık dil değişimi.
- **%100 Gizlilik:** Hiçbir OAuth token'ı okunmaz veya saklanmaz; API anahtarları yalnızca bilgisayarınızdaki `${PLUGIN_DATA}/state.json` içinde tutulur ve arayüzde maskelenir.

## 🔌 Sunulan MCP Araçları

| Araç | Açıklama |
|---|---|
| `open_hesaplayici` | Hesaplayıcı arayüzünü sol menüde veya yan panelde açar |
| `get_quota_status` | Aktif Antigravity kotalarını ve API bütçelerini okur |
| `ask_claude` | Kayıtlı Anthropic Claude API anahtarınızla Claude'a sorar |
| `ask_chatgpt` | Kayıtlı OpenAI API anahtarınızla ChatGPT'ye sorar |
| `ask_ollama` | Yerel Ollama modellerine çevrimdışı soru sorar |

## 📦 Tek Tıkla Kurulum (Node.js 20+)

### macOS & Linux
```bash
git clone https://github.com/buurakosee/hesaplayici.git
cd hesaplayici
bash install.sh
```
Onaysız / hızlı kurulum: `bash install.sh --lang=tr --yes`  
Kaldırmak için: `bash uninstall.sh`

### Windows
Repoyu indirin ve **`Install.bat`** dosyasına çift tıklayın.  
Kaldırmak için **`Uninstall.bat`** kullanın.

> Kurulumdan sonra Antigravity açıksa sol menüde **Hesaplayıcı**'nın görünmesi için uygulamayı bir kez kapatıp yeniden açın.

## 🧪 Derleme & Testler
```bash
npm install
npm run build
npm test
```

## 👤 Geliştirici
**[Burak Köse](https://koseburak.com)** · [@buurakosee](https://github.com/buurakosee)

## 📄 Lisans
[MIT](LICENSE)
