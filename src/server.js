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
import { PulseStore } from "./store.js";
import { queryAgyCli, queryOllama, runOpenAIPrompt, verifyOpenAIKey } from "./providers.js";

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

export function formatEntrypointTitle(accounts) {
  const active = (accounts || []).find((a) => a.active) || (accounts || [])[0];
  if (!active) return "Hesaplayıcı";
  const claudePart = active.claudePct === null ? "" : ` · 🟣 ${active.claudePct}%`;
  return `Hesaplayıcı 🟢 ${active.geminiPct}%${claudePart}`;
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
      name: "pulse_get_state",
      title: "Get state",
      description: "App-only: returns accounts, masked OpenAI status and Ollama status.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      _meta: APP_ONLY,
    },
    {
      name: "pulse_refresh_agy",
      title: "Refresh Antigravity CLI",
      description: "App-only: reads active session and quota from agy CLI.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      _meta: APP_ONLY,
    },
    {
      name: "pulse_save_account",
      title: "Save account",
      description: "App-only: add or update an Antigravity account.",
      inputSchema: { type: "object", properties: {}, additionalProperties: true },
      _meta: APP_ONLY,
    },
    {
      name: "pulse_delete_account",
      title: "Delete account",
      description: "App-only: delete an Antigravity account by id.",
      inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
      _meta: APP_ONLY,
    },
    {
      name: "pulse_save_openai",
      title: "Configure OpenAI",
      description: "App-only: save OpenAI API key and monthly budget, and verify connectivity.",
      inputSchema: { type: "object", properties: {}, additionalProperties: true },
      _meta: APP_ONLY,
    },
    {
      name: "pulse_ask_openai",
      title: "Ask OpenAI",
      description: "App-only: send a quick test prompt to OpenAI API and track cost.",
      inputSchema: { type: "object", properties: { prompt: { type: "string" }, model: { type: "string" } }, required: ["prompt"] },
      _meta: APP_ONLY,
    },
    {
      name: "pulse_check_ollama",
      title: "Check Ollama",
      description: "App-only: detect local Ollama instance and models.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      _meta: APP_ONLY,
    },
    {
      name: "pulse_set_lang",
      title: "Set language",
      description: "App-only: switch UI language between en and tr.",
      inputSchema: { type: "object", properties: { lang: { type: "string" } }, required: ["lang"] },
      _meta: APP_ONLY,
    },
    {
      name: "pulse_import_backup",
      title: "Import backup",
      description: "App-only: import accounts JSON backup.",
      inputSchema: { type: "object", properties: { backup: { type: "object" } }, required: ["backup"] },
      _meta: APP_ONLY,
    },
  ];
}

export function createPulseServer(dataDir) {
  const store = new PulseStore(dataDir);
  const server = new Server(
    { name: "hesaplayici", version: "1.0.0" },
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
      const view = store.publicView(store.load());
      const active = view.accounts.find((a) => a.active);
      const summary = active
        ? `Hesaplayıcı hazır. Aktif: ${active.email} (Gemini %${active.geminiPct}${active.claudePct !== null ? `, Claude %${active.claudePct}` : ""}).`
        : "Hesaplayıcı paneli açıldı.";
      return { content: [{ type: "text", text: summary }], structuredContent: view };
    }

    if (name === "pulse_get_state") {
      const view = store.publicView(store.load());
      return { content: [{ type: "text", text: "ok" }], structuredContent: view };
    }

    if (name === "pulse_refresh_agy") {
      const agy = await queryAgyCli();
      if (agy.loggedIn && agy.email) {
        const view = store.upsertAccount({
          email: agy.email,
          tier: agy.tier,
          geminiPct: agy.geminiPct,
          claudePct: agy.claudePct,
          fiveHourResetAt: agy.fiveHourResetAt,
          weeklyResetAt: agy.weeklyResetAt,
          familyGroup: agy.familyGroup,
          active: true,
        });
        notifyTools();
        return { content: [{ type: "text", text: "agy_synced" }], structuredContent: { ...view, agy } };
      }
      const view = store.publicView(store.load());
      return { content: [{ type: "text", text: "agy_not_logged_in" }], structuredContent: { ...view, agy } };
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

    if (name === "pulse_save_openai") {
      const state = store.load();
      if (args.clearKey) {
        state.openai.apiKey = "";
        state.openai.status = "unconfigured";
        state.openai.modelCount = 0;
        state.openai.lastError = "";
      } else if (typeof args.apiKey === "string" && args.apiKey.trim()) {
        state.openai.apiKey = args.apiKey.trim();
      }
      if (args.monthlyBudgetUsd !== undefined) {
        state.openai.monthlyBudgetUsd = Math.max(0, Number(args.monthlyBudgetUsd) || 0);
      }
      if (args.resetSpent) {
        state.openai.spentUsd = 0;
        state.openai.totalTokens = 0;
      }
      if (state.openai.apiKey) {
        try {
          const check = await verifyOpenAIKey(state.openai.apiKey);
          state.openai.status = check.status;
          state.openai.modelCount = check.modelCount;
          state.openai.lastError = "";
        } catch (err) {
          state.openai.status = "error";
          state.openai.lastError = err.message;
        }
        state.openai.lastCheckedAt = new Date().toISOString();
      }
      store.save(state);
      return { content: [{ type: "text", text: "openai_saved" }], structuredContent: store.publicView(state) };
    }

    if (name === "pulse_ask_openai") {
      const state = store.load();
      if (!state.openai.apiKey) throw new Error("OpenAI API key is not configured");
      const res = await runOpenAIPrompt(state.openai.apiKey, args.prompt, args.model || "gpt-4o-mini");
      state.openai.spentUsd = Number(((state.openai.spentUsd || 0) + res.estCostUsd).toFixed(6));
      state.openai.totalTokens = (state.openai.totalTokens || 0) + res.tokens;
      store.save(state);
      return {
        content: [{ type: "text", text: "ok" }],
        structuredContent: { ...res, state: store.publicView(state) },
      };
    }

    if (name === "pulse_check_ollama") {
      const state = store.load();
      const ollama = await queryOllama();
      state.ollama = { ...ollama, lastCheckedAt: new Date().toISOString() };
      store.save(state);
      return { content: [{ type: "text", text: "ollama_checked" }], structuredContent: store.publicView(state) };
    }

    if (name === "pulse_set_lang") {
      const state = store.load();
      state.lang = args.lang === "tr" ? "tr" : "en";
      store.save(state);
      return { content: [{ type: "text", text: "lang_saved" }], structuredContent: store.publicView(state) };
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
