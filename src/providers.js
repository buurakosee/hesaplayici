import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export function parseAgyStatus(stdout) {
  const text = String(stdout || "");
  const emailMatch = text.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
  const tierMatch = text.match(/\b(Ultra|Workspace|API|Pro|Plus|Free)\b/i);
  const tierNorm = tierMatch
    ? (tierMatch[1].toUpperCase() === "API" ? "API" : tierMatch[1][0].toUpperCase() + tierMatch[1].slice(1).toLowerCase())
    : "Free";
  return {
    loggedIn: Boolean(emailMatch),
    email: emailMatch ? emailMatch[1].toLowerCase() : null,
    tier: tierNorm,
  };
}

export function parseAgyUsage(stdout) {
  const raw = JSON.parse(stdout);
  const gemini = raw.gemini?.remainingPct ?? raw.geminiRemainingPct ?? raw.gemini ?? 100;
  const claude = raw.claude?.remainingPct ?? raw.claudeRemainingPct ?? raw.claude ?? 100;
  const tier = raw.tier || raw.plan || (raw.isPro ? "Pro" : undefined);
  return {
    geminiPct: Number(gemini),
    claudePct: Number(claude),
    tier,
    fiveHourResetAt: raw.fiveHourResetAt || raw.reset5h || null,
    weeklyResetAt: raw.weeklyResetAt || raw.resetWeekly || null,
    familyGroup: raw.familyGroup || "",
  };
}

export async function queryAgyCli() {
  try {
    const { stdout: statusOut } = await execFileAsync("agy", ["login", "--status"], { timeout: 4000 });
    const status = parseAgyStatus(statusOut);
    if (!status.loggedIn) return { available: true, loggedIn: false };

    let usage = { geminiPct: 100, claudePct: 100 };
    try {
      const { stdout: usageOut } = await execFileAsync("agy", ["usage", "--json"], { timeout: 5000 });
      usage = parseAgyUsage(usageOut);
    } catch {
      // agy usage --json opsiyonel
    }
    return {
      available: true,
      loggedIn: true,
      email: status.email,
      tier: usage.tier || status.tier,
      geminiPct: usage.geminiPct,
      claudePct: usage.claudePct,
      fiveHourResetAt: usage.fiveHourResetAt,
      weeklyResetAt: usage.weeklyResetAt,
      familyGroup: usage.familyGroup || "",
    };
  } catch (err) {
    return { available: false, loggedIn: false, error: err.code === "ENOENT" ? "agy_not_found" : err.message };
  }
}

export async function verifyProviderKey(provider, apiKey) {
  if (provider === "openai") {
    const res = await fetch("https://api.openai.com/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
    const data = await res.json();
    return { status: "connected", modelCount: Array.isArray(data.data) ? data.data.length : 0 };
  }

  if (provider === "anthropic") {
    const res = await fetch("https://api.anthropic.com/v1/models", {
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
    const data = await res.json();
    return { status: "connected", modelCount: Array.isArray(data.data) ? data.data.length : 0 };
  }

  if (provider === "gemini") {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`, {
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = await res.json();
    return { status: "connected", modelCount: Array.isArray(data.models) ? data.models.length : 0 };
  }

  throw new Error(`Unsupported provider: ${provider}`);
}

export async function runProviderPrompt(provider, apiKey, prompt, model) {
  if (provider === "openai") {
    const m = model || "gpt-4o-mini";
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: m, messages: [{ role: "user", content: prompt }], max_tokens: 400 }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
    const data = await res.json();
    const inTok = data.usage?.prompt_tokens || 0;
    const outTok = data.usage?.completion_tokens || 0;
    const rates = m.includes("4o-mini") ? [0.15, 0.6] : [2.5, 10];
    return {
      reply: data.choices?.[0]?.message?.content || "",
      tokens: inTok + outTok,
      estCostUsd: (inTok * rates[0] + outTok * rates[1]) / 1_000_000,
    };
  }

  if (provider === "anthropic") {
    const m = model || "claude-3-5-haiku-latest";
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ model: m, max_tokens: 400, messages: [{ role: "user", content: prompt }] }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
    const data = await res.json();
    const inTok = data.usage?.input_tokens || 0;
    const outTok = data.usage?.output_tokens || 0;
    const rates = m.includes("haiku") ? [0.8, 4] : [3, 15];
    return {
      reply: data.content?.[0]?.text || "",
      tokens: inTok + outTok,
      estCostUsd: (inTok * rates[0] + outTok * rates[1]) / 1_000_000,
    };
  }

  if (provider === "gemini") {
    const m = model || "gemini-2.5-flash";
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
    const data = await res.json();
    const reply = data.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "";
    const inTok = data.usageMetadata?.promptTokenCount || 0;
    const outTok = data.usageMetadata?.candidatesTokenCount || 0;
    const rates = m.includes("flash") ? [0.15, 0.6] : [1.25, 10];
    return {
      reply,
      tokens: inTok + outTok,
      estCostUsd: (inTok * rates[0] + outTok * rates[1]) / 1_000_000,
    };
  }

  throw new Error(`Unsupported provider: ${provider}`);
}

export async function queryOllama() {
  try {
    const res = await fetch("http://127.0.0.1:11434/api/tags", { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return { online: false, models: [] };
    const data = await res.json();
    const models = (data.models || []).map((m) => ({
      name: m.name,
      sizeGb: m.size ? Number((m.size / 1e9).toFixed(1)) : null,
    }));
    return { online: true, models };
  } catch {
    return { online: false, models: [] };
  }
}

export async function runOllamaPrompt(prompt, model) {
  const info = await queryOllama();
  if (!info.online) throw new Error("Ollama is not running on 127.0.0.1:11434");
  const targetModel = model || info.models[0]?.name;
  if (!targetModel) throw new Error("No Ollama models installed");

  const res = await fetch("http://127.0.0.1:11434/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: targetModel, messages: [{ role: "user", content: prompt }], stream: false }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
  const data = await res.json();
  return { reply: data.message?.content || "", model: targetModel };
}
