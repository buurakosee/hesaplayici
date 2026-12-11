import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { API_PROVIDERS, PulseStore } from "./store.js";
import { queryAgyCli, queryOllama, runOllamaPrompt, runProviderPrompt, verifyProviderKey, loginWithAgyOAuth } from "./providers.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_URI = "ui://hesaplayici/app.html";

function parseDataDir(argv) {
  const arg = argv.find((a) => a.startsWith("--data_dir="));
  if (arg) return arg.slice("--data_dir=".length);
  return process.env.AI_PULSE_DATA_DIR || path.join(process.env.HOME || process.cwd(), ".hesaplayici");
}

function getAppHtmlPath() {
  return process.env.AI_PULSE_APP_HTML || path.resolve(__dirname, "../dist/app.html");
}

export function quotaDot(pct) {
  if (pct <= 0) return "🔴";
  if (pct <= 30) return "🟠";
  return "🟢";
}

export function formatEntrypointTitle(accounts) {
  const active = (accounts || []).find((a) => a.active) || (accounts || [])[0];
  if (!active) return "Hesaplayıcı";
  const gDot = quotaDot(active.geminiPct);
  const claudePart = active.claudePct === null ? "" : ` · ${quotaDot(active.claudePct)} ${active.claudePct}%`;
  return `Hesaplayıcı ${gDot} ${active.geminiPct}%${claudePart}`;
}

const APP_ONLY = { ui: { visibility: ["app"] } };

function buildTools(accounts) {
  const entryTitle = formatEntrypointTitle(accounts);
  return [
    {
      name: "open_hesaplayici",
      title: entryTitle,
      description: "Hesaplayıcı çoklu yapay zeka kota, yenilenme ve maliyet panelini açar.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      _meta: {
        ui: { resourceUri: APP_URI },
        "com.google.antigravity/ui": {
          entrypoints: [
            { type: "aux_pane", title: entryTitle },
            { type: "global", title: entryTitle },
          ],
        },
      },
    },
    {
      name: "get_quota_status",
      title: "Get AI Quota Status",
      description: "Returns active Antigravity account quotas and configured API spend/budget summary.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
    },
    {
      name: "ask_claude",
      title: "Ask Claude API",
      description: "Send a prompt to the user's configured Anthropic Claude API and track token cost.",
      inputSchema: {
        type: "object",
        properties: {
          prompt: { type: "string", description: "Prompt to send to Claude" },
          model: { type: "string", description: "Optional model id (default: claude-3-5-haiku-latest)" },
        },
        required: ["prompt"],
      },
    },
    {
      name: "ask_chatgpt",
      title: "Ask ChatGPT (OpenAI API)",
      description: "Send a prompt to the user's configured OpenAI ChatGPT API and track token cost.",
      inputSchema: {
        type: "object",
        properties: {
          prompt: { type: "string", description: "Prompt to send to OpenAI" },
          model: { type: "string", description: "Optional model id (default: gpt-4o-mini)" },
        },
        required: ["prompt"],
      },
    },
    {
      name: "ask_ollama",
      title: "Ask Local Ollama",
      description: "Send a prompt to a locally running Ollama model on 127.0.0.1:11434.",
      inputSchema: {
        type: "object",
        properties: {
          prompt: { type: "string", description: "Prompt to send to Ollama" },
          model: { type: "string", description: "Optional model name (defaults to first available)" },
        },
        required: ["prompt"],
      },
    },
    { name: "pulse_get_state", title: "Get state", description: "App-only state", inputSchema: { type: "object" }, _meta: APP_ONLY },
    { name: "pulse_refresh_agy", title: "Refresh agy", description: "App-only agy sync", inputSchema: { type: "object" }, _meta: APP_ONLY },
    { name: "pulse_oauth_login", title: "OAuth login via agy", description: "App-only official agy login + usage sync", inputSchema: { type: "object" }, _meta: APP_ONLY },
    { name: "pulse_save_account", title: "Save account", description: "App-only save account", inputSchema: { type: "object" }, _meta: APP_ONLY },
    { name: "pulse_delete_account", title: "Delete account", description: "App-only delete account", inputSchema: { type: "object" }, _meta: APP_ONLY },
    { name: "pulse_save_provider", title: "Save API provider", description: "App-only save OpenAI/Anthropic/Gemini", inputSchema: { type: "object" }, _meta: APP_ONLY },
    { name: "pulse_ask_provider", title: "Ask API provider", description: "App-only test OpenAI/Anthropic/Gemini", inputSchema: { type: "object" }, _meta: APP_ONLY },
    { name: "pulse_ask_arena", title: "Ask all configured AIs", description: "App-only parallel compare across ChatGPT, Claude, Gemini, Ollama", inputSchema: { type: "object" }, _meta: APP_ONLY },
    { name: "pulse_check_ollama", title: "Check Ollama", description: "App-only Ollama scan", inputSchema: { type: "object" }, _meta: APP_ONLY },
    { name: "pulse_set_prefs", title: "Set prefs", description: "App-only language/compact prefs", inputSchema: { type: "object" }, _meta: APP_ONLY },
    { name: "pulse_import_backup", title: "Import backup", description: "App-only import JSON", inputSchema: { type: "object" }, _meta: APP_ONLY },
  ];
}

export function createPulseServer(dataDir) {
  const store = new PulseStore(dataDir);
  const server = new Server(
    { name: "hesaplayici", version: "1.1.0" },
    { capabilities: { tools: { listChanged: true }, resources: {} } }
  );

  const notifyTools = () => server.sendToolListChanged().catch(() => {});

  server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: [
      {
        uri: APP_URI,
        name: "Hesaplayıcı",
        mimeType: "text/html;profile=mcp-app",
        _meta: { ui: { prefersBorder: false } },
      },
    ],
  }));

  server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
    if (req.params.uri !== APP_URI) throw new Error(`Unknown resource: ${req.params.uri}`);
    const html = fs.readFileSync(getAppHtmlPath(), "utf8");
    return {
      contents: [{ uri: APP_URI, mimeType: "text/html;profile=mcp-app", text: html }],
    };
  });

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: buildTools(store.load().accounts),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const name = req.params.name;
    const args = req.params.arguments || {};

    if (name === "open_hesaplayici") {
      try {
        const agy = await queryAgyCli();
        if (agy.loggedIn && agy.email) {
          store.upsertAccount({
            email: agy.email,
            tier: agy.tier,
            geminiPct: agy.geminiPct,
            geminiWeeklyPct: agy.geminiWeeklyPct,
            claudePct: agy.claudePct,
            claudeWeeklyPct: agy.claudeWeeklyPct,
            fiveHourResetAt: agy.fiveHourResetAt,
            claudeResetAt: agy.claudeResetAt,
            weeklyResetAt: agy.weeklyResetAt,
            familyGroup: agy.familyGroup,
            active: true,
          });
          notifyTools();
        }
      } catch {
        // agy yoksa mevcut kayıtlı durumla devam et
      }
      const view = store.publicView(store.load());
      const active = view.accounts.find((a) => a.active);
      const summary = active
        ? `Hesaplayıcı hazır. Aktif: ${active.email} (Gemini %${active.geminiPct}${active.claudePct !== null ? `, Claude %${active.claudePct}` : ""}).`
        : "Hesaplayıcı paneli açıldı.";
      return { content: [{ type: "text", text: summary }], structuredContent: view };
    }

    if (name === "get_quota_status") {
      const view = store.publicView(store.load());
      const active = view.accounts.find((a) => a.active) || view.accounts[0];
      const text = JSON.stringify({
        activeAccount: active ? { email: active.email, tier: active.tier, geminiPct: active.geminiPct, claudePct: active.claudePct } : null,
        totalAccounts: view.accounts.length,
        openai: { status: view.openai.status, spentUsd: view.openai.spentUsd, budgetUsd: view.openai.monthlyBudgetUsd },
        anthropic: { status: view.anthropic.status, spentUsd: view.anthropic.spentUsd, budgetUsd: view.anthropic.monthlyBudgetUsd },
        gemini: { status: view.gemini.status, spentUsd: view.gemini.spentUsd, budgetUsd: view.gemini.monthlyBudgetUsd },
      }, null, 2);
      return { content: [{ type: "text", text }], structuredContent: view };
    }

    if (name === "ask_claude" || name === "ask_chatgpt") {
      const p = name === "ask_claude" ? "anthropic" : "openai";
      const state = store.load();
      const target = state[p];
      if (!target.apiKey) {
        return {
          isError: true,
          content: [{ type: "text", text: `${p} API anahtarı henüz Hesaplayıcı içinde ayarlanmadı.` }],
        };
      }
      const res = await runProviderPrompt(p, target.apiKey, args.prompt, args.model);
      target.spentUsd = Number(((target.spentUsd || 0) + res.estCostUsd).toFixed(6));
      target.totalTokens = (target.totalTokens || 0) + res.tokens;
      store.save(state);
      return {
        content: [{ type: "text", text: `${res.reply}\n\n[${res.tokens} token · ~$${res.estCostUsd.toFixed(5)}]` }],
      };
    }

    if (name === "ask_ollama") {
      const res = await runOllamaPrompt(args.prompt, args.model);
      return { content: [{ type: "text", text: `[${res.model}]\n${res.reply}` }] };
    }

    if (name === "pulse_get_state") {
      return { content: [{ type: "text", text: "ok" }], structuredContent: store.publicView(store.load()) };
    }

    if (name === "pulse_refresh_agy") {
      const agy = await queryAgyCli();
      if (agy.loggedIn && agy.email) {
        const view = store.upsertAccount({
          email: agy.email,
          tier: agy.tier,
          geminiPct: agy.geminiPct,
          geminiWeeklyPct: agy.geminiWeeklyPct,
          claudePct: agy.claudePct,
          claudeWeeklyPct: agy.claudeWeeklyPct,
          fiveHourResetAt: agy.fiveHourResetAt,
          claudeResetAt: agy.claudeResetAt,
          weeklyResetAt: agy.weeklyResetAt,
          familyGroup: agy.familyGroup,
          active: true,
        });
        notifyTools();
        return { content: [{ type: "text", text: "agy_synced" }], structuredContent: { ...view, agy } };
      }
      return { content: [{ type: "text", text: "agy_not_logged_in" }], structuredContent: { ...store.publicView(store.load()), agy } };
    }

    if (name === "pulse_oauth_login") {
      const agy = await loginWithAgyOAuth();
      if (agy.loggedIn && agy.email) {
        const view = store.upsertAccount({
          email: agy.email,
          tier: agy.tier,
          geminiPct: agy.geminiPct,
          geminiWeeklyPct: agy.geminiWeeklyPct,
          claudePct: agy.claudePct,
          claudeWeeklyPct: agy.claudeWeeklyPct,
          fiveHourResetAt: agy.fiveHourResetAt,
          claudeResetAt: agy.claudeResetAt,
          weeklyResetAt: agy.weeklyResetAt,
          familyGroup: agy.familyGroup,
          active: true,
        });
        notifyTools();
        return { content: [{ type: "text", text: "oauth_synced" }], structuredContent: { ...view, agy } };
      }
      return { content: [{ type: "text", text: "oauth_cancelled" }], structuredContent: { ...store.publicView(store.load()), agy } };
    }

    if (name === "pulse_save_account") {
      const view = store.upsertAccount(args);
      notifyTools();
      return { content: [{ type: "text", text: "saved" }], structuredContent: view };
    }

    if (name === "pulse_delete_account") {
      const view = store.deleteAccount(args.id);
      notifyTools();
      return { content: [{ type: "text", text: "deleted" }], structuredContent: view };
    }

    if (name === "pulse_save_provider") {
      const p = args.provider;
      if (!API_PROVIDERS.includes(p)) throw new Error("Unknown provider");
      const state = store.load();
      const target = state[p];

      if (args.clearKey) {
        target.apiKey = "";
        target.status = "unconfigured";
        target.modelCount = 0;
        target.lastError = "";
      } else if (typeof args.apiKey === "string" && args.apiKey.trim()) {
        target.apiKey = args.apiKey.trim();
      }
      if (args.monthlyBudgetUsd !== undefined) {
        target.monthlyBudgetUsd = Math.max(0, Number(args.monthlyBudgetUsd) || 0);
      }
      if (args.resetSpent) {
        target.spentUsd = 0;
        target.totalTokens = 0;
      }
      if (target.apiKey) {
        try {
          const check = await verifyProviderKey(p, target.apiKey);
          target.status = check.status;
          target.modelCount = check.modelCount;
          target.lastError = "";
        } catch (err) {
          target.status = "error";
          target.lastError = err.message;
        }
        target.lastCheckedAt = new Date().toISOString();
      }
      store.save(state);
      return { content: [{ type: "text", text: "provider_saved" }], structuredContent: store.publicView(state) };
    }

    if (name === "pulse_ask_provider") {
      const p = args.provider;
      if (!API_PROVIDERS.includes(p)) throw new Error("Unknown provider");
      const state = store.load();
      const target = state[p];
      if (!target.apiKey) throw new Error(`${p} API key is not configured`);
      const res = await runProviderPrompt(p, target.apiKey, args.prompt, args.model);
      target.spentUsd = Number(((target.spentUsd || 0) + res.estCostUsd).toFixed(6));
      target.totalTokens = (target.totalTokens || 0) + res.tokens;
      store.save(state);
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: { ...res, state: store.publicView(state) },
      };
    }

    if (name === "pulse_ask_arena") {
      const prompt = String(args.prompt || "").trim();
      if (!prompt) throw new Error("Prompt is required");
      const state = store.load();
      const tasks = [];

      for (const p of API_PROVIDERS) {
        if (!state[p]?.apiKey) continue;
        tasks.push(
          (async () => {
            const t0 = Date.now();
            const res = await runProviderPrompt(p, state[p].apiKey, prompt);
            return { provider: p, durationMs: Date.now() - t0, ...res };
          })()
        );
      }

      if (args.includeOllama !== false) {
        tasks.push(
          (async () => {
            const t0 = Date.now();
            const res = await runOllamaPrompt(prompt);
            return { provider: "ollama", model: res.model, durationMs: Date.now() - t0, reply: res.reply, tokens: 0, estCostUsd: 0 };
          })()
        );
      }

      const settled = await Promise.allSettled(tasks);
      const results = settled.map((s, idx) => {
        if (s.status === "fulfilled") {
          const r = s.value;
          if (API_PROVIDERS.includes(r.provider)) {
            state[r.provider].spentUsd = Number(((state[r.provider].spentUsd || 0) + r.estCostUsd).toFixed(6));
            state[r.provider].totalTokens = (state[r.provider].totalTokens || 0) + r.tokens;
          }
          return { ok: true, ...r };
        }
        return { ok: false, provider: `task_${idx}`, error: s.reason?.message || "Failed" };
      });
      store.save(state);
      return {
        content: [{ type: "text", text: "arena_done" }],
        structuredContent: { results, state: store.publicView(state) },
      };
    }

    if (name === "pulse_check_ollama") {
      const state = store.load();
      const ollama = await queryOllama();
      state.ollama = { ...ollama, lastCheckedAt: new Date().toISOString() };
      store.save(state);
      return { content: [{ type: "text", text: "ollama_checked" }], structuredContent: store.publicView(state) };
    }

    if (name === "pulse_set_prefs") {
      const state = store.load();
      if (args.lang === "tr" || args.lang === "en") state.lang = args.lang;
      if (args.compact !== undefined) state.compact = Boolean(args.compact);
      if (["midnight", "obsidian", "slate", "light"].includes(args.theme)) state.theme = args.theme;
      if (["blue", "emerald", "amber", "violet", "rose"].includes(args.accent)) state.accent = args.accent;
      if (args.soundAlert !== undefined) state.soundAlert = Boolean(args.soundAlert);
      store.save(state);
      return { content: [{ type: "text", text: "prefs_saved" }], structuredContent: store.publicView(state) };
    }

    if (name === "pulse_import_backup") {
      const view = store.importSafeBackup(args.backup);
      notifyTools();
      return { content: [{ type: "text", text: "imported" }], structuredContent: view };
    }

    throw new Error(`Unknown tool: ${name}`);
  });

  return server;
}

export async function startStdioServer() {
  const server = createPulseServer(parseDataDir(process.argv.slice(2)));
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
