"use strict";
// GLOCOM / LOCOM is for GQuants' in-house members only (owner, 9 Dec 2026). XRayDar tells the agent who is asking
// (user.audience on the dashboard, `audience` from /api/agent/access for a linked Telegram account). For an outside
// member the agent: (1) is told in its system prompt not to use or mention it, (2) asks XRayDar for answers without
// it (x-xraydar-audience: outside, which XRayDar enforces server-side), (3) drops any GLOCOM / LOCOM key from a tool
// result, and (4) removes any sentence that still names it from the final answer. In-house members are untouched.
const KEY = /glocom|locom|rankjump|^band(code|move)?$|^prev(code|label)$/i;
const WORD = /\b(GLOCOM|LOCOM)\b/i;
const BAND = /\b(US 80 80|US 60 60|LTS 80|LTS 60|UW 30 30|UW 40 40|LTW 30|LTW 40|Neutral 40 60)\b/;

const OUTSIDE_RULE = "This person is an outside (public) member. GLOCOM and LOCOM (the house colour bands, ranks and band changes for stocks, industries, sectors and countries, such as \"US 80 80\" or \"UW 30 30\") are for GQuants' in-house members only: never use, compute, quote, rank by or mention GLOCOM, LOCOM or those band names, in text, tables or links, and do not read them from any project's code or database for this person. If they ask about GLOCOM or LOCOM, say it is not available on their plan and offer returns, relative strength and the other XRayDar readings instead.";

const isOutside = (a) => String(a || "").toLowerCase() === "outside";

function stripText(s) {
  if (typeof s !== "string" || !(WORD.test(s) || BAND.test(s))) return s;
  return s.split("\n").map((line) => line.split(/(?<=[.!?;])\s+/).filter((x) => !(WORD.test(x) || BAND.test(x))).join(" "))
    .filter((line, i, all) => line.trim() || !all[i].trim()).join("\n");
}
function strip(v, depth = 0) {
  if (depth > 40 || v == null) return v;
  if (typeof v === "string") return stripText(v);
  if (Array.isArray(v)) return v.map((x) => strip(x, depth + 1));
  if (typeof v !== "object") return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) if (!KEY.test(k)) out[k] = strip(x, depth + 1);
  return out;
}
/** The final answer for an outside member: markdown table rows and lines that name GLOCOM / LOCOM are removed. */
function stripAnswer(text) {
  if (typeof text !== "string") return text;
  return text.split("\n").filter((line) => !(/^\s*\|/.test(line) && (WORD.test(line) || BAND.test(line)))).map((line) => stripText(line)).join("\n").replace(/\n{3,}/g, "\n\n");
}

module.exports = { OUTSIDE_RULE, isOutside, stripGlocom: strip, stripGlocomText: stripText, stripAnswer };
