import fs from "node:fs";
import path from "node:path";

export const VALID_TIERS = ["Free", "Plus", "Pro", "Ultra", "Workspace", "API"];
export const API_PROVIDERS = ["openai", "anthropic", "gemini"];

function emptyProvider(budget = 20) {
  return {
    apiKey: "",
    monthlyBudgetUsd: budget,
    spentUsd: 0,
    totalTokens: 0,
    status: "unconfigured",
    modelCount: 0,
    lastError: "",
    lastCheckedAt: null,
  };
}

export function defaultState(lang = "tr") {
  return {
    version: 2,
    lang: lang === "en" ? "en" : "tr",
    compact: false,
    accounts: [],
    openai: emptyProvider(20),
    anthropic: emptyProvider(20),
    gemini: emptyProvider(20),
    ollama: {
      online: false,
      models: [],
      lastCheckedAt: null,
    },
  };
}

export function maskApiKey(key) {
  const s = String(key || "").trim();
  if (!s) return "";
  if (s.length <= 10) return "••••";
  return `${s.slice(0, 6)}••••${s.slice(-4)}`;
}

export function clampPct(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function publicProvider(p) {
  return {
    configured: Boolean(p?.apiKey),
    maskedKey: maskApiKey(p?.apiKey),
    monthlyBudgetUsd: p?.monthlyBudgetUsd ?? 20,
    spentUsd: Number((p?.spentUsd || 0).toFixed(4)),
    totalTokens: p?.totalTokens || 0,
    status: p?.status || "unconfigured",
    modelCount: p?.modelCount || 0,
    lastError: p?.lastError || "",
    lastCheckedAt: p?.lastCheckedAt || null,
  };
}

export class PulseStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.filePath = path.join(dataDir, "state.json");
  }

  load() {
    try {
      if (!fs.existsSync(this.filePath)) {
        const initLang = process.env.AI_PULSE_LANG === "en" ? "en" : "tr";
        return defaultState(initLang);
      }
      const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      const base = defaultState(raw.lang);
      return {
        ...base,
        ...raw,
        compact: Boolean(raw.compact),
        accounts: Array.isArray(raw.accounts) ? raw.accounts : [],
        openai: { ...base.openai, ...(raw.openai || {}) },
        anthropic: { ...base.anthropic, ...(raw.anthropic || {}) },
        gemini: { ...base.gemini, ...(raw.gemini || {}) },
        ollama: { ...base.ollama, ...(raw.ollama || {}) },
      };
    } catch {
      return defaultState();
    }
  }

  save(state) {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), "utf8");
    fs.renameSync(tmp, this.filePath);
    return state;
  }

  publicView(state) {
    return {
      version: state.version,
      lang: state.lang,
      compact: Boolean(state.compact),
      accounts: state.accounts,
      openai: publicProvider(state.openai),
      anthropic: publicProvider(state.anthropic),
      gemini: publicProvider(state.gemini),
      ollama: state.ollama,
    };
  }

  upsertAccount(input) {
    const state = this.load();
    const email = String(input.email || "").trim().toLowerCase();
    if (!email) throw new Error("Email is required");

    const now = new Date().toISOString();
    const idx = state.accounts.findIndex(
      (a) => a.id === input.id || a.email.toLowerCase() === email
    );
    const existing = idx >= 0 ? state.accounts[idx] : {};

    const geminiPct = input.geminiPct !== undefined ? clampPct(input.geminiPct) : (existing.geminiPct ?? 100);
    const claudePct = input.claudePct === null
      ? null
      : (input.claudePct !== undefined ? clampPct(input.claudePct) : (existing.claudePct ?? 100));

    const prevHist = Array.isArray(existing.history) ? existing.history : [];
    const lastPt = prevHist[prevHist.length - 1];
    const changed = !lastPt || lastPt.geminiPct !== geminiPct || lastPt.claudePct !== claudePct;
    const history = changed
      ? [...prevHist, { ts: now, geminiPct, claudePct }].slice(-48)
      : prevHist;

    const entry = {
      id: existing.id || input.id || `acc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      email,
      label: String(input.label ?? existing.label ?? email.split("@")[0]).trim(),
      tier: VALID_TIERS.includes(input.tier) ? input.tier : (existing.tier || "Free"),
      familyGroup: String(input.familyGroup ?? existing.familyGroup ?? "").trim(),
      sharedQuota: input.sharedQuota !== undefined ? Boolean(input.sharedQuota) : Boolean(existing.sharedQuota),
      geminiPct,
      geminiWeeklyPct: input.geminiWeeklyPct !== undefined ? input.geminiWeeklyPct : (existing.geminiWeeklyPct ?? null),
      claudePct,
      claudeWeeklyPct: input.claudeWeeklyPct !== undefined ? input.claudeWeeklyPct : (existing.claudeWeeklyPct ?? null),
      fiveHourResetAt: input.fiveHourResetAt !== undefined ? input.fiveHourResetAt : (existing.fiveHourResetAt ?? null),
      claudeResetAt: input.claudeResetAt !== undefined ? input.claudeResetAt : (existing.claudeResetAt ?? null),
      weeklyResetAt: input.weeklyResetAt !== undefined ? input.weeklyResetAt : (existing.weeklyResetAt ?? null),
      notes: String(input.notes ?? existing.notes ?? "").trim(),
      history,
      active: input.active !== undefined ? Boolean(input.active) : Boolean(existing.active),
      updatedAt: now,
    };

    if (entry.active) {
      for (const a of state.accounts) a.active = false;
    }

    if (idx >= 0) state.accounts[idx] = entry;
    else state.accounts.push(entry);

    // Yalnızca kullanıcı özellikle "sharedQuota" açtıysa aynı aile grubundaki kotaları eşitle
    if (entry.familyGroup && entry.sharedQuota) {
      for (const a of state.accounts) {
        if (a.familyGroup === entry.familyGroup && a.sharedQuota && a.id !== entry.id) {
          a.geminiPct = entry.geminiPct;
          a.geminiWeeklyPct = entry.geminiWeeklyPct;
          a.claudePct = entry.claudePct;
          a.claudeWeeklyPct = entry.claudeWeeklyPct;
          a.fiveHourResetAt = entry.fiveHourResetAt;
          a.claudeResetAt = entry.claudeResetAt;
          a.weeklyResetAt = entry.weeklyResetAt;
          a.updatedAt = now;
        }
      }
    }

    if (state.accounts.length && !state.accounts.some((a) => a.active)) {
      state.accounts[0].active = true;
    }

    this.save(state);
    return this.publicView(state);
  }

  deleteAccount(id) {
    const state = this.load();
    state.accounts = state.accounts.filter((a) => a.id !== id);
    if (state.accounts.length && !state.accounts.some((a) => a.active)) {
      state.accounts[0].active = true;
    }
    this.save(state);
    return this.publicView(state);
  }

  importSafeBackup(payload) {
    if (!payload || !Array.isArray(payload.accounts)) {
      throw new Error("Invalid backup format");
    }
    const state = this.load();
    if (payload.lang === "tr" || payload.lang === "en") state.lang = payload.lang;
    this.save(state);
    for (const raw of payload.accounts) {
      if (!raw || !raw.email) continue;
      this.upsertAccount(raw);
    }
    return this.publicView(this.load());
  }
}
