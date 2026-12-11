// The Kullamägi fund: Kristjan Kullamägi's three setups as he describes them in Market Wizards: The Next
// Generation (Schwager & Coyle, 2026, ch. 1). Notes from the book: data/funds/kullamagi/notes.json.
// Pure rules, no LLM.
//
//   npx tsx scripts/kullamagi.ts scan      every 5 min, 9:40-15:55 ET: entry-day stops, then enter setups that trigger now, at the live price
//   npx tsx scripts/kullamagi.ts nightly   after the close (quant.ts calls this): exits, stop moves, tomorrow's watchlists
//   add --dry to print instead of writing
//
// Setups (all three from the book):
//   episodic pivot   news + gap >= 10% + huge volume, ideally a neglected stock; buy above the opening range high, stop = day's low
//   breakout         top-2% 1/3/6-month leader, 1-3 week tight base; buy above the base high and the first 1-hour high, stop = day's low
//   parabolic short  small cap up 3+ straight days and 300%+; on day 3-5 short below the opening-range low, stop = day's high
// Longs only when QQQ's 10-day MA is above its 20-day and both are rising. Skip any long whose stop is more than 1 ADTR away.
// Risk 0.5% of the fund per trade (0.25% after a hot month near the equity high). Exits: 1/3 off in days 3-5, rest at
// breakeven, then out on a close below the 10-day (extended) or 20-day MA.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { computeBook, type Order, type Book } from "../lib/engine";
import * as M from "./lib/market";
import { resolveParams, activeExclusions, type Desk } from "../lib/desk";

const ROOT = process.cwd();
// KULLA_DIR points the fund at a throwaway copy (tests): every read and write goes there, and test dates work without --dry
const SANDBOX = process.env.KULLA_DIR;
const DIR = SANDBOX ?? join(ROOT, "data", "funds", "kullamagi");
const DRY = process.argv.includes("--dry");
const nyDate = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
// KULLA_TEST_DATE (dry runs only) replays the last session: before the open Yahoo's 1-day intraday chart is still yesterday's
const TEST = DRY || SANDBOX ? process.env.KULLA_TEST_DATE : undefined;
const TODAY = TEST ?? nyDate(Date.now());
const pctf = (x: number, d = 1) => (x >= 0 ? "+" : "") + (x * 100).toFixed(d) + "%";
const usd = (x: number) => "$" + x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const k$ = (x: number) => (x >= 1e9 ? `$${(x / 1e9).toFixed(1)}B` : x >= 1e6 ? `$${(x / 1e6).toFixed(0)}M` : `$${Math.round(x / 1e3)}k`);

// ---------- the rules, in one place ----------
export const R = {
  index: "QQQ",
  risk: 0.005, // of equity per trade ("0.5% or less", p. 32)
  riskHot: 0.0025, // after a +20% month within 2% of the equity high (Schwager/Schwartz, p. 36)
  maxLong: 0.25, // max position size (no margin in this engine)
  maxShort: 0.1, // per parabolic short
  maxGrossShort: 0.3,
  maxPositions: 15,
  maxNewPerRun: 3,
  ep: { minUp: 0.1, minGap: 0.1, maxPriorMonth: 0.3, minPrice: 3, minCap: 2e8, minDollarVol: 2e7 },
  breakout: { topPct: 0.02, minBase: 5, maxBase: 15, maxRangeAdtr: 2.5, minPrice: 5, minCap: 3e8, keep: 60 },
  parabolic: { minRun: 3.0, watchRun: 1.0, minStreak: 2, maxDay: 5, minDollarVol: 5e6 },
  extendedAdtr: 2, // > 2 ADTRs above the 20-day = extended, trail on the 10-day
  regime: 2, // market filter for longs: 2 = 10d > 20d and both rising (the book), 1 = 10d > 20d, 0 = off
};

// The research desk (data/funds/kullamagi/desk.json, lib/desk.ts) can retune these within bounds, and veto names on news.
const DESK: Desk | null = existsSync(join(DIR, "desk.json")) ? JSON.parse(readFileSync(join(DIR, "desk.json"), "utf8")) : null;
{
  const p = resolveParams("kullamagi", DESK);
  Object.assign(R, { risk: p.risk, riskHot: p.risk / 2, regime: p.regime, maxNewPerRun: p.maxNewPerRun });
  R.ep.minGap = p.epMinGap;
  R.breakout.maxRangeAdtr = p.breakoutMaxRangeAdtr;
  R.breakout.topPct = p.breakoutTopPct;
  R.parabolic.minRun = p.parabolicMinRun;
}
const EXCL = new Map(activeExclusions(DESK, TODAY).map((e) => [e.symbol, e.why]));

// ---------- data ----------
type OHLCV = { date: string[]; t: number[]; o: number[]; h: number[]; l: number[]; c: number[]; v: number[]; price: number; name: string };
async function chart(sym: string, range: string, interval = "1d"): Promise<OHLCV | null> {
  for (let k = 0; k < 3; k++) {
    try {
      const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=${interval}&range=${range}&includePrePost=false`, { headers: M.UA });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(String(r.status));
      const res = (await r.json()).chart.result?.[0];
      if (!res?.timestamp) return null;
      const q = res.indicators.quote[0];
      const out: OHLCV = { date: [], t: [], o: [], h: [], l: [], c: [], v: [], price: res.meta.regularMarketPrice, name: M.cleanName(res.meta.longName ?? res.meta.shortName ?? sym) };
      res.timestamp.forEach((ts: number, i: number) => {
        if (q.open[i] == null || q.close[i] == null || q.high[i] == null || q.low[i] == null) return;
        out.t.push(ts * 1000);
        out.date.push(nyDate(ts * 1000));
        out.o.push(q.open[i]);
        out.h.push(q.high[i]);
        out.l.push(q.low[i]);
        out.c.push(q.close[i]);
        out.v.push(q.volume[i] ?? 0);
      });
      return out;
    } catch {
      await new Promise((res) => setTimeout(res, 700 * (k + 1)));
    }
  }
  return null;
}
/** Daily bars, cached for the day: the 5-minute scan only uses completed sessions, which don't change intraday. */
const CACHE = join(ROOT, "scripts", ".cache", "kulla");
async function dailyCached(sym: string, range: string): Promise<OHLCV | null> {
  if (TEST) return chart(sym, range);
  const f = join(CACHE, `${TODAY}_${sym}_${range}.json`);
  if (existsSync(f)) return JSON.parse(readFileSync(f, "utf8"));
  const b = await chart(sym, range);
  if (b) { mkdirSync(CACHE, { recursive: true }); writeFileSync(f, JSON.stringify(b)); }
  return b;
}
function pruneCache() {
  if (!existsSync(CACHE)) return;
  for (const f of readdirSync(CACHE)) if (!f.startsWith(TODAY)) rmSync(join(CACHE, f), { force: true });
}
/** Daily bars of completed sessions only (drops today's bar while the market is open). */
const completed = (b: OHLCV, live: boolean): OHLCV => {
  if (!live || b.date.at(-1) !== TODAY) return b;
  const cut = <T>(a: T[]) => a.slice(0, -1);
  return { ...b, date: cut(b.date), t: cut(b.t), o: cut(b.o), h: cut(b.h), l: cut(b.l), c: cut(b.c), v: cut(b.v) };
};
const sma = (x: number[], n: number, end = x.length) => (end < n ? NaN : x.slice(end - n, end).reduce((a, b) => a + b, 0) / n);
/** Average daily true range over the last n sessions (p. 23-24). */
function adtr(b: OHLCV, n = 20) {
  const k = b.c.length;
  if (k < n + 1) return NaN;
  let s = 0;
  for (let i = k - n; i < k; i++) s += Math.max(b.h[i], b.c[i - 1]) - Math.min(b.l[i], b.c[i - 1]);
  return s / n;
}

type Row = { symbol: string; name: string; price: number; pct: number; volume: number; cap: number; sector: string; industry: string };
async function nasdaq(): Promise<Row[]> {
  const r = await fetch("https://api.nasdaq.com/api/screener/stocks?tableonly=true&limit=10000&download=true", { headers: { ...M.UA, Accept: "application/json" } });
  const rows = (await r.json())?.data?.rows ?? [];
  if (rows.length < 5000) throw new Error(`Nasdaq screener returned ${rows.length} rows; refusing to scan a partial market`);
  const num = (s: string) => Number(String(s ?? "").replace(/[$,%]/g, "")) || 0;
  return rows
    .map((x: Record<string, string>) => ({ symbol: x.symbol?.trim(), name: M.cleanName(x.name ?? ""), price: num(x.lastsale), pct: num(x.pctchange) / 100, volume: num(x.volume), cap: num(x.marketCap), sector: x.sector ?? "", industry: x.industry ?? "" }))
    .filter((x: Row) => /^[A-Z]{1,5}$/.test(x.symbol) && !/warrant|\bunits?\b|\brights?\b|preferred|notes due|acquisition corp/i.test(x.name));
}

/** Today's US gainers, live, from Yahoo's screener. The Nasdaq screener can lag by a session early in the day. */
async function liveGainers(minPct: number, minCap: number): Promise<Row[]> {
  try {
    const c = await fetch("https://fc.yahoo.com", { headers: M.UA, redirect: "manual" });
    const cookie = c.headers.getSetCookie().map((x) => x.split(";")[0]).join("; ");
    const crumb = await (await fetch("https://query1.finance.yahoo.com/v1/test/getcrumb", { headers: { ...M.UA, cookie } })).text();
    if (!crumb || crumb.length > 40) throw new Error("no crumb");
    const out: Row[] = [];
    for (let offset = 0; offset < 1000; offset += 250) {
      const body = {
        offset, size: 250, sortField: "percentchange", sortType: "DESC", quoteType: "EQUITY", userId: "", userIdType: "guid",
        query: { operator: "AND", operands: [{ operator: "GT", operands: ["percentchange", minPct * 100] }, { operator: "EQ", operands: ["region", "us"] }, { operator: "GT", operands: ["intradaymarketcap", minCap] }] },
      };
      const r = await fetch(`https://query1.finance.yahoo.com/v1/finance/screener?crumb=${encodeURIComponent(crumb)}&lang=en-US&region=US`, { method: "POST", headers: { ...M.UA, cookie, "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const res = (await r.json())?.finance?.result?.[0];
      const quotes = res?.quotes ?? [];
      for (const q of quotes) {
        if (!/^(NMS|NGM|NCM|NYQ|ASE|PCX|BTS)$/.test(q.exchange ?? "")) continue; // listed stocks only, no OTC
        out.push({ symbol: q.symbol, name: M.cleanName(q.longName ?? q.shortName ?? q.symbol), price: q.regularMarketPrice, pct: (q.regularMarketChangePercent ?? 0) / 100, volume: q.regularMarketVolume ?? 0, cap: q.marketCap ?? 0, sector: "", industry: "" });
      }
      if (quotes.length < 250 || offset + 250 >= (res?.total ?? 0)) break;
    }
    return out.filter((x) => /^[A-Z]{1,5}$/.test(x.symbol) && !/warrant|\bunits?\b|\brights?\b|preferred|acquisition corp/i.test(x.name));
  } catch (e) {
    console.log(`Yahoo screener failed (${e}); using the Nasdaq screener only`);
    return [];
  }
}

/** Last night's closes for every stock (nightly writes them). Nasdaq's pctchange can still be measured from two days
 *  ago in the first part of the session, so the scan computes today's move itself and takes the larger of the two. */
const CLOSES = SANDBOX ? join(SANDBOX, "closes.json") : join(ROOT, "scripts", ".cache", "kulla-closes.json");
function todaysMove(rows: Row[]): Row[] {
  const c = readJson<{ date: string; closes: Record<string, number> }>(CLOSES, { date: "", closes: {} });
  if (!c.date || c.date >= TODAY) return rows;
  return rows.map((r) => (c.closes[r.symbol] > 0 ? { ...r, pct: Math.max(r.pct, r.price / c.closes[r.symbol] - 1) } : r));
}

/** A news item about this ticker in the last `hours` (the EP's catalyst, p. 21). */
async function news(sym: string, hours = 36): Promise<{ title: string; url: string; ageH: number } | null> {
  try {
    const r = await fetch(`https://query1.finance.yahoo.com/v1/finance/search?q=${sym}&newsCount=10&quotesCount=0`, { headers: M.UA });
    const j = await r.json();
    for (const n of j.news ?? []) {
      const ageH = (Date.now() / 1000 - n.providerPublishTime) / 3600;
      if (ageH <= hours && (n.relatedTickers ?? []).includes(sym)) return { title: M.cleanName(n.title).slice(0, 140), url: n.link, ageH };
    }
  } catch {}
  return null;
}

/** Today's intraday picture from 5-minute bars: open, opening range, day high/low, volume so far.
 *  Opening range (p. 21): the first 5-minute bar until 10:30, the first hour after that. */
async function intraday(sym: string) {
  const b = await chart(sym, "1d", "5m");
  if (!b || !b.t.length || b.date[0] !== TODAY) return null;
  const start = b.t[0];
  const minutes = (Date.now() - start) / 60e3;
  const fh = b.t.map((t, i) => i).filter((i) => b.t[i] < start + 60 * 60e3);
  const firstHour = minutes >= 60 || Boolean(TEST && TEST !== nyDate(Date.now())); // replays of past days see the whole first hour
  return {
    orHigh: firstHour ? Math.max(...fh.map((i) => b.h[i])) : b.h[0],
    orLow: firstHour ? Math.min(...fh.map((i) => b.l[i])) : b.l[0],
    orName: firstHour ? "first 1-hour" : "first 5-minute",
    open: b.o[0],
    price: b.price,
    hod: Math.max(...b.h, b.price),
    lod: Math.min(...b.l, b.price),
    volume: b.v.reduce((a, x) => a + x, 0),
    minutes,
    staleMin: (Date.now() - b.t.at(-1)!) / 60e3, // minutes since the last 5-minute bar started
  };
}

/** Market filter (p. 24-25): 10-day and 20-day MAs of the index both rising = uptrend; 10 below 20 = downtrend. */
function regime(b: OHLCV) {
  const n = b.c.length;
  const s10 = sma(b.c, 10), s20 = sma(b.c, 20), p10 = sma(b.c, 10, n - 1), p20 = sma(b.c, 20, n - 1);
  const state = s10 > s20 && s10 > p10 && s20 > p20 ? "uptrend" : s10 > s20 ? "caution" : "downtrend";
  const text =
    state === "uptrend" ? "both rising with the 10 above the 20: uptrend, longs allowed"
    : state === "caution" ? `10 above 20 but ${s10 <= p10 ? "the 10-day turned down" : "the 20-day is still falling"}: caution, no new longs`
    : "10 below 20: downtrend, no new longs (only parabolic shorts)";
  return { state, s10, s20, text: `${R.index} 10-day MA ${s10.toFixed(2)}, 20-day ${s20.toFixed(2)}; ${text}.`, tenTurnedDown: s10 <= p10 };
}

function riskPct(book: Book) {
  const eq = book.curve.map((p) => p.equity);
  if (eq.length < 22) return R.risk;
  const peak = Math.max(...eq), now = eq.at(-1)!, ago = eq.at(-22)!;
  return now >= 0.98 * peak && now / ago >= 1.2 ? R.riskHot : R.risk;
}

// ---------- ledger ----------
const P = { orders: join(DIR, "orders.json"), journal: join(DIR, "journal.json"), screen: join(DIR, "screen.json"), watch: join(DIR, "watch.json") };
const readJson = <T>(p: string, d: T): T => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : d);
const writeJson = (p: string, v: unknown) => { if (!DRY) writeFileSync(p, JSON.stringify(v, null, 2) + "\n"); };
type Watch = {
  asOf: string;
  breakouts: { symbol: string; name: string; pivot: number; base: number; days: number; rangeAdtr: number; volRatio: number; r21: number; r63: number; r126: number }[];
  parabolics: { symbol: string; name: string; streak: number; baseClose: number; runHigh: number; gain: number }[];
};

function append(ledger: Order[], orders: Partial<Order>[], now: string) {
  let next = Math.max(0, ...ledger.map((o) => Number(o.id))) + 1;
  const ids: string[] = [];
  for (const o of orders) {
    if (!/^[A-Z0-9.\-]{1,10}$/.test(o.symbol ?? "")) throw new Error(`bad symbol ${o.symbol}`);
    const id = String(next++).padStart(3, "0");
    const parent = o.parent?.startsWith("#") ? ids[Number(o.parent.slice(1))] : o.parent;
    ledger.push({ type: "market", ...o, parent, id, placedAt: now, reason: (o.reason ?? "").replace(/[\u0000-\u001f]/g, " ").slice(0, 700) } as Order);
    ids.push(id);
  }
}
function journal(title: string, body: string[]) {
  writeJson(P.journal, [...readJson<unknown[]>(P.journal, []), { date: TODAY, title, body }]);
}

// ---------- intraday scan: entries ----------
type Cand = { symbol: string; setup: "episodic-pivot" | "breakout" | "parabolic-short"; price: number; stop: number; rank: number; why: string };

export async function scan() {
  const nowNY = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
  const mins = nowNY.getHours() * 60 + nowNY.getMinutes();
  if (!TEST && (nowNY.getDay() === 0 || nowNY.getDay() === 6 || mins < 9 * 60 + 40 || mins > 15 * 60 + 55)) return void console.log("outside the scan window (9:40-15:55 ET, weekdays)");
  pruneCache();
  const qi = await intraday(R.index);
  if (!qi) return void console.log("no session today (holiday?)");
  if (!TEST && qi.staleMin > 15) return void console.log(`market closed (last ${R.index} bar ${qi.staleMin.toFixed(0)} min old; early close?)`);
  const qd = await dailyCached(R.index, "6mo");
  if (!qd) throw new Error("no index data");
  const reg = regime(completed(qd, true));
  console.log(reg.text);

  const ledger = readJson<Order[]>(P.orders, []);
  const now = new Date().toISOString();
  const hhmm = nowNY.toTimeString().slice(0, 5);

  // Entry-day stops, live. The engine only activates a stop the session after it's placed, so for positions opened
  // today this scan is the stop: if today's low (high, for a short) went through it, exit at the stop price.
  const book0 = await computeBook(ledger);
  const exits: Partial<Order>[] = [];
  for (const p of book0.positions) {
    const entry = [...book0.orders].reverse().find((s) => s.symbol === p.symbol && s.status === "filled" && (s.side === "buy" || s.side === "short"));
    if (!entry?.fill || nyDate(entry.fill.at) !== TODAY) continue;
    const stopOrd = book0.orders.find((s) => s.parent === entry.id && s.type === "stop" && s.status === "pending");
    if (!stopOrd?.stop) continue;
    const id = await intraday(p.symbol);
    if (!id) continue;
    const long = p.qty > 0;
    if (long ? !(id.lod < stopOrd.stop) : !(id.hod > stopOrd.stop)) continue;
    exits.push({
      symbol: p.symbol, side: long ? "sell" : "cover", type: "market", qty: "all", fillPrice: stopOrd.stop, filledAt: now, tags: [...(entry.tags ?? []), "stopped"],
      reason: `Stopped out on the entry day: the ${long ? "low" : "high"} (${usd(long ? id.lod : id.hod)}) went through the stop at ${usd(stopOrd.stop)} (the day's ${long ? "low" : "high"} at entry). Out at the stop, as he would be.`,
    });
    const o = ledger.find((x) => x.id === stopOrd.id);
    if (o && !o.cancelledAt) o.cancelledAt = now;
  }
  if (exits.length) {
    append(ledger, exits, now);
    writeJson(P.orders, ledger);
    journal(`${hhmm} stopped out: ${exits.map((o) => o.symbol).join(", ")}`, exits.map((o) => `${o.symbol}: ${o.reason}`));
    for (const o of exits) console.log(`  stopped out ${o.symbol}`);
  }

  const book = exits.length ? await computeBook(ledger) : book0;
  const risk = riskPct(book);
  const held = new Set(book.positions.map((p) => p.symbol));
  const touchedToday = new Set(ledger.filter((o) => nyDate(Date.parse(o.placedAt)) === TODAY).map((o) => o.symbol));
  const watch = readJson<Watch>(P.watch, { asOf: "", breakouts: [], parabolics: [] });
  const cands: Cand[] = [];
  const skip: string[] = [];
  const longsOk = R.regime === 0 || reg.state === "uptrend" || (R.regime === 1 && reg.state === "caution") || Boolean(TEST && process.env.KULLA_FORCE_LONGS); // test hook: dry replays only
  if (longsOk && reg.state !== "uptrend") console.log(`  desk market filter = ${R.regime}: longs allowed anyway`);
  const volNeed = (m: number) => (m <= 30 ? 0.5 : m <= 90 ? 1 : m <= 210 ? 2 : 3); // x the 50-day average, by time of day

  // Setup 1: episodic pivots
  if (longsOk) {
    const nq = todaysMove(await nasdaq());
    const bySym = new Map(nq.map((r) => [r.symbol, r]));
    const live = await liveGainers(R.ep.minUp, R.ep.minCap);
    // live Yahoo rows win (current price and volume); Nasdaq supplies the sector, and catches anything Yahoo missed
    const merged = new Map(nq.map((r) => [r.symbol, r]));
    for (const y of live) { const n = bySym.get(y.symbol); merged.set(y.symbol, { ...y, sector: n?.sector ?? "", industry: n?.industry ?? "", name: n?.name || y.name }); }
    const rows = [...merged.values()].filter(
      (r) => r.pct >= R.ep.minUp && r.price >= R.ep.minPrice && r.cap >= R.ep.minCap && r.price * r.volume >= R.ep.minDollarVol && !/utilit|real estate/i.test(r.sector + " " + r.industry) && !held.has(r.symbol) && !touchedToday.has(r.symbol)
    );
    rows.sort((a, b) => b.pct - a.pct);
    console.log(`EP scan: ${rows.length} stocks up 10%+ with size and liquidity (${live.length} live from Yahoo)`);
    await M.pool(rows.slice(0, 80), 6, async (r) => {
      const [d0, id] = await Promise.all([dailyCached(r.symbol, "1y"), intraday(r.symbol)]);
      if (!d0 || !id) return;
      const d = completed(d0, true);
      const n = d.c.length;
      if (n < 60) return;
      const prev = d.c[n - 1], gap = id.open / prev - 1, adv = sma(d.v, 50), atr = adtr(d), month = prev / d.c[n - 22] - 1;
      const rvol = id.volume / adv;
      const fail = (why: string) => void skip.push(`${r.symbol} EP: ${why}`);
      if (gap < R.ep.minGap) return fail(`gap ${pctf(gap)} < ${pctf(R.ep.minGap, 0)}`);
      if (rvol < volNeed(id.minutes)) return fail(`volume ${rvol.toFixed(1)}x average, needs ${volNeed(id.minutes)}x by now`);
      if (month > R.ep.maxPriorMonth) return fail(`already up ${pctf(month)} in the month before (not neglected)`);
      if (!(id.price > id.orHigh)) return fail(`not above the ${id.orName} high ${usd(id.orHigh)} (at ${usd(id.price)})`);
      if (id.price - id.lod > atr) return fail(`day's low is ${((id.price - id.lod) / atr).toFixed(1)} ADTR away (max 1)`);
      const nw = await news(r.symbol);
      if (!nw) return fail("no news in the last 36h");
      const range6 = Math.max(...d.h.slice(-126)) / Math.min(...d.l.slice(-126)) - 1;
      cands.push({
        symbol: r.symbol, setup: "episodic-pivot", price: id.price, stop: id.lod, rank: rvol * (month < 0.1 ? 1.5 : 1),
        why: `Episodic pivot. ${r.name} gapped ${pctf(gap)} at the open on news ("${nw.title}", ${nw.ageH.toFixed(0)}h ago) and has traded ${rvol.toFixed(1)}x its 50-day average volume so far. It was ${pctf(month)} in the month before the gap (6-month range ${pctf(range6, 0)}). Bought into strength above the ${id.orName} high (${usd(id.orHigh)}) at ${usd(id.price)}; stop at the day's low ${usd(id.lod)}, ${((id.price - id.lod) / atr).toFixed(2)} ADTR away.`,
      });
    });
  }

  // Setup 2: breakouts from last night's watchlist
  if (longsOk) {
    await M.pool(watch.breakouts.filter((w) => !held.has(w.symbol) && !touchedToday.has(w.symbol)), 6, async (w) => {
      const id = await intraday(w.symbol);
      if (!id) return;
      const fail = (why: string) => void skip.push(`${w.symbol} breakout: ${why}`);
      if (!(id.price > w.pivot)) return;
      if (!(id.price > id.orHigh)) return fail(`above the base high ${usd(w.pivot)} but not the ${id.orName} high ${usd(id.orHigh)}`);
      const atr = (w.pivot - w.base) / w.rangeAdtr;
      if (id.price - id.lod > atr) return fail(`day's low is ${((id.price - id.lod) / atr).toFixed(1)} ADTR away (max 1)`);
      cands.push({
        symbol: w.symbol, setup: "breakout", price: id.price, stop: id.lod, rank: 1 / Math.max(0.2, w.volRatio),
        why: `Breakout. ${w.name} is a leader (1M ${pctf(w.r21, 0)}, 3M ${pctf(w.r63, 0)}, 6M ${pctf(w.r126, 0)}, top 2% of US stocks) that spent ${w.days} days in a tight base (${w.rangeAdtr.toFixed(1)} ADTR high-to-low, volume ${(w.volRatio * 100).toFixed(0)}% of its 50-day average). Bought above the base high ${usd(w.pivot)} and the ${id.orName} high ${usd(id.orHigh)} at ${usd(id.price)}; stop at the day's low ${usd(id.lod)}.`,
      });
    });
  }

  // Setup 3: parabolic shorts (any market)
  await M.pool(watch.parabolics.filter((w) => !held.has(w.symbol) && !touchedToday.has(w.symbol)), 6, async (w) => {
    const id = await intraday(w.symbol);
    if (!id) return;
    const day = w.streak + 1;
    const run = Math.max(w.runHigh, id.hod) / w.baseClose - 1;
    const fail = (why: string) => void skip.push(`${w.symbol} parabolic: ${why}`);
    if (day > R.parabolic.maxDay) return fail(`day ${day} of the run (max 5)`);
    if (run < R.parabolic.minRun) return fail(`run is ${pctf(run, 0)}, needs ${pctf(R.parabolic.minRun, 0)}`);
    const top = Math.max(w.runHigh, id.hod);
    if (id.price < 0.6 * top) return fail(`already ${pctf(id.price / top - 1, 0)} off the high ${usd(top)}: the collapse happened without us (or the high was a bad print)`);
    if (!(id.price < id.orLow)) return fail(`no weakness yet: ${usd(id.price)} is above the ${id.orName} low ${usd(id.orLow)}`);
    cands.push({
      symbol: w.symbol, setup: "parabolic-short", price: id.price, stop: id.hod, rank: run,
      why: `Parabolic short. ${w.name} went up ${w.streak} straight days and ${pctf(run, 0)} from ${usd(w.baseClose)} to ${usd(Math.max(w.runHigh, id.hod))}. Today is day ${day}, and it broke below the ${id.orName} low ${usd(id.orLow)}. Shorted at ${usd(id.price)}; stop at the day's high ${usd(id.hod)}.`,
    });
  });

  for (const s of skip) console.log("  skip " + s);
  for (const c of cands.filter((c) => EXCL.has(c.symbol))) console.log(`  skip ${c.symbol}: research desk exclusion (${EXCL.get(c.symbol)})`);
  cands.splice(0, cands.length, ...cands.filter((c) => !EXCL.has(c.symbol)));
  cands.sort((a, b) => b.rank - a.rank);
  const eq = book.equity;
  // longs are paid from cash, but cash includes short-sale proceeds: also cap total longs at equity (no margin)
  let cash = Math.min(book.cash, eq - book.longExposure), shortEx = book.shortExposure, slots = R.maxPositions - book.positions.length;
  const orders: Partial<Order>[] = [];
  for (const c of cands) {
    if (orders.length / 2 >= R.maxNewPerRun || slots <= 0) break;
    const per = Math.abs(c.price - c.stop);
    if (!(per > 0)) continue;
    const isShort = c.setup === "parabolic-short";
    let notional = ((eq * risk) / per) * c.price;
    notional = Math.min(notional, eq * (isShort ? R.maxShort : R.maxLong));
    if (isShort) notional = Math.min(notional, eq * R.maxGrossShort - shortEx);
    else notional = Math.min(notional, cash * 0.995);
    notional = Math.floor(notional);
    if (notional < 500) { console.log(`  no room for ${c.symbol}`); continue; }
    const riskTaken = (notional / c.price) * per / eq;
    const i = orders.length;
    orders.push({
      symbol: c.symbol, side: isShort ? "short" : "buy", type: "market", notional, fillPrice: +c.price.toFixed(4), filledAt: now, tags: [c.setup],
      reason: `${c.why} Size ${k$(notional)} = ${(riskTaken * 100).toFixed(2)}% of the fund at risk.`,
    });
    orders.push({
      symbol: c.symbol, side: isShort ? "cover" : "sell", type: "stop", stop: +c.stop.toFixed(4), qty: "all", parent: `#${i}`, tags: [c.setup, "initial-stop"],
      reason: `Initial stop at the entry day's ${isShort ? "high" : "low"} (${usd(c.stop)}).`,
    });
    slots--;
    if (isShort) shortEx += notional; else cash -= notional;
  }
  if (!orders.length) return void console.log(`no entries (${cands.length} candidates)`);
  append(ledger, orders, now);
  writeJson(P.orders, ledger);
  const entries = orders.filter((o) => o.side === "buy" || o.side === "short");
  journal(`${hhmm} scan: ${entries.map((o) => `${o.side === "short" ? "short" : "bought"} ${o.symbol}`).join(", ")}`, [reg.text, ...entries.map((o) => `${o.symbol}: ${o.reason}`)]);
  for (const o of entries) console.log(`  ${o.side} ${o.symbol} ${k$(o.notional!)}`);
}

// ---------- after the close: exits and watchlists ----------
export async function nightly(watchOnly = false) {
  const qd = await chart(R.index, "6mo");
  if (!qd) throw new Error("no index data");
  const asOf = qd.date.at(-1)!;
  // --watch-only builds watchlists from the last completed session (e.g. before the first open), touches nothing else
  if (watchOnly && asOf === TODAY) throw new Error("--watch-only is for before the open; after the close run nightly");
  if (!watchOnly && asOf !== TODAY) return void console.log(`no session today (last ${R.index} bar ${asOf})`);
  const reg = regime(qd);
  const ledger = readJson<Order[]>(P.orders, []);
  const book = await computeBook(ledger);
  const states = book.orders;
  const orders: Partial<Order>[] = [];
  const cancels: string[] = [];
  const notes: string[] = [];
  const tighten = reg.state !== "uptrend" && book.longExposure > 0.6 * book.equity;

  for (const p of watchOnly ? [] : book.positions) {
    const d = await chart(p.symbol, "6mo");
    if (!d || d.date.at(-1) !== TODAY) { notes.push(`${p.symbol}: no bar for today, left alone.`); continue; }
    const entry = [...states].reverse().find((s) => s.symbol === p.symbol && s.status === "filled" && (s.side === "buy" || s.side === "short"));
    if (!entry?.fill) continue;
    const long = p.qty > 0;
    const entryPx = entry.fill.price;
    const entryDate = nyDate(entry.fill.at);
    const days = d.date.filter((x) => x > entryDate).length; // sessions since the entry day
    const initStop = states.find((s) => s.parent === entry.id && s.type === "stop")?.stop ?? (long ? d.l[d.date.indexOf(entryDate)] : d.h[d.date.indexOf(entryDate)]);
    const active = states.find((s) => s.symbol === p.symbol && s.status === "pending" && s.type === "stop");
    const partial = states.some((s) => s.symbol === p.symbol && s.tags?.includes("partial") && Date.parse(s.placedAt) > Date.parse(entry.placedAt) && s.status !== "cancelled");
    const n = d.c.length, c = d.c[n - 1], h = d.h[n - 1], l = d.l[n - 1];
    const Rr = Math.abs(entryPx - initStop);
    const exitAll = (why: string) => orders.push({ symbol: p.symbol, side: long ? "sell" : "cover", qty: "all", reason: why });
    const moveStop = (to: number, why: string) => {
      if (active) cancels.push(active.id);
      orders.push({ symbol: p.symbol, side: long ? "sell" : "cover", type: "stop", stop: +to.toFixed(4), qty: "all", tags: ["breakeven"], reason: why });
    };

    if (long) {
      const s10 = sma(d.c, 10), s20 = sma(d.c, 20), atr = adtr(d);
      const extended = (c - s20) / atr > R.extendedAdtr;
      const useTen = extended || tighten;
      const ma = useTen ? s10 : s20;
      const maName = useTen ? `10-day MA (${usd(s10)}; ${extended ? "stock is extended, more than 2 ADTR above its 20-day" : "market stalling while heavily long, so trails tighten"})` : `20-day MA (${usd(s20)})`;
      if (days === 0 && active && l < active.stop!) exitAll(`Entry-day stop: the low (${usd(l)}) broke the day's low at entry (${usd(active.stop!)}) after we bought. He'd be out at the stop; the engine can't fill a stop the same day it enters, so we sell at the next open.`);
      else if (days >= 3 && c < ma) exitAll(`Trailing exit: closed at ${usd(c)}, below the ${maName}. ${pctf(c / entryPx - 1)} from entry after ${days} sessions.`);
      else if (!partial && days >= 3 && days <= 5 && (c >= entryPx + Rr || (days === 5 && c > entryPx))) {
        orders.push({ symbol: p.symbol, side: "sell", qty: Math.floor((p.qty / 3) * 1e4) / 1e4, tags: ["partial"], reason: `Partial profit on day ${days}: closed at ${usd(c)}, ${pctf(c / entryPx - 1)} from entry (${(Math.abs(c - entryPx) / Rr).toFixed(1)}R). Selling a third, as he does in the first 3-5 days.` });
        moveStop(entryPx, `Stop on the rest moved to breakeven (${usd(entryPx)}) after the partial; from here it rides until a close below the 10/20-day MA.`);
      } else if (partial && active && active.stop! < entryPx) moveStop(entryPx, `Stop moved up to breakeven (${usd(entryPx)}).`);
    } else {
      const prevHigh = d.h[n - 2];
      if (days === 0 && active && h > active.stop!) exitAll(`Entry-day stop: the high (${usd(h)}) broke the day's high at entry (${usd(active.stop!)}) after we shorted. Covering at the next open (the engine can't fill a same-day stop).`);
      else if (days >= 1 && c > prevHigh) exitAll(`Cover: closed at ${usd(c)}, back above the prior day's high ${usd(prevHigh)}. The collapse stalled. ${pctf(1 - c / entryPx)} on the short.`);
      else if (days >= 10) exitAll(`Cover: 10 sessions is the time limit for a parabolic short. ${pctf(1 - c / entryPx)} on the short.`);
      else {
        if (!partial && c <= entryPx - 2 * Rr) orders.push({ symbol: p.symbol, side: "cover", qty: Math.floor((Math.abs(p.qty) / 2) * 1e4) / 1e4, tags: ["partial"], reason: `Covering half at 2R: closed at ${usd(c)}, ${pctf(1 - c / entryPx)} below the short entry.` });
        if (days >= 1 && c < entryPx && active && active.stop! > entryPx) moveStop(entryPx, `Short is in profit after day one; stop moved to breakeven (${usd(entryPx)}).`);
      }
    }
  }

  // Tomorrow's watchlists
  const rows = await nasdaq();
  if (!watchOnly && !DRY) { mkdirSync(join(CLOSES, ".."), { recursive: true }); writeFileSync(CLOSES, JSON.stringify({ date: TODAY, closes: Object.fromEntries(rows.map((r) => [r.symbol, r.price])) })); }
  const prevWatch = readJson<Watch>(P.watch, { asOf: "", breakouts: [], parabolics: [] });
  const watch: Watch = { asOf, breakouts: [], parabolics: [] };

  // parabolic candidates: today's big gainers plus anything still running from yesterday's list
  const pSyms = new Set([...rows.filter((r) => r.pct >= 0.2 && r.price >= 0.5 && r.price * r.volume >= R.parabolic.minDollarVol).map((r) => r.symbol), ...prevWatch.parabolics.map((w) => w.symbol)]);
  await M.pool([...pSyms], 8, async (s) => {
    const d = await chart(s, "3mo");
    if (!d || d.date.at(-1) !== asOf || d.c.length < 10) return;
    const n = d.c.length;
    let streak = 0;
    while (streak < n - 1 && d.c[n - 1 - streak] > d.c[n - 2 - streak]) streak++;
    if (streak < R.parabolic.minStreak) return;
    const baseClose = d.c[n - 1 - streak];
    // an unadjusted reverse split looks like a 10x+ one-day "run" with no volume behind it: skip those
    if (d.c.slice(n - streak).some((c, i) => c / d.c[n - 1 - streak + i] > 8 && d.v[n - streak + i] < 3 * sma(d.v, 20, n - streak))) return;
    const runHigh = Math.max(...d.h.slice(n - streak));
    const gain = runHigh / baseClose - 1;
    if (gain >= R.parabolic.watchRun) watch.parabolics.push({ symbol: s, name: d.name, streak, baseClose, runHigh, gain });
  });
  watch.parabolics.sort((a, b) => b.gain - a.gain);

  // breakout candidates: top 2% by 1, 3 or 6-month gain, in a 5-15 day tight base
  const uni = rows.filter((r) => r.price >= R.breakout.minPrice && r.cap >= R.breakout.minCap);
  console.log(`breakout universe: ${uni.length} stocks; fetching histories...`);
  const hist = (await M.pool(uni, 12, async (r) => ({ r, d: await chart(r.symbol, "1y") }))).filter((x) => x.d && x.d.c.length >= 130 && x.d.date.at(-1) === asOf) as { r: Row; d: OHLCV }[];
  if (hist.length < uni.length * 0.7) notes.push(`Only ${hist.length} of ${uni.length} price histories loaded; breakout list may be thin.`);
  const ret = (d: OHLCV, k: number) => d.c.at(-1)! / d.c[d.c.length - 1 - k] - 1;
  const leaders = new Set<string>();
  for (const k of [21, 63, 126]) {
    const sorted = [...hist].sort((a, b) => ret(b.d, k) - ret(a.d, k));
    sorted.slice(0, Math.ceil(hist.length * R.breakout.topPct)).forEach((x) => leaders.add(x.r.symbol));
  }
  for (const { r, d } of hist) {
    if (!leaders.has(r.symbol)) continue;
    const n = d.c.length, atr = adtr(d);
    // "a stock in an uptrend that then goes into a sideways consolidation" (p. 24): above a rising 50-day, 20-day above 50-day
    const s50 = sma(d.c, 50);
    if (!(d.c[n - 1] > s50 && sma(d.c, 20) > s50 && s50 > sma(d.c, 50, n - 10))) continue;
    for (let k = R.breakout.maxBase; k >= R.breakout.minBase; k--) {
      const hi = Math.max(...d.h.slice(n - k)), lo = Math.min(...d.l.slice(n - k));
      if ((hi - lo) / atr > R.breakout.maxRangeAdtr) continue;
      watch.breakouts.push({ symbol: r.symbol, name: d.name, pivot: hi, base: lo, days: k, rangeAdtr: (hi - lo) / atr, volRatio: sma(d.v, k) / sma(d.v, 50), r21: ret(d, 21), r63: ret(d, 63), r126: ret(d, 126) });
      break;
    }
  }
  watch.breakouts.sort((a, b) => a.volRatio - b.volRatio);
  watch.breakouts = watch.breakouts.slice(0, R.breakout.keep);
  writeJson(P.watch, watch);

  const held = new Set(book.positions.map((p) => p.symbol));
  writeJson(P.screen, {
    asOf,
    title: `Tomorrow's watchlist: ${watch.breakouts.length} leaders in tight bases, ${watch.parabolics.length} multi-day runners (episodic pivots are found live each morning). ${reg.text}`,
    columns: ["Setup", "Triggers on", "Why it's here"],
    rows: [
      ...watch.parabolics.slice(0, 15).map((w) => ({
        symbol: w.symbol, name: w.name, picked: held.has(w.symbol),
        cells: ["Parabolic short", `day ${w.streak + 1}: a break below the first-hour low${w.gain < R.parabolic.minRun ? `, if the run reaches +300% (now ${pctf(w.gain, 0)})` : ""}`, `${w.streak} straight up days, ${pctf(w.gain, 0)} from ${usd(w.baseClose)}`],
      })),
      ...watch.breakouts.slice(0, 30).map((w) => ({
        symbol: w.symbol, name: w.name, picked: held.has(w.symbol),
        cells: ["Breakout", `above ${usd(w.pivot)} and the first-hour high`, `${w.days}-day base, ${w.rangeAdtr.toFixed(1)} ADTR tall, volume ${(w.volRatio * 100).toFixed(0)}% of avg; 1M ${pctf(w.r21, 0)} / 3M ${pctf(w.r63, 0)} / 6M ${pctf(w.r126, 0)}`],
      })),
    ],
  });

  if (watchOnly) return void console.log(`  watchlists as of ${asOf}: ${watch.breakouts.length} breakouts, ${watch.parabolics.length} parabolics`);
  const now = new Date().toISOString();
  if (cancels.length) for (const o of ledger) if (cancels.includes(o.id) && !o.cancelledAt) o.cancelledAt = now;
  if (orders.length) append(ledger, orders, now);
  if (orders.length || cancels.length) writeJson(P.orders, ledger);
  const exits = orders.filter((o) => o.type !== "stop");
  journal(exits.length ? `After the close: ${exits.map((o) => `${o.side} ${o.qty === "all" ? "" : "part of "}${o.symbol}`).join(", ")}` : "After the close: no exits", [
    `Equity ${usd(book.equity)} (${pctf(book.ret)} vs SPY ${pctf(book.benchRet)}), ${book.positions.length} open position${book.positions.length === 1 ? "" : "s"}. ${reg.text}`,
    ...orders.map((o) => `${o.symbol}: ${o.reason}`),
    ...notes,
    `Watchlist for tomorrow: ${watch.breakouts.length} breakout candidates${watch.breakouts.length ? ` (${watch.breakouts.slice(0, 6).map((w) => w.symbol).join(", ")}...)` : ""}, ${watch.parabolics.length} parabolic runners${watch.parabolics.length ? ` (${watch.parabolics.slice(0, 5).map((w) => `${w.symbol} ${pctf(w.gain, 0)}`).join(", ")})` : ""}.`,
  ]);
  console.log(`  ${orders.length} orders, ${cancels.length} cancels, ${watch.breakouts.length} breakouts, ${watch.parabolics.length} parabolics`);
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/kullamagi.ts")) {
  mkdirSync(DIR, { recursive: true });
  const mode = process.argv[2];
  (mode === "scan" ? scan() : mode === "nightly" ? nightly(process.argv.includes("--watch-only")) : Promise.reject(new Error("usage: kullamagi.ts scan|nightly [--dry]"))).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
