import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PulseStore, maskApiKey, clampPct } from "../src/store.js";
import { parseAgyStatus, parseAgyUsage } from "../src/providers.js";
import { formatEntrypointTitle } from "../src/server.js";
import { estimateBurnRate } from "../src/burnrate.js";

test("maskApiKey hides secret middle characters", () => {
  assert.equal(maskApiKey(""), "");
  assert.equal(maskApiKey("short"), "••••");
  assert.equal(maskApiKey("sk-proj-1234567890abcd"), "sk-pro••••abcd");
});

test("clampPct bounds between 0 and 100", () => {
  assert.equal(clampPct(-10), 0);
  assert.equal(clampPct(150), 100);
  assert.equal(clampPct(67.6), 68);
});

test("formatEntrypointTitle uses green/orange/red status dots", () => {
  assert.equal(formatEntrypointTitle([]), "Hesaplayıcı");
  assert.equal(
    formatEntrypointTitle([{ email: "a@b.com", geminiPct: 83, claudePct: 20, active: true }]),
    "Hesaplayıcı 🟢 83% · 🟠 20%"
  );
  assert.equal(
    formatEntrypointTitle([{ email: "a@b.com", geminiPct: 60, claudePct: 0, active: true }]),
    "Hesaplayıcı 🟢 60% · 🔴 0%"
  );
  assert.equal(
    formatEntrypointTitle([{ email: "a@b.com", geminiPct: 100, claudePct: null, active: true }]),
    "Hesaplayıcı 🟢 100%"
  );
});

test("PulseStore keeps every account's quota and reset time strictly independent and masks keys", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pulse-"));
  try {
    const store = new PulseStore(dir);
    assert.deepEqual(store.load().accounts, []);

    store.upsertAccount({ email: "a@test.com", tier: "Pro", familyGroup: "fam1", geminiPct: 80, claudePct: 60, active: true });
    store.upsertAccount({ email: "a@test.com", tier: "Pro", familyGroup: "fam1", geminiPct: 65, claudePct: 45, active: true });
    let view = store.upsertAccount({ email: "b@test.com", tier: "Ultra", familyGroup: "fam1", geminiPct: 50, claudePct: 40, active: false });

    assert.equal(view.accounts.length, 2);
    assert.equal(view.accounts[0].history.length, 2);
    assert.equal(view.accounts[0].geminiPct, 65);
    assert.equal(view.accounts[1].tier, "Ultra");

    // Saat/kota güncellendiğinde diğer hesap asla etkilenmez
    view = store.upsertAccount({ email: "b@test.com", fiveHourResetAt: "2026-12-11T22:00:00Z", geminiPct: 30 });
    assert.equal(view.accounts[0].geminiPct, 65);
    assert.equal(view.accounts[0].fiveHourResetAt, null);
    assert.equal(view.accounts[1].fiveHourResetAt, "2026-12-11T22:00:00Z");

    const state = store.load();
    state.openai.apiKey = "sk-secret-value-9999";
    state.anthropic.apiKey = "sk-ant-secret-8888";
    state.gemini.apiKey = "AIzaSecretKey-7777";
    store.save(state);
    const pub = store.publicView(store.load());

    assert.equal(pub.openai.maskedKey, "sk-sec••••9999");
    assert.equal(pub.anthropic.maskedKey, "sk-ant••••8888");
    assert.equal(pub.gemini.maskedKey, "AIzaSe••••7777");
    assert.equal("apiKey" in pub.openai, false);
    assert.equal("apiKey" in pub.anthropic, false);
    assert.equal("apiKey" in pub.gemini, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("parseAgyStatus and parseAgyUsage extract real CLI output fields", () => {
  const st = parseAgyStatus("Signed in as burqose@gmail.com (Google OAuth).");
  assert.equal(st.loggedIn, true);
  assert.equal(st.email, "burqose@gmail.com");

  const realUsage = {
    command: {
      name: "usage",
      data: {
        groups: [
          {
            name: "Gemini Models",
            buckets: [
              { window: "weekly", remaining_fraction: 0.8146, reset_time: "2026-12-16T14:57:36Z" },
              { window: "5h", remaining_fraction: 0.6899, reset_time: "2026-12-11T16:34:04Z" },
            ],
          },
          {
            name: "Claude and GPT models",
            buckets: [
              { window: "weekly", remaining_fraction: 0.5994, reset_time: "2026-12-18T11:34:49Z" },
              { window: "5h", remaining_fraction: 0.1989, reset_time: "2026-12-11T16:34:49Z" },
            ],
          },
        ],
      },
    },
  };
  const us = parseAgyUsage(JSON.stringify(realUsage));
  assert.equal(us.geminiPct, 69);
  assert.equal(us.geminiWeeklyPct, 81);
  assert.equal(us.claudePct, 20);
  assert.equal(us.claudeWeeklyPct, 60);
  assert.equal(us.fiveHourResetAt, "2026-12-11T16:34:04Z");
  assert.equal(us.claudeResetAt, "2026-12-11T16:34:49Z");
});

test("estimateBurnRate predicts minutes left from quota drop history", () => {
  const now = Date.parse("2026-12-11T15:00:00Z");
  const hist = [
    { ts: "2026-12-11T14:00:00Z", geminiPct: 100, claudePct: 80 },
    { ts: "2026-12-11T15:00:00Z", geminiPct: 80, claudePct: 40 },
  ];
  const g = estimateBurnRate(hist, 80, "2026-12-11T17:00:00Z", "geminiPct", now);
  assert.equal(g.ratePerHour, 20);
  assert.equal(g.minutesLeft, 240);
  assert.equal(g.status, "safe");

  const c = estimateBurnRate(hist, 40, "2026-12-11T17:00:00Z", "claudePct", now);
  assert.equal(c.ratePerHour, 40);
  assert.equal(c.minutesLeft, 60);
  assert.equal(c.status, "warn");
});
