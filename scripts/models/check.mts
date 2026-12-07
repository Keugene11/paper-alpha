// Prints every valuation exactly as the site computes it (lib/models.ts), for review before publishing.
import { ALL_MODELS, ALL_VALUATIONS, compute, livePrice } from "../../lib/models.ts";
const only = process.argv.slice(2);
for (const [sym, v] of Object.entries(ALL_VALUATIONS)) {
  if (only.length && !only.includes(sym)) continue;
  const m = ALL_MODELS[sym];
  if (!m) { console.log(sym, "NO MODEL"); continue; }
  const { price, fx } = await livePrice(sym, m.currency);
  const c = compute(m, v, price, fx);
  const cur = c.pe ? `P/E ${c.pe.toFixed(1)}` : `EV/S ${c.evSales?.toFixed(1)}`;
  console.log(`${sym.padEnd(6)} $${price.toFixed(2)} ${cur} | ` + c.scenarios.map((s) => `${s.name} ${(s.p * 100).toFixed(0)}% $${s.value.toFixed(0)} (${(s.ret * 100).toFixed(0)}%)`).join(" | ") + ` | E $${c.expected.toFixed(0)} price ${(c.priceRet * 100).toFixed(1)}% +div ${(c.dividend * 100).toFixed(1)}% = ${(c.expectedRet * 100).toFixed(1)}% ${v.role ?? ""}`);
}
