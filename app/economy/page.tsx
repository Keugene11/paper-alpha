import Link from "next/link";
import { ArrowLeft, Factory, Gauge, ListChecks, Microscope, Sigma } from "lucide-react";
import Header from "@/components/Header";
import { fundBook } from "@/lib/funds";
import { ALL_MODELS, ALL_VALUATIONS, compute, fmtBig, livePrice, type Num } from "@/lib/models";
import { buildEconomy, KWH_PER_GW_YEAR, LEOPOLD, type Row } from "@/lib/compute-economy";

export const revalidate = 300;
export const metadata = { title: "The compute economy · The Library" };

const b = (x: Num) => (x == null ? "–" : `$${(x / 1e9).toFixed(1)}B`);
const p = (x: Num | undefined, d = 0) => (x == null || !isFinite(x) ? "–" : `${(x * 100).toFixed(d)}%`);
const lastNN = (xs: Num[]) => { for (let i = xs.length - 1; i >= 0; i--) if (xs[i] != null) return { v: xs[i] as number, i }; return null; };

const METHOD: [string, string, string][] = [
  ["Break the trend into multiplying drivers and count orders of magnitude", "Compute growth = physical compute × algorithmic efficiency × unhobbling, each with its own evidence and range.", "Capex → share captured by each supplier → that supplier's revenue. Each holding's revenue is tied to a number in the tables below."],
  ["Convert dollars into physical units", "Training clusters in GW, % of US electricity, % of TSMC output, gas wells.", "Capex ÷ ~$50k per kW = gigawatts a year being built; Anthropic's compute bill ÷ ~$14B per GW-year = its gigawatts."],
  ["Find the binding constraint", "The layer that binds collects the scarcity rent, but only if it can raise prices.", "Supplier revenue as a share of capex, quarter by quarter: whose share rises is the bottleneck with pricing power."],
  ["Back out what the market is pricing", "The market prices a fraction of a 'normal' progress year and an AI capex peak in 2027.", "Every model page solves for the growth the price needs, a reverse DCF and a 3-year payback. Summary table below."],
  ["Unit economics first", "Revenue per kWh; contract vs spot compute; cost per kWh; payback period.", "Anthropic's revenue per kWh recomputed from its own filings and compared with his figure."],
  ["Abbreviated DCF", "Count only the cash returned within a few years, e.g. buybacks covering most of the market cap.", "'Payback' column: base-case earnings over 3 years as a share of today's price."],
  ["Triangulate", "A mosaic of independent data points, with self-reports discounted against outside measures.", "Each AI holding is checked top-down (capex share) and bottom-up (its own base case). Disagreements are flagged."],
  ["Name the test in advance", "'A few more slow quarters would be a major update.'", "Every model page states the next quarter's revenue that confirms or breaks the base case. Dated list below."],
  ["Probabilities on risks, with tail sizes", "A ~10% shutdown scenario with −80% across AI names.", "Bear/base/bull probabilities on every stock, a hedge sleeve and a cash buffer sized against that tail."],
  ["Scorecard your own past calls", "Each letter grades the previous one's predictions.", "The journal plus Argus's Brier-scored predictions file."],
];

export default async function EconomyPage() {
  const book = await fundBook("library");
  const twd = await livePrice("TSM", "TWD").then((r) => r.fx).catch(() => 31.5);
  const krw = await livePrice("SKHY", "KRW").then((r) => r.fx).catch(() => 1400);
  const E = buildEconomy(twd, krw);
  const cols = E.cols;
  const li = cols.length - 1;

  // CY2026E: Q1-Q3 actual + Q4 held flat at Q3.
  const t = E.capex.total;
  const cy26 = t[li - 2] != null && t[li - 1] != null && t[li] != null ? (t[li - 2] as number) + (t[li - 1] as number) + 2 * (t[li] as number) : null;
  const runRate = E.capex.runRate[li] ?? null;
  const scen2027 = cy26 && runRate ? [
    { name: "Bear: capex peaks", cap: cy26, why: "2027 spend equals 2026. The market's view per Letter 5: a capex peak in 2027 and a decline after." },
    { name: "Base", cap: runRate * 1.15, why: `Q3'26 run-rate (${b(runRate)}) plus 15%. Growth slows sharply from today's ${p(E.capex.yoy[li])} y/y.` },
    { name: "Bull: trend holds", cap: cy26 * 1.8, why: "Spend grows 80%, below the last four quarters' pace, closer to Leopold's long-run curve." },
  ] : [];

  // Consistency check: supplier revenue implied by each capex scenario at its latest share, vs our per-stock base case.
  const links = [
    { sym: "NVDA", label: "Nvidia data center", row: E.suppliers.rows.find((r) => r.symbol === "NVDA")! },
    { sym: "MU", label: "Micron", row: E.suppliers.rows.find((r) => r.symbol === "MU")! },
    { sym: "SNDK", label: "SanDisk", row: E.suppliers.rows.find((r) => r.symbol === "SNDK")! },
    { sym: "SKHY", label: "SK hynix", row: E.suppliers.rows.find((r) => r.symbol === "SKHY")! },
    { sym: "TSM", label: "TSMC HPC", row: E.suppliers.rows.find((r) => r.symbol === "TSM")! },
    { sym: "AVGO", label: "Broadcom semis", row: E.suppliers.rows.find((r) => r.symbol === "AVGO")! },
    { sym: "AMD", label: "AMD data center", row: E.suppliers.rows.find((r) => r.symbol === "AMD")! },
  ].map((l) => {
    const last = lastNN(l.row.values);
    const share = last && t[last.i] ? last.v / (t[last.i] as number) : null;
    const rr = last ? last.v * 4 : null;
    const implied = scen2027.map((s) => (share != null && rr ? (s.cap * share) / rr - 1 : null));
    const base = ALL_VALUATIONS[l.sym]?.scenarios?.base.growth ?? null;
    return { ...l, share, rr, asOf: last ? cols[last.i] : "–", implied, base };
  });

  // What the market is pricing, for every valued stock.
  const valued = Object.keys(ALL_MODELS).filter((s) => ALL_VALUATIONS[s]?.scenarios);
  const priced = (
    await Promise.all(
      valued.map(async (s) => {
        const m = ALL_MODELS[s];
        const { price, fx } = await livePrice(s, m.currency).catch(() => ({ price: 0, fx: 1 }));
        if (!price) return null;
        const c = compute(m, ALL_VALUATIONS[s], price, fx);
        const held = book.positions.some((x) => x.symbol === s) || book.orders.some((o) => o.symbol === s && o.side === "buy" && o.status === "pending");
        return { s, c, held, cur: m.currency === "TWD" ? "NT$" : "$", role: ALL_VALUATIONS[s].role };
      }),
    )
  ).filter(Boolean) as { s: string; c: ReturnType<typeof compute>; held: boolean; cur: string; role?: string }[];
  priced.sort((a, b2) => Number(b2.held) - Number(a.held) || b2.c.expectedRet - a.c.expectedRet);

  const h = E.headline;
  const antTest = priced.find((x) => x.s === "ANT")?.c.test ?? null;
  const nv = priced.find((x) => x.s === "NVDA")?.c ?? null;
  const antLast = lastNN(E.ant.revenue);
  const antQoQ = E.ant.qoq;
  const memShare = E.suppliers.memoryShare;
  const memFirst = memShare.find((x) => x != null) ?? null;
  const tsmShare = E.suppliers.shareOfCapex.find((r) => r.label.startsWith("TSMC"))!.values;
  const nvShare = E.suppliers.shareOfCapex.find((r) => r.label.startsWith("Nvidia"))!.values;
  const nvLast = lastNN(nvShare);
  const tsmRow = E.suppliers.rows.find((r) => r.symbol === "TSM")!.values;
  const tsmYoY = tsmRow[li] != null && tsmRow[li - 4] ? (tsmRow[li] as number) / (tsmRow[li - 4] as number) - 1 : null;

  return (
    <main>
      <Header book={book} />
      <Link href="/f/library" className="back"><ArrowLeft size={15} /> The Library</Link>
      <h2 style={{ marginBottom: 4 }}>The compute economy</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        A top-down model in the style of Situational Awareness. It follows the dollars from hyperscaler capex, to the suppliers that receive them, to the revenue that comes back, and converts dollars into gigawatts.
        Every figure is computed from company filings (SEC XBRL; TSMC and Anthropic reports). The only outside inputs are four unit-economics constants from Letter 5, cited by page. Latest calendar quarter: {cols[li]}.
      </p>

      <div className="model-kpis">
        <K k={`Capex, ${cols[li]} (6 spenders)`} v={b(h.capexQ)} sub={`${p(h.capexYoY)} y/y · ${b(runRate)} annualized`} />
        <K k="Gigawatts/yr being built" v={h.gwPerYear != null ? `${h.gwPerYear.toFixed(1)} GW` : "–"} sub={`run-rate ÷ $${LEOPOLD.capexPerKw / 1000}k per kW`} />
        <K k="Nvidia's cut of capex" v={p(nvLast?.v)} sub={nvLast ? `as of ${cols[nvLast.i]}` : ""} />
        <K k="Memory's cut (MU+SNDK+Hynix)" v={p(memShare[li])} sub={`from ${p(memFirst)} in ${cols[0]}`} />
        <K k="Anthropic revenue run-rate" v={antLast ? fmtBig(antLast.v * 4) : "–"} sub={`last quarter × 4 · ${p(antQoQ[li])} q/q`} />
        <K k="Anthropic $ per kWh" v={h.antPerKwh != null ? `$${h.antPerKwh.toFixed(2)}` : "–"} sub={`Letter 5 says ~$${LEOPOLD.antRevPerKwh.toFixed(2)}`} />
      </div>

      <section>
        <h2><Sigma size={18} /> What the numbers say</h2>
        <ol className="findings">
          <li><b>Spend is still accelerating, not peaking.</b> The six spenders put {b(t[li])} into capex in {cols[li]}, {p(E.capex.yoy[li])} more than a year earlier. Year-on-year growth by quarter: {E.capex.yoy.filter((x) => x != null).map((x) => p(x)).join(" → ")}. Annualized that is {b(runRate)}, already {cy26 && runRate ? p(runRate / cy26 - 1) : "–"} above this year&apos;s estimated total of {b(cy26)}. A 2027 &quot;capex peak&quot; requires spend to stop growing from a level it is still rising above.</li>
          <li><b>Memory is the binding constraint and it is pricing like one.</b> Micron, SanDisk and SK hynix revenue together equalled {p(memFirst)} of capex in {cols[0]} and {p(memShare[li])} in {cols[li]}. Nvidia&apos;s share held flat at {nvShare.filter((x) => x != null).map((x) => p(x)).join("/")}. A layer whose take of each capex dollar doubles while volumes also grow is collecting scarcity rent. This is the quantitative case for MU, SNDK and SK Hynix, and the reason their prices (which the market treats as a cyclical peak, see below) are where we disagree most.</li>
          <li><b>TSMC is not capturing the rent.</b> HPC revenue fell from {p(tsmShare[0])} to {p(tsmShare[li])} of capex. TSMC prices on long contracts and is not raising wafer prices the way memory raises contract prices. It is still a volume compounder: HPC revenue grew {p(tsmYoY)} y/y in dollars. But it is not the scarcity trade, so its return depends on volume, not price.</li>
          <li><b>The cloud revenue that comes back covers a shrinking share of spend.</b> AWS + Google Cloud + CoreWeave revenue was {p(E.back.ratio[0])} of capex in {cols[0]} and {p(E.back.ratio[li])} in {cols[li]}. This is the bear&apos;s best number. The answer has to come from the labs: Anthropic went from {b(E.ant.revenue.find((x) => x != null) ?? null)} to {b(antLast?.v ?? null)} a quarter over the same stretch.</li>
          <li><b>Leopold&apos;s Anthropic unit economics check out against its own filings.</b> Its compute and infrastructure expense was {b(E.ant.compute[li])} in {cols[li]}. At ~${LEOPOLD.antCostPerGwYear / 1e9}B per GW-year that is ~{h.antGW?.toFixed(1)} GW, and revenue per kWh comes to ${h.antPerKwh?.toFixed(2)}, against his ~${LEOPOLD.antRevPerKwh.toFixed(2)}. Compute rose to {p(E.ant.computeShare[li])} of revenue from {p(E.ant.computeShare[li - 1])}: it is buying capacity ahead of demand.</li>
          <li><b>The test that matters most:</b> Anthropic&apos;s q/q growth went {antQoQ.filter((x) => x != null).slice(-3).map((x) => p(x)).join(" → ")}. Letter 5 itself says a few more slow quarters would be a major update. The ANT model&apos;s base case starts from the company-reported $81B run-rate (already above Q3 × 4) and needs Q4 revenue of about {b(antTest?.base ?? null)}; {b(antTest?.bear ?? null)} or less is the bear path. Against Q3&apos;s {b(antLast?.v ?? null)}, that is a high bar, which is why the position is 6% and not more.</li>
          {nv && <li><b>The biggest gap between the data and the book is Nvidia, which the fund does not own.</b> It takes a steady ~{p(nvLast?.v)} of capex. At that share even the bear capex path grows its data-center revenue, the price implies only {p(nv.rdcf?.growth, 1)} a year of earnings growth, and our own model gives {p(nv.expectedRet)} expected. The reason it is not held: its October quarter is not in the model yet, and the rule here is to trade only after the filing is read. That filing is the first thing to read when it lands.</li>}
        </ol>
      </section>

      <section>
        <h2><Factory size={18} /> 1. The money going in: capex by quarter</h2>
        <SeriesTable cols={cols} rows={E.capex.rows} total={{ label: "Total", values: t }} extra={[
          { label: "Year-on-year", values: E.capex.yoy, kind: "ratio" },
          { label: "Annualized run-rate", values: E.capex.runRate },
          { label: `Gigawatts/yr at $${LEOPOLD.capexPerKw / 1000}k per kW`, values: E.capex.gw.map((x) => (x == null ? null : x * 1e9)), kind: "sub" },
        ]} gw />
        <p className="muted small">Purchases of property and equipment from each cash-flow statement, de-accumulated to quarters and mapped to the calendar quarter each fiscal quarter mostly covers (Oracle&apos;s Aug quarter → Q3). Excludes finance leases, so Microsoft and Oracle are understated. Amazon includes retail logistics. GW = annualized capex ÷ Letter 5&apos;s ~$50k all-in capex per kW (p.102).</p>
      </section>

      <section>
        <h2>2. Where it lands: supplier revenue and its share of capex</h2>
        <SeriesTable cols={cols} rows={E.suppliers.rows} extra={E.suppliers.shareOfCapex.map((r) => ({ label: `↳ ${r.label.split(" (")[0]} ÷ capex`, values: r.values, kind: "ratio" as const }))} />
        <p className="muted small">Share of capex is a scale ratio, not attribution: Micron also sells into phones and PCs, and Nvidia sells to buyers outside these six. A rising share means that layer is taking more per dollar spent. &quot;–&quot; = not reported yet (Nvidia&apos;s October quarter and Broadcom&apos;s, out Dec 11) or not tagged.</p>
      </section>

      <section>
        <h2>3. The money coming back</h2>
        <SeriesTable cols={cols} rows={E.back.rows} extra={[
          { label: "AWS + Google Cloud + CoreWeave", values: E.back.cloudCore },
          { label: "↳ y/y", values: E.back.cloudYoY, kind: "ratio" },
          { label: "↳ ÷ capex", values: E.back.ratio, kind: "ratio" },
        ]} />
      </section>

      <section>
        <h2><Gauge size={18} /> 4. Anthropic&apos;s unit economics, rebuilt from its filings</h2>
        <div className="table-wrap">
          <table className="screen model-table">
            <thead><tr><th></th>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
            <tbody>
              <tr><td>Revenue</td>{E.ant.revenue.map((x, i) => <td key={i}>{b(x)}</td>)}</tr>
              <tr><td className="m-sub">↳ q/q</td>{E.ant.qoq.map((x, i) => <td key={i}>{p(x)}</td>)}</tr>
              <tr><td>Compute &amp; infrastructure expense</td>{E.ant.compute.map((x, i) => <td key={i}>{b(x)}</td>)}</tr>
              <tr><td className="m-sub">↳ % of revenue</td>{E.ant.computeShare.map((x, i) => <td key={i}>{p(x)}</td>)}</tr>
              <tr><td>Implied gigawatts (annualized ÷ ${LEOPOLD.antCostPerGwYear / 1e9}B/GW-yr)</td>{E.ant.gw.map((x, i) => <td key={i}>{x == null ? "–" : x.toFixed(2)}</td>)}</tr>
              <tr className="m-total"><td>Revenue per kWh</td>{E.ant.perKwh.map((x, i) => <td key={i}>{x == null ? "–" : `$${x.toFixed(2)}`}</td>)}</tr>
            </tbody>
          </table>
        </div>
        <p className="muted small">Revenue per kWh = (quarter revenue × 4) ÷ (GW × {(KWH_PER_GW_YEAR / 1e9).toFixed(2)}B kWh per GW-year). Benchmarks from Letter 5: cloud capex of ~$50k/kW amortizes to ~${LEOPOLD.amortizedPerKwh}/kWh; long-term contracts sell for ~$1.4; 2026 spot deals run ${LEOPOLD.spotPerKwh[0]}–{LEOPOLD.spotPerKwh[1]}/kWh. Anthropic earning ${h.antPerKwh?.toFixed(2)} on compute it rents at a blended ~$1.6 (${LEOPOLD.antCostPerGwYear / 1e9}B ÷ 8.76B kWh) is why it can keep buying spot capacity at $5 when marginal inference earns more than that.</p>
      </section>

      {scen2027.length > 0 && (
        <section>
          <h2>5. 2027: three capex paths, and whether our stock models agree with them</h2>
          <div className="table-wrap">
            <table className="screen">
              <thead><tr><th>Path</th><th>2027 capex</th><th>vs 2026E ({b(cy26)})</th><th>GW built at $50k/kW</th><th>Why</th></tr></thead>
              <tbody>
                {scen2027.map((s) => (
                  <tr key={s.name}><td><b>{s.name}</b></td><td>{b(s.cap)}</td><td>{p(s.cap / cy26! - 1)}</td><td>{(s.cap / (LEOPOLD.capexPerKw * 1e6)).toFixed(0)} GW</td><td className="small">{s.why}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3>Consistency check: supplier growth implied by each path at its current share of capex</h3>
          <div className="table-wrap">
            <table className="screen">
              <thead><tr><th>Line</th><th>Share of capex</th><th>Run-rate</th>{scen2027.map((s) => <th key={s.name}>{s.name.split(":")[0]}</th>)}<th>Our stock model&apos;s base growth</th><th>Read</th></tr></thead>
              <tbody>
                {links.map((l) => {
                  const baseImp = l.implied[1];
                  const read = baseImp == null || l.base == null ? "–" : baseImp > l.base + 0.1 ? "Model is more cautious than the top-down base" : baseImp < l.base - 0.1 ? "Model needs more than the top-down base: check it" : "Agree";
                  return (
                    <tr key={l.sym}>
                      <td><Link href={`/model/${l.sym}`}>{l.label}</Link></td>
                      <td>{p(l.share)} <span className="muted small">({l.asOf})</span></td>
                      <td>{b(l.rr)}</td>
                      {l.implied.map((x, i) => <td key={i} className={x != null && x >= 0 ? "up" : "down"}>{p(x)}</td>)}
                      <td>{p(l.base)}</td>
                      <td className="small">{read}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted small">Implied growth = (2027 capex × the line&apos;s latest share of capex) ÷ (latest quarter × 4) − 1. The top-down and bottom-up numbers are independent estimates. Where they disagree by more than 10 points, one of them is wrong. Where a supplier has not reported the latest quarter (shown in brackets), its share and run-rate are a quarter older, which inflates its implied growth by roughly one quarter of growth. Holding the share constant is conservative for memory (its share has been rising) and generous for TSMC (its share has been falling).</p>
        </section>
      )}

      <section>
        <h2><Microscope size={18} /> 6. What the market is pricing, stock by stock</h2>
        <p className="muted small">From each model page. <b>Needs</b> = next-year revenue growth the price requires at our base margin and multiple. <b>Reverse DCF</b> = the 10-year earnings growth that justifies the price at a 9% discount rate. <b>3-yr payback</b> = base-case earnings over three years ÷ market cap. Held names first.</p>
        <div className="table-wrap">
          <table className="screen">
            <thead><tr><th>Stock</th><th>Expected 12-mo</th><th>Needs</th><th>Our base</th><th>Reverse DCF</th><th>3-yr payback</th><th>3-yr CAGR</th><th>Next-quarter test (base / bear)</th></tr></thead>
            <tbody>
              {priced.map(({ s, c, held, cur, role }) => (
                <tr key={s}>
                  <td><Link href={`/model/${s}`}><b>{s}</b></Link>{held && <span className="muted small"> held</span>}{role === "hedge" && <span className="muted small"> hedge</span>}</td>
                  <td className={c.expectedRet >= 0.1 ? "up" : c.expectedRet < 0 ? "down" : ""}>{p(c.expectedRet)}</td>
                  <td>{p(c.implied?.growth)}</td>
                  <td>{p(c.implied?.baseGrowth)}</td>
                  <td>{c.rdcf ? `${p(c.rdcf.growth, 1)}/yr` : "–"}</td>
                  <td>{p(c.payback?.pctOfCap)}</td>
                  <td>{p(c.cagr3)}</td>
                  <td className="small">{c.test ? `${fmtBig(c.test.base, cur)} / ${fmtBig(c.test.bear, cur)}` : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">A negative reverse-DCF growth means the market expects earnings to shrink, i.e. it treats today&apos;s margins as a peak. That is the case for Micron and SanDisk, the market&apos;s version of the &quot;capex peaks in 2027&quot; view. Our bet is that the peak lasts longer than priced.</p>
      </section>

      <section>
        <h2><ListChecks size={18} /> 7. Dated tests</h2>
        <ol className="findings">
          <li><b>Dec 10: TSMC November sales.</b> Monthly revenue must keep the quarter on the base path (see <Link href="/model/TSM">TSM</Link> test).</li>
          <li><b>Dec 11: Broadcom FQ4.</b> Fills the missing Q3 column above. A semis share of capex below 9% would mean custom accelerators are losing ground.</li>
          <li><b>Dec 17: Micron FQ1&apos;27.</b> The biggest single test of the memory thesis. Revenue at or above the <Link href="/model/MU">MU</Link> base path, and guidance that keeps memory&apos;s share of capex at or above {p(memShare[li])}.</li>
          <li><b>Late Jan: SK Hynix, SanDisk, and hyperscaler Q4 prints plus 2027 capex guides.</b> If 2027 guides sum to 2026 levels, the bear path is live and the memory names are wrong. If they point above {b(runRate)}, the base path is conservative.</li>
          <li><b>Anthropic Q4 revenue</b> (next filing). Base path about {b(antTest?.base ?? null)}, bear path {b(antTest?.bear ?? null)} or less, against {b(antLast?.v ?? null)} in Q3. A second straight quarter of slowing q/q growth (Q3 was {p(antQoQ[li])}) would be the &quot;few more slow quarters&quot; signal.</li>
          <li><b>Every quarter: memory&apos;s share of capex.</b> If it rolls over while capex keeps rising, pricing power is ending. That would be the time to exit MU/SNDK/SKHY, before the price shows it.</li>
        </ol>
      </section>

      <section>
        <h2>The method, and how this fund applies it</h2>
        <p className="muted small">Paraphrased from Situational Awareness (2024) and the Situational Awareness LP letters. No quotes from the private letter.</p>
        <div className="table-wrap">
          <table className="screen">
            <thead><tr><th>Technique</th><th>How Leopold uses it</th><th>Where it lives here</th></tr></thead>
            <tbody>{METHOD.map(([a, bb, c]) => <tr key={a}><td><b>{a}</b></td><td className="small">{bb}</td><td className="small">{c}</td></tr>)}</tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

function K({ k, v, sub }: { k: string; v: string; sub?: string }) {
  return (
    <div className="model-kpi">
      <div className="muted small">{k}</div>
      <div><b>{v}</b></div>
      {sub && <div className="muted small">{sub}</div>}
    </div>
  );
}

function SeriesTable({ cols, rows, total, extra, gw }: { cols: string[]; rows: Row[]; total?: Row; extra?: Row[]; gw?: boolean }) {
  const fmt = (r: Row, x: Num) => (r.kind === "ratio" ? p(x) : gw && r.kind === "sub" ? (x == null ? "–" : `${(x / 1e9).toFixed(1)} GW`) : b(x));
  return (
    <div className="table-wrap">
      <table className="screen model-table">
        <thead><tr><th></th>{cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <td>{r.symbol ? <Link href={`/model/${r.symbol}`}>{r.label}</Link> : r.label}{r.note && <span className="muted small"> ({r.note})</span>}</td>
              {r.values.map((x, i) => <td key={i}>{fmt(r, x)}</td>)}
            </tr>
          ))}
          {total && <tr className="m-total"><td>{total.label}</td>{total.values.map((x, i) => <td key={i}>{b(x)}</td>)}</tr>}
          {extra?.map((r) => (
            <tr key={r.label}><td className={r.kind ? "m-sub" : ""}>{r.label}</td>{r.values.map((x, i) => <td key={i}>{fmt(r, x)}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
