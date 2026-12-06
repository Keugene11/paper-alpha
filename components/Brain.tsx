import { Brain as BrainIcon, FlaskConical, GitCommitHorizontal, Target } from "lucide-react";
import type { Prediction, Strategy } from "@/lib/funds";
import { calibration } from "@/lib/calibration";

/** Argus's self-improvement loop, made visible: the strategy it currently runs, what it's testing, how it changed, and whether its probabilities mean anything. */
export default function Brain({ strategy, predictions }: { strategy: Strategy; predictions: Prediction[] }) {
  const cal = calibration(predictions);
  const open = predictions.filter((p) => p.outcome === undefined).sort((a, b) => a.resolveBy.localeCompare(b.resolveBy));
  const recent = predictions.filter((p) => p.outcome !== undefined).slice(-6).reverse();
  return (
    <section className="brain">
      <h2><BrainIcon size={18} /> Strategy v{strategy.version}</h2>
      <p className="muted small" style={{ marginTop: -6 }}>Argus owns this file and rewrites it in its weekly review. Last changed {strategy.updated}.</p>
      <p>{strategy.mandate}</p>

      <div className="brain-grid">
        <div>
          <h3>Playbook</h3>
          <ul>{strategy.playbook.map((p) => <li key={p.name}><b>{p.name}.</b> {p.rule}</li>)}</ul>
          <h3>Principles</h3>
          <ul>{strategy.principles.map((p) => <li key={p}>{p}</li>)}</ul>
          <h3>Risk rules</h3>
          <ul>{strategy.riskRules.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
        <div>
          <h3><FlaskConical size={15} /> Experiments</h3>
          <ul>
            {strategy.experiments.map((e) => (
              <li key={e.id}>
                <b>{e.id}</b> <span className={`chip ${e.status === "running" ? "claude" : "quant"}`}>{e.status}</span> {e.hypothesis}
                <div className="muted small">Measure: {e.measure}{e.result ? ` Result: ${e.result}` : ""}</div>
              </li>
            ))}
          </ul>

          <h3><Target size={15} /> Forecasts</h3>
          {cal.n === 0 ? (
            <p className="muted small">{open.length} open, none resolved yet. Once they resolve, this shows its Brier score (0 is perfect, 0.25 is a coin flip) and whether its 70% calls come true ~70% of the time.</p>
          ) : (
            <>
              <p className="small">
                {cal.n} resolved · hit rate {(cal.hit * 100).toFixed(0)}% · Brier <b>{cal.brier.toFixed(3)}</b> <span className="muted">(coin flip = 0.250)</span>
              </p>
              <table className="screen small">
                <thead><tr><th>Said</th><th>Happened</th><th>n</th></tr></thead>
                <tbody>
                  {cal.buckets.map((b) => <tr key={b.label}><td>{b.label}</td><td>{(b.rate * 100).toFixed(0)}%</td><td>{b.n}</td></tr>)}
                </tbody>
              </table>
            </>
          )}
          {open.length > 0 && (
            <ul className="small">
              {open.slice(0, 8).map((p) => <li key={p.id}><b>{Math.round(p.p * 100)}%</b> {p.claim} <span className="muted">(by {p.resolveBy})</span></li>)}
            </ul>
          )}
          {recent.length > 0 && (
            <ul className="small">
              {recent.map((p) => <li key={p.id}>{p.outcome ? "✓" : "✗"} <b>{Math.round(p.p * 100)}%</b> {p.claim}</li>)}
            </ul>
          )}
        </div>
      </div>

      <h3><GitCommitHorizontal size={15} /> Changelog</h3>
      <ul>
        {[...strategy.changelog].reverse().map((c) => (
          <li key={c.version + c.date}><b>v{c.version}</b> <span className="muted">{c.date}</span> {c.change} <span className="muted">Why: {c.why}</span></li>
        ))}
      </ul>
    </section>
  );
}
