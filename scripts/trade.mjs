// Append orders to the ledger. Usage: node scripts/trade.mjs orders.json   (one order or an array)
// Order ids and placedAt are stamped here. Market orders placed during regular hours
// fill immediately at the live price; otherwise they fill at the next open.
// Cancel: node scripts/trade.mjs --cancel <id>
// Other funds: add --fund <id> (default: alpha = Claude's Book, data/orders.json).
import { readFileSync, writeFileSync } from "node:fs";

const fi = process.argv.indexOf("--fund");
const FUND = fi > 0 ? process.argv.splice(fi, 2)[1] : "alpha";
const LEDGER = new URL(FUND === "alpha" ? "../data/orders.json" : `../data/funds/${FUND}/orders.json`, import.meta.url);
const ledger = JSON.parse(readFileSync(LEDGER, "utf8"));
const now = new Date();

if (process.argv[2] === "--cancel") {
  const o = ledger.find((x) => x.id === process.argv[3]);
  if (!o) throw new Error("no order " + process.argv[3]);
  o.cancelledAt = now.toISOString();
  writeFileSync(LEDGER, JSON.stringify(ledger, null, 2) + "\n");
  console.log("cancelled", o.id, o.symbol);
  process.exit(0);
}

let incoming = JSON.parse(readFileSync(process.argv[2], "utf8"));
if (!Array.isArray(incoming)) incoming = [incoming];
let next = Math.max(0, ...ledger.map((o) => Number(o.id))) + 1;
const idMap = {};

for (const o of incoming) {
  const id = String(next++).padStart(3, "0");
  if (o.ref) idMap[o.ref] = id;
  if (o.parent && idMap[o.parent]) o.parent = idMap[o.parent];
  delete o.ref;
  const order = { id, placedAt: now.toISOString(), ...o };
  if (order.type === "market") {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${order.symbol}?interval=1m&range=1d`, { headers: { "User-Agent": "Mozilla/5.0" } }).then((r) => r.json());
    const m = r.chart.result[0].meta;
    const tp = m.currentTradingPeriod.regular;
    const t = now.getTime() / 1000;
    // Live fill only if the market is open AND the last print is fresh (< 5 min old); never a stale price.
    if (t >= tp.start && t < tp.end && t - m.regularMarketTime < 300) {
      order.fillPrice = m.regularMarketPrice;
      order.filledAt = new Date(m.regularMarketTime * 1000).toISOString();
    }
  }
  ledger.push(order);
  console.log(id, order.side, order.type, order.symbol, order.fillPrice ? `filled @ ${order.fillPrice}` : "queued");
}
writeFileSync(LEDGER, JSON.stringify(ledger, null, 2) + "\n");
