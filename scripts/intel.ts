// Argus's eyes: one CLI over every free feed the repo can reach, so a session sees far more than a web search.
// All read-only, no API keys. Output is plain text sized for a model's context.
//   npx tsx scripts/intel.ts book                 Argus's positions, exposure vs hard limits, pending orders, upcoming earnings on holdings
//   npx tsx scripts/intel.ts market               cross-asset dashboard, sectors, S&P 500 biggest movers today
//   npx tsx scripts/intel.ts macro                FRED: rates, curve, credit spreads, inflation, jobs, claims
//   npx tsx scripts/intel.ts calendar [days=5]    earnings (Nasdaq, $10B+ caps) and US economic releases ahead
//   npx tsx scripts/intel.ts stock SYM            fact sheet, earnings history, insider trades, SEC filings, news, who else holds it
//   npx tsx scripts/intel.ts news SYM|"query"     latest headlines (Yahoo)
//   npx tsx scripts/intel.ts filings SYM [n=12]   latest SEC filings with links
//   npx tsx scripts/intel.ts flows                insider cluster buys (OpenInsider) + superinvestor 13F buys (Dataroma)
//   npx tsx scripts/intel.ts odds "query"         Polymarket probabilities (Fed, recession, elections, ...)
//   npx tsx scripts/intel.ts funds                every fund's return vs SPY, holdings and latest screen picks
//   npx tsx scripts/intel.ts scorecard            Argus's trade attribution (by playbook tag) and forecast calibration
//   npx tsx scripts/intel.ts desk FUND            research desk: one fund's rules, tunable params (with bounds), exclusions, performance, trades
//   npx tsx scripts/intel.ts sweep                research desk: every desk fund's holdings + next buys, with last-48h headlines and 8-Ks
import { readFileSync, existsSync } from "node:fs";
import { computeBook, parseOption, type Order, type Book } from "../lib/engine";
import { FUNDS } from "../lib/fund-meta";
import { calibration, validatePredictions } from "../lib/calibration";
import type { Prediction } from "../lib/funds";
import * as M from "./lib/market";
import { PARAM_SPECS, DESK_FUNDS, resolveParams, activeExclusions, type Desk } from "../lib/desk";

const [cmd, ...rest] = process.argv.slice(2);
const FUND = "argus";
const TODAY = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const ledger = (id: string): Order[] => {
  const p = id === "alpha" ? "data/orders.json" : `data/funds/${id}/orders.json`;
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : [];
};
const pc = (x: number | undefined, d = 1) => (x === undefined || !Number.isFinite(x) ? "n/a" : `${x >= 0 ? "+" : ""}${(x * 100).toFixed(d)}%`);
const money = (x: number) => (Math.abs(x) >= 1e9 ? `$${(x / 1e9).toFixed(1)}B` : Math.abs(x) >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : `$${Math.round(x).toLocaleString()}`);
const clean = (s: string) => String(s ?? "").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const getJSON = async (url: string, headers: Record<string, string> = M.UA) => {
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.json();
};
const yahoo = async (path: string) => {
  const { cookie, crumb } = await M.yahooSession();
  return getJSON(`https://query2.finance.yahoo.com${path}${path.includes("?") ? "&" : "?"}crumb=${encodeURIComponent(crumb)}`, { ...M.UA, cookie });
};
const section = (t: string) => console.log(`\n== ${t} ==`);
const safe = async (label: string, fn: () => Promise<void>) => {
  try { await fn(); } catch (e) { console.log(`(${label} unavailable: ${(e as Error).message.slice(0, 120)})`); }
};

type Q = { symbol: string; shortName?: string; regularMarketPrice?: number; regularMarketChangePercent?: number; fiftyDayAverage?: number; twoHundredDayAverage?: number; fiftyTwoWeekHigh?: number; marketCap?: number; earningsTimestamp?: number };
async function rawQuotes(symbols: string[]): Promise<Record<string, Q>> {
  const out: Record<string, Q> = {};
  for (let i = 0; i < symbols.length; i += 50) {
    const j = await yahoo(`/v7/finance/quote?symbols=${symbols.slice(i, i + 50).map(encodeURIComponent).join(",")}`);
    for (const q of j.quoteResponse?.result ?? []) out[q.symbol] = q;
  }
  return out;
}
const qline = (s: string, q?: Q, label = s) =>
  q ? `${label.padEnd(22)} ${String(q.regularMarketPrice?.toFixed(2)).padStart(10)}  day ${pc((q.regularMarketChangePercent ?? 0) / 100).padStart(7)}  vs 50d ${pc((q.regularMarketPrice ?? 0) / (q.fiftyDayAverage ?? NaN) - 1).padStart(7)}  vs 200d ${pc((q.regularMarketPrice ?? 0) / (q.twoHundredDayAverage ?? NaN) - 1).padStart(7)}  off high ${pc((q.regularMarketPrice ?? 0) / (q.fiftyTwoWeekHigh ?? NaN) - 1).padStart(7)}` : `${label}: n/a`;

// ---------- book ----------
async function book() {
  const b = await computeBook(ledger(FUND));
  section(`Argus book ${TODAY}`);
  console.log(`equity ${money(b.equity)}  return ${pc(b.ret, 2)}  SPY ${pc(b.benchRet, 2)}  alpha ${pc(b.ret - b.benchRet, 2)}  cash ${money(b.cash)}  today ${money(b.dayPnl)}  market ${b.marketState}`);
  limits(b);
  section("Positions");
  if (!b.positions.length) console.log("(none)");
  for (const p of b.positions)
    console.log(`${p.label.padEnd(28)} qty ${p.qty.toFixed(p.kind === "option" ? 0 : 2).padStart(9)}  avg ${p.avgCost.toFixed(2)}  last ${p.last.toFixed(2)}  P&L ${pc(p.pnlPct)} (${money(p.pnl)})  day ${pc(p.dayPct)}  weight ${pc(p.weight)}  stop ${p.stop ?? "NONE"}  target ${p.target ?? "-"}`);
  section("Working orders");
  const pend = b.orders.filter((o) => o.status === "pending");
  if (!pend.length) console.log("(none)");
  for (const o of pend) console.log(`#${o.id} ${o.side} ${o.type} ${o.symbol} ${o.limit ?? o.stop ?? ""} ${o.qty ?? (o.notional ? money(o.notional) : "")}${o.parent ? ` (child of #${o.parent})` : ""}`);
  const unds = Array.from(new Set(b.positions.map((p) => p.option?.underlying ?? p.symbol)));
  if (unds.length)
    await safe("earnings dates", async () => {
      const q = await rawQuotes(unds);
      section("Next earnings on holdings");
      for (const s of unds) {
        const t = q[s]?.earningsTimestamp;
        if (t && t * 1000 > Date.now() - 86400e3) console.log(`${s}: ${new Date(t * 1000).toISOString().slice(0, 10)}`);
      }
    });
  const preds: Prediction[] = existsSync(`data/funds/${FUND}/predictions.json`) ? JSON.parse(readFileSync(`data/funds/${FUND}/predictions.json`, "utf8")) : [];
  const due = preds.filter((p) => p.outcome === undefined && p.resolveBy <= TODAY);
  if (due.length) {
    section("Forecasts due for resolution (resolve these today)");
    for (const p of due) console.log(`${p.id} (${Math.round(p.p * 100)}%, by ${p.resolveBy}): ${p.claim}`);
  }
}

function limits(b: Book) {
  const short = b.positions.filter((p) => p.qty < 0 && p.kind === "stock").reduce((a, p) => a + Math.abs(p.value), 0);
  const prem = b.positions.filter((p) => p.kind === "option" && p.qty > 0).reduce((a, p) => a + p.value, 0);
  const biggest = b.positions.reduce((m, p) => (p.weight > m.weight ? p : m), { weight: 0, label: "-" } as { weight: number; label: string });
  const flag = (x: number, lim: number) => (x > lim ? "  ** OVER LIMIT **" : "");
  console.log(`limits: biggest ${biggest.label} ${pc(biggest.weight)} / 20%${flag(biggest.weight, 0.2)} · gross short ${pc(short / b.equity)} / 40%${flag(short / b.equity, 0.4)} · option premium ${pc(prem / b.equity)} / 15%${flag(prem / b.equity, 0.15)} · margin ${b.cash < 0 ? "USING MARGIN **" : "none"}`);
  const naked = b.positions.filter((p) => p.kind === "option" && p.qty < 0);
  if (naked.length) console.log("** naked short options: " + naked.map((p) => p.label).join(", "));
  const noStop = b.positions.filter((p) => p.kind === "stock" && p.stop === undefined);
  if (noStop.length) console.log("** positions without a stop: " + noStop.map((p) => p.label).join(", "));
}

// ---------- market ----------
const CROSS: [string, string][] = [
  ["SPY", "S&P 500"], ["QQQ", "Nasdaq 100"], ["IWM", "Russell 2000"], ["RSP", "S&P equal weight"], ["^VIX", "VIX"], ["^TNX", "10y yield (x10)"],
  ["^IRX", "13w T-bill"], ["TLT", "20y+ Treasuries"], ["HYG", "High yield"], ["DX-Y.NYB", "Dollar index"], ["GC=F", "Gold"], ["CL=F", "WTI crude"],
  ["HG=F", "Copper"], ["BTC-USD", "Bitcoin"], ["ES=F", "S&P futures"], ["NQ=F", "Nasdaq futures"],
];
const SECTORS: [string, string][] = [
  ["XLK", "Tech"], ["SMH", "Semis"], ["XLC", "Comms"], ["XLY", "Discretionary"], ["XLF", "Financials"], ["XLV", "Health"], ["XLI", "Industrials"],
  ["XLE", "Energy"], ["XLB", "Materials"], ["XLP", "Staples"], ["XLU", "Utilities"], ["XLRE", "Real estate"], ["IGV", "Software"], ["XBI", "Biotech"], ["KRE", "Regional banks"],
];
async function market() {
  const q = await rawQuotes([...CROSS, ...SECTORS].map(([s]) => s));
  section("Cross-asset");
  for (const [s, n] of CROSS) console.log(qline(s, q[s], n));
  section("Sectors (sorted by today)");
  for (const [s, n] of [...SECTORS].sort((a, b) => (q[b[0]]?.regularMarketChangePercent ?? 0) - (q[a[0]]?.regularMarketChangePercent ?? 0))) console.log(qline(s, q[s], `${s} ${n}`));
  await safe("S&P 500 movers", async () => {
    const mem = await M.sp500();
    const all = await rawQuotes(mem.map((m) => m.symbol));
    const rows = mem.map((m) => ({ ...m, q: all[m.symbol] })).filter((r) => r.q?.regularMarketChangePercent !== undefined);
    rows.sort((a, b) => b.q.regularMarketChangePercent! - a.q.regularMarketChangePercent!);
    const breadth = rows.filter((r) => r.q.regularMarketChangePercent! > 0).length / rows.length;
    const above200 = rows.filter((r) => (r.q.regularMarketPrice ?? 0) > (r.q.twoHundredDayAverage ?? Infinity)).length / rows.length;
    section(`S&P 500: ${Math.round(breadth * 100)}% of stocks up today, ${Math.round(above200 * 100)}% above their 200-day`);
    console.log("Top gainers:");
    for (const r of rows.slice(0, 12)) console.log("  " + qline(r.symbol, r.q, `${r.symbol} ${r.sector.slice(0, 14)}`));
    console.log("Top losers:");
    for (const r of rows.slice(-12).reverse()) console.log("  " + qline(r.symbol, r.q, `${r.symbol} ${r.sector.slice(0, 14)}`));
  });
}

// ---------- macro ----------
const FRED: [string, string, "level" | "yoy"][] = [
  ["DFF", "Fed funds (effective)", "level"], ["DGS2", "2y Treasury", "level"], ["DGS10", "10y Treasury", "level"], ["T10Y2Y", "10y-2y curve", "level"],
  ["T10YIE", "10y breakeven inflation", "level"], ["BAMLH0A0HYM2", "High-yield spread", "level"], ["VIXCLS", "VIX", "level"],
  ["CPIAUCSL", "CPI", "yoy"], ["CPILFESL", "Core CPI", "yoy"], ["PCEPILFE", "Core PCE", "yoy"], ["UNRATE", "Unemployment", "level"],
  ["PAYEMS", "Payrolls (k, m/m change)", "level"], ["ICSA", "Initial jobless claims", "level"], ["UMCSENT", "Consumer sentiment", "level"], ["DCOILWTICO", "WTI oil", "level"],
];
async function macro() {
  section("Macro (FRED, latest vs ~1 month and ~1 year ago)");
  await Promise.all(
    FRED.map(async ([id, name, mode]) => {
      try {
        const csv = await (await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${new Date(Date.now() - 800 * 86400e3).toISOString().slice(0, 10)}`)).text();
        const rows = csv.trim().split("\n").slice(1).map((l) => l.split(",")).filter((r) => r[1] && r[1] !== ".").map(([d, v]) => ({ d, v: Number(v) }));
        const last = rows.at(-1)!;
        const back = (days: number) => [...rows].reverse().find((r) => Date.parse(r.d) <= Date.parse(last.d) - days * 86400e3);
        const m1 = back(28), y1 = back(360);
        if (id === "PAYEMS") {
          const prev = rows.at(-2)!;
          return [name, `${last.d}: ${(last.v - prev.v).toFixed(0)}k (prior month ${(prev.v - rows.at(-3)!.v).toFixed(0)}k)`];
        }
        if (mode === "yoy") return [name, `${last.d}: ${pc(y1 ? last.v / y1.v - 1 : NaN)} y/y (a month earlier ${m1 && back(388) ? pc(m1.v / back(388)!.v - 1) : "n/a"})`];
        return [name, `${last.d}: ${last.v}  (1m ago ${m1?.v ?? "n/a"}, 1y ago ${y1?.v ?? "n/a"})`];
      } catch (e) {
        return [name, `n/a (${(e as Error).message.slice(0, 60)})`];
      }
    })
  ).then((rows) => rows.forEach(([n, s]) => console.log(`${n.padEnd(26)} ${s}`)));
}

// ---------- calendar ----------
const NASDAQ = { ...M.UA, Accept: "application/json" };
async function calendar() {
  const days = Number(rest[0] ?? 5);
  const dates: string[] = [];
  for (let t = Date.now(); dates.length < days; t += 86400e3) {
    const d = new Date(t).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    const wd = new Date(d + "T12:00:00Z").getUTCDay();
    if (wd !== 0 && wd !== 6) dates.push(d);
  }
  for (const d of dates) {
    section(d);
    await safe("economic calendar", async () => {
      const j = await getJSON(`https://api.nasdaq.com/api/calendar/economicevents?date=${d}`, NASDAQ);
      const us = (j.data?.rows ?? []).filter((r: any) => r.country === "United States");
      if (us.length) console.log("US data: " + us.map((r: any) => `${clean(r.gmt)} ${clean(r.eventName)} (cons ${clean(r.consensus) || "-"}, prev ${clean(r.previous) || "-"}${clean(r.actual) ? `, ACTUAL ${clean(r.actual)}` : ""})`).join("; "));
    });
    await safe("earnings calendar", async () => {
      const j = await getJSON(`https://api.nasdaq.com/api/calendar/earnings?date=${d}`, NASDAQ);
      const cap = (s: string) => Number(String(s ?? "").replace(/[$,]/g, "")) || 0;
      const big = (j.data?.rows ?? []).filter((r: any) => cap(r.marketCap) >= 10e9).sort((a: any, b: any) => cap(b.marketCap) - cap(a.marketCap));
      if (big.length) console.log("Earnings ($10B+): " + big.map((r: any) => `${r.symbol} (${money(cap(r.marketCap))}, ${r.time === "time-pre-market" ? "pre" : r.time === "time-after-hours" ? "after" : "?"}, EPS est ${r.epsForecast || "-"})`).join("; "));
    });
  }
}

// ---------- one stock ----------
async function stock(sym: string) {
  console.log(await M.brief(sym));
  await safe("earnings/insiders", async () => {
    const j = await yahoo(`/v10/finance/quoteSummary/${encodeURIComponent(sym)}?modules=calendarEvents,earningsHistory,insiderTransactions,recommendationTrend,upgradeDowngradeHistory`);
    const r = j.quoteSummary?.result?.[0] ?? {};
    const ce = r.calendarEvents?.earnings;
    if (ce?.earningsDate?.length) console.log(`Next earnings: ${ce.earningsDate.map((x: any) => x.fmt).join(" / ")}; EPS est ${ce.earningsAverage?.fmt ?? "-"}, revenue est ${ce.revenueAverage?.fmt ?? "-"}`);
    const eh = r.earningsHistory?.history ?? [];
    if (eh.length) console.log("Last quarters EPS (actual vs est): " + eh.map((h: any) => `${h.quarter?.fmt}: ${h.epsActual?.fmt} vs ${h.epsEstimate?.fmt} (${h.surprisePercent?.fmt ?? "-"})`).join("; "));
    const ud = (r.upgradeDowngradeHistory?.history ?? []).slice(0, 6);
    if (ud.length) console.log("Recent rating changes: " + ud.map((u: any) => `${new Date(u.epochGradeDate * 1000).toISOString().slice(0, 10)} ${u.firm} ${u.action} ${u.fromGrade || ""}->${u.toGrade}${u.currentPriceTarget ? ` PT ${u.currentPriceTarget}` : ""}`).join("; "));
    const it = (r.insiderTransactions?.transactions ?? []).slice(0, 8);
    if (it.length) console.log("Insider transactions: " + it.map((t: any) => `${t.startDate?.fmt} ${t.filerName} (${t.filerRelation}) ${clean(t.transactionText) || "?"} ${t.value?.fmt ? "$" + t.value.fmt : ""}`).join("; "));
  });
  await filings(sym, 8);
  await news(sym, 8);
  const held = FUNDS.filter((f) => ledger(f.id).some((o) => (parseOption(o.symbol)?.underlying ?? o.symbol) === sym && !o.cancelledAt)).map((f) => f.name);
  const screened = FUNDS.filter((f) => existsSync(`data/funds/${f.id}/screen.json`) && JSON.parse(readFileSync(`data/funds/${f.id}/screen.json`, "utf8")).rows?.some((r: any) => r.symbol === sym)).map((f) => f.name);
  section("Other funds");
  console.log(`traded by: ${held.join(", ") || "none"} · on screens of: ${screened.join(", ") || "none"}`);
}

async function news(q: string, n = 10) {
  section(`News: ${q}`);
  await safe("news", async () => {
    const j = await getJSON(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&newsCount=${n}&quotesCount=0`);
    for (const a of j.news ?? []) console.log(`${new Date(a.providerPublishTime * 1000).toISOString().slice(0, 16).replace("T", " ")} ${a.publisher}: ${clean(a.title)}  ${a.link}`);
  });
}

let cikMap: Record<string, number> | null = null;
async function filings(sym: string, n = 12) {
  section(`SEC filings: ${sym}`);
  await safe("EDGAR", async () => {
    cikMap ??= Object.fromEntries(Object.values((await getJSON("https://www.sec.gov/files/company_tickers.json", M.SEC_UA)) as Record<string, { ticker: string; cik_str: number }>).map((x) => [x.ticker.replace(".", "-"), x.cik_str]));
    const cik = cikMap[sym];
    if (!cik) return void console.log("(not an SEC registrant / no CIK)");
    const r = (await getJSON(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10, "0")}.json`, M.SEC_UA)).filings.recent;
    for (let i = 0; i < Math.min(n, r.form.length); i++) {
      const acc = r.accessionNumber[i].replace(/-/g, "");
      console.log(`${r.filingDate[i]} ${r.form[i].padEnd(8)} ${clean(r.items?.[i] ? "items " + r.items[i] : "")} https://www.sec.gov/Archives/edgar/data/${cik}/${acc}/${r.primaryDocument[i]}`);
    }
  });
}

async function flows() {
  await safe("insider clusters", async () => {
    const c = await M.clusterBuys();
    section("Insider cluster buys (OpenInsider, latest)");
    for (const r of c.slice(0, 20)) console.log(`${r.filed} ${r.symbol.padEnd(6)} ${r.name.slice(0, 28).padEnd(28)} ${r.insiders} insiders  ${money(r.value)} @ ${r.price}  own ${r.ownChange}`);
  });
  await safe("superinvestor buys", async () => {
    const b = await M.superinvestorBuys();
    section("Most bought by superinvestors last 13F quarter (Dataroma)");
    console.log(b.slice(0, 15).map((r) => `${r.symbol} (${r.buys} buyers)`).join(", "));
  });
}

async function odds(q: string) {
  section(`Polymarket: ${q}`);
  await safe("polymarket", async () => {
    const j = await getJSON(`https://gamma-api.polymarket.com/public-search?q=${encodeURIComponent(q)}&limit_per_type=8&events_status=active`);
    const evs = j.events ?? [];
    if (!evs.length) return void console.log("(no active markets)");
    for (const e of evs.slice(0, 8)) {
      console.log(`${clean(e.title)} (vol ${money(Number(e.volume ?? 0))}, ends ${String(e.endDate ?? "").slice(0, 10)})`);
      for (const m of (e.markets ?? []).filter((m: any) => !m.closed).slice(0, 6)) {
        const p = JSON.parse(m.outcomePrices ?? "[]").map(Number);
        console.log(`   ${clean(m.groupItemTitle || m.question)}: ${p.length ? Math.round(p[0] * 100) + "% yes" : "?"}`);
      }
    }
  });
}

async function funds() {
  section("All funds");
  const rows = await Promise.all(
    FUNDS.map(async (f) => {
      const o = ledger(f.id);
      if (!o.length) return { f, line: "(no orders yet)", ret: -Infinity };
      const b = await computeBook(o);
      const top = [...b.positions].sort((a, c) => c.weight - a.weight).slice(0, 6).map((p) => `${p.label.split(" ")[0]} ${(p.weight * 100).toFixed(0)}%`).join(", ");
      return { f, ret: b.ret - b.benchRet, line: `ret ${pc(b.ret, 2)} vs SPY ${pc(b.benchRet, 2)} (alpha ${pc(b.ret - b.benchRet, 2)}) · ${top}` };
    })
  );
  for (const r of rows.sort((a, b) => b.ret - a.ret)) console.log(`${r.f.name.padEnd(24)} ${r.line}`);
  section("Latest screens (top picks)");
  for (const f of FUNDS) {
    const p = `data/funds/${f.id}/screen.json`;
    if (!existsSync(p)) continue;
    const s = JSON.parse(readFileSync(p, "utf8"));
    console.log(`${f.name} (${s.asOf}): ${s.rows.filter((r: any) => r.picked).slice(0, 10).map((r: any) => r.symbol).join(", ") || s.rows.slice(0, 8).map((r: any) => r.symbol).join(", ")}`);
  }
}

// ---------- scorecard ----------
async function scorecard() {
  const orders = ledger(FUND);
  const b = await computeBook(orders);
  section("Argus scorecard");
  console.log(`equity ${money(b.equity)}  return ${pc(b.ret, 2)}  SPY ${pc(b.benchRet, 2)}  alpha ${pc(b.ret - b.benchRet, 2)}  realized ${money(b.realized)}`);
  const curve = b.curve;
  let peak = -Infinity, dd = 0;
  for (const c of curve) { peak = Math.max(peak, c.equity - c.bench); dd = Math.min(dd, c.equity - c.bench - peak); }
  console.log(`max drawdown vs SPY: ${money(dd)}`);
  // Attribute every fill to the entry order's tags (a child exit inherits its parent's tags).
  const byId = new Map(orders.map((o) => [o.id, o]));
  const tagsOf = (o: Order): string[] => o.tags ?? (o.parent ? tagsOf(byId.get(o.parent)!) : []) ;
  const bySym: Record<string, string[]> = {};
  for (const o of orders) if (o.side === "buy" || o.side === "short") bySym[o.symbol] = o.tags?.length ? o.tags : bySym[o.symbol] ?? ["untagged"];
  const agg: Record<string, { realized: number; wins: number; losses: number; open: number; n: number }> = {};
  const add = (t: string) => (agg[t] ??= { realized: 0, wins: 0, losses: 0, open: 0, n: 0 });
  for (const f of b.fills) {
    if (f.realized === undefined || f.realized === 0) continue;
    const o = byId.get(f.orderId);
    for (const t of (o && tagsOf(o).length ? tagsOf(o) : bySym[f.symbol]) ?? ["untagged"]) {
      const a = add(t);
      a.realized += f.realized; a.n++;
      f.realized > 0 ? a.wins++ : a.losses++;
    }
  }
  for (const p of b.positions) for (const t of bySym[p.symbol] ?? ["untagged"]) add(t).open += p.pnl;
  section("By playbook tag (realized closes + open P&L)");
  for (const [t, a] of Object.entries(agg).sort((x, y) => y[1].realized + y[1].open - (x[1].realized + x[1].open)))
    console.log(`${t.padEnd(26)} realized ${money(a.realized).padStart(9)} (${a.wins}W/${a.losses}L)  open ${money(a.open).padStart(9)}  total ${money(a.realized + a.open)}`);
  section("Closed trades");
  for (const f of b.fills.filter((f) => f.realized)) console.log(`${new Date(f.at).toISOString().slice(0, 10)} ${f.side} ${f.symbol} ${f.qty} @ ${f.price.toFixed(2)} realized ${money(f.realized!)}`);
  const path = `data/funds/${FUND}/predictions.json`;
  const preds: Prediction[] = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : [];
  validatePredictions(preds);
  const cal = calibration(preds);
  section(`Forecasts: ${preds.length} made, ${cal.n} resolved`);
  if (cal.n) {
    console.log(`Brier ${cal.brier.toFixed(3)} (0.25 = coin flip), leaned-right rate ${pc(cal.hit, 0)}`);
    for (const k of cal.buckets) console.log(`  said ${k.label.padEnd(8)} happened ${pc(k.rate, 0)} (n=${k.n})`);
    const tags = Array.from(new Set(preds.flatMap((p) => p.tags ?? [])));
    for (const t of tags) {
      const c = calibration(preds.filter((p) => p.tags?.includes(t)));
      if (c.n) console.log(`  [${t}] n=${c.n} Brier ${c.brier.toFixed(3)}`);
    }
  }
  const due = preds.filter((p) => p.outcome === undefined && p.resolveBy <= TODAY);
  if (due.length) console.log(`${due.length} forecasts past their resolve date and still open: ${due.map((p) => p.id).join(", ")}`);
}

// ---------- research desk ----------
const readDesk = (id: string): Desk | null => (existsSync(`data/funds/${id}/desk.json`) ? JSON.parse(readFileSync(`data/funds/${id}/desk.json`, "utf8")) : null);
async function desk(id: string) {
  const f = FUNDS.find((x) => x.id === id);
  if (!f || !DESK_FUNDS.includes(id)) throw new Error(`not a desk fund: ${id} (${DESK_FUNDS.join(", ")})`);
  const d = readDesk(id);
  section(`${f.name} (${f.id}), ${f.kind}, ${f.cadence}`);
  console.log(`${f.tagline}
Source: ${f.source}${f.sourceUrl ? ` ${f.sourceUrl}` : ""}`);
  for (const r of f.rules) console.log(`- ${r}`);
  section(`Desk v${d?.version ?? "-"} (updated ${d?.updated ?? "-"})`);
  console.log(`view: ${d?.view || "(none yet)"}`);
  const p = resolveParams(id, d);
  for (const s of PARAM_SPECS[id] ?? []) console.log(`param ${s.key} = ${p[s.key]}  (default ${s.def}, allowed ${s.min}..${s.max}${s.int ? ", integer" : ""})  ${s.label}`);
  if (!(PARAM_SPECS[id] ?? []).length) console.log(f.kind === "claude" ? "(no params: a Claude-run fund. Trade it under its own rules with trade.mjs --fund " + id + ")" : "(no tunable params: exclusions only)");
  for (const e of activeExclusions(d, TODAY)) console.log(`excluded ${e.symbol} until ${e.until}: ${e.why}`);
  for (const x of d?.experiments ?? []) console.log(`experiment ${x.id} [${x.status}] ${x.hypothesis} | measure: ${x.measure}${x.result ? ` | result: ${x.result}` : ""}`);
  for (const c of (d?.changelog ?? []).slice(-5)) console.log(`changelog v${c.version} ${c.date}: ${c.change} (why: ${c.why})`);
  const st = existsSync(`data/funds/${id}/state.json`) ? JSON.parse(readFileSync(`data/funds/${id}/state.json`, "utf8")) : {};
  if (st.lastRebalance) console.log(`last rebalance ${st.lastRebalance}, last run ${st.lastRun}`);
  const o = ledger(id);
  if (!o.length) return void console.log("(no orders yet)");
  const b = await computeBook(o);
  section("Performance");
  let peak = -Infinity, dd = 0;
  for (const c of b.curve) { peak = Math.max(peak, c.equity); dd = Math.min(dd, c.equity / peak - 1); }
  console.log(`equity ${money(b.equity)}  return ${pc(b.ret, 2)}  SPY ${pc(b.benchRet, 2)}  alpha ${pc(b.ret - b.benchRet, 2)}  max drawdown ${pc(dd)}  realized ${money(b.realized)}  cash ${money(b.cash)}  since ${b.curve[0] ? new Date(b.curve[0].t).toISOString().slice(0, 10) : "-"}`);
  section("Positions");
  for (const x of [...b.positions].sort((a, c) => c.weight - a.weight))
    console.log(`${x.label.padEnd(26)} weight ${pc(x.weight)}  P&L ${pc(x.pnlPct)} (${money(x.pnl)})  day ${pc(x.dayPct)}  held since ${new Date(x.openedAt).toISOString().slice(0, 10)}`);
  section("Closed trades");
  const closed = b.fills.filter((x) => x.realized);
  if (!closed.length) console.log("(none)");
  for (const x of closed.slice(-15)) console.log(`${new Date(x.at).toISOString().slice(0, 10)} ${x.side} ${x.symbol} realized ${money(x.realized!)}`);
  const jp = `data/funds/${id}/journal.json`;
  const j = existsSync(jp) ? JSON.parse(readFileSync(jp, "utf8")) : [];
  section("Recent journal");
  for (const e of j.slice(-4)) console.log(`${e.date} ${e.title}`);
  const sp = `data/funds/${id}/screen.json`;
  if (existsSync(sp)) {
    const sc = JSON.parse(readFileSync(sp, "utf8"));
    section(`Screen (${sc.asOf}): ${sc.title}`);
    for (const r of sc.rows.slice(0, 15)) console.log(`${r.picked ? "*" : " "} ${r.symbol.padEnd(6)} ${r.cells.join(" | ")}`);
  }
}

async function sweep() {
  const by = new Map<string, Set<string>>();
  const add = (sym: string, why: string) => { if (!/^[A-Z][A-Z0-9.\-]{0,9}$/.test(sym) || sym === "BIL") return; (by.get(sym) ?? by.set(sym, new Set()).get(sym)!).add(why); };
  for (const id of DESK_FUNDS) {
    const o = ledger(id);
    if (o.length) for (const p of (await computeBook(o)).positions) add(parseOption(p.symbol)?.underlying ?? p.symbol, `${id} holds ${pc(p.weight, 0)}`);
    const sp = `data/funds/${id}/screen.json`;
    if (existsSync(sp)) for (const r of JSON.parse(readFileSync(sp, "utf8")).rows.filter((r: any) => r.picked).slice(0, 20)) add(r.symbol, `${id} screen pick`);
    const wp = `data/funds/${id}/watch.json`;
    if (existsSync(wp)) for (const w of JSON.parse(readFileSync(wp, "utf8")).breakouts?.slice(0, 15) ?? []) add(w.symbol, `${id} watchlist`);
  }
  const syms = [...by.keys()].sort();
  section(`Sweep ${TODAY}: ${syms.length} names held or about to be bought (headlines from the last 48h, 8-Ks from the last 5 days)`);
  cikMap ??= await getJSON("https://www.sec.gov/files/company_tickers.json", M.SEC_UA).then((j) => Object.fromEntries(Object.values(j as Record<string, { ticker: string; cik_str: number }>).map((x) => [x.ticker.replace(".", "-"), x.cik_str]))).catch(() => ({}));
  const since = Date.now() - 48 * 3600e3, since8k = new Date(Date.now() - 5 * 86400e3).toISOString().slice(0, 10);
  const out = await M.pool(syms, 6, async (sym) => {
    const lines: string[] = [];
    await getJSON(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(sym)}&newsCount=6&quotesCount=0`)
      .then((j) => { for (const a of j.news ?? []) if (a.providerPublishTime * 1000 >= since && (a.relatedTickers ?? [sym]).includes(sym)) lines.push(`  news ${new Date(a.providerPublishTime * 1000).toISOString().slice(5, 16).replace("T", " ")} ${a.publisher}: ${clean(a.title)}  ${a.link}`); })
      .catch(() => lines.push("  (news unavailable)"));
    const cik = cikMap![sym];
    if (cik) await getJSON(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10, "0")}.json`, M.SEC_UA)
      .then((j) => { const r = j.filings.recent; for (let i = 0; i < Math.min(20, r.form.length); i++) if (r.filingDate[i] >= since8k && /^(8-K|SC 13D|SC TO|DEFM14A|10-Q|10-K|NT )/.test(r.form[i])) lines.push(`  ${r.form[i]} ${r.filingDate[i]} ${clean(r.items?.[i] ? "items " + r.items[i] : "")} https://www.sec.gov/Archives/edgar/data/${cik}/${r.accessionNumber[i].replace(/-/g, "")}/${r.primaryDocument[i]}`); })
      .catch(() => {});
    return { sym, lines };
  });
  const q = await rawQuotes(syms).catch(() => ({} as Record<string, Q>));
  let quiet = 0;
  for (const { sym, lines } of out) {
    const x = q[sym];
    const move = x?.regularMarketChangePercent;
    if (!lines.length && !(Math.abs(move ?? 0) >= 5)) { quiet++; continue; }
    console.log(`${sym} ${x?.shortName ?? ""} ${move === undefined ? "" : `today ${move >= 0 ? "+" : ""}${move.toFixed(1)}%`} [${[...by.get(sym)!].join("; ")}]`);
    for (const l of lines) console.log(l);
  }
  console.log(`(${quiet} names had no headlines, no 8-K and moved less than 5%)`);
}

const run: Record<string, () => Promise<void>> = {
  book, market, macro, calendar, flows, funds, scorecard, sweep,
  desk: () => desk(need(rest[0]).toLowerCase()),
  stock: () => stock(need(rest[0]).toUpperCase()),
  news: () => news(need(rest.join(" "))),
  filings: () => filings(need(rest[0]).toUpperCase(), Number(rest[1] ?? 12)),
  odds: () => odds(need(rest.join(" "))),
};
function need(x?: string) {
  if (!x) throw new Error(`usage: intel.ts ${cmd} <arg>`);
  return x;
}
if (!run[cmd]) {
  console.log("usage: npx tsx scripts/intel.ts book|market|macro|calendar [days]|stock SYM|news Q|filings SYM [n]|flows|odds Q|funds|scorecard|desk FUND|sweep");
  process.exit(1);
}
run[cmd]().catch((e) => { console.error(e); process.exit(1); });
