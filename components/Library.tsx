import { BookOpen, FileText, Lightbulb, ArrowRight, ExternalLink } from "lucide-react";
import Link from "next/link";
import type { Research } from "@/lib/funds";

/** The Library fund's research trail: what was read, what it taught, and which picks each insight led to. */
export default function Library({ research, fund }: { research: Research; fund: string }) {
  const src = new Map<string, string>([
    ...research.books.map((b) => [b.id, b.title] as [string, string]),
    ...research.papers.map((p) => [p.id, p.short] as [string, string]),
    ...(research.world ?? []).map((w) => [w.id, w.title] as [string, string]),
  ]);
  const ins = new Map(research.insights.map((i) => [i.id, i]));
  return (
    <section className="library">
      <h2><BookOpen size={18} /> The reading</h2>
      <p className="muted small" style={{ marginTop: -6 }}>{research.intro}</p>

      <h3>Books</h3>
      <div className="lib-books">
        {research.books.map((b) => (
          <article key={b.id} className="lib-card">
            <b>{b.title}</b> <span className="muted">{b.author}</span>
            <p className="lib-took"><span>Took away:</span> {b.takeaway}</p>
            <ul>{b.ideas.map((x) => <li key={x}>{x}</li>)}</ul>
            <p className="lib-took"><span>Changed the fund:</span> {b.shaped}</p>
          </article>
        ))}
      </div>

      <h3><FileText size={15} /> Papers</h3>
      <ul className="lib-papers">
        {research.papers.map((p) => (
          <li key={p.id}>
            <a href={p.url} target="_blank" rel="noreferrer" className="ext">{p.cite} <ExternalLink size={11} /></a>
            <div>{p.finding}</div>
            <div className="muted">→ {p.implication}</div>
          </li>
        ))}
      </ul>

      {research.world && research.world.length > 0 && (
        <>
          <h3>The world right now</h3>
          <ul className="lib-papers">
            {research.world.map((w) => (
              <li key={w.id}>
                <b>{w.title}.</b> {w.body}
                {w.sources.length > 0 && (
                  <span className="muted small"> {w.sources.map((s, i) => <a key={s.url} href={s.url} target="_blank" rel="noreferrer">[{i + 1}]</a>)}</span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <h3><Lightbulb size={15} /> Insights, and where they came from</h3>
      <ol className="lib-insights">
        {research.insights.map((i) => (
          <li key={i.id} id={`ins-${i.id}`}>
            <b>{i.title}</b>
            <p>{i.body}</p>
            <div className="lib-from">{i.from.map((f) => <span key={f} className="chip quant">{src.get(f) ?? f}</span>)}</div>
          </li>
        ))}
      </ol>

      <h3><ArrowRight size={15} /> From insight to pick</h3>
      <div className="table-wrap">
        <table className="screen">
          <thead><tr><th>Pick</th><th>Weight</th><th>Insights</th><th>Why</th></tr></thead>
          <tbody>
            {research.picks.map((p) => (
              <tr key={p.symbol}>
                <td><Link href={`/stock/${encodeURIComponent(p.symbol)}?fund=${fund}`}><b>{p.symbol}</b></Link></td>
                <td>{p.weight}</td>
                <td>{p.insights.map((id) => <a key={id} href={`#ins-${id}`} title={ins.get(id)?.title}>{id} </a>)}</td>
                <td className="lib-why">{p.why}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {research.passed.length > 0 && (
        <>
          <h3>Looked at and passed</h3>
          <ul className="lib-papers">{research.passed.map((p) => <li key={p.symbol}><b>{p.symbol}.</b> {p.why}</li>)}</ul>
        </>
      )}
    </section>
  );
}
