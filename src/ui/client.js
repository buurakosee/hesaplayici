import { App, applyDocumentTheme, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const I18N = {
  en: {
    sync: "↻ Sync agy", accounts: "Accounts", add: "+ Add", save: "Save",
    noAcc: "No accounts yet. Click 'Sync agy' or '+ Add' to start.",
    activeTitle: "Active Account", gem: "Gemini", cla: "Claude",
    r5h: "5h Reset", rWk: "Weekly Reset", ready: "Ready",
    bestHint: "Higher quota available on", switchBtn: "Set Active",
    oaTitle: "OpenAI API Status", oaSpent: "Tracked Spend", oaBudget: "Monthly Budget",
    oaAsk: "Quick ChatGPT Test", send: "Send", check: "↻ Check",
    ollamaOff: "Ollama not detected on 127.0.0.1:11434.",
  },
  tr: {
    sync: "↻ agy Eşitle", accounts: "Hesaplar", add: "+ Ekle", save: "Kaydet",
    noAcc: "Henüz hesap yok. Başlamak için 'agy Eşitle' veya '+ Ekle'ye tıklayın.",
    activeTitle: "Aktif Hesap", gem: "Gemini", cla: "Claude",
    r5h: "5 Saatlik Yenilenme", rWk: "Haftalık Yenilenme", ready: "Hazır",
    bestHint: "Daha yüksek kota:", switchBtn: "Aktif Yap",
    oaTitle: "OpenAI API Durumu", oaSpent: "Takip Edilen Harcama", oaBudget: "Aylık Bütçe",
    oaAsk: "Hızlı ChatGPT Testi", send: "Gönder", check: "↻ Kontrol Et",
    ollamaOff: "127.0.0.1:11434 üzerinde çalışan Ollama bulunamadı.",
  },
};

let state = { lang: "en", accounts: [], openai: {}, ollama: {} };
const app = new App({ name: "AI Pulse", version: "1.0.0" }, {});

function setStatus(m) { $("status").textContent = m || ""; }

function formatCountdown(iso) {
  if (!iso) return "—";
  const diff = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(diff) || diff <= 0) return I18N[state.lang].ready;
  const mins = Math.floor(diff / 60000);
  const h = Math.floor(mins / 60);
  const d = Math.floor(h / 24);
  if (d > 0) return `${d}d ${h % 24}h`;
  return `${h}h ${mins % 60}m`;
}

function gaugeSvg(pct, color, label) {
  const r = 38, circ = 2 * Math.PI * r;
  const offset = circ * (1 - Math.max(0, Math.min(100, pct)) / 100);
  return `<div class="gauge">
    <svg viewBox="0 0 92 92">
      <circle class="track" cx="46" cy="46" r="${r}"/>
      <circle class="arc" cx="46" cy="46" r="${r}" stroke="${color}" stroke-dasharray="${circ}" stroke-dashoffset="${offset}"/>
    </svg>
    <div class="gauge-val">${pct}%</div>
    <div class="gauge-lbl">${esc(label)}</div>
  </div>`;
}

function render() {
  const t = I18N[state.lang] || I18N.en;
  $("btn-agy").textContent = t.sync;
  $("lbl-accounts").textContent = t.accounts;
  $("btn-toggle-add").textContent = t.add;
  $("btn-save-acc").textContent = t.save;
  $("lbl-oa-status").textContent = t.oaTitle;
  $("lbl-oa-spent").textContent = t.oaSpent;
  $("lbl-oa-budget").textContent = t.oaBudget;
  $("lbl-oa-ask").textContent = t.oaAsk;
  $("btn-ask").textContent = t.send;
  $("btn-ollama").textContent = t.check;

  const active = state.accounts.find((a) => a.active) || state.accounts[0];
  $("live-badge").textContent = active ? `🟢 ${active.geminiPct}% · 🟣 ${active.claudePct}%` : "0 accounts";

  if (!active) {
    $("agy-active-card").innerHTML = `<div class="empty">${esc(t.noAcc)}</div>`;
  } else {
    const best = [...state.accounts].sort((a, b) => (b.claudePct + b.geminiPct) - (a.claudePct + a.geminiPct))[0];
    const showSwitch = best && best.id !== active.id && (best.claudePct + best.geminiPct) > (active.claudePct + active.geminiPct) + 15;
    $("agy-active-card").innerHTML = `
      <div class="card-title"><span>${esc(t.activeTitle)}: <b>${esc(active.email)}</b></span><span class="tier">${esc(active.tier)}</span></div>
      <div class="gauges">
        ${gaugeSvg(active.geminiPct, "var(--gemini)", t.gem)}
        ${gaugeSvg(active.claudePct, "var(--claude)", t.cla)}
      </div>
      <div class="timers">
        <div class="timer-box"><span>${esc(t.r5h)}</span><b>${esc(formatCountdown(active.fiveHourResetAt))}</b></div>
        <div class="timer-box"><span>${esc(t.rWk)}</span><b>${esc(formatCountdown(active.weeklyResetAt))}</b></div>
      </div>
      ${showSwitch ? `<div class="rec-banner"><span>💡 ${esc(t.bestHint)} <b>${esc(best.email)}</b> (${best.geminiPct}% / ${best.claudePct}%)</span>
        <button class="btn" data-activate="${esc(best.id)}">${esc(t.switchBtn)}</button></div>` : ""}`;
  }

  $("acc-list").innerHTML = state.accounts.map((a) => `
    <div class="acc-row ${a.active ? "is-active" : ""}">
      <div class="acc-top">
        <div><span class="acc-email">${esc(a.email)}</span> <span class="tier">${esc(a.tier)}</span>
          ${a.familyGroup ? `<span class="pill-badge">👨‍👩‍👧 ${esc(a.familyGroup)}</span>` : ""}</div>
        <div class="actions">
          ${!a.active ? `<button class="btn" data-activate="${esc(a.id)}">${esc(t.switchBtn)}</button>` : ""}
          <button class="btn danger" data-del="${esc(a.id)}">✕</button>
        </div>
      </div>
      <div class="bars">
        <div class="bar-line"><span>Gemini</span><div class="bar-bg"><div class="bar-fg" style="width:${a.geminiPct}%;background:var(--gemini)"></div></div><span>${a.geminiPct}%</span></div>
        <div class="bar-line"><span>Claude</span><div class="bar-bg"><div class="bar-fg" style="width:${a.claudePct}%;background:var(--claude)"></div></div><span>${a.claudePct}%</span></div>
      </div>
    </div>`).join("");

  // OpenAI
  const oa = state.openai || {};
  $("oa-pill").textContent = oa.status || "unconfigured";
  $("oa-spent").textContent = `$${(oa.spentUsd || 0).toFixed(4)}`;
  $("oa-budget").textContent = `$${(oa.monthlyBudgetUsd || 0).toFixed(2)}`;
  $("oa-bgt").value = oa.monthlyBudgetUsd ?? 20;
  if (oa.maskedKey) $("oa-key").placeholder = oa.maskedKey;
  const oaPct = oa.monthlyBudgetUsd > 0 ? Math.min(100, Math.round(((oa.spentUsd || 0) / oa.monthlyBudgetUsd) * 100)) : 0;
  $("oa-bar").style.width = `${oaPct}%`;
  $("oa-bar").style.background = oaPct > 85 ? "var(--danger)" : "var(--openai)";

  // Ollama
  const ol = state.ollama || {};
  if (!ol.online) {
    $("ollama-body").innerHTML = `<div class="empty">${esc(t.ollamaOff)}</div>`;
  } else {
    $("ollama-body").innerHTML = ol.models.length
      ? `<div class="acc-list">${ol.models.map((m) => `<div class="acc-row"><div class="acc-top"><b>${esc(m.name)}</b><span class="pill-badge">${m.sizeGb ?? "?"} GB</span></div></div>`).join("")}</div>`
      : `<div class="empty">Ollama online, no models pulled.</div>`;
  }
}

async function call(tool, args = {}) {
  const res = await app.callServerTool({ name: tool, arguments: args });
  if (res?.structuredContent) {
    const sc = res.structuredContent;
    if (sc.accounts) state = sc;
    else if (sc.state) state = sc.state;
  }
  render();
  return res;
}

// Register handlers before connect()
app.ontoolresult = (result) => {
  if (result?.structuredContent?.accounts) {
    state = result.structuredContent;
    render();
  }
};
app.onhostcontextchanged = (ctx) => {
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

// Tabs
document.querySelectorAll(".tab").forEach((b) => {
  b.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === b));
    ["agy", "openai", "ollama"].forEach((k) => ($("tab-" + k).hidden = b.dataset.tab !== k));
  });
});

$("btn-agy").addEventListener("click", async () => {
  setStatus("Syncing agy...");
  try {
    const res = await call("pulse_refresh_agy");
    const agy = res?.structuredContent?.agy;
    setStatus(agy?.loggedIn ? `Synced ${agy.email}` : "agy CLI not logged in or unavailable.");
  } catch (e) { setStatus(e.message); }
});

$("btn-lang").addEventListener("click", () => call("pulse_set_lang", { lang: state.lang === "en" ? "tr" : "en" }));
$("btn-toggle-add").addEventListener("click", () => {
  const f = $("acc-form");
  f.style.display = f.style.display === "none" ? "block" : "none";
});

$("acc-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  await call("pulse_save_account", {
    email: $("f-email").value, tier: $("f-tier").value, familyGroup: $("f-fam").value,
    geminiPct: Number($("f-gem").value), claudePct: Number($("f-cla").value), active: true,
  });
  $("f-email").value = ""; $("acc-form").style.display = "none";
});

document.body.addEventListener("click", async (e) => {
  const act = e.target.dataset?.activate;
  const del = e.target.dataset?.del;
  if (act) {
    const a = state.accounts.find((x) => x.id === act);
    if (a) await call("pulse_save_account", { ...a, active: true });
  }
  if (del) await call("pulse_delete_account", { id: del });
});

$("oa-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  setStatus("Verifying OpenAI key...");
  await call("pulse_save_openai", { apiKey: $("oa-key").value, monthlyBudgetUsd: Number($("oa-bgt").value) });
  $("oa-key").value = "";
  setStatus(state.openai.lastError || `OpenAI: ${state.openai.status} (${state.openai.modelCount} models)`);
});
$("btn-oa-reset").addEventListener("click", () => call("pulse_save_openai", { resetSpent: true }));
$("btn-oa-clear").addEventListener("click", () => call("pulse_save_openai", { clearKey: true }));

$("ask-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const prompt = $("ask-prompt").value.trim();
  if (!prompt) return;
  setStatus("Calling OpenAI...");
  try {
    const res = await call("pulse_ask_openai", { prompt, model: $("ask-model").value });
    const sc = res?.structuredContent;
    $("ask-reply").hidden = false;
    $("ask-reply").textContent = `${sc.reply}\n\n[${sc.tokens} tokens · ~$${sc.estCostUsd.toFixed(5)}]`;
    setStatus("Done.");
  } catch (err) { setStatus(err.message); }
});

$("btn-ollama").addEventListener("click", async () => {
  setStatus("Checking Ollama...");
  await call("pulse_check_ollama");
  setStatus(state.ollama.online ? `Ollama online (${state.ollama.models.length} models)` : "Ollama offline");
});

$("btn-export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), lang: state.lang, accounts: state.accounts }, null, 2)], { type: "application/json" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "ai-pulse-backup.json" });
  a.click(); URL.revokeObjectURL(a.href);
});
$("in-import").addEventListener("change", async (e) => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  try { await call("pulse_import_backup", { backup: JSON.parse(await f.text()) }); setStatus("Backup imported."); }
  catch (err) { setStatus("Invalid JSON: " + err.message); }
});

(async () => {
  await app.connect();
  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  await call("pulse_get_state");
  setInterval(render, 60000);
})();
