"use strict";
// GLOCOM / LOCOM is for in-house members only (owner, 9 Dec 2026).
const test = require("node:test");
const assert = require("node:assert/strict");
const { stripGlocom, stripAnswer, isOutside, OUTSIDE_RULE } = require("../src/audience");
const { buildSystemPrompt } = require("../src/prompt");

test("tool results lose GLOCOM / LOCOM keys and sentences", () => {
  const r = stripGlocom({ symbol: "TCS", glocom: { label: "US 80 80" }, locom: "LTS 80", industryGlocomRank: 2, rsiW: 61, read: "Strong trend. Its GLOCOM band is US 80 80. RSI is 61.", rows: [{ sector: "IT", band: "UW 30 30", bandCode: 5, ret1W: 1.2 }] });
  assert.deepEqual(r, { symbol: "TCS", rsiW: 61, read: "Strong trend. RSI is 61.", rows: [{ sector: "IT", ret1W: 1.2 }] });
});

test("the final answer drops table rows and sentences about GLOCOM", () => {
  const a = "TCS looks strong. Its LOCOM band is LTS 80.\n\n| Field | Value |\n|---|---|\n| RSI | 61 |\n| GLOCOM | US 80 80 |";
  assert.equal(stripAnswer(a), "TCS looks strong.\n\n| Field | Value |\n|---|---|\n| RSI | 61 |");
});

test("only outside members get the rule in the system prompt", () => {
  assert.equal(isOutside("outside"), true);
  assert.equal(isOutside("inhouse"), false);
  const base = { user: { label: "x" }, selected: ["gq-xraydar"], toolNames: [] };
  assert.ok(buildSystemPrompt({ ...base, outside: true }).startsWith(OUTSIDE_RULE));
  assert.ok(!buildSystemPrompt(base).includes(OUTSIDE_RULE));
});
