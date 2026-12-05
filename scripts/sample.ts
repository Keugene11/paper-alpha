// Builds the design-mockup data: every fund's real ledger replayed 14 days back against real prices.
//   public/designs/sample.json        Claude's Book (same shape as before) + `funds` leaderboard for all 12
//   public/designs/funds/<id>.json    the same shape for each fund, so a mockup can switch with ?fund=<id>
import { computeBook, prepare, type Order, type Book } from "../lib/engine";
import { FUNDS, fundData } from "../lib/funds";
import { mkdirSync, writeFileSync } from "node:fs";

const SHIFT_DAYS = 14;
const ua = { headers: { "User-Agent": "Mozilla/5.0" } };
const series = async (s: string, q: string): Promise<[number, number][]> => {
  try {
    const r = (await (await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s)}?${q}&includePrePost=false`, ua)).json()).chart.result[0];
    return r.timestamp.map((t: number, i: number) => [t * 1000, r.indicators.quote[0].close[i]]).filter((x: any) => x[1] != null);
  } catch {
    return [];
  }
};

(async () => {
  const books: Record<string, Book> = {};
  for (const f of FUNDS) {
    const orders = prepare(fundData(f.id)!.orders).map((o: Order) => ({ ...o, placedAt: new Date(Date.parse(o.placedAt) - SHIFT_DAYS * 86400e3).toISOString() }));
    books[f.id] = await computeBook(orders);
    console.log(f.id, books[f.id].positions.length, "positions", (books[f.id].ret * 100).toFixed(2) + "%");
  }

  const spark: Record<string, [number, number][]> = {};
  const syms = [...new Set(Object.values(books).flatMap((b) => b.positions.map((p) => p.symbol)))];
  await Promise.all(syms.map(async (s) => (spark[s] = await series(s, "interval=5m&range=1d"))));
  const nvda = { "1D": await series("NVDA", "interval=5m&range=1d"), "1M": await series("NVDA", "interval=1h&range=1mo"), "1Y": await series("NVDA", "interval=1d&range=1y") };

  const funds = FUNDS.map((f) => {
    const b = books[f.id];
    return {
      id: f.id, name: f.name, tagline: f.tagline, kind: f.kind, source: f.source, cadence: f.cadence, rules: f.rules,
      equity: b.equity, cash: b.cash, ret: b.ret, benchRet: b.benchRet, dayPnl: b.dayPnl,
      holdings: b.positions.length, trades: b.fills.length,
      top: [...b.positions].sort((x, y) => y.value - x.value).slice(0, 3).map((p) => p.symbol),
      curve: b.curve,
    };
  }).sort((a, b) => b.equity - a.equity).map((f, i) => ({ rank: i + 1, ...f }));

  mkdirSync("public/designs/funds", { recursive: true });
  for (const f of FUNDS) {
    const b = books[f.id];
    const out = {
      note: `Sample data: every fund's real ledger replayed ${SHIFT_DAYS} days back against real prices.` + (f.id === "alpha" ? " Shorts/options rows are illustrative." : ""),
      fund: funds.find((x) => x.id === f.id),
      funds,
      equity: b.equity, cash: b.cash, ret: b.ret, benchRet: b.benchRet, dayPnl: b.dayPnl,
      curve: b.curve, positions: b.positions,
      extraPositions: f.id === "alpha" ? [
        { symbol: "QQQ 12/18 640P", kind: "option", qty: 10, avgCost: 6.1, last: 4.85, value: 4850, pnl: -1250, pnlPct: -0.205, note: "Hedge into FOMC/CPI week" },
        { symbol: "MSTR", kind: "short", qty: -60, avgCost: 84.2, last: 70.96, value: -4257.6, pnl: 794.4, pnlPct: 0.157, note: "Short: bitcoin proxy under AI-encryption fears" },
      ] : [],
      fills: b.fills, orders: b.orders,
      spark: Object.fromEntries(b.positions.map((p) => [p.symbol, spark[p.symbol] ?? []])),
      nvda: b.positions.some((p) => p.symbol === "NVDA") ? nvda : undefined,
      journal: fundData(f.id)!.journal,
      screen: fundData(f.id)!.screen,
    };
    writeFileSync(`public/designs/funds/${f.id}.json`, JSON.stringify(out));
    if (f.id === "alpha") writeFileSync("public/designs/sample.json", JSON.stringify(out));
  }
  console.log("ok", syms.length, "symbols,", FUNDS.length, "funds");
})();
