import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { labelOf, parseOption } from "@/lib/engine";
import { FUNDS, fundBook, KNOWN_SYMBOLS } from "@/lib/funds";
import { symbolSeries } from "@/lib/series";
import { getSeries } from "@/lib/yahoo";
import { usd, pct, tone } from "@/lib/format";
import Header from "@/components/Header";
import PriceChart, { type Level } from "@/components/PriceChart";
import Decisions from "@/components/Decisions";
import WhyBox from "@/components/WhyBox";

export const revalidate = 60;

export default async function StockPage({ params, searchParams }: { params: Promise<{ symbol: string }>; searchParams: Promise<{ fund?: string }> }) {
  const symbol = decodeURIComponent((await params).symbol).toUpperCase();
  if (!KNOWN_SYMBOLS.has(symbol)) notFound();
  const fid = (await searchParams).fund;
  const fund = FUNDS.find((f) => f.id === fid) ?? FUNDS[0];
  const book = await fundBook(fund.id);
  const series = await symbolSeries(symbol, "1D", book).catch(() => null);
  if (!series) notFound();
  const year = await getSeries(symbol, "1d", "1y").catch(() => null);

  const pos = book.positions.find((p) => p.symbol === symbol);
  const entry = [...book.orders].reverse().find((o) => o.symbol === symbol && o.thesis);
  const t = entry?.thesis;
  const whyOrder = [...book.orders].reverse().find((o) => o.symbol === symbol && o.why && (o.side === "buy" || o.side === "short")) ?? [...book.orders].reverse().find((o) => o.symbol === symbol && o.why);
  const stop = book.orders.find((o) => o.symbol === symbol && o.type === "stop" && o.status === "pending")?.stop;
  const levels: Level[] = [];
  if (pos) levels.push({ value: pos.avgCost, label: "Avg cost", tone: "muted" });
  if (stop) levels.push({ value: stop, label: "Stop", tone: "down" });
  if (t?.target) levels.push({ value: t.target, label: "Target", tone: "up" });
  const opt = parseOption(symbol);
  const hi52 = year?.c.length ? Math.max(...year.c) : null;
  const lo52 = year?.c.length ? Math.min(...year.c) : null;

  return (
    <main>
      <Header book={book} />
      <div className="grid-main">
        <div>
          <Link href={`/f/${fund.id}`} className="back"><ArrowLeft size={15} /> {fund.name}</Link>
          <PriceChart
            initial={series}
            symbol={symbol}
            title={`${labelOf(symbol)} · ${series.name}`}
            levels={levels}
            height={340}
            fund={fund.id}
          />
          <p className="muted small">Dashed lines: your average cost, stop-loss and price target. B/S dots mark fills; hover them for details.</p>

          {t && (
            <section>
              <h2>Why {fund.kind === "claude" ? "I" : "the fund"} {entry!.side === "short" ? "shorted" : "own"} {labelOf(symbol)}</h2>
              <div className="prose">
                <p>{t.summary}</p>
                <h4>Why now</h4>
                <p>{t.whyNow}</p>
              </div>
              <div className="thesis-grid">
                <div>
                  <h4>Catalysts</h4>
                  <ul>{t.catalysts.map((c) => <li key={c}>{c}</li>)}</ul>
                </div>
                <div>
                  <h4>What would make me wrong</h4>
                  <ul>{t.risks.map((c) => <li key={c}>{c}</li>)}</ul>
                </div>
              </div>
              <p className="muted small">
                Target {usd(t.target)} · {t.horizon} · conviction {t.conviction}/5
              </p>
            </section>
          )}

          {!t && whyOrder && (
            <section>
              <h2>Why {fund.name} {whyOrder.side === "buy" ? "bought" : whyOrder.side === "sell" ? "sold" : whyOrder.side === "short" ? "shorted" : "covered"} {labelOf(symbol)}</h2>
              <p className="why-head">{whyOrder.why!.headline}</p>
              <WhyBox o={whyOrder} open label="Full reasoning" />
            </section>
          )}

          <section>
            <h2>Decisions on {labelOf(symbol)}</h2>
            <Decisions book={book} symbol={symbol} fund={fund.id} />
          </section>
        </div>

        <aside className="side">
          <h3>{pos ? `Held by ${fund.name}` : `Not held by ${fund.name}`}</h3>
          {pos ? (
            <div className="alloc" style={{ gap: 6 }}>
              <Row k={pos.kind === "option" ? "Contracts" : "Shares"} v={`${pos.qty < 0 ? "short " : ""}${Math.abs(pos.qty).toFixed(pos.kind === "option" ? 0 : 4)}`} />
              <Row k="Average cost" v={usd(pos.avgCost, 2)} />
              <Row k="Market value" v={usd(Math.abs(pos.value), 2)} />
              <Row k="Total return" v={<span className={tone(pos.pnl)}>{usd(pos.pnl, 2)} ({pct(pos.pnlPct)})</span>} />
              <Row k="Today" v={<span className={tone(pos.dayPct)}>{pct(pos.dayPct)}</span>} />
              <Row k="Portfolio weight" v={pct(pos.weight, false)} />
              {stop && <Row k="Stop-loss" v={usd(stop, 2)} />}
              {t && <Row k="Target" v={usd(t.target, 2)} />}
            </div>
          ) : (
            <p className="muted small">{entry?.status === "pending" ? "Order working; see decisions." : "No open position."}</p>
          )}
          <h3 style={{ marginTop: 18 }}>Stats</h3>
          <div className="alloc" style={{ gap: 6 }}>
            <Row k="Last" v={usd(series.last, 2)} />
            <Row k="Prev close" v={usd(series.prevClose, 2)} />
            {hi52 && lo52 && <Row k="1Y range" v={`${usd(lo52, 2)} – ${usd(hi52, 2)}`} />}
            {opt && <Row k="Expiry" v={opt.expiry} />}
            {opt && <Row k="Strike" v={usd(opt.strike, 2)} />}
          </div>
        </aside>
      </div>
    </main>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 14, padding: "6px 0", borderBottom: "1px solid var(--line)", fontVariantNumeric: "tabular-nums" }}>
      <span className="muted">{k}</span>
      <span>{v}</span>
    </div>
  );
}
