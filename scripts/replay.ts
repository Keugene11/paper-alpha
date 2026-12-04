// Sanity check: replay the ledger as if it were placed N days ago, against real bars.
import orders from "../data/orders.json";
import { computeBook, type Order } from "../lib/engine";
const days = Number(process.argv[2] ?? 10);
const shifted = (orders as Order[]).map((o) => ({ ...o, placedAt: new Date(Date.parse(o.placedAt) - days * 86400e3).toISOString() }));
computeBook(shifted).then((b) => {
  console.log("equity", b.equity.toFixed(2), "ret", (b.ret * 100).toFixed(2) + "%", "spy", (b.benchRet * 100).toFixed(2) + "%", "cash", b.cash.toFixed(2), "day", b.dayPnl.toFixed(2));
  for (const f of [...b.fills].reverse()) console.log(new Date(f.at).toISOString().slice(0, 10), f.side, f.symbol, f.qty, f.price.toFixed(2), f.realized?.toFixed(2) ?? "");
  for (const p of b.positions) console.log(p.symbol, p.qty, p.avgCost.toFixed(2), p.last, (p.pnlPct * 100).toFixed(1) + "%", "stop", p.stop);
  console.log("curve", b.curve.map((c) => new Date(c.t).toISOString().slice(5, 10) + ":" + Math.round(c.equity) + "/" + Math.round(c.bench)).join(" "));
});
