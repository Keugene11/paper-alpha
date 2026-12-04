import Link from "next/link";
import { labelOf, type Book, type OrderState } from "@/lib/engine";
import { usd, pct, tone, when } from "@/lib/format";
import WhyBox, { whyHeadline } from "./WhyBox";

const verb: Record<string, string> = { buy: "Buy", sell: "Sell", short: "Short", cover: "Cover" };

function action(o: OrderState) {
  if (o.type === "stop") return `${o.side === "sell" || o.side === "cover" ? "Stop-loss" : "Stop"} ${verb[o.side].toLowerCase()} @ ${usd(o.stop!, 2)}`;
  if (o.type === "limit") return `Limit ${verb[o.side].toLowerCase()} @ ${usd(o.limit!, 2)}`;
  return `${verb[o.side]} at market`;
}

export default function Decisions({ book, symbol, limit, fund = "alpha" }: { book: Book; symbol?: string; limit?: number; fund?: string }) {
  // Child exit orders fold into their parent unless they actually fired.
  let list = book.orders.filter((o) => (!o.parent || o.status === "filled") && (!symbol || o.symbol === symbol));
  list = [...list].sort((a, b) => (b.fill?.at ?? Date.parse(b.placedAt)) - (a.fill?.at ?? Date.parse(a.placedAt)) || Number(b.id) - Number(a.id));
  if (limit) list = list.slice(0, limit);
  if (!list.length) return <p className="muted">No decisions yet.</p>;
  return (
    <ol className="dec">
      {list.map((o) => {
        const q = book.quotes[o.symbol];
        const child = book.orders.find((c) => c.parent === o.id && c.type === "stop");
        const isEntry = o.side === "buy" || o.side === "short";
        const move = o.fill && q?.last ? (q.last / o.fill.price - 1) * (o.side === "short" ? -1 : 1) : null;
        return (
          <li key={o.id}>
            <span className={`dot ${o.side}`} />
            <div>
              <div className="dec-top">
                <span className={`pill ${o.side}`}>{o.side}</span>
                <Link href={`/stock/${encodeURIComponent(o.symbol)}?fund=${fund}`}><b>{labelOf(o.symbol)}</b></Link>
                <span className="muted">
                  {action(o)}
                  {o.notional ? ` · ${usd(o.notional)}` : o.qty === "all" ? " · full position" : o.qty ? ` · ${o.qty}` : ""}
                  {child?.stop ? ` · stop ${usd(child.stop)}` : ""}
                  {o.thesis ? ` · target ${usd(o.thesis.target)}` : ""}
                </span>
                <time>{when(o.fill?.at ?? Date.parse(o.placedAt))}</time>
              </div>
              <p>{whyHeadline(o)}</p>
              <WhyBox o={o} />
              <div className="outcome">
                {o.status === "filled" && o.fill && (
                  <>
                    Filled {o.fill.qty.toFixed(o.fill.qty % 1 ? 2 : 0)} @ {usd(o.fill.price, 2)}
                    {o.fill.realized !== undefined && <> · realized <span className={tone(o.fill.realized)}>{usd(o.fill.realized)}</span></>}
                    {isEntry && move !== null && <> · now {usd(q.last, 2)} <span className={tone(move)}>({pct(move)})</span></>}
                  </>
                )}
                {o.status === "pending" && <>Working · placed {when(Date.parse(o.placedAt))}{q?.last ? ` · last ${usd(q.last, 2)}` : ""}</>}
                {o.status === "cancelled" && <>Cancelled</>}
                {o.status === "skipped" && <>Skipped (nothing to close or no cash)</>}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
