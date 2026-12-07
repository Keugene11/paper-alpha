import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Calculator, Table2 } from "lucide-react";
import Header from "@/components/Header";
import { fundBook } from "@/lib/funds";
import { ALL_MODELS, ALL_VALUATIONS, compute, curSym, fmtBig, livePrice, yoy, type Model, type Num } from "@/lib/models";

export const revalidate = 300;
export function generateStaticParams() {
  return Object.keys(ALL_MODELS).map((symbol) => ({ symbol }));
}

const p1 = (x: number | null | undefined, d = 1) => (x == null || !isFinite(x) ? "–" : `${(x * 100).toFixed(d)}%`);
const xf = (x: number | null | undefined) => (x == null || !isFinite(x) ? "–" : `${x.toFixed(1)}x`);

export default async function ModelPage({ params }: { params: Promise<{ symbol: string }> }) {
  const symbol = decodeURIComponent((await params).symbol).toUpperCase();
  const m = ALL_MODELS[symbol];
  if (!m) notFound();
  const v = ALL_VALUATIONS[symbol];
  const book = await fundBook("library");
  const { price, fx } = await livePrice(symbol, m.currency).catch(() => ({ price: 0, fx: 1 }));
  const c = compute(m, v, price, fx);
  const pos = book.positions.find((p) => p.symbol === symbol);
  const working = book.orders.some((o) => o.symbol === symbol && o.side === "buy" && o.status === "pending");
  const stop = book.orders.find((o) => o.symbol === symbol && o.type === "stop" && o.status === "pending")?.stop;
  const cur = curSym(m);
  const downside = stop && price ? stop / price - 1 : null;

  return (
    <main>
      <Header book={book} />
      <Link href="/f/library#models" className="back"><ArrowLeft size={15} /> The Library · models</Link>
      <h2 style={{ marginBottom: 4 }}>{m.name} ({symbol})</h2>
      <p className="muted small" style={{ marginTop: 0 }}>
        ${price.toFixed(2)} · {pos ? `held by The Library (${(pos.weight * 100).toFixed(1)}%)` : working ? "The Library is buying" : "not held by The Library"} · built {m.built}
        {m.currency && m.currency !== "USD" && ` · figures in ${m.currency}, ${fx.toFixed(fx > 100 ? 0 : 2)} per USD`}
      </p>
      <details className="small muted"><summary>Data source</summary><p>{m.source}</p></details>
      {m.sharesForValuation && <p className="muted small">Share count for the valuation: {(m.sharesForValuation.value / 1e6).toFixed(0)}M ({m.sharesForValuation.source}), because the {m.sharesForValuation.reason}.</p>}

      {v && (
        <section>
          <h2><Calculator size={18} /> The calculation</h2>
          <p className="why-head">{v.verdict}</p>
          <p>{v.thesis}</p>
          <div className="table-wrap">
            <table className="screen model-scen">
              <thead><tr><th>Scenario</th><th>Probability</th><th>Steps</th><th>Value / share</th><th>vs ${price.toFixed(2)}</th></tr></thead>
              <tbody>
                {c.scenarios.map((s) => (
                  <tr key={s.name}>
                    <td><b>{s.name}</b><div className="muted small">{s.why}</div></td>
                    <td>{(s.p * 100).toFixed(0)}%</td>
                    <td>
                      <ol className="calc-steps">
                        {s.steps.map((st) => <li key={st.label}><span className="muted">{st.label}:</span> {st.formula} = <b>{st.value}</b></li>)}
                      </ol>
                    </td>
                    <td><b>${s.value.toFixed(2)}</b></td>
                    <td className={s.ret >= 0 ? "up" : "down"}>{p1(s.ret, 0)}</td>
                  </tr>
                ))}
                <tr>
                  <td colSpan={3}><b>Probability-weighted value</b>: {c.scenarios.map((s) => `${(s.p * 100).toFixed(0)}% × $${s.value.toFixed(0)}`).join(" + ")}</td>
                  <td><b>${c.expected.toFixed(2)}</b></td>
                  <td className={c.priceRet >= 0 ? "up" : "down"}><b>{p1(c.priceRet, 0)}</b></td>
                </tr>
                {c.dividend > 0 && (
                  <tr><td colSpan={4}>Plus dividends over 12 months</td><td>+{p1(c.dividend, 1)}</td></tr>
                )}
                <tr>
                  <td colSpan={4}><b>Expected 12-month return</b>{v.role === "hedge" ? " (held as a hedge: judged on what it does in the bad scenarios, not on this number)" : ""}. Cash in T-bills earns ~5% for comparison.</td>
                  <td className={c.expectedRet >= 0.05 ? "up" : "down"}><b>{p1(c.expectedRet, 0)}</b></td>
                </tr>
                {downside != null && (
                  <tr>
                    <td colSpan={3}>Risk: stop at ${stop!.toFixed(2)} = {p1(downside, 0)} from here. Reward / risk = {p1(c.expectedRet, 0)} ÷ {p1(-downside, 0)}</td>
                    <td colSpan={2}><b>{(c.expectedRet / -downside).toFixed(2)}x</b></td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section>
        <h2>Valuation today</h2>
        <div className="model-kpis">
          <K k="Market cap" v={fmtBig(c.marketCap, cur)} />
          <K k={c.netCash >= 0 ? "Net cash" : "Net debt"} v={fmtBig(Math.abs(c.netCash), cur)} />
          <K k="Enterprise value" v={fmtBig(c.ev, cur)} />
          <K k="TTM revenue" v={c.revTTM != null ? fmtBig(c.revTTM, cur) : "–"} />
          <K k="3-yr revenue CAGR" v={p1(c.cagr3)} />
          <K k="Gross margin (TTM)" v={p1(c.grossMargin)} />
          <K k="Operating margin (TTM)" v={p1(c.opMargin)} />
          <K k="Net margin (TTM)" v={p1(c.netMargin)} />
          <K k="P/E (TTM)" v={xf(c.pe)} />
          <K k="EV / sales" v={xf(c.evSales)} />
          <K k="EV / EBIT" v={xf(c.evEbit)} />
          <K k="FCF (TTM)" v={c.fcfTTM != null ? fmtBig(c.fcfTTM, cur) : "–"} />
          <K k="FCF yield" v={p1(c.fcfYield)} />
        </div>
        <p className="muted small">Cash includes short-term investments; debt is long-term plus current debt (balance sheet as of {m.balance.cash?.asOf ?? "latest filing"}). FCF = operating cash flow − capex.</p>
      </section>

      <section>
        <h2><Table2 size={18} /> Quarterly model</h2>
        <ModelTable m={m} />
      </section>

      {m.sourcesList && m.sourcesList.length > 0 && (
        <section>
          <h3>Sources</h3>
          <ul className="small">{m.sourcesList.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer">{s.title}</a></li>)}</ul>
        </section>
      )}
    </main>
  );
}

function K({ k, v }: { k: string; v: string }) {
  return <div className="model-kpi"><span className="muted small">{k}</span><b>{v}</b></div>;
}

const LABELS: [string, string][] = [
  ["revenue", "Revenue"], ["cogs", "COGS"], ["grossProfit", "Gross profit"], ["rnd", "R&D"], ["sm", "Sales & marketing"], ["ga", "G&A"], ["sga", "SG&A"],
  ["opex", "OpEx"], ["opIncome", "Operating income"], ["pretax", "Pretax income"], ["tax", "Taxes"], ["netIncome", "Net income"], ["eps", "EPS (diluted)"], ["shares", "Diluted shares"],
];

function ModelTable({ m }: { m: Model }) {
  const N = 12;
  const qs = m.quarters.slice(-N);
  const tail = (xs: Num[] | undefined) => (xs ?? []).slice(-N);
  const mil = (x: Num) => (x == null ? "–" : Math.abs(x) >= 1e5 ? Math.round(x / 1e6).toLocaleString("en-US") : x.toFixed(2));
  const pc = (x: Num) => (x == null || !isFinite(x) ? "–" : `${Math.round(x * 100)}%`);
  const rev = m.lines.revenue ?? [];
  const div = (a: Num[] | undefined, b: Num[]) => (a ?? []).map((x, i) => (x != null && b[i] ? x / (b[i] as number) : null));
  const segRev = m.segments?.revenue ?? {};
  const segOI = m.segments?.opIncome ?? {};
  const prods = m.products ?? {};
  const label = (d: string) => { const [y, mo] = d.split("-"); return `${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][+mo - 1]} '${y.slice(2)}`; };
  const fcf = (m.lines.cfo ?? []).map((x, i) => (x != null && m.lines.capex?.[i] != null ? x - (m.lines.capex![i] as number) : null));
  const Row = ({ name, xs, f = mil, b = false, sub = false }: { name: string; xs: Num[]; f?: (x: Num) => string; b?: boolean; sub?: boolean }) => (
    <tr className={b ? "m-total" : sub ? "m-sub" : ""}><td>{name}</td>{tail(xs).map((x, i) => <td key={i}>{f(x)}</td>)}</tr>
  );
  const Head = ({ t }: { t: string }) => <tr className="m-head"><td colSpan={N + 1}>{t}</td></tr>;
  return (
    <>
      <p className="muted small">In {m.currency && m.currency !== "USD" ? `${m.currency} ` : "$"}millions except per-share. Quarters by period end. Q4 figures are fiscal year minus the first three quarters.</p>
      <div className="table-wrap">
        <table className="screen model-table">
          <thead><tr><th></th>{qs.map((q) => <th key={q}>{label(q)}</th>)}</tr></thead>
          <tbody>
            {Object.keys(segRev).length > 0 && <Head t="Revenue by segment" />}
            {Object.entries(segRev).map(([k, xs]) => <Row key={k} name={k} xs={xs} sub />)}
            {Object.keys(prods).length > 0 && <Head t="Revenue by product" />}
            {Object.entries(prods).map(([k, xs]) => <Row key={k} name={k} xs={xs} sub />)}
            <Head t="Income statement" />
            {LABELS.filter(([k]) => m.lines[k]).map(([k, n]) => <Row key={k} name={n} xs={m.lines[k]} b={["revenue", "grossProfit", "opIncome", "netIncome"].includes(k)} />)}
            {Object.keys(segOI).length > 0 && <Head t="Segment operating income and opex (revenue − operating income)" />}
            {Object.entries(segOI).map(([k, xs]) => <Row key={k} name={`${k} op. income`} xs={xs} sub />)}
            {Object.entries(segOI).filter(([k]) => segRev[k]).map(([k, xs]) => <Row key={k + "x"} name={`${k} costs`} xs={segRev[k].map((r, i) => (r != null && xs[i] != null ? r - (xs[i] as number) : null))} sub />)}
            <Head t="Cash flow" />
            {m.lines.cfo && <Row name="Operating cash flow" xs={m.lines.cfo} />}
            {m.lines.capex && <Row name="Capex" xs={m.lines.capex} />}
            {m.lines.cfo && m.lines.capex && <Row name="Free cash flow" xs={fcf} b />}
            {m.lines.sbc && <Row name="Stock comp" xs={m.lines.sbc} />}
            <Head t="Ratios" />
            <Row name="Revenue growth y/y" xs={yoy(rev)} f={pc} b />
            {Object.entries(segRev).map(([k, xs]) => <Row key={k + "g"} name={`${k} growth y/y`} xs={yoy(xs)} f={pc} sub />)}
            {Object.entries(prods).map(([k, xs]) => <Row key={k + "g"} name={`${k} growth y/y`} xs={yoy(xs)} f={pc} sub />)}
            {m.lines.grossProfit && <Row name="Gross margin" xs={div(m.lines.grossProfit, rev)} f={pc} />}
            {m.lines.opIncome && <Row name="Operating margin" xs={div(m.lines.opIncome, rev)} f={pc} />}
            {m.lines.netIncome && <Row name="Net margin" xs={div(m.lines.netIncome, rev)} f={pc} />}
            {Object.entries(segRev).map(([k, xs]) => <Row key={k + "s"} name={`${k} % of revenue`} xs={div(xs, rev)} f={pc} sub />)}
            {Object.entries(prods).map(([k, xs]) => <Row key={k + "s"} name={`${k} % of revenue`} xs={div(xs, rev)} f={pc} sub />)}
          </tbody>
        </table>
      </div>
    </>
  );
}
