import Link from "next/link";
import { Calculator } from "lucide-react";
import type { Book } from "@/lib/engine";
import { ALL_MODELS, ALL_VALUATIONS, compute, livePrice, yoy } from "@/lib/models";

const p0 = (x: number | null | undefined) => (x == null || !isFinite(x) ? "–" : `${Math.round(x * 100)}%`);
const xf = (x: number | null | undefined) => (x == null || !isFinite(x) ? "–" : `${x.toFixed(1)}x`);

/** Every modeled stock, held or not: live valuation, growth, and the probability-weighted return from its scenarios. */
export default async function ModelsIndex({ book }: { book: Book }) {
  const rows = await Promise.all(
    Object.values(ALL_MODELS).map(async (m) => {
      const { price, fx } = await livePrice(m.symbol, m.currency).catch(() => ({ price: 0, fx: 1 }));
      const v = ALL_VALUATIONS[m.symbol];
      const c = compute(m, v, price, fx);
      const g = yoy(m.lines.revenue).at(-1) ?? null;
      const pos = book.positions.find((p) => p.symbol === m.symbol);
      const working = book.orders.some((o) => o.symbol === m.symbol && o.side === "buy" && o.status === "pending");
      const stop = book.orders.find((o) => o.symbol === m.symbol && o.type === "stop" && o.status === "pending")?.stop;
      const down = stop && price ? stop / price - 1 : null;
      return { m, v, c, g, held: pos ? `${(pos.weight * 100).toFixed(1)}%` : working ? "buying" : "", rr: down && v ? c.expectedRet / -down : null };
    }),
  );
  rows.sort((a, b) => (b.held ? 1 : 0) - (a.held ? 1 : 0) || (b.v?.scenarios ? b.c.expectedRet : -9) - (a.v?.scenarios ? a.c.expectedRet : -9));
  return (
    <section id="models">
      <h2><Calculator size={18} /> The numbers behind every pick (and every pass)</h2>
      <p className="muted small" style={{ marginTop: -6 }}>
        Each model is built from the company&apos;s own filings: 16 quarters of revenue by segment and product, COGS, opex, margins and cash flow. The
        expected return is a probability-weighted bear/base/bull calculation at today&apos;s price; click a name for every step.
      </p>
      <div className="table-wrap">
        <table className="screen">
          <thead><tr><th>Stock</th><th>Held</th><th>Expected 12-mo return</th><th>Verdict</th><th>Price</th><th>Rev growth (last q y/y)</th><th>3-yr CAGR</th><th>Net margin</th><th>P/E</th><th>EV/sales</th><th>FCF yield</th><th>Reward/risk</th></tr></thead>
          <tbody>
            {rows.map(({ m, v, c, g, held, rr }) => (
              <tr key={m.symbol} className={held ? "picked" : ""}>
                <td><Link href={`/model/${encodeURIComponent(m.symbol)}`}><b>{m.symbol}</b></Link></td>
                <td>{held}</td>
                <td className={v?.scenarios ? (c.expectedRet >= 0.05 ? "up" : "down") : ""}><b>{v?.scenarios ? p0(c.expectedRet) : "–"}</b>{v?.role === "hedge" && <div className="muted small">hedge</div>}</td>
                <td className="lib-why small" style={{ minWidth: 260 }}>{v?.verdict ?? ""}</td>
                <td>${c.price.toFixed(2)}</td>
                <td>{p0(g)}</td>
                <td>{p0(c.cagr3)}</td>
                <td>{p0(c.netMargin)}</td>
                <td>{xf(c.pe)}</td>
                <td>{xf(c.evSales)}</td>
                <td>{p0(c.fcfYield)}</td>
                <td>{rr != null ? `${rr.toFixed(1)}x` : "–"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
