import { App, applyDocumentTheme, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const I18N = {
  tr: {
    sub: "Antigravity İçi Canlı Takip · Plate Medya Prodüksiyon",
    sync: "Yenile", backup: "Yedekle", imp: "İçe Aktar", add: "Hesap Ekle",
    activeAcc: "ŞU AN AKTİF HESAP", readyTitle: "KULLANIMA HAZIR", readySub: "Kullanılabilir görünen",
    soonTitle: "EN YAKIN AÇILACAK", avgTitle: "ORTALAMA KALAN KOTA",
    allStrip: "TÜM HESAPLAR · GEMİNİ & CLAUDE",
    all: "Tümü", avail: "Müsait", low: "Azaldı", wait: "Beklemede",
    search: "Hesap ara...", edit: "Düzenle", setActive: "Aktif Yap",
    resetLbl: "Yenilenme:", notDefined: "Bu planda tanımlı değil",
    ready: "Hazır",
    empty: "Henüz hesap yok. Başlamak için 'Yenile' veya '+ Hesap Ekle'ye tıklayın.",
    mNew: "Yeni Hesap Ekle", mEdit: "Hesabı Düzenle",
    mlLabel: "Görünen Ad", mlEmail: "E-posta", mlPlan: "Plan",
    mlGem: "Gemini Kota:", mlCla: "Claude Kota:",
    mlFam: "Aile Grubu (İsteğe bağlı — ortak kota grubu)",
    mlFamPh: "Örn: aile-1 (boş bırakılabilir)",
    mlReset: "Yenilenme Zamanı", mlNotes: "Notlar",
    mCancel: "Vazgeç", mSave: "Kaydet",
  },
  en: {
    sub: "Live In-App Tracker · Plate Medya Prodüksiyon",
    sync: "Refresh", backup: "Backup", imp: "Import", add: "Add Account",
    activeAcc: "CURRENTLY ACTIVE", readyTitle: "READY TO USE", readySub: "Available accounts",
    soonTitle: "NEXT RESET", avgTitle: "AVERAGE REMAINING",
    allStrip: "ALL ACCOUNTS · GEMINI & CLAUDE",
    all: "All", avail: "Available", low: "Low", wait: "Waiting",
    search: "Search account...", edit: "Edit", setActive: "Set Active",
    resetLbl: "Resets in:", notDefined: "Not available in this plan",
    ready: "Ready",
    empty: "No accounts yet. Click 'Refresh' or '+ Add Account' to start.",
    mNew: "Add New Account", mEdit: "Edit Account",
    mlLabel: "Display Name", mlEmail: "Email", mlPlan: "Plan",
    mlGem: "Gemini Quota:", mlCla: "Claude Quota:",
    mlFam: "Family Group (Optional — shared quota)",
    mlFamPh: "e.g. family-1 (optional)",
    mlReset: "Reset Time", mlNotes: "Notes",
    mCancel: "Cancel", mSave: "Save",
  },
};

let state = { lang: "tr", accounts: [], openai: {}, ollama: {} };
let filterMode = "all";
let searchTerm = "";
let sortMode = "smart";
let autoSec = 60;
const app = new App({ name: "AI Pulse", version: "1.0.0" }, {});

const T = () => I18N[state.lang] || I18N.tr;
const setStatus = (m) => ($("status").textContent = m || "");

function initials(label, email) {
  const src = (label || email || "AP").trim();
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
  if (state.lang === "tr") {
    return d > 0 ? `${d} gün ${h % 24} sa. ${mins % 60} dk.` : `${h} sa. ${mins % 60} dk.`;
  }
  return d > 0 ? `${d}d ${h % 24}h ${mins % 60}m` : `${h}h ${mins % 60}m`;
}

function fmtResetDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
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

function quotaBlock(label, pct, resetIso, barCls) {
  const t = T();
  if (pct === null) {
    return `<div class="q-block">
      <div class="q-head"><span>${label}</span><b>—</b></div>
      <div class="kpi-sub">${esc(t.notDefined)}</div>
    </div>`;
  }
  const cls = pct <= 25 ? "bar-low" : barCls;
  return `<div class="q-block">
    <div class="q-head"><span>${label}</span><b>%${pct}</b></div>
    <div class="bar-track"><div class="bar-fill ${cls}" style="width:${pct}%"></div></div>
    ${resetIso ? `<div class="q-foot"><span>${esc(t.resetLbl)} ${esc(fmtCountdown(resetIso))}</span><span>${esc(fmtResetDate(resetIso))}</span></div>` : ""}
  </div>`;
}

function render() {
  const t = T();
  $("lbl-sub").textContent = t.sub;
  $("btn-lang").textContent = `🌐 ${state.lang.toUpperCase()}`;
  $("lbl-sync").textContent = t.sync;
  $("lbl-backup").textContent = t.backup;
  $("lbl-import").textContent = t.imp;
  $("lbl-add").textContent = t.add;
  $("q-search").placeholder = t.search;

  const list = state.accounts || [];
  const active = list.find((a) => a.active) || list[0];
  $("header-badge").textContent = active
    ? `🟢 ${active.geminiPct}%${active.claudePct !== null ? ` · 🟣 ${active.claudePct}%` : ""}`
    : "—";
  const readyCount = list.filter((a) => accountStatus(a) !== "wait").length;
  const avgQuota = list.length
    ? Math.round(list.reduce((s, a) => s + (a.claudePct === null ? a.geminiPct : (a.geminiPct + a.claudePct) / 2), 0) / list.length)
    : 0;

  const soon = list
    .filter((a) => a.fiveHourResetAt && new Date(a.fiveHourResetAt).getTime() > Date.now())
    .sort((a, b) => new Date(a.fiveHourResetAt) - new Date(b.fiveHourResetAt))[0];

  $("kpi-grid").innerHTML = `
    <div class="card hero-active">
      <div class="kpi-label"><span>${esc(t.activeAcc)}</span>${active ? `<span class="tier-badge">${esc(active.tier)}</span>` : ""}</div>
      ${active ? `
        <div class="email-big">${esc(active.email)}</div>
        ${quotaBlock("Gemini Kota", active.geminiPct, active.fiveHourResetAt, "bar-gem")}
        ${quotaBlock("Claude Kota", active.claudePct, active.fiveHourResetAt, "bar-cla")}
        <button class="mini-btn" data-edit="${esc(active.id)}">${esc(t.edit)}</button>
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
      return Number(b.active) - Number(a.active);
    });

  $("acc-grid").innerHTML = filtered.length ? filtered.map((a) => {
    const st = accountStatus(a);
    const stTag = st === "avail" ? ["ok", t.avail] : st === "low" ? ["low", t.low] : ["wait", t.wait];
    return `<div class="acc-card ${a.active ? "is-active" : ""}">
      <div class="acc-head">
        <div class="avatar">${esc(initials(a.label, a.email))}</div>
        <div class="acc-id">
          <div class="acc-name">${esc(a.label || a.email.split("@")[0])}</div>
          <div class="acc-mail"><span>${esc(a.email)}</span><button class="copy-ic" data-copy="${esc(a.email)}" title="Copy">📋</button></div>
        </div>
        <span class="tier-badge">${esc(a.tier)}</span>
      </div>
      <div class="badges-row">
        ${a.familyGroup ? `<span class="tag fam">👨‍👩‍👧 ${esc(a.familyGroup)}</span>` : ""}
        <span class="tag ${stTag[0]}">${esc(stTag[1])}</span>
      </div>
      ${quotaBlock("Gemini Kota", a.geminiPct, a.fiveHourResetAt, "bar-gem")}
      ${quotaBlock("Claude Kota", a.claudePct, null, "bar-cla")}
      ${a.notes ? `<div class="kpi-sub" style="font-style:italic">${esc(a.notes)}</div>` : ""}
      <div class="card-actions">
        <button class="mini-btn" data-edit="${esc(a.id)}">${esc(t.edit)}</button>
        ${!a.active ? `<button class="mini-btn" data-activate="${esc(a.id)}">${esc(t.setActive)}</button>` : ""}
        <button class="mini-btn" data-del="${esc(a.id)}" style="margin-left:auto;color:#f87171">✕</button>
      </div>
    </div>`;
  }).join("") : `<div class="card empty" style="grid-column:1/-1">${esc(t.empty)}</div>`;

  const oa = state.openai || {};
  $("oa-pill").textContent = oa.status || "unconfigured";
  $("oa-nav-badge").textContent = oa.configured ? `($${(oa.spentUsd || 0).toFixed(2)})` : "";
  $("oa-spent").textContent = `$${(oa.spentUsd || 0).toFixed(4)}`;
  $("oa-budget").textContent = `$${(oa.monthlyBudgetUsd || 0).toFixed(2)}`;
  $("oa-bgt").value = oa.monthlyBudgetUsd ?? 20;
  if (oa.maskedKey) $("oa-key").placeholder = oa.maskedKey;
  const oaPct = oa.monthlyBudgetUsd > 0 ? Math.min(100, Math.round(((oa.spentUsd || 0) / oa.monthlyBudgetUsd) * 100)) : 0;
  $("oa-bar").style.width = `${oaPct}%`;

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
  const tier = $("f-tier").value;
  $("cla-row").hidden = tier === "Free";
}

function openModal(acc = null) {
  const t = T();
  $("m-title").textContent = acc ? t.mEdit : t.mNew;
  $("ml-label").textContent = t.mlLabel;
  $("ml-email").textContent = t.mlEmail;
  $("ml-plan").textContent = t.mlPlan;
  $("ml-gem").textContent = t.mlGem;
  $("ml-cla").textContent = t.mlCla;
  $("ml-fam").textContent = t.mlFam;
  $("f-fam").placeholder = t.mlFamPh;
  $("ml-reset").textContent = t.mlReset;
  $("ml-notes").textContent = t.mlNotes;
  $("m-cancel").textContent = t.mCancel;
  $("m-save").textContent = t.mSave;

  $("f-id").value = acc?.id || "";
  $("f-label").value = acc?.label || "";
  $("f-email").value = acc?.email || "";
  $("f-tier").value = acc?.tier || "Free";
  $("f-fam").value = acc?.familyGroup || "";
  $("f-gem").value = acc?.geminiPct ?? 100;
  $("f-gem-val").textContent = `${$("f-gem").value}%`;
  $("f-cla").value = acc?.claudePct ?? 100;
  $("f-cla-val").textContent = `${$("f-cla").value}%`;
  $("f-reset").value = toLocalDatetimeValue(acc?.fiveHourResetAt);
  $("f-notes").value = acc?.notes || "";
  syncPlanUi();
  $("modal-bg").classList.add("open");
}

app.ontoolresult = (result) => {
  if (result?.structuredContent?.accounts) { state = result.structuredContent; render(); }
};
app.onhostcontextchanged = (ctx) => {
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

document.querySelectorAll(".nav-tab").forEach((b) => {
  b.addEventListener("click", () => {
    document.querySelectorAll(".nav-tab").forEach((x) => x.classList.toggle("active", x === b));
    ["agy", "openai", "ollama"].forEach((k) => ($("tab-" + k).hidden = b.dataset.tab !== k));
  });
});
$("q-search").addEventListener("input", (e) => { searchTerm = e.target.value.trim().toLowerCase(); render(); });
$("q-sort").addEventListener("change", (e) => { sortMode = e.target.value; render(); });
$("f-tier").addEventListener("change", syncPlanUi);
$("f-gem").addEventListener("input", (e) => ($("f-gem-val").textContent = `${e.target.value}%`));
$("f-cla").addEventListener("input", (e) => ($("f-cla-val").textContent = `${e.target.value}%`));

$("btn-add").addEventListener("click", () => openModal(null));
$("m-cancel").addEventListener("click", () => $("modal-bg").classList.remove("open"));
$("m-close").addEventListener("click", () => $("modal-bg").classList.remove("open"));
$("modal-bg").addEventListener("click", (e) => {
  if (e.target.id === "modal-bg") $("modal-bg").classList.remove("open");
});
$("acc-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const resetVal = $("f-reset").value;
  const resetAt = resetVal ? new Date(resetVal).toISOString() : null;
  const tier = $("f-tier").value;
  await call("pulse_save_account", {
    id: $("f-id").value || undefined,
    label: $("f-label").value,
    email: $("f-email").value,
    tier,
    familyGroup: $("f-fam").value,
    geminiPct: Number($("f-gem").value),
    claudePct: tier === "Free" ? null : Number($("f-cla").value),
    fiveHourResetAt: resetAt,
    notes: $("f-notes").value,
    active: !$("f-id").value,
  });
  $("modal-bg").classList.remove("open");
});

document.body.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-filter],[data-edit],[data-activate],[data-del],[data-copy]");
  if (!t) return;
  if (t.dataset.filter) { filterMode = t.dataset.filter; render(); }
  if (t.dataset.edit) openModal(state.accounts.find((x) => x.id === t.dataset.edit));
  if (t.dataset.activate) {
    const a = state.accounts.find((x) => x.id === t.dataset.activate);
    if (a) await call("pulse_save_account", { ...a, active: true });
  }
  if (t.dataset.del) await call("pulse_delete_account", { id: t.dataset.del });
  if (t.dataset.copy) {
    await navigator.clipboard.writeText(t.dataset.copy);
    setStatus(`Kopyalandı: ${t.dataset.copy}`);
  }
});

$("btn-lang").addEventListener("click", () => call("pulse_set_lang", { lang: state.lang === "tr" ? "en" : "tr" }));
$("btn-agy").addEventListener("click", async () => {
  setStatus("agy eşitleniyor...");
  const res = await call("pulse_refresh_agy");
  autoSec = 60;
  setStatus(res?.structuredContent?.agy?.loggedIn ? `Eşitlendi: ${res.structuredContent.agy.email}` : "agy CLI oturumu bulunamadı.");
});

$("oa-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  setStatus("OpenAI doğrulanıyor...");
  await call("pulse_save_openai", { apiKey: $("oa-key").value, monthlyBudgetUsd: Number($("oa-bgt").value) });
  $("oa-key").value = "";
  setStatus(state.openai.lastError || `OpenAI: ${state.openai.status}`);
});
$("btn-oa-reset").addEventListener("click", () => call("pulse_save_openai", { resetSpent: true }));
$("btn-oa-clear").addEventListener("click", () => call("pulse_save_openai", { clearKey: true }));
$("ask-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const prompt = $("ask-prompt").value.trim();
  if (!prompt) return;
  setStatus("OpenAI yanıtı bekleniyor...");
  const res = await call("pulse_ask_openai", { prompt, model: $("ask-model").value });
  const sc = res?.structuredContent;
  $("ask-reply").hidden = false;
  $("ask-reply").textContent = `${sc.reply}\n\n[${sc.tokens} token · ~$${sc.estCostUsd.toFixed(5)}]`;
  setStatus("Tamamlandı.");
});
$("btn-ollama").addEventListener("click", () => call("pulse_check_ollama"));

$("btn-export").addEventListener("click", () => {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), lang: state.lang, accounts: state.accounts }, null, 2)], { type: "application/json" });
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "ai-pulse-backup.json" });
  a.click(); URL.revokeObjectURL(a.href);
});
$("in-import").addEventListener("change", async (e) => {
  const f = e.target.files[0]; e.target.value = "";
  if (!f) return;
  try { await call("pulse_import_backup", { backup: JSON.parse(await f.text()) }); setStatus("Yedek yüklendi."); }
  catch (err) { setStatus("Geçersiz JSON: " + err.message); }
});

(async () => {
  await app.connect();
  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  await call("pulse_get_state");
  setInterval(() => {
    autoSec--;
    if (autoSec <= 0) { autoSec = 60; call("pulse_refresh_agy").catch(() => {}); }
    $("auto-sec").textContent = `${autoSec}sn`;
  }, 1000);
})();
