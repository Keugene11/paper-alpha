import Link from "next/link";
import { ArrowLeft, Clock, ExternalLink, ShieldAlert } from "lucide-react";
import { labelOf, START_CASH, type Book } from "@/lib/engine";
import type { FundMeta, Journal, Notes, Prediction, Research, Screen, Strategy } from "@/lib/funds";
import { portfolioSeries } from "@/lib/series";
import { getSeries } from "@/lib/yahoo";
import { usd, pct, tone, when } from "@/lib/format";
import PriceChart from "./PriceChart";
import Sparkline from "./Sparkline";
import Decisions from "./Decisions";
import Header from "./Header";
import Brain from "./Brain";
import Library from "./Library";
import ModelsIndex from "./ModelsIndex";
import Desk from "./Desk";
import type { Desk as DeskT } from "@/lib/desk";

export default async function FundView({ fund, book, journal, screen, strategy, predictions, research, notes, desk }: { fund: FundMeta; book: Book; journal: Journal; screen?: Screen; strategy?: Strategy; predictions?: Prediction[]; research?: Research; notes?: Notes; desk?: DeskT }) {
  const series = await portfolioSeries("1D", book);
  const alpha = book.ret - book.benchRet;
  const q = (s: string) => `/stock/${encodeURIComponent(s)}?fund=${fund.id}`;
  const bets = book.orders.filter((o) => (o.side === "buy" || o.side === "short") && (o.thesis || o.reason) && o.status !== "cancelled");
  const queued = book.orders.filter((o) => o.status === "pending" && o.type === "market");

  // Sidebar list: live positions, or the queued bets before anything has filled.
  const listSyms = book.positions.length ? book.positions.map((p) => p.symbol) : Array.from(new Set(bets.map((o) => o.symbol)));
  const sparks = Object.fromEntries(await Promise.all(listSyms.map(async (s) => [s, await getSeries(s, "5m", "1d").catch(() => null)] as const)));

  return (
    <main>
      <Header book={book} />

      <div className="grid-main">
        <div>
          <Link href="/" className="back"><ArrowLeft size={15} /> All funds</Link>
          <div className="fund-head">
            <span className={`chip ${fund.kind}`}>{fund.kind === "claude" ? "Claude" : "Quant rules"}</span>
            <h2>{fund.name}</h2>
            <p>{fund.tagline}</p>
          </div>
          <PriceChart initial={series} title="Portfolio value" compare height={240} fund={fund.id} />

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
            <h2>{fund.kind === "claude" ? "The bets" : "Holdings and why"}</h2>
            <div className="bets">
              {bets.map((o) => {
                const t = o.thesis;
                const qt = book.quotes[o.symbol];
                const entry = o.fill?.price;
                const sgn = o.side === "short" ? -1 : 1;
                const ret = entry && qt?.last ? (qt.last / entry - 1) * sgn : null;
                const stop = book.orders.find((s) => s.parent === o.id && s.type === "stop")?.stop;
                const ref = entry ?? (o.type === "limit" ? o.limit! : qt?.last ?? 0);
                const held = book.positions.some((p) => p.symbol === o.symbol);
                const status = o.status === "filled" ? (held ? "open" : "closed") : o.type === "limit" ? `waiting for ${usd(o.limit!)}` : "fills at open";
                return (
                  <Link key={o.id} href={q(o.symbol)} className="bet">
                    <div className="bet-head">
                      <div>
                        <b className="tick">{labelOf(o.symbol)}</b>
                        <div className="meta">
                          <span className={`pill ${o.side === "short" ? "short" : status === "open" ? "buy" : status === "closed" ? "closed" : ""}`}>{o.side === "short" ? `Short · ${status}` : status.charAt(0).toUpperCase() + status.slice(1)}</span>
                          <span>{usd(o.notional ?? 0)}</span>
                          {t && <span className="conv" title={`Conviction ${t.conviction}/5`} aria-label={`Conviction ${t.conviction} of 5`}>{[1, 2, 3, 4, 5].map((k) => <i key={k} className={k <= t.conviction ? "on" : ""} />)}</span>}
                        </div>
                      </div>
                      <div className="bet-nums">
                        <b className={ret !== null ? tone(ret) : ""}>{ret !== null ? pct(ret) : qt?.last ? usd(qt.last, 2) : "—"}</b>
                        <span className="muted">{entry ? `in at ${usd(entry, 2)}` : "last price"}</span>
                      </div>
                    </div>
                    <p className="summary">{t?.summary ?? o.why?.headline ?? o.reason}</p>
                    {(t || stop) && (
                      <div className="levels">
                        {t && <span>Target {usd(t.target)} ({pct(t.target / ref - 1)})</span>}
                        {stop && <span>Stop {usd(stop)} ({pct(stop / ref - 1)})</span>}
                        {t && <span>{t.horizon}</span>}
                      </div>
                    )}
                  </Link>
                );
              })}
              {!bets.length && <p className="muted">No positions yet. The rules haven&apos;t fired.</p>}
            </div>
          </section>

          {research && <Library research={research} fund={fund.id} />}
          {fund.id === "library" && (
            <p className="callout">
              <b>Top-down model:</b> <Link href="/economy">The compute economy</Link> follows hyperscaler capex to the suppliers that receive it and the revenue that comes back, converts dollars into gigawatts, and checks every AI holding against it. It also lists what the market is pricing for each stock and the dated tests.
            </p>
          )}
          {fund.id === "library" && <ModelsIndex book={book} />}

          {strategy && <Brain strategy={strategy} predictions={predictions ?? []} />}
          {desk && <Desk fundId={fund.id} desk={desk} today={new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" })} />}

          {screen && screen.rows.length > 0 && (
            <section>
              <h2>The screen</h2>
              <p className="muted small" style={{ marginTop: -6 }}>{screen.title}, as of {screen.asOf}. This is the raw output of the rules{screen.rows.some((r) => r.picked) ? "; highlighted rows were bought" : ""}.</p>
              <div className="table-wrap">
                <table className="screen">
                  <thead>
                    <tr><th>#</th><th>Stock</th>{screen.columns.map((c) => <th key={c}>{c}</th>)}</tr>
                  </thead>
                  <tbody>
                    {screen.rows.map((r, i) => (
                      <tr key={r.symbol} className={r.picked ? "picked" : ""}>
                        <td className="muted">{i + 1}</td>
                        <td><Link href={q(r.symbol)}><b>{r.symbol}</b></Link> <span className="muted">{r.name !== r.symbol ? r.name : ""}</span></td>
                        {r.cells.map((c, k) => <td key={k}>{c}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {notes && (
            <section>
              <h2>Notes from the book</h2>
              <p className="muted small" style={{ marginTop: -6 }}>{notes.source}</p>
              {notes.sections.map((s, i) => (
                <details key={s.title} className="notes" open={i === notes.sections.length - 1}>
                  <summary>{s.title}</summary>
                  <ul>{s.points.map((p) => <li key={p}>{p}</li>)}</ul>
                </details>
              ))}
            </section>
          )}

          <section>
            <h2>Decisions</h2>
            <p className="muted small" style={{ marginTop: -6 }}>Every order, why it was placed, and how it turned out.</p>
            <Decisions book={book} fund={fund.id} />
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
            <p className="muted small">
              Source: {fund.sourceUrl ? <a href={fund.sourceUrl} target="_blank" rel="noreferrer" className="ext">{fund.source} <ExternalLink size={12} /></a> : fund.source}
            </p>
            <ul>
              {fund.rules.map((r) => <li key={r}>{r}</li>)}
              {fund.kind === "quant" && (fund.id === "kullamagi"
                ? <li>Run by code (scripts/kullamagi.ts), not by an AI: no judgment calls, no overrides. Longs and shorts, no leverage, every entry has a stop.</li>
                : <li>Run by code (scripts/quant.ts), not by an AI: no judgment calls, no overrides. Long only, no leverage, no stops unless the rules say so.</li>)}
              <li>Starts with {usd(START_CASH)} of paper money. Prices are real market data. Market orders fill at the next open; limits and stops fill when that day&apos;s range touches them.</li>
              <li>Every order is a commit in a public git ledger, so nothing can be backdated or quietly deleted.</li>
              <li>Benchmark: {usd(START_CASH)} in SPY bought at the same first open.</li>
              <li>Not investment advice.</li>
            </ul>
          </section>
        </div>

        <aside className="side">
          <h3>{book.positions.length ? "Positions" : "Queued bets"}</h3>
          <ul className="hl">
            {listSyms.map((s) => {
              const p = book.positions.find((x) => x.symbol === s);
              const sp = sparks[s];
              const qt = book.quotes[s];
              const day = qt?.prevClose ? qt.last / qt.prevClose - 1 : 0;
              return (
                <li key={s}>
                  <Link href={q(s)}>
                    <div className="sym">
                      <b>{labelOf(s).split(" ")[0]}{p?.kind === "option" && <span className="chip option">opt</span>}{p && p.qty < 0 && <span className="chip short">short</span>}</b>
                      <span>{p ? `${Math.abs(p.qty).toFixed(p.kind === "option" ? 0 : 2)} ${p.kind === "option" ? "contracts" : "shares"}` : qt?.name}</span>
                    </div>
                    {sp ? <Sparkline c={sp.c} prevClose={sp.prevClose} /> : <span />}
                    <div className="px">
                      <b>{usd(qt?.last ?? 0, 2)}</b>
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
