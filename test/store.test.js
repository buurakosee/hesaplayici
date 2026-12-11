import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PulseStore, maskApiKey, clampPct } from "../src/store.js";
import { parseAgyStatus, parseAgyUsage } from "../src/providers.js";
import { formatEntrypointTitle } from "../src/server.js";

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

test("formatEntrypointTitle includes active user's quota percentages", () => {
  assert.equal(formatEntrypointTitle([]), "Hesaplayıcı");
  assert.equal(
    formatEntrypointTitle([{ email: "a@b.com", geminiPct: 83, claudePct: 20, active: true }]),
    "Hesaplayıcı 🟢 83% · 🟣 20%"
  );
  assert.equal(
    formatEntrypointTitle([{ email: "a@b.com", geminiPct: 100, claudePct: null, active: true }]),
    "Hesaplayıcı 🟢 100%"
  );
});

test("PulseStore starts clean, syncs familyGroup, and hides raw apiKey in publicView", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pulse-"));
  try {
    const store = new PulseStore(dir);
    assert.deepEqual(store.load().accounts, []);

    store.upsertAccount({ email: "a@test.com", tier: "Pro", familyGroup: "fam1", geminiPct: 80, claudePct: 60, active: true });
    const view = store.upsertAccount({ email: "b@test.com", tier: "Ultra", familyGroup: "fam1", geminiPct: 50, claudePct: 40, active: false });
    assert.equal(view.accounts.length, 2);
    assert.equal(view.accounts[1].tier, "Ultra");
    assert.equal(view.accounts[0].geminiPct, 50);
    assert.equal(view.accounts[0].claudePct, 40);

    const state = store.load();
    state.openai.apiKey = "sk-secret-value-9999";
    store.save(state);
    const pub = store.publicView(store.load());
    assert.equal(pub.openai.configured, true);
    assert.equal(pub.openai.maskedKey, "sk-sec••••9999");
    assert.equal("apiKey" in pub.openai, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("parseAgyStatus and parseAgyUsage extract fields", () => {
  const st = parseAgyStatus("Logged in as burak@example.com (Pro)");
  assert.equal(st.loggedIn, true);
  assert.equal(st.email, "burak@example.com");
  assert.equal(st.tier, "Pro");

  const us = parseAgyUsage(JSON.stringify({ gemini: { remainingPct: 84 }, claude: { remainingPct: 68 }, isPro: true }));
  assert.equal(us.geminiPct, 84);
  assert.equal(us.claudePct, 68);
  assert.equal(us.tier, "Pro");
});
