import { App, applyDocumentTheme, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";
import { estimateBurnRate } from "../burnrate.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const I18N = {
  tr: {
    sub: "Antigravity İçi Canlı Takip", sync: "Yenile", backup: "Yedekle", imp: "İçe Aktar", add: "Hesap Ekle",
    activeAcc: "ŞU AN AKTİF HESAP", readyTitle: "KULLANIMA HAZIR", readySub: "Kullanılabilir görünen",
    soonTitle: "EN YAKIN AÇILACAK", avgTitle: "ORTALAMA KALAN KOTA",
    allStrip: "TÜM HESAPLAR · GEMİNİ & CLAUDE",
    all: "Tümü", avail: "Müsait", low: "Azaldı", wait: "Beklemede",
    search: "Hesap ara...", edit: "Düzenle", setActive: "Aktif Yap", set5h: "5s Kur",
    resetLbl: "Yenilenme:", notDefined: "Bu planda tanımlı değil", ready: "Hazır",
    empty: "Henüz hesap yok. Başlamak için 'Yenile' veya '+ Hesap Ekle'ye tıklayın.",
    mNew: "Yeni Hesap Ekle", mEdit: "Hesabı Düzenle",
    mlLabel: "Görünen Ad", mlEmail: "E-posta", mlPlan: "Plan",
    mlGem: "Gemini Kota:", mlCla: "Claude Kota:",
    mlFam: "Aile Grubu (İsteğe bağlı — grup etiketi)", mlFamPh: "Örn: aile-1 (boş bırakılabilir)",
    mlShared: "Bu gruptaki hesapların kotasını ortak say (senkronize et)",
    mlReset: "Yenilenme Zamanı", mlNotes: "Notlar", mCancel: "Vazgeç", mSave: "Kaydet",
    recMsg: "Aktif hesap kotası kritik seviyeye düştü. Daha müsait hesap:",
  },
  en: {
    sub: "Live In-App Tracker", sync: "Refresh", backup: "Backup", imp: "Import", add: "Add Account",
    activeAcc: "CURRENTLY ACTIVE", readyTitle: "READY TO USE", readySub: "Available accounts",
    soonTitle: "NEXT RESET", avgTitle: "AVERAGE REMAINING",
    allStrip: "ALL ACCOUNTS · GEMINI & CLAUDE",
    all: "All", avail: "Available", low: "Low", wait: "Waiting",
    search: "Search account...", edit: "Edit", setActive: "Set Active", set5h: "Set 5h",
    resetLbl: "Resets in:", notDefined: "Not available in this plan", ready: "Ready",
    empty: "No accounts yet. Click 'Refresh' or '+ Add Account' to start.",
    mNew: "Add New Account", mEdit: "Edit Account",
    mlLabel: "Display Name", mlEmail: "Email", mlPlan: "Plan",
    mlGem: "Gemini Quota:", mlCla: "Claude Quota:",
    mlFam: "Family Group (Optional — group label)", mlFamPh: "e.g. family-1 (optional)",
    mlShared: "Treat quota as shared across this group",
    mlReset: "Reset Time", mlNotes: "Notes", mCancel: "Cancel", mSave: "Save",
    recMsg: "Active account quota is low. Higher quota available on:",
  },
};

const PROVIDER_MODELS = {
  openai: ["gpt-4o-mini", "gpt-4o"],
  anthropic: ["claude-3-5-haiku-latest", "claude-3-5-sonnet-latest"],
  gemini: ["gemini-2.5-flash", "gemini-2.5-pro"],
};

let state = { lang: "tr", compact: false, theme: "midnight", accent: "blue", soundAlert: true, accounts: [], openai: {}, anthropic: {}, gemini: {}, ollama: {} };
let filterMode = "all";
let searchTerm = "";
let sortMode = "smart";
let pollIntervalSec = 10;
let autoSec = 10;
let syncingAgy = false;
let prevWaitingIds = new Set();
const app = new App({ name: "Hesaplayıcı", version: "1.2.0" }, {});

function playReadyChime() {
  if (state.soundAlert === false) return;
  try {
    const ctx = new AudioContext();
    [[523.25, 0], [659.25, 0.12]].forEach(([freq, delay]) => {
      const osc = ctx.createOscillator(), gain = ctx.createGain();
      osc.frequency.value = freq; osc.type = "sine";
      gain.gain.setValueAtTime(0.08, ctx.currentTime + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + 0.25);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + delay + 0.26);
    });
  } catch { /* ses izni yoksa sessiz geç */ }
}

const T = () => I18N[state.lang] || I18N.tr;
const setStatus = (m) => ($("status").textContent = m || "");

function openExternal(url) {
  if (app.getHostCapabilities()?.openLinks) {
    app.openLink({ url }).catch(() => window.open(url, "_blank", "noopener"));
  } else {
    window.open(url, "_blank", "noopener");
  }
}

function initials(label, email) {
  const src = (label || email || "H").trim();
  const parts = src.split(/\s+/);
  return parts.length > 1 ? (parts[0][0] + parts[1][0]).toUpperCase() : src.slice(0, 2).toUpperCase();
}

function fmtCountdown(iso) {
  if (!iso) return "—";
  const diff = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) return T().ready;
  const mins = Math.floor(diff / 60000);
  const h = Math.floor(mins / 60);
  const d = Math.floor(h / 24);
  if (state.lang === "tr") return d > 0 ? `${d} gün ${h % 24} sa. ${mins % 60} dk.` : `${h} sa. ${mins % 60} dk.`;
  return d > 0 ? `${d}d ${h % 24}h ${mins % 60}m` : `${h}h ${mins % 60}m`;
}

function fmtResetDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function quotaDot(pct) {
  if (pct <= 0) return "🔴";
  if (pct <= 30) return "🟠";
  return "🟢";
}

function accountStatus(a) {
  const minQ = a.claudePct === null ? a.geminiPct : Math.min(a.geminiPct, a.claudePct);
  if (minQ <= 0) return "wait";
  if (minQ <= 30) return "low";
  return "avail";
}

function donutSvg(pct, color, label) {
  const val = pct === null ? 0 : pct;
  const r = 30, circ = 2 * Math.PI * r;
  const offset = circ * (1 - Math.max(0, Math.min(100, val)) / 100);
  return `<div class="donut">
    <svg viewBox="0 0 76 76">
      <circle class="tr" cx="38" cy="38" r="${r}"/>
      <circle class="arc" cx="38" cy="38" r="${r}" stroke="${color}" stroke-dasharray="${circ}" stroke-dashoffset="${offset}"/>
    </svg>
    <div class="donut-center"><b>${pct === null ? "—" : `%${pct}`}</b><span>${esc(label)}</span></div>
  </div>`;
}

function sparklineSvg(history) {
  const pts = (history || []).slice(-20);
  if (pts.length < 2) return `<svg viewBox="0 0 140 40"><line x1="0" y1="20" x2="140" y2="20" stroke="rgba(255,255,255,0.12)" stroke-dasharray="3 3"/></svg>`;
  const poly = (getter, color) => {
    const coords = pts.map((p, i) => {
      const x = (i / (pts.length - 1)) * 136 + 2;
      const v = getter(p);
      if (v === null || v === undefined) return null;
      const y = 36 - (Math.max(0, Math.min(100, v)) / 100) * 32;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    }).filter(Boolean);
    return coords.length >= 2 ? `<polyline fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" points="${coords.join(" ")}"/>` : "";
  };
  return `<svg viewBox="0 0 140 40">${poly((p) => p.geminiPct, "#22d3ee")}${poly((p) => p.claudePct, "#fb923c")}</svg>`;
}

function quotaBlock(label, pct, resetIso, barCls, weeklyPct = null) {
  const t = T();
  if (pct === null) {
    return `<div class="q-block"><div class="q-head"><span>${label}</span><b>—</b></div><div class="kpi-sub">${esc(t.notDefined)}</div></div>`;
  }
  const cls = pct <= 10 ? "bar-low" : barCls;
  const wkTxt = weeklyPct !== null && weeklyPct !== undefined ? ` <span style="color:var(--muted);font-weight:500;font-size:10.5px">(Hft: %${weeklyPct})</span>` : "";
  return `<div class="q-block">
    <div class="q-head"><span>${label}${wkTxt}</span><b>%${pct}</b></div>
    <div class="bar-track"><div class="bar-fill ${cls}" style="width:${pct}%"></div></div>
    ${resetIso ? `<div class="q-foot"><span>${esc(t.resetLbl)} ${esc(fmtCountdown(resetIso))}</span><span>${esc(fmtResetDate(resetIso))}</span></div>` : ""}
  </div>`;
}

let activeTab = "agy";
let activeMenuKey = "agy";

function renderUnifiedBar() {
  const oa = state.openai || {}, an = state.anthropic || {}, ge = state.gemini || {}, ol = state.ollama || {};
  const badge = (p) => (p.configured ? `<span class="u-val">$${(p.spentUsd || 0).toFixed(2)}</span>` : "");
  const olBadge = ol.online ? `<span class="u-val">${ol.models.length}</span>` : "";
  const item = (key, tab, label, extra = "") =>
    `<button type="button" class="u-pill ${activeMenuKey === key ? "active" : ""}" data-jump="${tab}" data-mkey="${key}">${label}${extra}</button>`;

  $("unified-bar").innerHTML = [
    item("agy", "agy", "⚡ Antigravity"),
    item("openai", "apis", "💬 ChatGPT", badge(oa)),
    item("anthropic", "apis", "🟠 Claude API", badge(an)),
    item("gemini", "apis", "🩵 Gemini API", badge(ge)),
    item("ollama", "ollama", "🦙 Ollama", olBadge),
    item("mcp", "mcp", "🔌 MCP"),
  ].join("");
}

function renderMcpBridge() {
  const oaOk = state.openai?.configured;
  const anOk = state.anthropic?.configured;
  const geOk = state.gemini?.configured;
  const olOk = state.ollama?.online;
  const rows = [
    ["open_hesaplayici", "Hesaplayıcı panelini ve canlı kotaları açar", true, "Hazır"],
    ["get_quota_status", "Aktif hesap kotalarını ve API bütçelerini okur", true, "Hazır"],
    ["ask_claude", "Kayıtlı Anthropic Claude API anahtarınızla Claude'a sorar", anOk, anOk ? "Hazır" : "Claude API Anahtarı Gerekli"],
    ["ask_chatgpt", "Kayıtlı OpenAI anahtarınızla ChatGPT'ye sorar", oaOk, oaOk ? "Hazır" : "OpenAI Anahtarı Gerekli"],
    ["ask_ollama", "Yerel Ollama modellerine çevrimdışı soru sorar", olOk, olOk ? "Hazır" : "Ollama Kapalı / Kontrol Et"],
    ["Gemini API (Panel)", "Google Gemini API bütçe & hızlı test", geOk, geOk ? "Hazır" : "İsteğe bağlı"],
  ];
  $("mcp-tools-list").innerHTML = rows.map(([tool, desc, ok, st]) => `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;background:var(--surface-2);padding:8px 10px;border-radius:8px;border:1px solid var(--border)">
      <div><b><code>${esc(tool)}</code></b><div class="kpi-sub" style="white-space:normal">${esc(desc)}</div></div>
      <span class="tag ${ok ? "ok" : "low"}">${esc(st)}</span>
    </div>`).join("");
}

function renderApiCards() {
  const defs = [
    ["openai", "OpenAI (ChatGPT)", "sk-..."],
    ["anthropic", "Anthropic (Claude API)", "sk-ant-..."],
    ["gemini", "Google (Gemini API)", "AIza..."],
  ];
  $("api-cards").innerHTML = defs.map(([key, title, ph]) => {
    const p = state[key] || {};
    const pct = p.monthlyBudgetUsd > 0 ? Math.min(100, Math.round(((p.spentUsd || 0) / p.monthlyBudgetUsd) * 100)) : 0;
    return `<div class="card">
      <div class="kpi-label"><span>${title}</span><span class="tier-badge">${esc(p.status || "unconfigured")}</span></div>
      <div class="form-2" style="margin:6px 0">
        <div style="background:var(--surface-2);padding:8px;border-radius:8px"><div class="kpi-sub">Harcama</div><b>$${(p.spentUsd || 0).toFixed(4)}</b></div>
        <div style="background:var(--surface-2);padding:8px;border-radius:8px"><div class="kpi-sub">Bütçe</div><b>$${(p.monthlyBudgetUsd ?? 20).toFixed(2)}</b></div>
      </div>
      <div class="bar-track"><div class="bar-fill ${pct > 85 ? "bar-low" : "bar-avg"}" style="width:${pct}%"></div></div>
      <form class="prov-form" data-prov="${key}">
        <label class="fld">API Key (yerel)<input class="inp p-key" type="password" placeholder="${esc(p.maskedKey || ph)}"></label>
        <label class="fld">Aylık Bütçe ($)<input class="inp p-bgt" type="number" step="1" min="0" value="${p.monthlyBudgetUsd ?? 20}"></label>
        <div class="top-actions" style="margin-top:9px">
          <button type="submit" class="pill primary">Kaydet &amp; Doğrula</button>
          <button type="button" class="pill" data-preset="${key}">Sıfırla</button>
          <button type="button" class="pill danger" data-pclear="${key}">Sil</button>
        </div>
      </form>
    </div>`;
  }).join("");
}

function render() {
  const t = T();
  document.body.dataset.theme = state.theme || "midnight";
  document.body.dataset.accent = state.accent || "blue";
  document.body.classList.toggle("compact", Boolean(state.compact));
  $("btn-compact").classList.toggle("active", Boolean(state.compact));
  $("btn-sound").textContent = state.soundAlert !== false ? "🔔" : "🔕";
  document.querySelectorAll("[data-th]").forEach((el) => el.classList.toggle("active", el.dataset.th === (state.theme || "midnight")));
  document.querySelectorAll("[data-ac]").forEach((el) => el.classList.toggle("active", el.dataset.ac === (state.accent || "blue")));
  $("lbl-sub").textContent = t.sub;
  $("btn-lang").textContent = `🌐 ${state.lang.toUpperCase()}`;
  $("lbl-sync").textContent = t.sync;
  $("lbl-backup").textContent = t.backup;
  $("lbl-import").textContent = t.imp;
  $("lbl-add").textContent = t.add;
  $("q-search").placeholder = t.search;

  renderUnifiedBar();
  renderApiCards();
  renderMcpBridge();

  const list = state.accounts || [];
  const active = list.find((a) => a.active) || list[0];
  $("header-badge").textContent = active
    ? `${quotaDot(active.geminiPct)} ${active.geminiPct}%${active.claudePct !== null ? ` · ${quotaDot(active.claudePct)} ${active.claudePct}%` : ""}`
    : "—";
  $("header-badge").title = "🟢 Müsait · 🟠 Azaldı (≤%30) · 🔴 Bitti (%0)";

  // Yenilenme sayacı sıfırlanınca ses uyarısı
  const nowWaiting = new Set(list.filter((a) => a.fiveHourResetAt && new Date(a.fiveHourResetAt).getTime() > Date.now()).map((a) => a.id));
  for (const id of prevWaitingIds) {
    if (!nowWaiting.has(id) && list.some((a) => a.id === id)) {
      playReadyChime();
      break;
    }
  }
  prevWaitingIds = nowWaiting;

  // Akıllı Rota Şeridi
  if (list.length > 0) {
    const topGem = [...list].sort((a, b) => b.geminiPct - a.geminiPct)[0];
    const withCla = list.filter((a) => a.claudePct !== null);
    const topCla = withCla.sort((a, b) => b.claudePct - a.claudePct)[0];
    const olTxt = state.ollama?.online ? `🦙 Ollama (${state.ollama.models.length} model)` : "🦙 Ollama kapalı";
    $("route-bar").hidden = false;
    $("route-bar").innerHTML = `<span>🧭 <b>Anlık Rota:</b> 🩵 En iyi Gemini → <b>${esc(topGem.label || topGem.email)}</b> (%${topGem.geminiPct})` +
      (topCla ? ` · 🟠 En iyi Claude → <b>${esc(topCla.label || topCla.email)}</b> (%${topCla.claudePct})` : "") +
      `</span><span>${olTxt}</span>`;
  } else {
    $("route-bar").hidden = true;
  }

  // Smart Recommendation Banner
  const best = [...list].sort((a, b) => (b.geminiPct + (b.claudePct || 0)) - (a.geminiPct + (a.claudePct || 0)))[0];
  const minActive = active ? (active.claudePct === null ? active.geminiPct : Math.min(active.geminiPct, active.claudePct)) : 100;
  if (active && best && best.id !== active.id && minActive <= 25 && (best.geminiPct + (best.claudePct || 0)) > (active.geminiPct + (active.claudePct || 0)) + 20) {
    $("rec-banner").hidden = false;
    $("rec-banner").innerHTML = `<span>⚠️ ${esc(t.recMsg)} <b>${esc(best.email)}</b> (🟢 %${best.geminiPct}${best.claudePct !== null ? ` · 🟣 %${best.claudePct}` : ""})</span>
      <button class="pill primary" data-activate="${esc(best.id)}">${esc(t.setActive)}</button>`;
  } else {
    $("rec-banner").hidden = true;
  }

  const readyCount = list.filter((a) => accountStatus(a) !== "wait").length;
  const avgQuota = list.length
    ? Math.round(list.reduce((s, a) => s + (a.claudePct === null ? a.geminiPct : (a.geminiPct + a.claudePct) / 2), 0) / list.length)
    : 0;
  const soon = list
    .filter((a) => a.fiveHourResetAt && new Date(a.fiveHourResetAt).getTime() > Date.now())
    .sort((a, b) => new Date(a.fiveHourResetAt) - new Date(b.fiveHourResetAt))[0];

  const burnGem = active ? estimateBurnRate(active.history, active.geminiPct, active.fiveHourResetAt, "geminiPct") : null;
  const burnCla = active && active.claudePct !== null ? estimateBurnRate(active.history, active.claudePct, active.claudeResetAt || active.fiveHourResetAt, "claudePct") : null;
  const burnLine = [
    burnGem?.minutesLeft ? `🩵 ~${burnGem.minutesLeft} dk` : null,
    burnCla?.minutesLeft ? `🟠 ~${burnCla.minutesLeft} dk` : null,
  ].filter(Boolean).join(" · ");

  $("kpi-grid").innerHTML = `
    <div class="card hero-active">
      <div class="kpi-label"><span>${esc(t.activeAcc)}</span>${active ? `<span class="tier-badge">${esc(active.tier)}</span>` : ""}</div>
      ${active ? `
        <div class="email-big">${esc(active.email)}</div>
        ${quotaBlock("Gemini Kota", active.geminiPct, active.fiveHourResetAt, "bar-gem", active.geminiWeeklyPct)}
        ${quotaBlock("Claude Kota", active.claudePct, active.claudeResetAt || active.fiveHourResetAt, "bar-cla", active.claudeWeeklyPct)}
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
          <button class="mini-btn" data-edit="${esc(active.id)}">${esc(t.edit)}</button>
          ${burnLine ? `<span class="kpi-sub" title="Mevcut tüketim hızında tahmini kalan süre">⏱️ ${esc(burnLine)}</span>` : ""}
        </div>
      ` : `<div class="kpi-sub">${esc(t.empty)}</div>`}
    </div>
    <div class="card">
      <div class="kpi-label">${esc(t.readyTitle)}</div>
      <div class="kpi-big">${readyCount}/${list.length}</div>
      <div class="kpi-sub">${esc(t.readySub)}</div>
    </div>
    <div class="card">
      <div class="kpi-label">${esc(t.soonTitle)}</div>
      <div class="kpi-big">${soon ? esc(fmtCountdown(soon.fiveHourResetAt)) : "—"}</div>
      <div class="kpi-sub">${soon ? `${esc(soon.email)} (${esc(fmtResetDate(soon.fiveHourResetAt))})` : "—"}</div>
    </div>
    <div class="card">
      <div class="kpi-label">${esc(t.avgTitle)}</div>
      <div class="kpi-big">%${avgQuota}</div>
      <div class="bar-track" style="margin-top:8px"><div class="bar-fill bar-avg" style="width:${avgQuota}%"></div></div>
    </div>`;

  $("comp-strip").innerHTML = `
    <div class="donuts">
      ${donutSvg(active ? active.geminiPct : 0, "var(--gemini)", "Gemini")}
      ${donutSvg(active ? active.claudePct : 0, "var(--claude)", "Claude")}
    </div>
    <div class="strip-right">
      <div class="strip-head">
        <span class="kpi-label" style="margin:0">${esc(t.allStrip)}</span>
        <div class="legend"><span><i style="background:var(--gemini)"></i>Gemini</span><span><i style="background:var(--claude)"></i>Claude</span></div>
      </div>
      <div class="mini-cards">
        ${list.map((a) => `
          <div class="mini-acc ${a.active ? "is-active" : ""}" data-activate="${esc(a.id)}">
            <div class="mini-acc-top"><span>${esc(a.label || a.email.split("@")[0])}</span><b>%${a.geminiPct}${a.claudePct !== null ? ` / %${a.claudePct}` : ""}</b></div>
            <div class="bar-track" style="height:4px;margin-bottom:3px"><div class="bar-fill bar-gem" style="width:${a.geminiPct}%"></div></div>
            ${a.claudePct !== null ? `<div class="bar-track" style="height:4px"><div class="bar-fill bar-cla" style="width:${a.claudePct}%"></div></div>` : ""}
          </div>`).join("")}
      </div>
    </div>
    <div class="spark-box">
      <span>24s Tüketim Geçmişi</span>
      ${sparklineSvg(active?.history)}
    </div>`;

  const counts = {
    all: list.length,
    avail: list.filter((a) => accountStatus(a) === "avail").length,
    low: list.filter((a) => accountStatus(a) === "low").length,
    wait: list.filter((a) => accountStatus(a) === "wait").length,
  };
  $("filter-pills").innerHTML = [
    ["all", t.all], ["avail", t.avail], ["low", t.low], ["wait", t.wait],
  ].map(([k, lbl]) => `<button class="f-pill ${filterMode === k ? "active" : ""}" data-filter="${k}">${esc(lbl)} (${counts[k]})</button>`).join("");

  const filtered = list
    .filter((a) => filterMode === "all" || accountStatus(a) === filterMode)
    .filter((a) => !searchTerm || `${a.label} ${a.email}`.toLowerCase().includes(searchTerm))
    .sort((a, b) => {
      if (sortMode === "high") return (b.geminiPct + (b.claudePct || 0)) - (a.geminiPct + (a.claudePct || 0));
      if (sortMode === "name") return (a.label || a.email).localeCompare(b.label || b.email);
      if (sortMode === "reset") return new Date(a.fiveHourResetAt || 9e15) - new Date(b.fiveHourResetAt || 9e15);
      return (Number(b.pinned) - Number(a.pinned)) || (Number(b.active) - Number(a.active));
    });

  $("acc-grid").innerHTML = filtered.length ? filtered.map((a) => {
    const st = accountStatus(a);
    const stTag = st === "avail" ? ["ok", t.avail] : st === "low" ? ["low", t.low] : ["wait", t.wait];
    return `<div class="acc-card ${a.active ? "is-active" : ""}">
      <div class="acc-head">
        <div class="avatar">${esc(initials(a.label, a.email))}</div>
        <div class="acc-id">
          <div class="acc-name">${a.pinned ? "⭐ " : ""}${esc(a.label || a.email.split("@")[0])}</div>
          <div class="acc-mail"><span>${esc(a.email)}</span><button class="copy-ic" data-copy="${esc(a.email)}" title="Copy">📋</button></div>
        </div>
        <button class="copy-ic" data-pin="${esc(a.id)}" title="Favoriye sabitle" style="font-size:13px">${a.pinned ? "⭐" : "☆"}</button>
        <span class="tier-badge">${esc(a.tier)}</span>
      </div>
      <div class="badges-row">
        ${a.familyGroup ? `<span class="tag fam">👨‍👩‍👧 ${esc(a.familyGroup)}</span>` : ""}
        <span class="tag ${stTag[0]}">${esc(stTag[1])}</span>
      </div>
      ${quotaBlock("Gemini Kota", a.geminiPct, a.fiveHourResetAt, "bar-gem", a.geminiWeeklyPct)}
      ${quotaBlock("Claude Kota", a.claudePct, a.claudeResetAt, "bar-cla", a.claudeWeeklyPct)}
      ${a.notes ? `<div class="kpi-sub" style="font-style:italic">${esc(a.notes)}</div>` : ""}
      <div class="card-actions">
        <button class="mini-btn" data-edit="${esc(a.id)}">${esc(t.edit)}</button>
        <button class="mini-btn" data-ext="https://accounts.google.com/AccountChooser?Email=${encodeURIComponent(a.email)}&continue=https%3A%2F%2Fmyaccount.google.com" title="${esc(a.email)} Google doğrulama">Google ↗</button>
        <button class="mini-btn" data-oauth="${esc(a.email)}" title="OAuth ile yenile & ölç">🔐 Ölç</button>
        <button class="mini-btn" data-5h="${esc(a.id)}">${esc(t.set5h)}</button>
        <button class="mini-btn" data-full="${esc(a.id)}" title="Kotayı %100 yap">↻ %100</button>
        ${!a.active ? `<button class="mini-btn" data-activate="${esc(a.id)}">${esc(t.setActive)}</button>` : ""}
        <button class="mini-btn" data-del="${esc(a.id)}" style="margin-left:auto;color:#f87171">✕</button>
      </div>
    </div>`;
  }).join("") : `<div class="card empty" style="grid-column:1/-1">${esc(t.empty)}</div>`;

  const ol = state.ollama || {};
  $("ollama-body").innerHTML = !ol.online
    ? "127.0.0.1:11434 üzerinde çalışan Ollama bulunamadı."
    : ol.models.map((m) => `<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--border)"><b>${esc(m.name)}</b><span class="tier-badge">${m.sizeGb ?? "?"} GB</span></div>`).join("") || "Ollama açık, model yok.";
}

async function call(tool, args = {}) {
  const res = await app.callServerTool({ name: tool, arguments: args });
  if (res?.structuredContent?.accounts) state = res.structuredContent;
  else if (res?.structuredContent?.state) state = res.structuredContent.state;
  render();
  return res;
}

function toLocalDatetimeValue(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function syncPlanUi() {
  $("cla-row").hidden = $("f-tier").value === "Free";
}

function syncAskModels() {
  const p = $("ask-provider").value;
  $("ask-model").innerHTML = (PROVIDER_MODELS[p] || []).map((m) => `<option value="${m}">${m}</option>`).join("");
}

function openModal(acc = null) {
  const t = T();
  $("m-title").textContent = acc ? t.mEdit : t.mNew;
  $("ml-label").textContent = t.mlLabel; $("ml-email").textContent = t.mlEmail; $("ml-plan").textContent = t.mlPlan;
  $("ml-gem").textContent = t.mlGem; $("ml-cla").textContent = t.mlCla; $("ml-fam").textContent = t.mlFam;
  $("f-fam").placeholder = t.mlFamPh; $("ml-shared").textContent = t.mlShared; $("ml-reset").textContent = t.mlReset; $("ml-notes").textContent = t.mlNotes;
  $("m-cancel").textContent = t.mCancel; $("m-save").textContent = t.mSave;

  $("f-id").value = acc?.id || "";
  $("f-label").value = acc?.label || "";
  $("f-email").value = acc?.email || "";
  $("f-tier").value = acc?.tier || "Free";
  $("f-fam").value = acc?.familyGroup || "";
  $("f-shared").checked = Boolean(acc?.sharedQuota);
  $("f-gem").value = acc?.geminiPct ?? 100;
  $("f-gem-val").textContent = `${$("f-gem").value}%`;
  $("f-cla").value = acc?.claudePct ?? 100;
  $("f-cla-val").textContent = `${$("f-cla").value}%`;
  $("f-reset").value = toLocalDatetimeValue(acc?.fiveHourResetAt);
  $("f-notes").value = acc?.notes || "";
  syncPlanUi();
  $("modal-bg").classList.add("open");
}

function switchTab(tab, menuKey = tab) {
  activeTab = tab;
  activeMenuKey = menuKey;
  ["agy", "apis", "ollama", "mcp"].forEach((k) => ($("tab-" + k).hidden = k !== tab));
  if (tab === "apis" && ["openai", "anthropic", "gemini"].includes(menuKey)) {
    $("ask-provider").value = menuKey;
    syncAskModels();
  }
  renderUnifiedBar();
}

app.ontoolresult = (result) => { if (result?.structuredContent?.accounts) { state = result.structuredContent; render(); } };
app.onhostcontextchanged = (ctx) => {
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

$("q-search").addEventListener("input", (e) => { searchTerm = e.target.value.trim().toLowerCase(); render(); });
$("q-sort").addEventListener("change", (e) => { sortMode = e.target.value; render(); });
$("f-tier").addEventListener("change", syncPlanUi);
$("f-gem").addEventListener("input", (e) => ($("f-gem-val").textContent = `${e.target.value}%`));
$("f-cla").addEventListener("input", (e) => ($("f-cla-val").textContent = `${e.target.value}%`));
$("ask-provider").addEventListener("change", syncAskModels);

$("btn-add").addEventListener("click", () => openModal(null));
$("m-cancel").addEventListener("click", () => $("modal-bg").classList.remove("open"));
$("m-close").addEventListener("click", () => $("modal-bg").classList.remove("open"));
$("modal-bg").addEventListener("click", (e) => { if (e.target.id === "modal-bg") $("modal-bg").classList.remove("open"); });

$("acc-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const resetVal = $("f-reset").value;
  const tier = $("f-tier").value;
  await call("pulse_save_account", {
    id: $("f-id").value || undefined,
    label: $("f-label").value, email: $("f-email").value, tier, familyGroup: $("f-fam").value,
    sharedQuota: $("f-shared").checked,
    geminiPct: Number($("f-gem").value), claudePct: tier === "Free" ? null : Number($("f-cla").value),
    fiveHourResetAt: resetVal ? new Date(resetVal).toISOString() : null,
    notes: $("f-notes").value, active: !$("f-id").value,
  });
  $("modal-bg").classList.remove("open");
});

document.body.addEventListener("click", async (e) => {
  const ext = e.target.closest("[data-ext]");
  if (ext) { e.preventDefault(); return openExternal(ext.dataset.ext); }
  const jump = e.target.closest("[data-jump]");
  if (jump) return switchTab(jump.dataset.jump, jump.dataset.mkey || jump.dataset.jump);
  const t = e.target.closest("[data-filter],[data-edit],[data-activate],[data-del],[data-copy],[data-5h],[data-full],[data-pin],[data-preset],[data-pclear],[data-oauth],[data-th],[data-ac],[data-chat]");
  if (!t) return;
  if (t.dataset.th) return call("pulse_set_prefs", { theme: t.dataset.th });
  if (t.dataset.ac) return call("pulse_set_prefs", { accent: t.dataset.ac });
  if (t.dataset.chat) {
    await app.sendMessage({ role: "user", content: [{ type: "text", text: t.dataset.chat }] });
    return setStatus("Sohbete aktarıldı.");
  }
  if (t.dataset.pin) {
    const a = state.accounts.find((x) => x.id === t.dataset.pin);
    if (a) return call("pulse_save_account", { email: a.email, pinned: !a.pinned });
  }
  if (t.dataset.full) {
    const a = state.accounts.find((x) => x.id === t.dataset.full);
    if (a) return call("pulse_save_account", { email: a.email, geminiPct: 100, claudePct: a.claudePct === null ? null : 100, fiveHourResetAt: null, claudeResetAt: null });
  }
  if (t.dataset.oauth) {
    setStatus(`Tarayıcıda ${t.dataset.oauth} ile Google OAuth doğrulaması bekleniyor...`);
    try {
      const res = await call("pulse_oauth_login");
      const agy = res?.structuredContent?.agy;
      autoSec = pollIntervalSec;
      setStatus(agy?.loggedIn
        ? `✅ Burak Köse · Doğrulama tamamlandı! Uygulamaya dönebilirsiniz — canlı takip aktif (${agy.email}: 🟢 %${agy.geminiPct} · 🟠 %${agy.claudePct ?? "-"})`
        : "OAuth doğrulaması tamamlanmadı.");
    } catch (err) { setStatus("OAuth hatası: " + err.message); }
  }
  if (t.dataset.filter) { filterMode = t.dataset.filter; render(); }
  if (t.dataset.edit) openModal(state.accounts.find((x) => x.id === t.dataset.edit));
  if (t.dataset.activate) {
    const a = state.accounts.find((x) => x.id === t.dataset.activate);
    if (a) await call("pulse_save_account", { ...a, active: true });
  }
  if (t.dataset["5h"]) {
    const a = state.accounts.find((x) => x.id === t.dataset["5h"]);
    if (a) await call("pulse_save_account", { email: a.email, fiveHourResetAt: new Date(Date.now() + 5 * 3600000).toISOString() });
  }
  if (t.dataset.del) await call("pulse_delete_account", { id: t.dataset.del });
  if (t.dataset.copy) { await navigator.clipboard.writeText(t.dataset.copy); setStatus(`Kopyalandı: ${t.dataset.copy}`); }
  if (t.dataset.preset) await call("pulse_save_provider", { provider: t.dataset.preset, resetSpent: true });
  if (t.dataset.pclear) await call("pulse_save_provider", { provider: t.dataset.pclear, clearKey: true });
});

document.body.addEventListener("submit", async (e) => {
  if (!e.target.classList.contains("prov-form")) return;
  e.preventDefault();
  const provider = e.target.dataset.prov;
  setStatus(`${provider} doğrulanıyor...`);
  await call("pulse_save_provider", {
    provider,
    apiKey: e.target.querySelector(".p-key").value,
    monthlyBudgetUsd: Number(e.target.querySelector(".p-bgt").value),
  });
  setStatus(state[provider]?.lastError || `${provider}: ${state[provider]?.status}`);
});

$("btn-theme").addEventListener("click", (e) => { e.stopPropagation(); $("theme-pop").classList.toggle("open"); });
document.addEventListener("click", (e) => { if (!e.target.closest(".theme-wrap")) $("theme-pop").classList.remove("open"); });
$("btn-sound").addEventListener("click", () => call("pulse_set_prefs", { soundAlert: state.soundAlert === false }));
$("btn-compact").addEventListener("click", () => call("pulse_set_prefs", { compact: !state.compact }));
$("btn-lang").addEventListener("click", () => call("pulse_set_prefs", { lang: state.lang === "tr" ? "en" : "tr" }));
async function syncAgyLive(silent = false) {
  if (syncingAgy) return;
  syncingAgy = true;
  try {
    if (!silent) setStatus("agy eşitleniyor...");
    const res = await call("pulse_refresh_agy");
    autoSec = pollIntervalSec;
    const agy = res?.structuredContent?.agy;
    if (!silent) {
      setStatus(agy?.loggedIn ? `Canlı güncellendi: ${agy.email} (🟢 %${agy.geminiPct}${agy.claudePct !== null ? ` · 🟠 %${agy.claudePct}` : ""})` : "agy CLI oturumu bulunamadı.");
    }
  } finally {
    syncingAgy = false;
  }
}

$("btn-interval").addEventListener("click", () => {
  pollIntervalSec = pollIntervalSec === 10 ? 30 : pollIntervalSec === 30 ? 60 : 10;
  autoSec = pollIntervalSec;
  $("auto-sec").textContent = `${autoSec}sn`;
  setStatus(`Canlı ölçüm aralığı: ${pollIntervalSec} saniye`);
});
$("btn-agy").addEventListener("click", () => syncAgyLive(false));
$("btn-oauth").addEventListener("click", async () => {
  setStatus("Tarayıcıda Google OAuth girişi açılıyor...");
  try {
    const res = await call("pulse_oauth_login");
    const agy = res?.structuredContent?.agy;
    autoSec = pollIntervalSec;
    setStatus(agy?.loggedIn
      ? `✅ Burak Köse · Doğrulama tamamlandı! Uygulamaya dönebilirsiniz — canlı takip aktif (${agy.email}: 🟢 %${agy.geminiPct} · 🟠 %${agy.claudePct ?? "-"})`
      : "OAuth girişi iptal edildi.");
  } catch (err) { setStatus("OAuth hatası: " + err.message); }
});

$("ask-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const prompt = $("ask-prompt").value.trim();
  if (!prompt) return;
  setStatus("Yanıt bekleniyor...");
  try {
  const res = await call("pulse_ask_provider", { provider: $("ask-provider").value, model: $("ask-model").value, prompt });
    const sc = res?.structuredContent;
    $("arena-out").hidden = true;
    $("ask-reply").hidden = false;
    $("ask-reply").textContent = `${sc.reply}\n\n[${sc.tokens} token · ~$${sc.estCostUsd.toFixed(5)}]`;
    $("btn-send-chat").hidden = !app.getHostCapabilities()?.message;
    setStatus("Tamamlandı.");
  } catch (err) { setStatus(err.message); }
});
$("btn-send-chat").addEventListener("click", async () => {
  const txt = $("ask-reply").textContent.trim();
  if (!txt) return;
  await app.sendMessage({ role: "user", content: [{ type: "text", text: txt }] });
  setStatus("Sohbete aktarıldı.");
});
$("btn-copy-mcp").addEventListener("click", async () => {
  const snippet = JSON.stringify({
    mcpServers: {
      hesaplayici: {
        command: "node",
        args: ["~/.gemini/config/plugins/hesaplayici/bin/ai-pulse-server"],
      },
    },
  }, null, 2);
  await navigator.clipboard.writeText(snippet);
  setStatus("MCP JSON kopyalandı.");
});
$("btn-arena").addEventListener("click", async () => {
  const prompt = $("ask-prompt").value.trim();
  if (!prompt) return setStatus("Önce bir mesaj yazın.");
  setStatus("Tüm aktif AI'lara paralel soruluyor...");
  $("ask-reply").hidden = true;
  $("arena-out").hidden = false;
  $("arena-out").innerHTML = `<div class="kpi-sub">Yanıtlar toplanıyor...</div>`;
  try {
    const res = await call("pulse_ask_arena", { prompt, includeOllama: true });
    const results = res?.structuredContent?.results || [];
    const okTimes = results.filter((r) => r.ok).map((r) => r.durationMs);
    const fastest = okTimes.length ? Math.min(...okTimes) : null;
    const names = { openai: "💬 ChatGPT", anthropic: "🟠 Claude API", gemini: "🩵 Gemini API", ollama: "🦙 Ollama" };
    const canChat = Boolean(app.getHostCapabilities()?.message);
    $("arena-out").innerHTML = results.length ? results.map((r) => {
      if (!r.ok) return `<div class="arena-card"><b>${esc(r.provider)}</b><span class="kpi-sub" style="color:var(--danger)">${esc(r.error)}</span></div>`;
      const isFastest = fastest !== null && r.durationMs === fastest && results.filter((x) => x.ok).length > 1;
      return `<div class="arena-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
          <b>${names[r.provider] || r.provider}</b>
          <span class="tier-badge">${isFastest ? "🏆 " : ""}${r.durationMs}ms · $${(r.estCostUsd || 0).toFixed(4)}</span>
        </div>
        <div style="white-space:pre-wrap;font-size:12px;max-height:170px;overflow-y:auto">${esc(r.reply)}</div>
        ${canChat ? `<button type="button" class="mini-btn" data-chat="${esc(r.reply)}">💬 Sohbete Aktar</button>` : ""}
      </div>`;
    }).join("") : `<div class="kpi-sub">Hiçbir API anahtarı veya yerel Ollama aktif değil.</div>`;
    setStatus("Arena tamamlandı.");
  } catch (err) { setStatus("Arena hatası: " + err.message); }
});
$("btn-ollama").addEventListener("click", () => call("pulse_check_ollama"));

$("btn-export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), lang: state.lang, accounts: state.accounts }, null, 2)], { type: "application/json" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "hesaplayici-backup.json" });
  a.click(); URL.revokeObjectURL(a.href);
});
$("in-import").addEventListener("change", async (e) => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  try { await call("pulse_import_backup", { backup: JSON.parse(await f.text()) }); setStatus("Yedek yüklendi."); }
  catch (err) { setStatus("Geçersiz JSON: " + err.message); }
});

(async () => {
  syncAskModels();
  await app.connect();
  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  await call("pulse_get_state");
  await syncAgyLive(true).catch(() => {});

  window.addEventListener("focus", () => syncAgyLive(true).catch(() => {}));
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) syncAgyLive(true).catch(() => {});
  });

  setInterval(() => {
    autoSec--;
    if (autoSec <= 0) {
      autoSec = pollIntervalSec;
      syncAgyLive(true).catch(() => {});
    }
    $("auto-sec").textContent = `${autoSec}sn`;
  }, 1000);
})();
