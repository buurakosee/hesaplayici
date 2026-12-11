import fs from "node:fs";
import path from "node:path";

export const VALID_TIERS = ["Free", "Plus", "Pro", "Ultra", "Workspace", "API"];

export function defaultState(lang = "en") {
  return {
    version: 1,
    lang: lang === "tr" ? "tr" : "en",
    accounts: [],
    openai: {
      apiKey: "",
      monthlyBudgetUsd: 20,
      spentUsd: 0,
      totalTokens: 0,
      status: "unconfigured",
      modelCount: 0,
      lastError: "",
      lastCheckedAt: null,
    },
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

export class PulseStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.filePath = path.join(dataDir, "state.json");
  }

  load() {
    try {
      if (!fs.existsSync(this.filePath)) {
        const initLang = process.env.AI_PULSE_LANG === "tr" ? "tr" : "en";
        return defaultState(initLang);
      }
      const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      const base = defaultState(raw.lang);
      return {
        ...base,
        ...raw,
        accounts: Array.isArray(raw.accounts) ? raw.accounts : [],
        openai: { ...base.openai, ...(raw.openai || {}) },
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
      accounts: state.accounts,
      openai: {
        configured: Boolean(state.openai.apiKey),
        maskedKey: maskApiKey(state.openai.apiKey),
        monthlyBudgetUsd: state.openai.monthlyBudgetUsd,
        spentUsd: Number((state.openai.spentUsd || 0).toFixed(4)),
        totalTokens: state.openai.totalTokens || 0,
        status: state.openai.status,
        modelCount: state.openai.modelCount || 0,
        lastError: state.openai.lastError || "",
        lastCheckedAt: state.openai.lastCheckedAt,
      },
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

    const entry = {
      id: existing.id || input.id || `acc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      email,
      label: String(input.label ?? existing.label ?? email.split("@")[0]).trim(),
      tier: VALID_TIERS.includes(input.tier) ? input.tier : (existing.tier || "Free"),
      familyGroup: String(input.familyGroup ?? existing.familyGroup ?? "").trim(),
      geminiPct: input.geminiPct !== undefined ? clampPct(input.geminiPct) : (existing.geminiPct ?? 100),
      claudePct: input.claudePct === null ? null : (input.claudePct !== undefined ? clampPct(input.claudePct) : (existing.claudePct ?? 100)),
      fiveHourResetAt: input.fiveHourResetAt ?? existing.fiveHourResetAt ?? null,
      weeklyResetAt: input.weeklyResetAt ?? existing.weeklyResetAt ?? null,
      notes: String(input.notes ?? existing.notes ?? "").trim(),
      active: input.active !== undefined ? Boolean(input.active) : Boolean(existing.active),
      updatedAt: now,
    };

    if (entry.active) {
      for (const a of state.accounts) a.active = false;
    }

    if (idx >= 0) state.accounts[idx] = entry;
    else state.accounts.push(entry);

    // Sync shared quota & reset times across the same familyGroup
    if (entry.familyGroup) {
      for (const a of state.accounts) {
        if (a.familyGroup === entry.familyGroup && a.id !== entry.id) {
          a.geminiPct = entry.geminiPct;
          a.claudePct = entry.claudePct;
          a.fiveHourResetAt = entry.fiveHourResetAt;
          a.weeklyResetAt = entry.weeklyResetAt;
          a.updatedAt = now;
        }
      }
    }

    // Ensure at least one active account if list is non-empty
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

  exportSafeBackup() {
    const view = this.publicView(this.load());
    return { exportedAt: new Date().toISOString(), ...view };
  }

  importSafeBackup(payload) {
    if (!payload || !Array.isArray(payload.accounts)) {
      throw new Error("Invalid backup format");
    }
    const state = this.load();
    if (payload.lang === "tr" || payload.lang === "en") state.lang = payload.lang;
    for (const raw of payload.accounts) {
      if (!raw || !raw.email) continue;
      this.save(state);
      this.upsertAccount(raw);
    }
    return this.publicView(this.load());
  }
}
