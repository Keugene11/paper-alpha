// Builds public/designs/sample.json: a realistic book (ledger replayed 14 days back) + chart series, for design mockups.
import orders from "../data/orders.json";
import { computeBook, type Order } from "../lib/engine";
import { writeFileSync } from "node:fs";
const ua = { headers: { "User-Agent": "Mozilla/5.0" } };
const series = async (s: string, q: string) => {
  const r = (await (await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${s}?${q}&includePrePost=false`, ua)).json()).chart.result[0];
  return r.timestamp.map((t: number, i: number) => [t * 1000, r.indicators.quote[0].close[i]]).filter((x: any) => x[1] != null);
};
(async () => {
  const shifted = (orders as Order[]).map((o) => ({ ...o, placedAt: new Date(Date.parse(o.placedAt) - 14 * 86400e3).toISOString() }));
  const b = await computeBook(shifted);
  const spark: Record<string, any> = {};
  for (const p of b.positions) spark[p.symbol] = await series(p.symbol, "interval=5m&range=1d");
  const nvda = { "1D": await series("NVDA", "interval=5m&range=1d"), "1M": await series("NVDA", "interval=1h&range=1mo"), "1Y": await series("NVDA", "interval=1d&range=1y") };
  const out = {
    note: "Sample data: the real ledger replayed 14 days back against real prices. Shorts/options rows are illustrative.",
    equity: b.equity, cash: b.cash, ret: b.ret, benchRet: b.benchRet, dayPnl: b.dayPnl,
    curve: b.curve, positions: b.positions.map(({ thesis, ...p }) => ({ ...p, thesis })),
    extraPositions: [
      { symbol: "QQQ 12/18 640P", kind: "option", qty: 10, avgCost: 6.1, last: 4.85, value: 4850, pnl: -1250, pnlPct: -0.205, note: "Hedge into FOMC/CPI week" },
      { symbol: "MSTR", kind: "short", qty: -60, avgCost: 84.2, last: 70.96, value: -4257.6, pnl: 794.4, pnlPct: 0.157, note: "Short: bitcoin proxy under AI-encryption fears" }
    ],
    fills: b.fills, orders: b.orders, spark, nvda,
    journal: (await import("../data/journal.json")).default,
  };
  writeFileSync("public/designs/sample.json", JSON.stringify(out));
  console.log("ok", Object.keys(spark).length, "sparks", b.curve.length, "curve pts");
})();
