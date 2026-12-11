// Runs the quant funds (everything except Claude's Book). Pure rules, no LLM.
// Run after the close (daily.sh does it); market orders fill at the next open.
//   npx tsx scripts/quant.ts            run every fund that's due
//   npx tsx scripts/quant.ts --dry      print what it would trade, write nothing
//   npx tsx scripts/quant.ts --force    ignore the rebalance calendar
//   npx tsx scripts/quant.ts --only momentum,dip
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { computeBook, type Order, type Position } from "../lib/engine";
import { FUNDS, type FundMeta } from "../lib/fund-meta";
import * as M from "./lib/market";
import { nightly as kullamagiNightly } from "./kullamagi";
import { resolveParams, activeExclusions, type Desk } from "../lib/desk";

const args = process.argv.slice(2);
const DRY = args.includes("--dry");
const FORCE = args.includes("--force");
const ONLY = args.includes("--only") ? (args[args.indexOf("--only") + 1] ?? "").split(",") : null;
const ROOT = process.cwd();
const nyDate = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const TODAY = nyDate(Date.now());
const pctf = (x: number, d = 1) => (x >= 0 ? "+" : "") + (x * 100).toFixed(d) + "%";
const usd = (x: number) => "$" + x.toLocaleString("en-US", { maximumFractionDigits: x < 100 ? 2 : 0 });
const bn = (x: number) => (x >= 1e9 ? `$${(x / 1e9).toFixed(1)}B` : `$${(x / 1e6).toFixed(0)}M`);

// ---------- ledger files ----------
const dir = (id: string) => join(ROOT, "data", "funds", id);
const readJson = <T>(p: string, d: T): T => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : d);
const writeJson = (p: string, v: unknown) => !DRY && writeFileSync(p, JSON.stringify(v, null, 2) + "\n");
type State = { lastRebalance?: string; lastRun?: string; filing?: string; deskVersion?: number };
// The research desk's live overrides for the fund being run (data/funds/<id>/desk.json; see lib/desk.ts).
let desk: Desk | null = null;
let prm: Record<string, number> = {};
let excl = new Map<string, string>();
const loadDesk = (id: string) => {
  desk = readJson<Desk | null>(join(dir(id), "desk.json"), null);
  prm = resolveParams(id, desk);
  excl = new Map(activeExclusions(desk, TODAY).map((e) => [e.symbol, e.why]));
  return desk;
};
const exclWhy = (s: string) => `The research desk excluded it: ${excl.get(s)}`;
let stateExtra: Partial<State> = {};
let curState: State = {};
type Pick = { symbol: string; weight: number; signal: string };
type Screen = { asOf: string; title: string; columns: string[]; rows: { symbol: string; name: string; cells: string[]; picked: boolean }[] };

function placeOrders(fund: FundMeta, orders: Partial<Order>[], journal: { title: string; body: string[] }) {
  const p = join(dir(fund.id), "orders.json");
  const ledger = readJson<Order[]>(p, []);
  let next = Math.max(0, ...ledger.map((o) => Number(o.id))) + 1;
  const placedAt = new Date().toISOString();
  for (const o of orders) {
    if (!/^[A-Z0-9.\-]{1,10}$/.test(o.symbol ?? "")) throw new Error(`refusing order with bad symbol ${JSON.stringify(o.symbol)}`);
    const reason = (o.reason ?? "").replace(/[\u0000-\u001f]/g, " ").slice(0, 600);
    ledger.push({ type: "market", ...o, reason, id: String(next++).padStart(3, "0"), placedAt } as Order);
  }
  writeJson(p, ledger);
  const jp = join(dir(fund.id), "journal.json");
  writeJson(jp, [...readJson<unknown[]>(jp, []), { date: TODAY, ...journal }]);
  for (const o of orders) console.log(`  ${o.side} ${o.symbol} ${o.notional ? usd(o.notional) : o.qty === "all" ? "all" : o.qty}  ${o.reason}`);
}

function due(fund: FundMeta, st: State) {
  if (FORCE || !st.lastRebalance) return true;
  if (desk && desk.version !== (st.deskVersion ?? 1) && st.deskVersion !== undefined) return true; // the desk changed the rules: rebalance now
  if (fund.cadence === "daily" || fund.cadence === "intraday") return true;
  const [y0, m0] = st.lastRebalance.split("-").map(Number);
  const [y1, m1] = TODAY.split("-").map(Number);
  const months = (y1 - y0) * 12 + (m1 - m0);
  return fund.cadence === "monthly" ? months >= 1 : months >= 3;
}

// Data-quality gate: only buy symbols whose last month of daily bars is complete (Yahoo's feed for a
// few tickers, e.g. SNDK in Dec 2026, has blank opens/closes, and the engine can't fill against those).
const clean = new Map<string, boolean>();
async function tradeable(sym: string, minBars = 15) {
  if (!clean.has(sym)) {
    let j: any;
    for (let k = 0; k < 3 && !j; k++) {
      const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1d&range=1mo`, { headers: { "User-Agent": "Mozilla/5.0" } }).catch(() => null);
      if (r?.status === 404) j = { chart: { result: null } };
      else if (r?.ok) j = await r.json().catch(() => null);
      if (!j) await new Promise((res) => setTimeout(res, 1000 * (k + 1)));
    }
    if (!j) throw new Error(`price check for ${sym} failed 3 times; aborting this fund rather than guessing`);
    const ok = await Promise.resolve(j)
      .then((j) => {
        const r = j.chart.result[0], q = r.indicators.quote[0], n = r.timestamp?.length ?? 0;
        const good = (r.timestamp ?? []).filter((_: number, i: number) => q.open[i] != null && q.close[i] != null).length;
        return n >= minBars && good >= n - 1;
      })
      .catch(() => false);
    if (!ok) console.log(`  skipping ${sym}: incomplete price data`);
    clean.set(sym, ok);
  }
  return clean.get(sym)!;
}
async function takeClean<T extends { symbol: string; sector?: string }>(sorted: T[], n: number, perSector = 3) {
  const out: T[] = [];
  const cnt: Record<string, number> = {};
  for (const x of sorted) {
    const s = x.sector ?? "?";
    if (excl.has(x.symbol)) { console.log(`  skipping ${x.symbol}: desk exclusion`); continue; }
    if ((cnt[s] ?? 0) >= perSector || !(await tradeable(x.symbol))) continue;
    cnt[s] = (cnt[s] ?? 0) + 1;
    out.push(x);
    if (out.length === n) break;
  }
  return out;
}

/** Pending market orders older than ~4 days will never fill (delisted, blank feed): cancel them so the fund isn't frozen. */
function waitingOrStale(fund: FundMeta, book: Awaited<ReturnType<typeof computeBook>>) {
  const pending = book.orders.filter((o) => o.status === "pending" && o.type === "market");
  const stale = pending.filter((o) => Date.now() - Date.parse(o.placedAt) > 4 * 86400e3);
  if (stale.length) {
    const p = join(dir(fund.id), "orders.json");
    const ledger = readJson<Order[]>(p, []);
    const now = new Date().toISOString();
    for (const o of ledger) if (stale.some((s) => s.id === o.id)) o.cancelledAt = now;
    writeJson(p, ledger);
    console.log(`  cancelled ${stale.length} stale unfilled order(s): ${stale.map((o) => o.symbol).join(", ")}`);
  }
  return pending.length > stale.length;
}

// ---------- target-portfolio funds: sell what dropped out, buy what came in, resize big drifts ----------
async function rebalance(fund: FundMeta, picks: Pick[], dropWhy: (s: string) => string) {
  const ledger = readJson<Order[]>(join(dir(fund.id), "orders.json"), []);
  const book = await computeBook(ledger);
  if (waitingOrStale(fund, book)) return void console.log("  orders still waiting to fill; skipping");
  const eq = book.equity;
  const wsum = picks.reduce((a, p) => a + p.weight, 0);
  if (picks.length < (fund.id === "trend" ? 1 : 3) || picks.some((p) => !(p.weight > 0) || !Number.isFinite(p.weight)) || wsum > 1.01)
    throw new Error(`screen looks broken (${picks.length} picks, weights sum ${wsum.toFixed(3)}); not trading`);
  const held = new Map(book.positions.map((p) => [p.symbol, p]));
  const want = new Set(picks.map((p) => p.symbol));
  const sells: Partial<Order>[] = [], buys: Partial<Order>[] = [];
  for (const [s] of held) if (!want.has(s)) sells.push({ symbol: s, side: "sell", qty: "all", reason: excl.has(s) ? exclWhy(s) : dropWhy(s) });
  for (const pk of picks) {
    const target = eq * pk.weight * 0.995;
    const h = held.get(pk.symbol);
    if (!h) buys.push({ symbol: pk.symbol, side: "buy", notional: Math.round(target), reason: pk.signal });
    else if (Math.abs(target - h.value) > Math.max(eq * 0.02, target * 0.2)) {
      if (target > h.value) buys.push({ symbol: pk.symbol, side: "buy", notional: Math.round(target - h.value), reason: `Top up to ${(pk.weight * 100).toFixed(0)}% (drifted to ${((h.value / eq) * 100).toFixed(1)}%). ${pk.signal}` });
      else sells.push({ symbol: pk.symbol, side: "sell", qty: Math.floor(((h.value - target) / h.last) * 1e4) / 1e4, reason: `Trim back to ${(pk.weight * 100).toFixed(0)}% (grew to ${((h.value / eq) * 100).toFixed(1)}%).` });
    }
  }
  // size buys to what the sells free up plus cash on hand, pro rata, so the last buys in the ledger aren't the ones squeezed
  const proceeds = sells.reduce((a, o) => { const h = held.get(o.symbol!)!; return a + (o.qty === "all" ? h.value : (o.qty as number) * h.last); }, 0);
  const avail = (book.cash + proceeds) * 0.995;
  const want$ = buys.reduce((a, o) => a + (o.notional ?? 0), 0);
  if (want$ > avail && want$ > 0) for (const o of buys) o.notional = Math.floor((o.notional! * avail) / want$);
  const all = [...sells, ...buys.filter((o) => (o.notional ?? 0) >= 50)];
  if (!all.length) { console.log("  no changes"); return true; }
  const first = !ledger.length;
  placeOrders(fund, all, {
    title: first ? "Opening the book" : `Rebalance: ${buys.length} buys, ${sells.length} sells`,
    body: [
      first
        ? `Equity ${usd(eq)}. The screen picked ${picks.length} positions; market orders fill at the next open.`
        : `Equity ${usd(eq)} (${pctf(book.ret)} since inception vs SPY ${pctf(book.benchRet)}). Scheduled ${fund.cadence} rebalance.`,
      ...all.map((o) => `${o.side === "buy" ? "Buy" : "Sell"} ${o.symbol}: ${o.reason}`),
    ],
  });
  return true;
}

// ---------- slot funds: per-position exit rules, then fill free slots from a ranked candidate list ----------
async function slots(fund: FundMeta, cands: Pick[], exit: (p: Position) => string | null, max = 10) {
  const ledger = readJson<Order[]>(join(dir(fund.id), "orders.json"), []);
  const book = await computeBook(ledger);
  if (waitingOrStale(fund, book)) return void console.log("  orders still waiting to fill; skipping");
  const sells: Partial<Order>[] = [];
  for (const p of book.positions) {
    const why = excl.has(p.symbol) ? exclWhy(p.symbol) : exit(p);
    if (why) sells.push({ symbol: p.symbol, side: "sell", qty: "all", reason: why });
  }
  const free = max - (book.positions.length - sells.length);
  const held = new Set(book.positions.map((p) => p.symbol));
  const buys: Partial<Order>[] = cands
    .filter((c) => !held.has(c.symbol))
    .slice(0, Math.max(0, free))
    .map((c) => ({ symbol: c.symbol, side: "buy", notional: Math.round(book.equity * 0.1 * 0.995), reason: c.signal }));
  if (!sells.length && !buys.length) { console.log("  no signals"); return true; }
  placeOrders(fund, [...sells, ...buys], {
    title: `${buys.length ? `${buys.length} new` : "No new"} position${buys.length === 1 ? "" : "s"}${sells.length ? `, ${sells.length} closed` : ""}`,
    body: [
      `Equity ${usd(book.equity)} (${pctf(book.ret)} since inception vs SPY ${pctf(book.benchRet)}). ${book.positions.length - sells.length + buys.length} of ${max} slots in use after these orders.`,
      ...[...sells, ...buys].map((o) => `${o.side === "buy" ? "Buy" : "Sell"} ${o.symbol}: ${o.reason}`),
    ],
  });
  return true;
}

// ---------- data ----------
type Row = M.Member & { d: M.Daily; f?: M.Fundamentals | null };
let spySessions: number[] = [];
let universe: Row[] | null = null;
async function getUniverse(withFundamentals: boolean): Promise<Row[]> {
  const cache = join(ROOT, "scripts", ".cache");
  mkdirSync(cache, { recursive: true });
  const cp = join(cache, `universe-${TODAY}.json`);
  if (!universe && existsSync(cp)) universe = JSON.parse(readFileSync(cp, "utf8"));
  if (!universe) {
    const members = await M.sp500();
    console.log(`fetching ${members.length} S&P 500 price histories...`);
    const ds = await M.pool(members, 8, (m) => M.daily(m.symbol));
    universe = members.map((m, i) => ({ ...m, d: ds[i]! })).filter((r) => r.d && r.d.c.length > 260);
    if (universe.length < 400) throw new Error(`only ${universe.length} S&P 500 price histories loaded; refusing to trade on a partial universe`);
  }
  if (withFundamentals && universe.some((r) => r.f === undefined)) {
    console.log(`fetching fundamentals for ${universe.length} stocks...`);
    const fs = await M.pool(universe, 6, (r) => (r.f !== undefined ? Promise.resolve(r.f) : M.fundamentals(r.symbol)));
    universe.forEach((r, i) => (r.f = fs[i]));
    const missing = universe.filter((r) => !r.f).length;
    if (missing > universe.length * 0.3) {
      universe.forEach((r) => (r.f = undefined)); // retry next run instead of caching the gaps
      throw new Error(`fundamentals missing for ${missing}/${universe.length} stocks (Yahoo crumb/rate limit?); not trading`);
    }
  }
  if (!DRY) writeFileSync(cp, JSON.stringify(universe));
  return universe;
}
const last = (x: number[]) => x[x.length - 1];

function saveScreen(id: string, s: Screen) {
  writeJson(join(dir(id), "screen.json"), s);
}

// ---------- strategies ----------
const STRATS: Record<string, (f: FundMeta) => Promise<unknown>> = {
  // entries happen live during the day (scripts/kullamagi.ts scan); after the close it manages exits and builds watchlists
  async kullamagi() {
    await kullamagiNightly();
    return true;
  },

  async momentum(f) {
    const u = await getUniverse(false);
    const scored = u
      .map((r) => {
        const a = r.d.adj, n = a.length;
        const sk = prm.skipMonths, lb = Math.max(prm.lookbackMonths, sk + 2);
        return { ...r, mom: a[n - 1 - 21 * sk] / a[n - 1 - 21 * lb] - 1, above: !prm.trendMaDays || last(r.d.c) > M.sma(r.d.c, prm.trendMaDays), px: last(r.d.c) };
      })
      .filter((r) => Number.isFinite(r.mom))
      .sort((a, b) => b.mom - a.mom);
    const ok = scored.filter((r) => r.above);
    const picks = await takeClean(ok, prm.topN, 99);
    const rank = new Map(scored.map((r, i) => [r.symbol, i + 1]));
    const mLabel = `${prm.lookbackMonths}-${prm.skipMonths}m return`;
    saveScreen(f.id, {
      asOf: TODAY, title: "Top of the momentum screen", columns: [mLabel, prm.trendMaDays ? `Above ${prm.trendMaDays}d avg` : "Trend filter off"],
      rows: scored.slice(0, 25).map((r) => ({ symbol: r.symbol, name: r.name, cells: [pctf(r.mom), r.above ? "yes" : "no"], picked: picks.includes(r) })),
    });
    return rebalance(
      f,
      picks.map((r) => ({ symbol: r.symbol, weight: 1 / picks.length, signal: `${mLabel} ${pctf(r.mom)}, #${rank.get(r.symbol)} of ${scored.length} in the S&P 500${prm.trendMaDays ? `, and above its ${prm.trendMaDays}-day average` : ""}.` })),
      (s) => `Fell out of the top ${prm.topN} (now #${rank.get(s) ?? "n/a"} on ${mLabel}${scored.find((r) => r.symbol === s)?.above === false ? `, and below its ${prm.trendMaDays}-day average` : ""}).`
    );
  },

  async lowvol(f) {
    const u = await getUniverse(false);
    const scored = u.map((r) => ({ ...r, v: M.vol(r.d.adj, prm.volWindowDays) })).filter((r) => Number.isFinite(r.v)).sort((a, b) => a.v - b.v);
    const picks = await takeClean(scored, prm.topN, prm.perSector);
    const rank = new Map(scored.map((r, i) => [r.symbol, i + 1]));
    saveScreen(f.id, {
      asOf: TODAY, title: "Calmest S&P 500 stocks", columns: ["1y volatility", "Sector"],
      rows: scored.slice(0, 25).map((r) => ({ symbol: r.symbol, name: r.name, cells: [(r.v * 100).toFixed(1) + "%", r.sector], picked: picks.includes(r) })),
    });
    return rebalance(
      f,
      picks.map((r) => ({ symbol: r.symbol, weight: 1 / picks.length, signal: `${prm.volWindowDays}-day volatility ${(r.v * 100).toFixed(1)}% (#${rank.get(r.symbol)} calmest of ${scored.length}; the S&P 500 itself runs ~15-20%). ${r.sector}.` })),
      (s) => `No longer among the ${prm.topN} calmest (now #${rank.get(s) ?? "n/a"} by ${prm.volWindowDays}-day volatility).`
    );
  },

  async value(f) {
    const u = await getUniverse(true);
    const ok = u
      .filter((r) => !["Financials", "Utilities", "Real Estate"].includes(r.sector))
      .map((r) => ({ ...r, ey: r.f?.ebitda && r.f?.ev && r.f.ev > 0 ? r.f.ebitda / r.f.ev : NaN, roa: r.f?.roa ?? NaN }))
      .filter((r) => r.ey > 0 && r.roa > 0 && (r.f?.marketCap ?? 0) > prm.minCapB * 1e9);
    const rEy = new Map([...ok].sort((a, b) => b.ey - a.ey).map((r, i) => [r.symbol, i + 1]));
    const rRoa = new Map([...ok].sort((a, b) => b.roa - a.roa).map((r, i) => [r.symbol, i + 1]));
    const scored = ok.map((r) => ({ ...r, score: rEy.get(r.symbol)! + rRoa.get(r.symbol)! })).sort((a, b) => a.score - b.score);
    const picks = await takeClean(scored, prm.topN, prm.perSector);
    const rank = new Map(scored.map((r, i) => [r.symbol, i + 1]));
    saveScreen(f.id, {
      asOf: TODAY, title: "Magic Formula ranking", columns: ["EBITDA/EV", "ROA", "Fwd P/E"],
      rows: scored.slice(0, 25).map((r) => ({ symbol: r.symbol, name: r.name, cells: [(r.ey * 100).toFixed(1) + "%", (r.roa * 100).toFixed(1) + "%", r.f?.forwardPE ? r.f.forwardPE.toFixed(1) : "—"], picked: picks.includes(r) })),
    });
    return rebalance(
      f,
      picks.map((r) => ({ symbol: r.symbol, weight: 1 / picks.length, signal: `Earnings yield (EBITDA/EV) ${(r.ey * 100).toFixed(1)}% and return on assets ${(r.roa * 100).toFixed(1)}%: #${rank.get(r.symbol)} of ${scored.length} on the combined rank${r.f?.forwardPE ? `, ${r.f.forwardPE.toFixed(1)}x forward earnings` : ""}.` })),
      (s) => `Dropped out of the top ${prm.topN} on the combined cheapness + quality rank (now #${rank.get(s) ?? "n/a"}).`
    );
  },

  async quality(f) {
    const u = await getUniverse(true);
    const ok = u
      .filter((r) => !["Financials", "Real Estate"].includes(r.sector) && r.f)
      .map((r) => ({ ...r, fy: r.f!.fcf && r.f!.marketCap ? r.f!.fcf / r.f!.marketCap : NaN }))
      .filter((r) => (r.f!.roe ?? 0) >= prm.minRoe && (r.f!.grossMargin ?? 0) >= prm.minGrossMargin && r.f!.debtToEquity !== undefined && r.f!.debtToEquity < prm.maxDebtEquity && r.fy > 0 && (r.f!.revenueGrowth ?? -1) > 0);
    const rk = (key: (r: (typeof ok)[number]) => number) => new Map([...ok].sort((a, b) => key(b) - key(a)).map((r, i) => [r.symbol, i + 1]));
    const a = rk((r) => r.f!.roe!), b = rk((r) => r.f!.grossMargin!), c = rk((r) => r.fy);
    const scored = ok.map((r) => ({ ...r, score: a.get(r.symbol)! + b.get(r.symbol)! + c.get(r.symbol)! })).sort((x, y) => x.score - y.score);
    const picks = await takeClean(scored, prm.topN, prm.perSector);
    const rank = new Map(scored.map((r, i) => [r.symbol, i + 1]));
    saveScreen(f.id, {
      asOf: TODAY, title: `Quality ranking (${scored.length} stocks pass the filters)`, columns: ["ROE", "Gross margin", "FCF yield"],
      rows: scored.slice(0, 25).map((r) => ({ symbol: r.symbol, name: r.name, cells: [(r.f!.roe! * 100).toFixed(0) + "%", (r.f!.grossMargin! * 100).toFixed(0) + "%", (r.fy * 100).toFixed(1) + "%"], picked: picks.includes(r) })),
    });
    return rebalance(
      f,
      picks.map((r) => ({ symbol: r.symbol, weight: 1 / picks.length, signal: `ROE ${(r.f!.roe! * 100).toFixed(0)}%, gross margin ${(r.f!.grossMargin! * 100).toFixed(0)}%, free-cash-flow yield ${(r.fy * 100).toFixed(1)}%, debt/equity ${r.f!.debtToEquity!.toFixed(0)}%: #${rank.get(r.symbol)} of ${scored.length} that pass the quality filters.` })),
      (s) => rank.has(s) ? `Still passes the quality filters but dropped to #${rank.get(s)}.` : "No longer passes the quality filters (ROE, margin, debt, cash flow or growth)."
    );
  },

  async street(f) {
    const u = await getUniverse(true);
    const scored = u
      .filter((r) => r.f && (r.f.marketCap ?? 0) >= prm.minCapB * 1e9 && (r.f.analysts ?? 0) >= prm.minAnalysts && (r.f.recMean ?? 9) <= prm.maxRecMean && r.f.targetMean && r.f.price)
      .map((r) => ({ ...r, up: r.f!.targetMean! / r.f!.price! - 1 }))
      .sort((a, b) => b.up - a.up);
    const picks = await takeClean(scored, prm.topN);
    const rank = new Map(scored.map((r, i) => [r.symbol, i + 1]));
    saveScreen(f.id, {
      asOf: TODAY, title: `Most upside among ${scored.length} Buy-rated large caps`, columns: ["Upside", "Avg rating", "Analysts"],
      rows: scored.slice(0, 25).map((r) => ({ symbol: r.symbol, name: r.name, cells: [pctf(r.up), r.f!.recMean!.toFixed(2), String(r.f!.analysts)], picked: picks.includes(r) })),
    });
    return rebalance(
      f,
      picks.map((r) => ({ symbol: r.symbol, weight: 1 / picks.length, signal: `${r.f!.analysts} analysts, average rating ${r.f!.recMean!.toFixed(2)} (1 = Strong Buy), mean target ${usd(r.f!.targetMean!)} vs ${usd(r.f!.price!)}: ${pctf(r.up)} upside, #${rank.get(r.symbol)} of ${scored.length}.` })),
      (s) => (rank.has(s) ? `Upside to the analyst target shrank; now #${rank.get(s)}.` : "No longer Buy-rated by enough analysts, or the stock reached its target.")
    );
  },

  async trend(f) {
    const ETFS = ["SPY", "QQQ", "IWM", "EFA", "EEM", "TLT", "IEF", "GLD", "DBC", "VNQ"];
    const ds = await M.pool(ETFS, 5, (s) => M.daily(s));
    const rows = ETFS.map((s, i) => {
      const c = ds[i]!.c;
      const ma = M.sma(c, prm.maDays);
      return { symbol: s, px: last(c), ma, gap: last(c) / ma - 1 };
    });
    const up = rows.filter((r) => r.gap > 0);
    const down = rows.filter((r) => r.gap <= 0);
    saveScreen(f.id, {
      asOf: TODAY, title: `Each asset vs its ${prm.maDays}-day average`, columns: ["Price", `${prm.maDays}d avg`, "Gap", "Signal"],
      rows: rows.map((r) => ({ symbol: r.symbol, name: r.symbol, cells: [usd(r.px), usd(r.ma), pctf(r.gap), r.gap > 0 ? "hold" : "T-bills"], picked: r.gap > 0 })),
    });
    const picks: Pick[] = up.map((r) => ({ symbol: r.symbol, weight: 0.1, signal: `${r.symbol} at ${usd(r.px)} is ${pctf(r.gap)} above its ${prm.maDays}-day average (${usd(r.ma)}): uptrend, hold its 10%.` }));
    if (down.length) picks.push({ symbol: "BIL", weight: 0.1 * down.length, signal: `${down.length} of 10 assets are below their ${prm.maDays}-day average (${down.map((r) => r.symbol).join(", ")}), so their ${down.length * 10}% sits in 1-3 month T-bills.` });
    return rebalance(f, picks, (s) => (s === "BIL" ? "Every asset is back above trend; T-bills no longer needed." : `${s} closed below its ${prm.maDays}-day average: out of the uptrend, moving its 10% to T-bills.`));
  },

  async dip(f) {
    const u = await getUniverse(false);
    spySessions = (await M.daily("SPY", "3mo"))!.t;
    const by = new Map(u.map((r) => [r.symbol, r]));
    const cands = u
      .map((r) => ({ ...r, rsi: M.rsi(r.d.c, 2), above: last(r.d.c) > M.sma(r.d.c, prm.trendMaDays), px: last(r.d.c) }))
      .filter((r) => r.above && r.rsi < prm.rsiEntry)
      .sort((a, b) => a.rsi - b.rsi);
    saveScreen(f.id, {
      asOf: TODAY, title: `${cands.length} uptrending S&P 500 stocks with 2-day RSI under ${prm.rsiEntry}`, columns: ["RSI(2)", "Price", `${prm.trendMaDays}d avg`],
      rows: cands.slice(0, 25).map((r) => ({ symbol: r.symbol, name: r.name, cells: [r.rsi.toFixed(1), usd(r.px), usd(M.sma(r.d.c, prm.trendMaDays))], picked: false })),
    });
    return slots(
      f,
      (await takeClean(cands, prm.slots, 99)).map((r) => ({ symbol: r.symbol, weight: 0.1, signal: `2-day RSI ${r.rsi.toFixed(1)} (deeply oversold) while still above its ${prm.trendMaDays}-day average (${usd(M.sma(r.d.c, prm.trendMaDays))}). Buying the pullback; out on the first close above the ${prm.exitMaDays}-day average or after ${prm.maxHoldDays} days.` })),
      (p) => {
        const r = by.get(p.symbol);
        const held = spySessions.filter((t) => t >= p.openedAt - 6 * 3600e3).length;
        if (r) {
          const ma5 = M.sma(r.d.c, prm.exitMaDays);
          if (last(r.d.c) > ma5) return `Closed at ${usd(last(r.d.c))}, above its ${prm.exitMaDays}-day average (${usd(ma5)}): bounce done, take it (${pctf(p.pnlPct)}).`;
        }
        if (held >= prm.maxHoldDays) return `Time stop: held ${held} trading days without a bounce (${pctf(p.pnlPct)}).`;
        return null;
      },
      prm.slots
    );
  },

  async gurus(f) {
    const buys = await M.superinvestorBuys();
    const seen = new Set<string>();
    const uniq = buys
      .sort((a, b) => b.buys - a.buys || b.pct - a.pct)
      .filter((b) => {
        const k = b.name.replace(/\s+(CL|Class)\s+\w+\.?$/i, "").toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    const q = await M.quotes(uniq.slice(0, prm.topN * 2).map((b) => b.symbol));
    const ok = uniq.filter((b) => q[b.symbol]?.type === "EQUITY" || q[b.symbol]?.type === "ETF");
    const picks = await takeClean(ok, prm.topN, 99);
    saveScreen(f.id, {
      asOf: TODAY, title: "Most bought by superinvestors last quarter", columns: ["# buying", "Avg % of their portfolio"],
      rows: uniq.slice(0, 25).map((b) => ({ symbol: b.symbol, name: b.name, cells: [String(b.buys), b.pct.toFixed(2) + "%"], picked: picks.includes(b) })),
    });
    return rebalance(
      f,
      picks.map((b, i) => ({ symbol: b.symbol, weight: 1 / picks.length, signal: `Bought by ${b.buys} tracked superinvestors in the latest 13F quarter (#${i + 1} most bought on Dataroma).` })),
      () => `No longer among the ${prm.topN} stocks superinvestors bought most in the latest 13F quarter.`
    );
  },

  async sa(f) {
    const filing = await M.latest13F(2045724);
    // Holdings a 13F can't show (private stakes, pre-IPO shares), pinned from the fund's own investor letters.
    // Bump the tag when this list changes so the fund rebalances without waiting for a new 13F.
    const PINNED = [
      { symbol: "ANT", name: "Anthropic, PBC", weight: 0.25, why: "SALP's largest position per its Q3 2026 investor letter (Letter 5): bought privately at ~$60B, 'highly bullish at the IPO price'. Private shares never show up on a 13F, so it's pinned at 25% (the letter gives no exact size)." },
    ];
    const PIN_TAG = "pin:ANT25";
    const filingKey = `${filing.accession}+${PIN_TAG}`;
    if (curState.filing === filingKey && !FORCE) {
      console.log(`  no new 13F (latest ${filing.period}, filed ${filing.filed})`);
      return false;
    }
    const map = await M.cusipTickers([...new Set(filing.holdings.map((h) => h.cusip))]);
    for (const h of filing.holdings) if (!map[h.cusip]) map[h.cusip] = (await M.tickerByName(h.name)) ?? "";
    const agg = new Map<string, { symbol: string; name: string; value: number; calls: number; shares: number }>();
    const total = filing.holdings.reduce((a, h) => a + h.value, 0);
    for (const h of filing.holdings) {
      if (h.putCall === "Put" || !map[h.cusip]) continue;
      const a = agg.get(map[h.cusip]) ?? { symbol: map[h.cusip], name: h.name, value: 0, calls: 0, shares: 0 };
      a.value += h.value;
      if (h.putCall === "Call") a.calls += h.value;
      else a.shares += h.value;
      agg.set(a.symbol, a);
    }
    const all = [...agg.values()].sort((a, b) => b.value - a.value);
    const ok = await takeClean(all.filter((r) => !PINNED.some((p) => p.symbol === r.symbol)), 99, 99);
    const sum = ok.reduce((a, r) => a + r.value, 0);
    const pins: typeof PINNED = [];
    for (const p of PINNED) if (await tradeable(p.symbol, 5)) pins.push(p);
    const rest = 1 - pins.reduce((a, p) => a + p.weight, 0);
    const how = (r: { calls: number; shares: number }) => (r.calls && r.shares ? `${Math.round((r.calls / (r.calls + r.shares)) * 100)}% via calls` : r.calls ? "via call options" : "shares");
    const puts = filing.holdings.filter((h) => h.putCall === "Put").reduce((a, h) => a + h.value, 0);
    saveScreen(f.id, {
      asOf: TODAY, title: `${filing.fund} 13F for the quarter ending ${filing.period} (filed ${filing.filed}), ${bn(total)} reported${puts ? `, ${bn(puts)} in puts ignored` : ""}`,
      columns: ["13F value", "% of 13F", "Held as", "Our weight"],
      rows: [
        ...pins.map((p) => ({ symbol: p.symbol, name: p.name, cells: ["not on 13F", "private stake", "investor letter", (p.weight * 100).toFixed(1) + "%"], picked: true })),
        ...all.map((r) => ({ symbol: r.symbol, name: r.name, cells: [bn(r.value), ((r.value / total) * 100).toFixed(1) + "%", how(r), ok.includes(r) ? ((rest * r.value / sum) * 100).toFixed(1) + "%" : "skipped (no clean price data)"], picked: ok.includes(r) })),
      ],
    });
    stateExtra = { filing: filingKey };
    return rebalance(
      f,
      [
        ...pins.map((p) => ({ symbol: p.symbol, weight: p.weight, signal: `${p.why} Copied at ${(p.weight * 100).toFixed(0)}% of this fund.` })),
        ...ok.map((r) => ({ symbol: r.symbol, weight: (rest * r.value) / sum, signal: `${((r.value / total) * 100).toFixed(1)}% of Situational Awareness's ${filing.period} 13F (${bn(r.value)}, ${how(r)}). Copied at ${((rest * r.value / sum) * 100).toFixed(1)}% of this fund (13F names share the ${(rest * 100).toFixed(0)}% left after pinned private stakes).` })),
      ],
      () => `Situational Awareness no longer reports it in its ${filing.period} 13F (filed ${filing.filed}).`
    );
  },

  async consensus(f) {
    const rows = await M.superinvestorConsensus();
    const merged = new Map<string, { symbol: string; name: string; owners: number; score: number }>();
    for (const r of rows) {
      const k = r.name.replace(/\s+(CL|Class)\s+\w+\.?$/i, "").toLowerCase();
      const m = merged.get(k);
      if (!m) merged.set(k, { symbol: r.symbol === "BRK-A" ? "BRK-B" : r.symbol, name: r.name.replace(/\s+(CL|Class)\s+\w+\.?$/i, ""), owners: r.owners, score: r.owners * r.pct });
      else {
        m.owners = Math.max(m.owners, r.owners);
        m.score += r.owners * r.pct;
      }
    }
    const list = [...merged.values()].sort((a, b) => b.owners - a.owners || b.score - a.score);
    const picks = await takeClean(list, prm.topN, 99);
    const sum = picks.reduce((a, r) => a + r.score, 0);
    saveScreen(f.id, {
      asOf: TODAY, title: "Most widely held across ~80 superinvestor 13Fs", columns: ["Owners", "Our weight"],
      rows: list.slice(0, 30).map((r) => ({ symbol: r.symbol, name: r.name, cells: [String(r.owners), picks.includes(r) ? ((r.score / sum) * 100).toFixed(1) + "%" : "—"], picked: picks.includes(r) })),
    });
    return rebalance(
      f,
      picks.map((r, i) => ({ symbol: r.symbol, weight: r.score / sum, signal: `Held by ${r.owners} of ~80 tracked superinvestors (#${i + 1} most widely held). Weighted ${((r.score / sum) * 100).toFixed(1)}% by owners × their average position size.` })),
      () => `No longer among the ${prm.topN} stocks most widely held by superinvestors.`
    );
  },

  async insiders(f) {
    spySessions = (await M.daily("SPY", "1y"))!.t;
    const rows = await M.clusterBuys();
    const agg = new Map<string, M.ClusterBuy>();
    for (const r of rows) {
      const a = agg.get(r.symbol);
      if (!a) agg.set(r.symbol, { ...r });
      else {
        a.value += r.value;
        a.insiders = Math.max(a.insiders, r.insiders);
        if (r.filed > a.filed) a.filed = r.filed;
      }
    }
    const list = [...agg.values()].filter((r) => r.value >= prm.minValueK * 1e3 && r.price >= 5).sort((a, b) => b.value - a.value);
    const q = await M.quotes(list.map((r) => r.symbol));
    const ok = list.filter((r) => !/\bfund\b/i.test(r.name) && q[r.symbol]?.type === "EQUITY" && q[r.symbol].marketCap >= prm.minCapM * 1e6 && q[r.symbol].price >= 5);
    saveScreen(f.id, {
      asOf: TODAY, title: `${ok.length} cluster buys pass the filters (last ~30 days of filings)`, columns: ["Insiders", "Bought", "Mkt cap", "Filed"],
      rows: ok.slice(0, 25).map((r) => ({ symbol: r.symbol, name: r.name, cells: [String(r.insiders), bn(r.value), bn(q[r.symbol].marketCap), r.filed], picked: false })),
    });
    return slots(
      f,
      (await takeClean(ok, prm.slots, 99)).map((r) => ({ symbol: r.symbol, weight: 0.1, signal: `${r.insiders} insiders bought ${bn(r.value)} of their own stock on the open market around ${usd(r.price)} (filed ${r.filed}; ${r.name}, ${bn(q[r.symbol].marketCap)} market cap). Holding ${prm.holdDays} trading days.` })),
      (p) => {
        const held = spySessions.filter((t) => t >= p.openedAt - 6 * 3600e3).length;
        return held >= prm.holdDays ? `${prm.holdDays}-day holding period is up (${held} trading days, ${pctf(p.pnlPct)}); freeing the slot for a newer cluster buy.` : null;
      },
      prm.slots
    );
  },
};

// ---------- main ----------
(async () => {
  for (const fund of FUNDS) {
    if (fund.kind !== "quant" || (ONLY && !ONLY.includes(fund.id))) continue;
    mkdirSync(dir(fund.id), { recursive: true });
    const sp = join(dir(fund.id), "state.json");
    const st = readJson<State>(sp, {});
    curState = st;
    stateExtra = {};
    const dk = loadDesk(fund.id);
    if (st.deskVersion === undefined && dk) st.deskVersion = dk.version; // first run with a desk: adopt it without a rebalance
    // an exclusion hit a holding: run now, whatever the calendar says
    const hit = excl.size > 0 && (await computeBook(readJson<Order[]>(join(dir(fund.id), "orders.json"), []))).positions.some((p) => excl.has(p.symbol));
    if (!hit && !due(fund, st)) {
      console.log(`${fund.name}: not due (last rebalance ${st.lastRebalance})`);
      continue;
    }
    console.log(`${fund.name}:`);
    try {
      const traded = await STRATS[fund.id](fund);
      writeJson(sp, { ...st, ...(traded ? stateExtra : {}), lastRun: TODAY, ...(traded ? { lastRebalance: TODAY, deskVersion: dk?.version } : {}) });
    } catch (e) {
      console.error(`  FAILED: ${(e as Error).stack}`);
    }
  }
})();
