// Paper-trading engine. No database: orders live in data/orders.json (committed to git,
// so every order carries a public timestamp). Fills are resolved deterministically from
// real daily OHLC bars every time the page renders:
//   market  -> fills at the open of the first session that starts after the order was placed
//              (or at fillPrice/filledAt if the order was recorded with a live intraday fill)
//   limit   -> buy: fills when a session's low touches the limit (at the open if it gapped through)
//              sell: fills when a session's high touches the limit
//   stop    -> sell: fills when a session's low touches the stop (at the open if it gapped through)
import ordersJson from "@/data/orders.json";
import { getBars, type Bars } from "./yahoo";

export const START_CASH = 100_000;
export const BENCHMARK = "SPY";

export type Thesis = {
  summary: string;
  whyNow: string;
  target: number;
  horizon: string;
  catalysts: string[];
  risks: string[];
  conviction: number; // 1-5
};

export type Order = {
  id: string;
  placedAt: string;
  symbol: string;
  side: "buy" | "sell";
  type: "market" | "limit" | "stop";
  notional?: number; // buys: dollars
  qty?: number | "all"; // sells
  limit?: number;
  stop?: number;
  parent?: string; // only active once this order has filled
  fillPrice?: number; // set when recorded during market hours at a live price
  filledAt?: string;
  cancelledAt?: string;
  reason?: string;
  thesis?: Thesis;
};

export type Fill = { orderId: string; symbol: string; side: "buy" | "sell"; qty: number; price: number; at: number; realized?: number };
export type OrderState = Order & { status: "pending" | "filled" | "cancelled" | "skipped"; fill?: Fill };

export type Position = {
  symbol: string;
  name: string;
  qty: number;
  avgCost: number;
  last: number;
  prevClose: number;
  value: number;
  pnl: number;
  pnlPct: number;
  dayPct: number;
  weight: number;
  thesis?: Thesis;
  stop?: number;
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
  dayPnl: number;
  realized: number;
  positions: Position[];
  orders: OrderState[];
  fills: Fill[];
  curve: Point[];
  started: number | null;
  quotes: Record<string, { last: number; prevClose: number; name: string }>;
};



export async function computeBook(orders: Order[] = ordersJson as Order[]): Promise<Book> {
  const placed = orders.map((o) => Date.parse(o.placedAt));
  const from = Math.floor((Math.min(...placed, Date.now()) - 10 * 86400e3) / 1000);
  const symbols = Array.from(new Set([BENCHMARK, ...orders.map((o) => o.symbol)]));
  const bars: Record<string, Bars> = Object.fromEntries(
    await Promise.all(symbols.map(async (s) => [s, await getBars(s, from)] as const))
  );

  const states: OrderState[] = orders.map((o) => ({ ...o, status: o.cancelledAt ? "cancelled" : "pending" }));
  const byId = new Map(states.map((s) => [s.id, s]));
  const pos = new Map<string, { qty: number; cost: number; openedAt: number }>();
  const fills: Fill[] = [];
  let cash = START_CASH;
  let realized = 0;

  const execute = (s: OrderState, price: number, at: number) => {
    const p = pos.get(s.symbol) ?? { qty: 0, cost: 0, openedAt: at };
    if (s.side === "buy") {
      const dollars = Math.min(s.notional ?? 0, cash);
      if (dollars < 1) return void (s.status = "skipped");
      const qty = Math.floor((dollars / price) * 1e4) / 1e4;
      cash -= qty * price;
      if (p.qty === 0) p.openedAt = at;
      p.qty += qty;
      p.cost += qty * price;
      pos.set(s.symbol, p);
      s.fill = { orderId: s.id, symbol: s.symbol, side: "buy", qty, price, at };
    } else {
      const qty = s.qty === "all" || s.qty === undefined ? p.qty : Math.min(s.qty, p.qty);
      if (qty <= 0) return void (s.status = "skipped");
      const avg = p.cost / p.qty;
      const r = (price - avg) * qty;
      realized += r;
      cash += qty * price;
      p.cost -= avg * qty;
      p.qty -= qty;
      if (p.qty < 1e-6) pos.delete(s.symbol);
      else pos.set(s.symbol, p);
      s.fill = { orderId: s.id, symbol: s.symbol, side: "sell", qty, price, at, realized: r };
      // a closed position cancels its other protective orders
      if (!pos.has(s.symbol))
        for (const o of states)
          if (o.status === "pending" && o.symbol === s.symbol && o.side === "sell" && o !== s) o.status = "cancelled";
    }
    s.status = "filled";
    fills.push(s.fill);
  };

  // Session timeline = benchmark's daily bars (timestamp = 9:30 ET open).
  const sessions = bars[BENCHMARK].t;
  const curve: Point[] = [];
  let benchQty = 0;
  let started: number | null = null;
  const firstPlaced = orders.length ? Math.min(...placed) : Infinity;

  for (let i = 0; i < sessions.length; i++) {
    const t = sessions[i];
    const nextT = sessions[i + 1] ?? Infinity;
    const bar = (sym: string) => {
      const b = bars[sym];
      const j = b.t.findIndex((x) => Math.abs(x - t) < 6 * 3600e3);
      return j < 0 ? null : { o: b.o[j], h: b.h[j], l: b.l[j], c: b.c[j] };
    };
    const active = (s: OrderState) => {
      if (s.status !== "pending") return false;
      if (s.parent && byId.get(s.parent)?.status !== "filled") return false;
      if (s.parent && (byId.get(s.parent)!.fill!.at >= t)) return false; // protective orders start the session after entry
      return true;
    };

    // 1) recorded live fills that happened during this session
    for (const s of states)
      if (active(s) && s.fillPrice && s.filledAt) {
        const at = Date.parse(s.filledAt);
        if (at >= t && at < nextT) execute(s, s.fillPrice, at);
      }
    // 2) market orders placed before this open
    for (const s of states)
      if (active(s) && s.type === "market" && !s.fillPrice && Date.parse(s.placedAt) < t) {
        const b = bar(s.symbol);
        if (b) execute(s, b.o, t);
      }
    // 3) stops, then 4) limits
    for (const kind of ["stop", "limit"] as const)
      for (const s of states) {
        if (!active(s) || s.type !== kind || s.fillPrice || Date.parse(s.placedAt) >= t) continue;
        const b = bar(s.symbol);
        if (!b) continue;
        if (kind === "stop" && s.side === "sell" && s.stop && b.l <= s.stop) execute(s, Math.min(b.o, s.stop), t);
        if (kind === "limit" && s.side === "buy" && s.limit && b.l <= s.limit) execute(s, Math.min(b.o, s.limit), t);
        if (kind === "limit" && s.side === "sell" && s.limit && b.h >= s.limit) execute(s, Math.max(b.o, s.limit), t);
      }

    if (t + 7 * 3600e3 < firstPlaced) continue; // curve starts at the first session after the first order
    const bb = bar(BENCHMARK)!;
    if (started === null) {
      started = t;
      benchQty = START_CASH / bb.o;
      curve.push({ t: t - 1, equity: START_CASH, bench: START_CASH });
    }
    let eq = cash;
    for (const [sym, p] of pos) eq += p.qty * (bar(sym)?.c ?? p.cost / p.qty);
    curve.push({ t, equity: eq, bench: benchQty * bb.c });
  }

  // Live marks
  const positions: Position[] = [];
  let equity = cash;
  let dayPnl = 0;
  for (const [sym, p] of pos) {
    const b = bars[sym];
    const value = p.qty * b.last;
    equity += value;
    const ref = p.openedAt >= (sessions.at(-1) ?? 0) ? p.cost / p.qty : b.prevClose;
    dayPnl += p.qty * (b.last - ref);
    const buyWithThesis = [...states].reverse().find((s) => s.symbol === sym && s.side === "buy" && s.status === "filled" && s.thesis);
    const stop = states.find((s) => s.symbol === sym && s.type === "stop" && s.status === "pending")?.stop;
    positions.push({
      symbol: sym,
      name: b.name,
      qty: p.qty,
      avgCost: p.cost / p.qty,
      last: b.last,
      prevClose: b.prevClose,
      value,
      pnl: value - p.cost,
      pnlPct: value / p.cost - 1,
      dayPct: b.last / b.prevClose - 1,
      weight: 0,
      thesis: buyWithThesis?.thesis ?? states.find((s) => s.symbol === sym && s.thesis)?.thesis,
      stop,
      openedAt: p.openedAt,
    });
  }
  positions.forEach((p) => (p.weight = p.value / equity));
  positions.sort((a, b) => b.value - a.value);

  const bench = bars[BENCHMARK];
  const benchNow = started ? benchQty * bench.last : START_CASH;
  if (curve.length) {
    const last = curve[curve.length - 1];
    // the last bar is the latest session; mark it to the live price instead of adding a point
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
    dayPnl,
    realized,
    positions,
    orders: states,
    fills: fills.sort((a, b) => b.at - a.at),
    curve,
    started,
    quotes: Object.fromEntries(symbols.map((s) => [s, { last: bars[s].last, prevClose: bars[s].prevClose, name: bars[s].name }])),
  };
}
