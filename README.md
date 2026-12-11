<p align="center">
  <img src="assets/logo.svg" alt="Hesaplayıcı Logo" width="76" />
</p>

<h1 align="center">⚡ Hesaplayıcı</h1>

<p align="center">
  <b>Local Multi-AI Quota, Burn-Rate, Reset Tracker &amp; Parallel AI Arena MCP App for Google Antigravity</b><br/>
  <sub>100% local · Zero external server · Built-in Antigravity Sidebar &amp; Side Pane</sub>
</p>

<p align="center">
  <a href="README.md">🇬🇧 English</a> · <a href="README.tr.md">🇹🇷 Türkçe</a>
</p>

<p align="center">
  <img src="assets/screenshot.png" alt="Hesaplayıcı Dashboard Preview" width="900" />
</p>

---

## ✨ Key Features

- **Live Sidebar Badge:** Shows active account status with green/orange/red quota dots (`Hesaplayıcı 🟢 83% · 🟠 20%`).
- **4-Card Telemetry Hero:** Active account (5h + Weekly quotas & reset dates), Ready count, Next reset countdown, and Average remaining quota.
- **Comparative Donuts & 24h Sparkline:** Active Gemini & Claude donut rings, horizontally scrollable account comparison strip, and 24-hour usage history chart.
- **Burn-Rate ETA & Smart Route Advisor:** Estimates remaining minutes at current burn speed and suggests which account currently has the highest Gemini / Claude quota.
- **Official `agy` CLI OAuth & Live Polling:** Verifies via official `agy login` + `agy usage --json` and refreshes automatically every 10s (configurable `10s / 30s / 60s`) and on window focus.
- **Multi-Provider API & Parallel AI Arena:** Track monthly `$` budgets and send one prompt simultaneously to **OpenAI (ChatGPT)**, **Anthropic (Claude API)**, **Google (Gemini API)**, and local **Ollama** side-by-side with latency (`ms`) and cost comparison.
- **Working MCP Bridge Tools:** Exposes `get_quota_status`, `ask_claude`, `ask_chatgpt`, and `ask_ollama` directly to Antigravity agents.
- **Custom Themes & Accents:** 4 themes (`Midnight`, `Obsidian`, `Slate`, `Light`) + 5 accent colors + Compact side-pane mode + **EN / TR** instant language switch.
- **100% Private:** No OAuth tokens are read or stored; API keys stay only on your machine in `${PLUGIN_DATA}/state.json` and are masked in the UI.

## 🔌 Exposed MCP Tools

| Tool | Description |
|---|---|
| `open_hesaplayici` | Opens the Hesaplayıcı UI in the sidebar or side pane |
| `get_quota_status` | Returns active Antigravity quotas and API spend/budget |
| `ask_claude` | Sends a prompt via your saved Anthropic Claude API key |
| `ask_chatgpt` | Sends a prompt via your saved OpenAI API key |
| `ask_ollama` | Queries your locally running Ollama models offline |

## 📦 One-Click Installation (Node.js 20+)

### macOS & Linux
```bash
git clone https://github.com/buurakosee/hesaplayici.git
cd hesaplayici
bash install.sh
```
Non-interactive / Turkish default: `bash install.sh --lang=tr --yes`  
Uninstall: `bash uninstall.sh`

### Windows
Download the repository and double-click **`Install.bat`**.  
Uninstall anytime with **`Uninstall.bat`**.

> Restart Antigravity once after installing so **Hesaplayıcı** appears in the left sidebar.

## 🧪 Build & Tests
```bash
npm install
npm run build
npm test
```

## 👤 Author
**[Burak Köse](https://koseburak.com)** · [@buurakosee](https://github.com/buurakosee)

## 📄 License
[MIT](LICENSE)
