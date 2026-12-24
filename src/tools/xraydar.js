"use strict";
const { isOutside, stripGlocom } = require("../audience");
/** The same client, with every call made on behalf of this asker (outside members get no GLOCOM / LOCOM). */
const withAudience = (c, audience) => ({ call: (m, p, o = {}) => c.call(m, p, { ...o, audience }) });
// GQ XRayDar (the technical-analysis app): its calculations through its own
// server API, so every number the agent quotes is the number the app shows.
// Read-only. The server checks x-ta-secret; x-telegram-user lets "my
// watchlist" resolve to the asker's own XRayDar account when it is linked.

class XRayDarClient {
  constructor({ url, secret, fetchImpl = fetch, timeoutMs = 45000 }) {
    this.url = String(url || "").replace(/\/$/, "");
    this.secret = secret || "";
    this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs;
  }
  get ready() { return !!(this.url && this.secret); }

  async call(method, path, { body, telegramId, audience, timeoutMs } = {}) {
    const headers = { "x-ta-secret": this.secret, accept: "application/json" };
    // an outside member: XRayDar leaves GLOCOM / LOCOM out of the answer (src/audience.js)
    const outside = isOutside(audience);
    if (outside) headers["x-xraydar-audience"] = "outside";
    if (body) headers["content-type"] = "application/json";
    if (telegramId && /^\d{1,20}$/.test(String(telegramId))) headers["x-telegram-user"] = String(telegramId);
    const r = await this.fetch(`${this.url}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(timeoutMs || this.timeoutMs) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { error: j.error || `XRayDar answered HTTP ${r.status}` };
    return outside ? stripGlocom(j) : j;
  }
}

const ACTIONS = ["fields", "resolve", "stock", "chart_read", "chart_link", "compare", "screen", "market", "review", "signal_stats", "brief", "news_tv", "news_search", "news_channel", "cap_gaps", "import_portfolio", "import_watchlist", "financials", "compare_many", "ask_filings"];

const tool = (baseClient) => ({
  name: "xraydar",
  description: `GQ XRayDar, the team's technical-analysis app: its own stored calculations for stocks, ETFs and indices in India, the US and ~39 other countries. Use it for any technical question (MMA / moving-average alignment, RSI, MACD, KST, ROC, ADX, Bollinger and other indicators, trends, stages, breakouts, chart patterns, relative strength / RSC, GLOCOM / LOCOM bands, Weight Watcher, setup score, IMB / ETI characteristics, market breadth and regime) and for stock lists filtered on those values.
Actions:
- fields {search?, group?}: the screenable fields (key, label, type, allowed values). ALWAYS look up the exact field keys here before a screen. Per-timeframe fields end in D, W, M, Q, N (9 months) or Y, e.g. mmaBullW, rsiD, kstCrossM.
- resolve {query}: find an instrument by symbol or name.
- stock {ref}: the full technical picture of one instrument (ref = symbol or id).
- chart_read {ref, tfs?}: a plain-language chart read for timeframes, e.g. "D,W".
- chart_link {ref, screen?, tf?, tf2?, bench?, country?, style?}: a link that opens one chart on the dashboard exactly as asked. style = chart type in the Chart lab (candles, ha = Heikin-Ashi, line, bar, renko, kagi, pnf, tpo). screen = chart (Chart lab, the default), stock (the stock page) or RSIMMA / RSIACC / RSCMMA / RSCACC; tf = period (D, W, M, Q, H, N, Y, or e.g. 2M); on the RSI/RSC screens tf is the left window and tf2 the right; bench = what an RSC screen compares against (a stock, an index such as "Nifty 50" or "S&P 500", or a house index key such as CW|USD|G); country picks between same-symbol listings. Returns {url}; if it returns candidates, ask which one.
- compare {a, b}: two instruments side by side.
- screen {conditions?, scope?, sort?, limit?, columns?}: stocks matching ALL conditions (conditions may be empty for a pure ranking, e.g. scope {country} + sort {field: capUsd, dir: desc}). A condition is {field, op, value?, value2?}; op is one of > >= < <= between is "is not" in contains "is true" "is false" "is set" "is not set" ("is not set" = the value is missing, e.g. capUsd for stocks with no market cap). Money fields (capUsd) are in US dollars (10 billion = 10000000000). scope narrows by {country, region, classification, sector, industryGroup, cap, assetClass}. sort = {field, dir: "desc"|"asc"}. columns = extra field keys to return per row.
- market {query}: index levels, breadth, regime and rotation. query: G (global), R:<region> or C:<country>, e.g. C:India, C:United States.
- review {symbols? | watchlist?, question?}: which names in a list are rising, with evidence.
- news_tv {region?, segment?, lang?, live_only?}: XRayDar's News TV page: ~85 TV broadcasters' official YouTube channels (CNBC-TV18, NDTV, ET Now, Zee Business, Aaj Tak, Republic, Bloomberg, CNBC, Fox Business, Sky, BBC, DW, Al Jazeera, CNA, NHK ...) and what each has LIVE now, with the live title. region = India, US, Europe & UK, Middle East & Africa, Asia Pacific, Americas, Global, or a country; segment = business, general, hindi, regional, world, tech; lang = English, Hindi, Marathi ...
- news_search {query, region?, segment?, lang?, hours? (default 72), limit?}: search live titles and recent clips across those channels ("what did CNBC-TV18 say about RBI", "any clips on Adani today"). It matches video TITLES and YouTube DESCRIPTIONS only: nothing said on air is transcribed, so never claim to know what was said beyond the title / description.
- news_channel {ref = channel key from news_tv, e.g. cnbctv18, ndtvprofitindia}: one channel's live video and its newest 15 clips.
liveStatus "unknown" means YouTube did not let the server check just now: say the live status could not be checked (the dashboard link still plays the live stream), never that the channel is off air. For news answers give channel, title and time, and end with the link (the dashboard "link", else "watch"). These are titles from broadcasters, not verified facts: say which channel said it.
- cap_gaps {country? (default India), query?}: every active stock of a country WITHOUT a market cap, with the reason for each (no CMIE Prowess share count, price mismatch, stale price, unverified company link, ...), counts by reason, and links. In a screen, the condition {field: "capUsd", op: "is not set"} selects stocks with no cap.
- import_portfolio {portfolio, attachment? | rows? | text?, date?, apply?}: add trades to the person's own XRayDar portfolio (Your Portfolio Manager). attachment = the name of a file they sent (CSV, Excel, PDF contract note, screenshot, email): XRayDar reads it itself, including pictures. rows = trades you already have as [{date YYYY-MM-DD, type buy|sell|div, symbol, isin?, exchange?, qty, price, fees?}]. date = trade date for files that have none (e.g. a holdings screenshot). The FIRST call is always a preview (apply omitted): show the person the trades found, the ones not found and the duplicates left out, and ask them to confirm. Only after they say yes, call again with apply: true. A new portfolio name creates that portfolio. Trades already in the portfolio are skipped, never doubled.
- import_watchlist {watchlist, attachment? | symbols? | text?, apply?}: add stocks to the person's watchlist the same way (preview first, apply: true after they confirm). A new name creates the list.
Imports need the person's Telegram linked to their XRayDar account; if XRayDar says it is not linked, tell them how (Alerts → Telegram in XRayDar).
- financials {ref, statement: income|balance|cash, period: year|quarter, limit}: the last years or quarters of a statement. Show it as a table and keep the stated unit.
- compare_many {symbols: 2 to 8}: the same stored figures side by side. Show as a table.
- ask_filings {ref, question}: India only; answers from call transcripts and investor presentations, with quotes and page numbers. Give the quotes and the document link; never add to them.
- signal_stats: back-test summary of the signals. brief {period: daily|weekly}: the market brief text.
Always give the as-of date from the result. Do not quote a field you did not get back.
LINKS: stock and every screen row come back with links = {chart, stock, RSIMMA, RSIACC, RSCMMA, RSCACC}; chart_read and market with link. Whenever an answer is about a particular instrument or chart, end it with a link as a markdown link, e.g. [Open RELIANCE chart](url); for a screen, link each listed name. A link must match its label: an "RSIMMA" link is links.RSIMMA (a #/screens/RSIMMA/ url), never links.chart (that is the plain Chart lab). The person is usually looking at a chart already (CONTEXT: page, symbol, view, tf): when they ask to change it (chart type, period, or another screen of the same instrument), call chart_link for that same instrument and give ONLY that one link; the dashboard applies it to the open chart. When the person asks to see or open a chart or a screen, call chart_link and give its url. Never write a dashboard URL yourself; use only urls the tool returned.`,
  parameters: {
    type: "object",
    properties: {
      action: { type: "string", enum: ACTIONS },
      search: { type: "string" }, group: { type: "string" },
      query: { type: "string" }, ref: { type: "string" }, tfs: { type: "string" },
      screen: { type: "string" }, style: { type: "string" }, tf: { type: "string" }, tf2: { type: "string" }, bench: { type: "string" }, country: { type: "string" },
      a: { type: "string" }, b: { type: "string" },
      conditions: { type: "array", items: { type: "object", properties: { field: { type: "string" }, op: { type: "string" }, value: { type: "string" }, value2: { type: "string" } } } },
      scope: { type: "object", properties: { country: { type: "string" }, region: { type: "string" }, classification: { type: "string" }, sector: { type: "string" }, industryGroup: { type: "string" }, cap: { type: "string" }, assetClass: { type: "string" } } },
      sort: { type: "object", properties: { field: { type: "string" }, dir: { type: "string", enum: ["desc", "asc"] } } },
      limit: { type: "integer", minimum: 1, maximum: 100 },
      columns: { type: "array", items: { type: "string" } },
      symbols: { type: "array", items: { type: "string" } }, watchlist: { type: "string" }, question: { type: "string" },
      period: { type: "string", enum: ["daily", "weekly", "year", "quarter"] },
      statement: { type: "string", enum: ["income", "balance", "cash"] },
      portfolio: { type: "string" }, attachment: { type: "string" }, date: { type: "string" }, apply: { type: "boolean" },
      rows: { type: "array", items: { type: "object", properties: { date: { type: "string" }, type: { type: "string" }, symbol: { type: "string" }, isin: { type: "string" }, exchange: { type: "string" }, qty: { type: "number" }, price: { type: "number" }, fees: { type: "number" } } } },
      region: { type: "string" }, segment: { type: "string" }, lang: { type: "string" }, live_only: { type: "boolean" }, hours: { type: "integer", minimum: 1, maximum: 720 },
    },
    required: ["action"],
  },
  async run(a = {}, ctx = {}) {
    if (ctx.projectsUsed) ctx.projectsUsed.add("gq-xraydar");
    const client = withAudience(baseClient, ctx.audience);
    const tg = ctx.member && ctx.member.telegramId;
    const enc = encodeURIComponent;
    switch (a.action) {
      case "fields": return client.call("GET", `/api/fields?search=${enc(a.search || "")}&group=${enc(a.group || "")}`);
      case "resolve": return client.call("GET", `/api/resolve?q=${enc(a.query || a.ref || "")}`);
      case "stock": return client.call("GET", `/api/stock/${enc(a.ref || a.query || "")}`);
      case "chart_read": return client.call("GET", `/api/chart-read/${enc(a.ref || a.query || "")}?tfs=${enc(a.tfs || "D,W")}`);
      case "chart_link": {
        const q = new URLSearchParams();
        for (const k of ["ref", "screen", "tf", "tf2", "bench", "country", "style"]) if (a[k]) q.set(k, String(a[k]));
        if (!a.ref && a.query) q.set("ref", String(a.query));
        if (!q.get("ref")) return { error: "give ref: the symbol or name of the instrument" };
        return client.call("GET", `/api/chart-link?${q}`);
      }
      case "compare": return client.call("GET", `/api/compare?a=${enc(a.a || "")}&b=${enc(a.b || "")}`);
      case "screen": {
        // a ranking alone is a valid screen ("top 5 US stocks by market cap": scope + sort, no condition)
        const conds = Array.isArray(a.conditions) ? a.conditions : [];
        if (!conds.length && !a.sort && !(a.scope && Object.keys(a.scope).length)) return { error: "give a condition, a scope or a sort; look the field keys up with action=fields first" };
        return client.call("POST", "/api/screen", { body: { conditions: conds, scope: a.scope || {}, sort: a.sort, limit: a.limit || 25, columns: a.columns || [] } });
      }
      case "market": return client.call("GET", `/api/market?scope=${enc(a.query || "G")}`);
      case "review": return client.call("POST", "/api/review", { body: { symbols: a.symbols, watchlist: a.watchlist, question: a.question }, telegramId: tg });
      case "signal_stats": return client.call("GET", "/api/signal-stats");
      case "news_tv": return client.call("GET", `/api/newstv/overview?region=${enc(a.region || "")}&segment=${enc(a.segment || "")}&lang=${enc(a.lang || "")}&live=${a.live_only ? 1 : ""}`);
      case "news_search": {
        if (!(a.query || a.question)) return { error: "give query: the words to look for in news video titles" };
        return client.call("GET", `/api/newstv/search?q=${enc(a.query || a.question)}&region=${enc(a.region || "")}&segment=${enc(a.segment || "")}&lang=${enc(a.lang || "")}&hours=${enc(a.hours || 72)}&limit=${enc(a.limit || 20)}`);
      }
      case "news_channel": return client.call("GET", `/api/newstv/channel?key=${enc(a.ref || a.query || "")}`);
      case "cap_gaps": return client.call("GET", `/api/cap-gaps?country=${enc(a.country || (a.scope && a.scope.country) || "India")}&q=${enc(a.query || a.ref || "")}`);
      case "financials": return client.call("GET", `/api/statement?ref=${enc(a.ref || a.query || "")}&kind=${enc(a.statement || "income")}&period=${enc(a.period === "quarter" ? "quarter" : "year")}&n=${a.limit || 5}`);
      case "compare_many": return client.call("GET", `/api/compare-many?refs=${enc((a.symbols || [a.a, a.b].filter(Boolean)).join(","))}`);
      case "ask_filings": return client.call("POST", "/api/ask-filings", { body: { ref: a.ref || a.query, question: a.question }, timeoutMs: 90_000 });
      case "brief": return client.call("GET", `/api/brief?period=${enc(a.period || "daily")}`);
      case "import_portfolio":
      case "import_watchlist": {
        const who = tg || (ctx.user && /^\d{1,20}$/.test(String(ctx.user.id)) ? String(ctx.user.id) : null);
        if (!who) return { error: "imports go into the asker's own XRayDar account: this chat has no linked Telegram user" };
        const body = { apply: a.apply === true, ...(a.date ? { date: a.date } : {}) };
        if (a.action === "import_portfolio") { body.portfolio = a.portfolio || a.query || ""; if (Array.isArray(a.rows) && a.rows.length) body.rows = a.rows; }
        else { body.watchlist = a.watchlist || a.query || ""; if (Array.isArray(a.symbols) && a.symbols.length) body.symbols = a.symbols; }
        if (a.text) body.text = String(a.text);
        if (a.attachment) {
          const list = ctx.attachments || [];
          const n = String(a.attachment).toLowerCase();
          const d = list.find((x) => x.name.toLowerCase() === n) || list.find((x) => x.name.toLowerCase().startsWith(n));
          if (!d) return { error: `no attachment named "${a.attachment}". Attached: ${list.map((x) => x.name).join(", ") || "none"}` };
          if (d.raw) body.file = { name: d.raw.name, type: d.raw.mime, data: d.raw.data };
          else body.text = d.text;
        }
        if (!body.file && !body.text && !body.rows && !body.symbols) return { error: "give attachment, rows, symbols or text" };
        return client.call("POST", `/api/import/${a.action === "import_portfolio" ? "portfolio" : "watchlist"}`, { body, telegramId: who, timeoutMs: 150000 });
      }
      default: return { error: `unknown action; use one of ${ACTIONS.join(", ")}` };
    }
  },
});

function makeTools(selected, client) {
  if (!client || !client.ready || !selected.includes("gq-xraydar")) return [];
  return [tool(client)];
}

module.exports = { XRayDarClient, makeTools, ACTIONS };
