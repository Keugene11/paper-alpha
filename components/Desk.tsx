import Link from "next/link";
import { BookOpen, FlaskConical, GitCommitHorizontal, Microscope, ShieldOff } from "lucide-react";
import { PARAM_SPECS, resolveParams, activeExclusions, type Desk as DeskT } from "@/lib/desk";

const fmt = (v: number, int?: boolean) => (int ? String(v) : Number(v.toPrecision(3)).toString());

/** The research desk's living strategy file for a fund (data/funds/<id>/desk.json). */
export default function Desk({ fundId, desk, today }: { fundId: string; desk: DeskT; today: string }) {
  const specs = PARAM_SPECS[fundId] ?? [];
  const p = resolveParams(fundId, desk);
  const changed = specs.filter((s) => p[s.key] !== s.def);
  const excl = activeExclusions(desk, today);
  return (
    <section className="brain" id="desk">
      <h2><Microscope size={18} /> Research desk · v{desk.version}</h2>
      <p className="muted small" style={{ marginTop: -6 }}>
        Claude researches this fund every trading day: news and SEC filings on everything it holds or is about to buy, and about once a week a deep review that reads the research on the strategy and the companies&apos; own reports. It can retune the rules below within fixed bounds and veto names on news. {desk.lastReview ? `Last deep review ${desk.lastReview}.` : "No deep review yet."}
        {changed.length > 0 ? ` ${changed.length} rule${changed.length === 1 ? "" : "s"} differ from the published source.` : ""}
      </p>
      {desk.view && <p>{desk.view}</p>}

      <div className="brain-grid">
        <div>
          {specs.length > 0 && (
            <>
              <h3>Rules it can tune</h3>
              <table className="screen small">
                <thead><tr><th>Rule</th><th>Now</th><th>Source</th><th>Allowed</th></tr></thead>
                <tbody>
                  {specs.map((s) => (
                    <tr key={s.key} className={p[s.key] !== s.def ? "picked" : ""}>
                      <td>{s.label}</td><td><b>{fmt(p[s.key], s.int)}</b></td><td>{fmt(s.def, s.int)}</td><td className="muted">{fmt(s.min, s.int)} to {fmt(s.max, s.int)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          <h3><ShieldOff size={15} /> Vetoed on news</h3>
          {excl.length === 0 ? <p className="muted small">None right now.</p> : (
            <ul>{excl.map((e) => <li key={e.symbol}><Link href={`/stock/${encodeURIComponent(e.symbol)}?fund=${fundId}`}><b>{e.symbol}</b></Link> until {e.until}: {e.why} <a href={e.url} target="_blank" rel="noreferrer">source</a></li>)}</ul>
          )}
        </div>
        <div>
          <h3><BookOpen size={15} /> Reading</h3>
          {desk.reading.length === 0 ? <p className="muted small">Nothing yet.</p> : (
            <ul>{[...desk.reading].reverse().slice(0, 8).map((r) => <li key={r.url + r.date}><a href={r.url} target="_blank" rel="noreferrer"><b>{r.title}</b></a> <span className="muted">{r.date}.</span> {r.takeaway}</li>)}</ul>
          )}
          {desk.experiments.length > 0 && (
            <>
              <h3><FlaskConical size={15} /> Experiments</h3>
              <ul>{desk.experiments.map((e) => <li key={e.id}><b>{e.id}</b> <span className={`chip ${e.status === "running" ? "claude" : "quant"}`}>{e.status}</span> {e.hypothesis}<div className="muted small">Measure: {e.measure}{e.result ? ` Result: ${e.result}` : ""}</div></li>)}</ul>
            </>
          )}
        </div>
      </div>

      <h3><GitCommitHorizontal size={15} /> Changelog</h3>
      <ul>{[...desk.changelog].reverse().slice(0, 10).map((c, i) => <li key={i}><b>v{c.version}</b> <span className="muted">{c.date}</span> {c.change} <span className="muted">Why: {c.why}</span></li>)}</ul>
    </section>
  );
}
