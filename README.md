# ⚡ AI Pulse — Antigravity Çoklu AI Kota & Maliyet Merkezi

Google Antigravity için tamamen yerel çalışan, sol menü ve sağ yan panele entegre **çoklu yapay zeka kota, maliyet ve yenilenme takip eklentisi** (Windows / macOS / Linux).

Harici web sunucusu gerektirmez; doğrudan Antigravity içinde MCP App olarak çalışır.

## Öne Çıkan Özellikler
- **⚡ Antigravity Çoklu Hesap Takibi:**
  - Resmi `agy` CLI (`agy login --status` & `agy usage --json`) ile aktif oturumu otomatik algılar
  - Gemini & Claude kotaları için özel SVG yay göstergeleri (gauges) ve karşılaştırmalı hesap çubukları
  - 5 saatlik & haftalık yenilenme geri sayımları
  - Aile grubu (`familyGroup`) senkronizasyonu ve daha yüksek kotalı hesaba tek tıkla geçiş önerisi
- **💬 OpenAI / ChatGPT API Takibi & Hızlı Test:**
  - Resmi OpenAI API anahtarı (yalnızca yerelde saklanır, modele veya dışarıya gönderilmez)
  - Aylık bütçe limiti ($), harcama ve token takibi, panelden hızlı test sorusu gönderme
- **🦙 Yerel Ollama Desteği:**
  - `127.0.0.1:11434` üzerinde çalışan yerel modelleri ve boyutlarını anında listeler
- **🌐 EN / TR Dil Desteği:** Üst çubuktan tek tıkla anlık dil değiştirme
- **💾 Yedekleme & Gizlilik:** Hesapları JSON olarak dışa/içe aktarma; API anahtarları dışa aktarıma dahil edilmez ve maskelenir.

## Kurulum (Node.js 20+)

### macOS & Linux
```bash
git clone https://github.com/buurakosee/ai-pulse.git
cd ai-pulse
bash install.sh            # İngilizce
# veya Türkçe varsayılan için:
bash install.sh --lang=tr
```
Kaldırmak için: `bash uninstall.sh`

### Windows
Repoyu indirin ve `Install.bat` dosyasına çift tıklayın. Kaldırmak için `Uninstall.bat` kullanın.

> Kurulumdan sonra Antigravity açıksa sol menüde **AI Pulse** görünmesi için uygulamayı bir kez kapatıp yeniden açın.

## Testler
```bash
npm install
npm run build
npm test
```

## Geliştirici
Burak Köse · Plate Medya Prodüksiyon · [@buurakosee](https://github.com/buurakosee)

## Lisans
MIT
