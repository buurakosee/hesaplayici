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
      // agy usage --json opsiyonel; yalnızca giriş bilgisini döndür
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

export async function verifyOpenAIKey(apiKey) {
  const res = await fetch("https://api.openai.com/v1/models", {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`OpenAI HTTP ${res.status}: ${body.slice(0, 120)}`);
  }
  const data = await res.json();
  const count = Array.isArray(data.data) ? data.data.length : 0;
  return { status: "connected", modelCount: count };
}

export async function runOpenAIPrompt(apiKey, prompt, model = "gpt-4o-mini") {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }],
      max_tokens: 400,
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`OpenAI HTTP ${res.status}: ${body.slice(0, 140)}`);
  }
  const data = await res.json();
  const reply = data.choices?.[0]?.message?.content || "";
  const inTok = data.usage?.prompt_tokens || 0;
  const outTok = data.usage?.completion_tokens || 0;
  // Yaklaşık maliyet (gpt-4o-mini: $0.15/1M in, $0.60/1M out; gpt-4o: $2.50/1M in, $10/1M out)
  const rates = model.includes("4o-mini") ? [0.15, 0.6] : [2.5, 10];
  const estCostUsd = (inTok * rates[0] + outTok * rates[1]) / 1_000_000;
  return { reply, tokens: inTok + outTok, estCostUsd };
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
