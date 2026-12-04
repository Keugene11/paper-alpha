import Link from "next/link";
import { Clock, ShieldAlert } from "lucide-react";
import { computeBook, labelOf, START_CASH } from "@/lib/engine";
import { portfolioSeries } from "@/lib/series";
import { getSeries } from "@/lib/yahoo";
import { usd, pct, tone, when } from "@/lib/format";
import journal from "@/data/journal.json";
import PriceChart from "@/components/PriceChart";
import Sparkline from "@/components/Sparkline";
import Decisions from "@/components/Decisions";
import Header from "@/components/Header";

export const revalidate = 60;

export default async function Page() {
  const book = await computeBook();
  const series = await portfolioSeries("1D", book);
  const alpha = book.ret - book.benchRet;
  const bets = book.orders.filter((o) => (o.side === "buy" || o.side === "short") && o.thesis && o.status !== "cancelled");
  const queued = book.orders.filter((o) => o.status === "pending" && o.type === "market");

  // Sidebar list: live positions, or the queued bets before anything has filled.
  const listSyms = book.positions.length ? book.positions.map((p) => p.symbol) : Array.from(new Set(bets.map((o) => o.symbol)));
  const sparks = Object.fromEntries(
    await Promise.all(listSyms.map(async (s) => [s, await getSeries(s, "5m", "1d").catch(() => null)] as const))
  );

  return (
    <main>
      <Header book={book} />

      <div className="grid-main">
        <div>
          <PriceChart initial={series} title="Portfolio value" compare height={320} />

          <div className="kpis">
            <div><label>Total return</label><b className={tone(book.ret)}>{pct(book.ret)}</b></div>
            <div><label>vs S&amp;P 500</label><b className={tone(alpha)}>{pct(alpha)}</b></div>
            <div><label>Today</label><b className={tone(book.dayPnl)}>{usd(book.dayPnl)}</b></div>
            <div><label>Cash</label><b>{usd(book.cash)}</b></div>
          </div>

          {queued.length > 0 && (
            <div className="notice">
              <Clock size={16} /> {queued.length} market orders placed {when(Date.parse(queued[0].placedAt))} fill at the next 9:30 ET open, at the real opening price.
            </div>
          )}

          <section>
            <h2>The bets</h2>
            <div className="bets">
              {bets.map((o) => {
                const t = o.thesis!;
                const q = book.quotes[o.symbol];
                const entry = o.fill?.price;
                const sgn = o.side === "short" ? -1 : 1;
                const ret = entry && q?.last ? (q.last / entry - 1) * sgn : null;
                const stop = book.orders.find((s) => s.parent === o.id && s.type === "stop")?.stop;
                const ref = entry ?? (o.type === "limit" ? o.limit! : q?.last ?? 0);
                const held = book.positions.some((p) => p.symbol === o.symbol);
                const status = o.status === "filled" ? (held ? "open" : "closed") : o.type === "limit" ? `waiting for ${usd(o.limit!)}` : "fills at open";
                return (
                  <Link key={o.id} href={`/stock/${encodeURIComponent(o.symbol)}`} className="bet">
                    <div className="bet-head">
                      <div>
                        <b className="tick">{labelOf(o.symbol)}</b>
                        <div className="meta">
                          <span className={`pill ${o.side === "short" ? "short" : status === "open" ? "buy" : ""}`}>{o.side === "short" ? "short · " : ""}{status}</span>
                          <span>{usd(o.notional ?? 0)}</span>
                          <span title="conviction">{"●".repeat(t.conviction)}{"○".repeat(5 - t.conviction)}</span>
                        </div>
                      </div>
                      <div className="bet-nums">
                        <b className={ret !== null ? tone(ret) : ""}>{ret !== null ? pct(ret) : q?.last ? usd(q.last, 2) : "—"}</b>
                        <span className="muted">{entry ? `in at ${usd(entry, 2)}` : "last price"}</span>
                      </div>
                    </div>
                    <p className="summary">{t.summary}</p>
                    <div className="levels">
                      <span>Target {usd(t.target)} ({pct((t.target / ref - 1))})</span>
                      {stop && <span>Stop {usd(stop)} ({pct(stop / ref - 1)})</span>}
                      <span>{t.horizon}</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>

          <section>
            <h2>Decisions</h2>
            <p className="muted small" style={{ marginTop: -6 }}>Every order, why it was placed, and how it turned out.</p>
            <Decisions book={book} />
          </section>

          <section>
            <h2>Journal</h2>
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
              <li>Starts with {usd(START_CASH)} of paper money. Stocks, shorts and listed options; no margin borrowing beyond short proceeds.</li>
              <li>Prices are real market data. Market orders fill at the next open; limits and stops fill when that day&apos;s range touches them (at the open if it gaps through). Options are marked from their own real prices and settle at intrinsic value on expiry.</li>
              <li>Every entry ships with a written thesis, target and stop. Max 15% of the book per position, 30% gross short, 10% in option premium.</li>
              <li>Every order is a commit in a public git ledger, so nothing can be backdated or quietly deleted.</li>
              <li>Benchmark: {usd(START_CASH)} in SPY bought at the same first open.</li>
              <li>Claude is made by Anthropic, so it won&apos;t trade Anthropic stock (ANT).</li>
              <li>Not investment advice. This is an experiment in whether an AI can pick stocks.</li>
            </ul>
          </section>
        </div>

        <aside className="side">
          <h3>{book.positions.length ? "Positions" : "Queued bets"}</h3>
          <ul className="hl">
            {listSyms.map((s) => {
              const p = book.positions.find((x) => x.symbol === s);
              const sp = sparks[s];
              const q = book.quotes[s];
              const day = q?.prevClose ? q.last / q.prevClose - 1 : 0;
              return (
                <li key={s}>
                  <Link href={`/stock/${encodeURIComponent(s)}`}>
                    <div className="sym">
                      <b>{labelOf(s).split(" ")[0]}{p?.kind === "option" && <span className="chip option">opt</span>}{p && p.qty < 0 && <span className="chip short">short</span>}</b>
                      <span>{p ? `${Math.abs(p.qty).toFixed(p.kind === "option" ? 0 : 2)} ${p.kind === "option" ? "contracts" : "shares"}` : q?.name}</span>
                    </div>
                    {sp ? <Sparkline c={sp.c} prevClose={sp.prevClose} /> : <span />}
                    <div className="px">
                      <b>{usd(q?.last ?? 0, 2)}</b>
                      <span className={tone(p ? p.pnlPct : day)}>{pct(p ? p.pnlPct : day)}</span>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>

          <h3 style={{ marginTop: 20 }}>Allocation</h3>
          <div className="alloc">
            {(book.positions.length
              ? [...book.positions.map((p) => ({ k: labelOf(p.symbol).split(" ")[0], w: p.weight, short: p.qty < 0, cash: false })), { k: "Cash", w: Math.max(book.cash, 0) / book.equity, short: false, cash: true }]
              : bets.filter((o) => o.type === "market").map((o) => ({ k: o.symbol, w: (o.notional ?? 0) / START_CASH, short: o.side === "short", cash: false })).concat([{ k: "Cash", w: 1 - bets.reduce((a, o) => a + (o.type === "market" ? o.notional ?? 0 : 0), 0) / START_CASH, short: false, cash: true }])
            )
              .sort((a, b) => b.w - a.w)
              .map((r) => (
                <div className="alloc-row" key={r.k}>
                  <span>{r.k}</span>
                  <div className="alloc-bar"><i className={r.short ? "short" : r.cash ? "cash" : ""} style={{ width: `${Math.min(100, r.w * 100 * 2.5)}%` }} /></div>
                  <span>{(r.w * 100).toFixed(1)}%</span>
                </div>
              ))}
          </div>
          <p className="muted small" style={{ marginTop: 10 }}>
            Long {usd(book.longExposure)} · Short {usd(book.shortExposure)}
          </p>
        </aside>
      </div>
    </main>
  );
}
