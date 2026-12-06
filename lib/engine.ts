// Paper-trading engine. No database: orders live in data/orders.json (committed to git,
// so every order carries a public timestamp). Fills are resolved deterministically from
// real daily OHLC bars every time the page renders.
//
// Sides: buy / sell (longs), short / cover (shorts). Options are OCC symbols
// (e.g. QQQ261218P00640000), priced from their own real bars, 100x multiplier,
// settled at intrinsic value from the underlying's close on expiry.
//
//   market -> fills at the open of the first session after placement
//             (or at fillPrice/filledAt when recorded live during market hours)
//   limit  -> buy/cover when the day's low touches it, sell/short when the high does
//             (at the open if it gapped through)
//   stop   -> sell when the low touches it, buy/cover when the high does
import ordersJson from "@/data/orders.json";
import { getBars, type Bars } from "./yahoo";

export const START_CASH = 100_000;
export const BENCHMARK = "SPY";

export type Side = "buy" | "sell" | "short" | "cover";
export type Kind = "stock" | "option";

export type Thesis = {
  summary: string;
  whyNow: string;
  target: number;
  horizon: string;
  catalysts: string[];
  risks: string[];
  conviction: number; // 1-5
};

// The written justification for a trade: what the company is, why it was bought/sold, what could go wrong.
export type Why = { headline: string; reasoning: string[]; risks: string[]; sources?: { title: string; url: string }[]; by?: string };

export type Order = {
  id: string;
  placedAt: string;
  symbol: string;
  side: Side;
  type: "market" | "limit" | "stop";
  notional?: number; // buy/short: dollars to deploy
  qty?: number | "all"; // shares/contracts; "all" closes the position
  limit?: number;
  stop?: number;
  parent?: string; // only active once this order has filled
  fillPrice?: number;
  filledAt?: string;
  cancelledAt?: string;
  reason?: string; // the decision, in plain words
  why?: Why; // longer justification (scripts/justify.ts or Claude's session)
  thesis?: Thesis;
  tags?: string[]; // playbook entries this trade belongs to (Argus scorecard attribution)
};

export type Fill = { orderId: string; symbol: string; side: Side | "expire"; qty: number; price: number; at: number; realized?: number };
export type OrderState = Order & { status: "pending" | "filled" | "cancelled" | "skipped"; fill?: Fill };

export type OptionInfo = { underlying: string; expiry: string; right: "C" | "P"; strike: number };

export type Position = {
  symbol: string;
  label: string;
  name: string;
  kind: Kind;
  option?: OptionInfo;
  qty: number; // negative = short
  avgCost: number;
  last: number;
  prevClose: number;
  value: number; // signed market value
  pnl: number;
  pnlPct: number;
  dayPct: number;
  weight: number; // |value| / equity
  thesis?: Thesis;
  stop?: number;
  target?: number;
  openedAt: number;
};

export type Point = { t: number; equity: number; bench: number };

export type Book = {
  asOf: number;
  marketState: string;
  cash: number;
  equity: number;
  ret: number;
  benchRet: number;
  benchQty: number;
  dayPnl: number;
  realized: number;
  longExposure: number;
  shortExposure: number;
  positions: Position[];
  orders: OrderState[];
  fills: Fill[];
  curve: Point[];
  started: number | null;
  quotes: Record<string, { last: number; prevClose: number; name: string }>;
};

const OCC = /^([A-Z.]{1,6})(\d{2})(\d{2})(\d{2})([CP])(\d{8})$/;
export function parseOption(sym: string): OptionInfo | undefined {
  const m = OCC.exec(sym);
  if (!m) return;
  return { underlying: m[1], expiry: `20${m[2]}-${m[3]}-${m[4]}`, right: m[5] as "C" | "P", strike: Number(m[6]) / 1000 };
}
export const multiplier = (sym: string) => (parseOption(sym) ? 100 : 1);
export function labelOf(sym: string) {
  const o = parseOption(sym);
  if (!o) return sym;
  const [, mm, dd] = o.expiry.split("-");
  return `${o.underlying} ${Number(mm)}/${Number(dd)} $${o.strike}${o.right === "C" ? " Call" : " Put"}`;
}
const nyDate = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/New_York" });

// Local preview only: PA_SHIFT_DAYS=14 pnpm dev replays the ledger as if placed N days earlier.
const SHIFT = process.env.NODE_ENV !== "production" ? Number(process.env.PA_SHIFT_DAYS ?? 0) : 0;
export const prepare = (orders: Order[]) => orders.map((o) => (SHIFT ? { ...o, placedAt: new Date(Date.parse(o.placedAt) - SHIFT * 86400e3).toISOString() } : o));
const LEDGER = prepare(ordersJson as Order[]);

const SYM = /^[A-Z0-9.\-^]{1,24}$/;
const pos0 = (x: unknown) => typeof x === "number" && Number.isFinite(x) && x > 0;
/** Throws on a malformed ledger so a bad order fails the build instead of silently mis-pricing the book. */
export function validateOrders(orders: Order[]) {
  const seen = new Set<string>();
  for (const o of orders) {
    const bad = (why: string) => { throw new Error(`order ${o?.id ?? "?"} (${o?.symbol ?? "?"}): ${why}`); };
    if (typeof o.id !== "string" || seen.has(o.id)) bad("missing or duplicate id");
    if (!Number.isFinite(Date.parse(o.placedAt))) bad("bad placedAt");
    if (typeof o.symbol !== "string" || !SYM.test(o.symbol)) bad("bad symbol");
    if (!["buy", "sell", "short", "cover"].includes(o.side)) bad("bad side");
    if (!["market", "limit", "stop"].includes(o.type)) bad("bad type");
    if (o.type === "limit" && !pos0(o.limit)) bad("limit order needs limit > 0");
    if (o.type === "stop" && !pos0(o.stop)) bad("stop order needs stop > 0");
    if (o.qty !== undefined && o.qty !== "all" && !pos0(o.qty)) bad("qty must be > 0 or \"all\"");
    if (o.notional !== undefined && !pos0(o.notional)) bad("notional must be > 0");
    if ((o.side === "buy" || o.side === "short") && o.notional === undefined && typeof o.qty !== "number") bad("entry needs notional or qty");
    if (o.parent !== undefined && !seen.has(o.parent)) bad("parent must be an earlier order");
    if ((o.fillPrice === undefined) !== (o.filledAt === undefined)) bad("fillPrice and filledAt go together");
    if (o.fillPrice !== undefined && (!pos0(o.fillPrice) || !Number.isFinite(Date.parse(o.filledAt!)))) bad("bad live fill");
    if (o.cancelledAt !== undefined && !Number.isFinite(Date.parse(o.cancelledAt))) bad("bad cancelledAt");
    seen.add(o.id);
  }
}

export async function computeBook(orders: Order[] = LEDGER): Promise<Book> {
  validateOrders(orders);
  const placed = orders.map((o) => Date.parse(o.placedAt));
  const from = Math.floor((Math.min(...placed, Date.now()) - 10 * 86400e3) / 1000);
  const symbols = Array.from(
    new Set([BENCHMARK, ...orders.flatMap((o) => [o.symbol, parseOption(o.symbol)?.underlying].filter(Boolean) as string[])])
  );
  const bars: Record<string, Bars> = Object.fromEntries(
    await Promise.all(symbols.map(async (s) => [s, await getBars(s, from)] as const))
  );

  // A recorded live fill timestamped before the order was placed would be backdating; ignore it (fills at next open instead).
  const states: OrderState[] = orders.map((o) => {
    const s: OrderState = { ...o, status: "pending" };
    if (s.filledAt && Date.parse(s.filledAt) < Date.parse(s.placedAt) - 60e3) {
      delete s.fillPrice;
      delete s.filledAt;
    }
    return s;
  });
  const byId = new Map(states.map((s) => [s.id, s]));
  const pos = new Map<string, { qty: number; avg: number; openedAt: number }>();
  const lastPx = new Map<string, number>();
  const fills: Fill[] = [];
  let cash = START_CASH;
  let realized = 0;

  // Apply a signed quantity change at a price. Returns realized P&L.
  const trade = (sym: string, dq: number, price: number, at: number) => {
    const m = multiplier(sym);
    const p = pos.get(sym) ?? { qty: 0, avg: 0, openedAt: at };
    let r = 0;
    if (p.qty === 0 || Math.sign(dq) === Math.sign(p.qty)) {
      if (p.qty === 0) p.openedAt = at;
      p.avg = (p.avg * Math.abs(p.qty) + price * Math.abs(dq)) / (Math.abs(p.qty) + Math.abs(dq));
      p.qty += dq;
    } else {
      const closing = Math.min(Math.abs(dq), Math.abs(p.qty));
      r = (price - p.avg) * closing * Math.sign(p.qty) * m;
      const before = p.qty;
      p.qty += dq;
      if (Math.abs(p.qty) < 1e-6) p.qty = 0;
      else if (Math.sign(p.qty) !== Math.sign(before)) {
        p.avg = price;
        p.openedAt = at;
      }
    }
    cash -= dq * price * m;
    realized += r;
    if (p.qty === 0) pos.delete(sym);
    else pos.set(sym, p);
    return r;
  };

  const execute = (s: OrderState, price: number, at: number) => {
    const m = multiplier(s.symbol);
    const p = pos.get(s.symbol);
    const held = p?.qty ?? 0;
    let qty: number;
    if (s.side === "buy" || s.side === "short") {
      if (typeof s.qty === "number") qty = s.qty;
      else {
        const dollars = Math.min(s.notional ?? 0, s.side === "buy" ? cash : Infinity);
        qty = m > 1 ? Math.floor(dollars / (price * m)) : Math.floor((dollars / price) * 1e4) / 1e4;
      }
      if (s.side === "buy" && qty * price * m > cash + 1e-6) qty = m > 1 ? Math.floor(cash / (price * m)) : Math.floor((cash / price) * 1e4) / 1e4;
    } else {
      const open = s.side === "sell" ? Math.max(held, 0) : Math.max(-held, 0);
      qty = s.qty === "all" || s.qty === undefined ? open : Math.min(s.qty, open);
    }
    if (!(qty > 0)) return void (s.status = "skipped");
    const dq = s.side === "buy" || s.side === "cover" ? qty : -qty;
    const r = trade(s.symbol, dq, price, at);
    s.status = "filled";
    s.fill = { orderId: s.id, symbol: s.symbol, side: s.side, qty, price, at, ...(s.side === "sell" || s.side === "cover" ? { realized: r } : {}) };
    fills.push(s.fill);
    // a flat position cancels its leftover exit orders
    if (!pos.has(s.symbol))
      for (const o of states)
        if (o.status === "pending" && o.symbol === s.symbol && (o.side === "sell" || o.side === "cover") && o !== s) o.status = "cancelled";
  };

  const sessions = bars[BENCHMARK].t;
  const curve: Point[] = [];
  let benchQty = 0;
  let started: number | null = null;
  const firstPlaced = orders.length ? Math.min(...placed) : Infinity;

  for (let i = 0; i < sessions.length; i++) {
    const t = sessions[i];
    const nextT = sessions[i + 1] ?? Infinity;
    const today = nyDate(t);
    const bar = (sym: string) => {
      const b = bars[sym];
      const j = b.t.findIndex((x) => nyDate(x) === today); // option bars are stamped at midnight ET, stocks at 9:30
      return j < 0 ? null : { o: b.o[j], h: b.h[j], l: b.l[j], c: b.c[j] };
    };
    const active = (s: OrderState) => {
      if (s.status !== "pending") return false;
      // a cancel only takes effect from when it was made: cancelling a filled order can't un-fill it
      if (s.cancelledAt && Date.parse(s.cancelledAt) <= t) {
        s.status = "cancelled";
        return false;
      }
      if (s.parent) {
        const par = byId.get(s.parent);
        if (par?.status !== "filled" || par.fill!.at >= t) return false; // exits start the session after entry
      }
      return true;
    };

    // Options that expired before this session settle at intrinsic value.
    for (const [sym, p] of [...pos]) {
      const o = parseOption(sym);
      if (!o || o.expiry >= today) continue;
      const u = bars[o.underlying];
      let j = -1;
      for (let k = 0; k < u.t.length; k++) if (nyDate(u.t[k]) <= o.expiry) j = k;
      const S = j >= 0 ? u.c[j] : 0;
      const intrinsic = Math.max(0, o.right === "C" ? S - o.strike : o.strike - S);
      const r = trade(sym, -p.qty, intrinsic, t - 1);
      fills.push({ orderId: "expiry", symbol: sym, side: "expire", qty: Math.abs(p.qty), price: intrinsic, at: t - 1, realized: r });
      for (const s of states) if (s.status === "pending" && s.symbol === sym) s.status = "cancelled";
    }

    for (const s of states)
      if (active(s) && s.fillPrice && s.filledAt) {
        const at = Date.parse(s.filledAt);
        if (at < t || at >= nextT) continue;
        if (s.cancelledAt && Date.parse(s.cancelledAt) <= at) continue;
        const b = bar(s.symbol);
        // a recorded price outside the day's real high/low is not a real fill: fall back to the next open
        if (b && (s.fillPrice < b.l * 0.995 || s.fillPrice > b.h * 1.005)) {
          delete s.fillPrice;
          delete s.filledAt;
          continue;
        }
        execute(s, s.fillPrice, at);
      }
    for (const s of states)
      if (active(s) && s.type === "market" && !s.fillPrice && Date.parse(s.placedAt) < t) {
        const b = bar(s.symbol);
        if (b) execute(s, b.o, t);
      }
    for (const kind of ["stop", "limit"] as const)
      for (const s of states) {
        if (!active(s) || s.type !== kind || s.fillPrice || Date.parse(s.placedAt) >= t) continue;
        const b = bar(s.symbol);
        if (!b) continue;
        const reducesShort = s.side === "buy" || s.side === "cover";
        if (kind === "stop" && s.stop) {
          if (!reducesShort && b.l <= s.stop) execute(s, Math.min(b.o, s.stop), t);
          if (reducesShort && b.h >= s.stop) execute(s, Math.max(b.o, s.stop), t);
        }
        if (kind === "limit" && s.limit) {
          if (reducesShort && b.l <= s.limit) execute(s, Math.min(b.o, s.limit), t);
          if (!reducesShort && b.h >= s.limit) execute(s, Math.max(b.o, s.limit), t);
        }
      }

    for (const sym of symbols) {
      const b = bar(sym);
      if (b) lastPx.set(sym, b.c);
    }
    if (t + 6.5 * 3600e3 <= firstPlaced) continue;
    const bb = bar(BENCHMARK)!;
    if (started === null) {
      started = t;
      benchQty = START_CASH / bb.o;
      curve.push({ t: t - 1, equity: START_CASH, bench: START_CASH });
    }
    let eq = cash;
    for (const [sym, p] of pos) eq += p.qty * (lastPx.get(sym) ?? p.avg) * multiplier(sym);
    curve.push({ t, equity: eq, bench: benchQty * bb.c });
  }

  for (const s of states) if (s.status === "pending" && s.cancelledAt) s.status = "cancelled";

  // Live marks
  const positions: Position[] = [];
  let equity = cash;
  let dayPnl = 0;
  let longExposure = 0;
  let shortExposure = 0;
  const lastSession = sessions.at(-1) ?? 0;
  for (const [sym, p] of pos) {
    const b = bars[sym];
    const m = multiplier(sym);
    const last = b.last || lastPx.get(sym) || p.avg;
    const value = p.qty * last * m;
    equity += value;
    if (value > 0) longExposure += value;
    else shortExposure -= value;
    const ref = p.openedAt >= lastSession ? p.avg : b.prevClose || p.avg;
    dayPnl += p.qty * (last - ref) * m;
    const entry = [...states].reverse().find((s) => s.symbol === sym && (s.side === "buy" || s.side === "short") && s.status === "filled" && s.thesis);
    const stop = states.find((s) => s.symbol === sym && s.type === "stop" && s.status === "pending")?.stop;
    const cost = p.avg * Math.abs(p.qty) * m;
    const pnl = (last - p.avg) * p.qty * m;
    positions.push({
      symbol: sym,
      label: labelOf(sym),
      name: b.name,
      kind: parseOption(sym) ? "option" : "stock",
      option: parseOption(sym),
      qty: p.qty,
      avgCost: p.avg,
      last,
      prevClose: b.prevClose,
      value,
      pnl,
      pnlPct: cost ? pnl / cost : 0,
      dayPct: b.prevClose ? last / b.prevClose - 1 : 0,
      weight: 0,
      thesis: entry?.thesis ?? states.find((s) => s.symbol === sym && s.thesis)?.thesis,
      stop,
      target: entry?.thesis?.target,
      openedAt: p.openedAt,
    });
  }
  positions.forEach((p) => (p.weight = equity > 0 ? Math.abs(p.value) / equity : 0));
  positions.sort((a, b) => Math.abs(b.value) - Math.abs(a.value));

  const bench = bars[BENCHMARK];
  const benchNow = started ? benchQty * bench.last : START_CASH;
  if (curve.length) {
    const last = curve[curve.length - 1];
    if (last.t > 0 && bench.lastTime - last.t < 12 * 3600e3) Object.assign(last, { equity, bench: benchNow });
    else if (bench.lastTime > last.t) curve.push({ t: bench.lastTime, equity, bench: benchNow });
  }

  return {
    asOf: bench.lastTime,
    marketState: bench.marketState,
    cash,
    equity,
    ret: equity / START_CASH - 1,
    benchRet: benchNow / START_CASH - 1,
    benchQty,
    dayPnl,
    realized,
    longExposure,
    shortExposure,
    positions,
    orders: states,
    fills: fills.sort((a, b) => b.at - a.at),
    curve,
    started,
    quotes: Object.fromEntries(symbols.map((s) => [s, { last: bars[s].last, prevClose: bars[s].prevClose, name: bars[s].name }])),
  };
}

