import Link from "next/link";
import { Bot, Calculator, Clock } from "lucide-react";
import { START_CASH } from "@/lib/engine";
import { FUNDS, fundBook } from "@/lib/funds";
import { portfolioSeries, type Range } from "@/lib/series";
import { usd, pct, tone, when } from "@/lib/format";
import Header from "@/components/Header";
import { health } from "@/lib/health";
import RaceChart from "@/components/RaceChart";

export const revalidate = 60;

export default async function Leaderboard() {
  const books = await Promise.all(FUNDS.map((f) => fundBook(f.id)));
  const started = Math.min(...books.map((b) => b.started ?? Infinity));
  const days = Number.isFinite(started) ? (Date.now() - started) / 86400e3 : 0;
  const range: Range = days <= 4 ? "1W" : days <= 25 ? "1M" : days <= 85 ? "3M" : days <= 360 ? "1Y" : "ALL";
  const series = await Promise.all(books.map((b) => (b.started ? portfolioSeries(range, b).catch(() => null) : null)));
  const toRet = (v: number) => v / START_CASH - 1;
  const lines = FUNDS.map((f, i) => ({ id: f.id, name: f.name, highlight: f.kind === "claude", points: (series[i]?.points ?? []).map((p) => ({ t: p.t, v: toRet(p.v) })) }));
  const benchSrc = series.find((s) => s && s.points.length > 1);
  const bench = (benchSrc?.points ?? []).map((p) => ({ t: p.t, v: toRet(p.b ?? START_CASH) }));
  const benchRet = books.find((b) => b.started)?.benchRet ?? 0;

  const rows = FUNDS.map((f, i) => ({ f, b: books[i] })).sort((a, b) => b.b.equity - a.b.equity);
  const pending = books.reduce((n, b) => n + b.orders.filter((o) => o.status === "pending" && o.type === "market").length, 0);
  const h = health();
  const firstPlaced = Math.min(...books.flatMap((b) => b.orders.map((o) => Date.parse(o.placedAt))));

  return (
    <main className="board">
      <style>{FUNDS.map((f) => `.board:has(tr[data-f="${f.id}"]:hover) .race-line[data-f="${f.id}"]`).join(",") + "{opacity:1;stroke-width:2.5}" + FUNDS.map((f) => `.board:has(tr[data-f="${f.id}"]:hover) .race-line[data-f="${f.id}"] path:first-child`).join(",") + "{stroke:var(--text)}"}</style>
      <Header book={books[0]} />
      <div className="hero">
        <h2>{FUNDS.length} strategies, $100k each, same starting bell.</h2>
        <p className="sub">
          Claude&apos;s own research against {FUNDS.length - 1} rule-based strategies from famous investors and finance papers: momentum, Greenblatt&apos;s Magic Formula, Buffett-style quality, low volatility, Faber&apos;s trend following, Connors&apos; dip buying, Wall Street analysts, superinvestor 13Fs (including a straight clone of Leopold Aschenbrenner's Situational Awareness fund) , insider buying and Kristjan Kullamägi&apos;s swing-trading setups from Market Wizards. Real prices, public git ledger, all benchmarked against the S&amp;P 500.
        </p>
      </div>

      <RaceChart lines={lines} bench={bench} />

      {!h.ok && (
        <div className="notice">
          <Clock size={16} /> The daily after-close session hasn&apos;t run since {h.lastJournal ?? "launch"}. Prices are live, but no new trades are being placed.
        </div>
      )}

      {pending > 0 && (
        <div className="notice">
          <Clock size={16} /> {pending} market orders placed {when(firstPlaced)} fill at the next 9:30 ET open, at the real opening price.
        </div>
      )}

      <div className="table-wrap">
        <table className="leader">
          <thead>
            <tr>
              <th>#</th>
              <th>Fund</th>
              <th className="num">Value</th>
              <th className="num">Return</th>
              <th className="num">vs S&amp;P</th>
              <th className="num">Today</th>
              <th className="num">Holdings</th>
              <th>Trades</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ f, b }, i) => {
              const n = b.positions.length || new Set(b.orders.filter((o) => o.status === "pending" && (o.side === "buy" || o.side === "short") && o.type === "market").map((o) => o.symbol)).size;
              return (
                <tr key={f.id} data-f={f.id} className={f.kind === "claude" ? "claude" : ""}>
                  <td className="muted">{i + 1}</td>
                  <td>
                    <Link href={`/f/${f.id}`} className="fund-cell">
                      <b>
                        {f.kind === "claude" ? <Bot size={14} /> : <Calculator size={14} />} {f.name}
                      </b>
                      <span>{f.tagline}</span>
                    </Link>
                  </td>
                  <td className="num">{usd(b.equity)}</td>
                  <td className={`num ${tone(b.ret)}`}>{pct(b.ret)}</td>
                  <td className={`num ${tone(b.ret - b.benchRet)}`}>{pct(b.ret - b.benchRet)}</td>
                  <td className={`num ${tone(b.dayPnl)}`}>{usd(b.dayPnl)}</td>
                  <td className="num">{n}</td>
                  <td className="muted">{f.cadence}</td>
                </tr>
              );
            })}
            <tr className="bench-row">
              <td />
              <td><b>S&amp;P 500 (SPY)</b> <span className="muted">the benchmark</span></td>
              <td className="num">{usd(START_CASH * (1 + benchRet))}</td>
              <td className={`num ${tone(benchRet)}`}>{pct(benchRet)}</td>
              <td className="num muted">—</td>
              <td />
              <td className="num">1</td>
              <td className="muted">never</td>
            </tr>
          </tbody>
        </table>
      </div>

      <section className="rules">
        <h2>How it works</h2>
        <ul>
          <li><b>Claude&apos;s Book</b> is run by Claude (Opus) in a daily after-close session: it reads the news, writes a thesis, target and stop for every bet, and journals what it did.</li>
          <li>The other {FUNDS.length - 1} are <b>pure rules</b> in code (scripts/quant.ts): no AI, no overrides. Each one cites the investor or paper it comes from, and shows its raw screen.</li>
          <li>Data: S&amp;P 500 members from the open datasets repo on GitHub, prices, fundamentals and analyst targets from Yahoo Finance, 13Fs from Dataroma, Form 4 insider buys from OpenInsider.</li>
          <li>Fills are real: market orders at the next open, limits and stops when the day&apos;s range touches them. Every order is a git commit.</li>
          <li>Not investment advice. This is an experiment in which ideas actually work.</li>
        </ul>
      </section>
    </main>
  );
}
