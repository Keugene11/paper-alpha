// Prints what each price already assumes: implied growth, reverse-DCF growth, 3-yr payback.
import { ALL_MODELS, ALL_VALUATIONS, compute, livePrice } from "../../lib/models";
const rows: string[] = [];
for (const [sym, m] of Object.entries(ALL_MODELS)) {
  const v = ALL_VALUATIONS[sym];
  if (!v?.scenarios) continue;
  const { price, fx } = await livePrice(sym, m.currency).catch(() => ({ price: 0, fx: 1 }));
  if (!price) continue;
  const c = compute(m, v, price, fx);
  const f = (x?: number | null) => (x == null ? "  –  " : `${(x * 100).toFixed(0).padStart(4)}%`);
  rows.push(`${sym.padEnd(6)} exp ${f(c.expectedRet)} | needs ${f(c.implied?.growth)} vs base ${f(c.implied?.baseGrowth)} | rDCF ${f(c.rdcf?.growth)}/yr | 3y payback ${f(c.payback?.pctOfCap)} | cagr3 ${f(c.cagr3)}`);
}
console.log(rows.join("\n"));
