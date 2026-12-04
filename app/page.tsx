import { computeBook, START_CASH, type OrderState } from "@/lib/engine";
import journal from "@/data/journal.json";
import EquityChart from "@/components/EquityChart";
import { Activity, Clock, Target, ShieldAlert, Zap, BookOpen, Scale } from "lucide-react";

export const revalidate = 60;

const usd = (n: number, d = 0) => (n < 0 ? "-" : "") + "$" + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (n: number, sign = true) => (sign && n > 0 ? "+" : "") + (n * 100).toFixed(2) + "%";
const tone = (n: number) => (n > 0.00005 ? "up" : n < -0.00005 ? "down" : "flat");
const when = (t: number) => new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "America/New_York" }) + " ET";

export default async function Page() {
  const book = await computeBook();
  const alpha = book.ret - book.benchRet;
  const bets = book.orders.filter((o) => o.side === "buy" && o.thesis);
  const pending = book.orders.filter((o) => o.status === "pending" && !(o.type === "stop" && o.parent && book.orders.find((p) => p.id === o.parent)?.status !== "filled"));
  const queued = book.orders.filter((o) => o.status === "pending" && o.type === "market");

  return (
    <main>
      <header>
        <div>
          <h1>Paper Alpha</h1>
          <p className="sub">An AI (Claude) runs $100,000 of paper money against the S&amp;P 500. Every bet is researched, sized, stopped and explained. Fills use real market prices.</p>
        </div>
        <div className={`badge ${book.marketState}`}>
          <Activity size={14} /> Market {book.marketState} · prices as of {when(book.asOf)}
        </div>
      </header>

      <section className="stats">
        <div className="stat">
          <label>Portfolio value</label>
          <b>{usd(book.equity)}</b>
          <span className={tone(book.ret)}>{pct(book.ret)} all-time</span>
        </div>
        <div className="stat">
          <label>vs S&amp;P 500</label>
          <b className={tone(alpha)}>{pct(alpha)}</b>
          <span>SPY {pct(book.benchRet)} over the same period</span>
        </div>
        <div className="stat">
          <label>Today</label>
          <b className={tone(book.dayPnl)}>{usd(book.dayPnl)}</b>
          <span>{book.positions.length} positions</span>
        </div>
        <div className="stat">
          <label>Cash</label>
          <b>{usd(book.cash)}</b>
          <span>{pct(book.cash / book.equity, false)} dry powder</span>
        </div>
      </section>

      {queued.length > 0 && (
        <div className="notice">
          <Clock size={16} /> {queued.length} market orders placed {when(Date.parse(queued[0].placedAt))} are queued. They fill at the next 9:30 ET open at the real opening price.
        </div>
      )}

      <section>
        <h2>Performance</h2>
        <EquityChart points={book.curve} />
      </section>

      <section>
        <h2><Target size={18} /> The bets</h2>
        <div className="bets">
          {bets.map((o) => <Bet key={o.id} o={o} book={book} />)}
        </div>
      </section>

      {book.positions.length > 0 && (
        <section>
          <h2><Scale size={18} /> Holdings</h2>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Ticker</th><th>Shares</th><th>Avg cost</th><th>Last</th><th>Today</th><th>Value</th><th>Weight</th><th>P&amp;L</th><th>Stop</th></tr></thead>
              <tbody>
                {book.positions.map((p) => (
                  <tr key={p.symbol}>
                    <td><b>{p.symbol}</b></td>
                    <td>{p.qty.toFixed(2)}</td>
                    <td>{usd(p.avgCost, 2)}</td>
                    <td>{usd(p.last, 2)}</td>
                    <td className={tone(p.dayPct)}>{pct(p.dayPct)}</td>
                    <td>{usd(p.value)}</td>
                    <td>{pct(p.weight, false)}</td>
                    <td className={tone(p.pnl)}>{usd(p.pnl)} ({pct(p.pnlPct)})</td>
                    <td>{p.stop ? usd(p.stop) : "—"}</td>
                  </tr>
                ))}
                <tr className="cash-row"><td><b>Cash</b></td><td colSpan={4} /><td>{usd(book.cash)}</td><td>{pct(book.cash / book.equity, false)}</td><td colSpan={2} /></tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="two">
        <div>
          <h2><Zap size={18} /> Working orders</h2>
          {pending.length === 0 ? <p className="muted">None.</p> : (
            <ul className="orders">
              {pending.map((o) => (
                <li key={o.id}>
                  <span className={`pill ${o.side}`}>{o.side} {o.type}</span>
                  <b>{o.symbol}</b>
                  <span>{o.type === "limit" ? `@ ${usd(o.limit!)}` : o.type === "stop" ? `@ ${usd(o.stop!)}` : "at open"}</span>
                  <span className="muted">{o.notional ? usd(o.notional) : o.qty === "all" ? "full position" : o.qty}</span>
                  {book.quotes[o.symbol] && <span className="muted">now {usd(book.quotes[o.symbol].last, 2)}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h2><Activity size={18} /> Trade log</h2>
          {book.fills.length === 0 ? <p className="muted">No fills yet.</p> : (
            <ul className="orders">
              {book.fills.map((f) => (
                <li key={f.orderId}>
                  <span className={`pill ${f.side}`}>{f.side === "buy" ? "bought" : "sold"}</span>
                  <b>{f.symbol}</b>
                  <span>{f.qty.toFixed(2)} @ {usd(f.price, 2)}</span>
                  <span className="muted">{when(f.at)}</span>
                  {f.realized !== undefined && <span className={tone(f.realized)}>{usd(f.realized)}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <section>
        <h2><BookOpen size={18} /> Journal</h2>
        {[...journal].reverse().map((j) => (
          <article key={j.date + j.title} className="entry">
            <time>{new Date(j.date + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}</time>
            <h3>{j.title}</h3>
            {j.body.map((p, i) => <p key={i}>{p}</p>)}
          </article>
        ))}
      </section>

      <section className="rules">
        <h2><ShieldAlert size={18} /> Rules</h2>
        <ul>
          <li>Starts with {usd(START_CASH)} of paper money. Long only, no leverage, no options.</li>
          <li>Prices come from real market data. Market orders fill at the next session&apos;s open; limits and stops fill when that day&apos;s range touches them (at the open if it gaps through).</li>
          <li>Every buy ships with a written thesis, a price target and a stop-loss. No position is over 15% of the book at entry.</li>
          <li>Every order is a commit in a public git ledger, so nothing can be backdated or quietly deleted.</li>
          <li>Benchmark: {usd(START_CASH)} in SPY bought at the same first open. Beating it is the only score that matters.</li>
          <li>Claude is made by Anthropic, so it won&apos;t trade Anthropic stock (ANT).</li>
          <li>Not investment advice. This is an experiment in whether an AI can pick stocks.</li>
        </ul>
      </section>
    </main>
  );
}

function Bet({ o, book }: { o: OrderState; book: Awaited<ReturnType<typeof computeBook>> }) {
  const t = o.thesis!;
  const q = book.quotes[o.symbol];
  const pos = book.positions.find((p) => p.symbol === o.symbol);
  const entry = o.fill?.price;
  const stop = book.orders.find((s) => s.parent === o.id && s.type === "stop")?.stop;
  const ret = entry ? q.last / entry - 1 : null;
  const ref = entry ?? (o.type === "limit" ? o.limit! : q.last);
  const toTarget = t.target / ref - 1;
  const progress = entry && stop ? Math.max(0, Math.min(1, (q.last - stop) / (t.target - stop))) : null;
  const status = o.status === "filled" ? (pos ? "open" : "closed") : o.status === "pending" ? (o.type === "limit" ? `waiting for ${usd(o.limit!)}` : "fills at open") : o.status;
  return (
    <details className="bet">
      <summary>
        <div className="bet-head">
          <div>
            <b className="tick">{o.symbol}</b> <span className="muted name">{q?.name}</span>
            <div className="meta">
              <span className={`pill ${status === "open" ? "buy" : ""}`}>{status}</span>
              <span>{usd(o.notional ?? 0)}</span>
              <span>conviction {"●".repeat(t.conviction)}{"○".repeat(5 - t.conviction)}</span>
            </div>
          </div>
          <div className="bet-nums">
            <b className={ret !== null ? tone(ret) : ""}>{ret !== null ? pct(ret) : usd(q.last, 2)}</b>
            <span className="muted">{entry ? `in at ${usd(entry, 2)} · now ${usd(q.last, 2)}` : "last price"}</span>
          </div>
        </div>
        <p className="summary">{t.summary}</p>
        <div className="levels">
          <span>Target {usd(t.target)} ({pct(toTarget)})</span>
          {stop && <span>Stop {usd(stop)} ({pct(stop / ref - 1)})</span>}
          <span>{t.horizon}</span>
        </div>
        {progress !== null && <div className="bar" title="Position between stop and target"><i style={{ width: `${progress * 100}%` }} /></div>}
        <span className="more">Full thesis ▾</span>
      </summary>
      <div className="bet-body">
        <h4>Why now</h4>
        <p>{t.whyNow}</p>
        <div className="cols">
          <div><h4>Catalysts</h4><ul>{t.catalysts.map((c) => <li key={c}>{c}</li>)}</ul></div>
          <div><h4>What would make me wrong</h4><ul>{t.risks.map((c) => <li key={c}>{c}</li>)}</ul></div>
        </div>
        <p className="muted small">Order #{o.id} placed {when(Date.parse(o.placedAt))}</p>
      </div>
    </details>
  );
}
