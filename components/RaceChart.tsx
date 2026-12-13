// Every fund's % return on one axis. Ten hues would be unreadable, so every fund is a thin
// gray line, Claude's Book is drawn in ink, SPY is dashed, and hovering a line (or its
// leaderboard row, via the :has() rules on the page) lights it up.
import type { ChartPoint } from "@/lib/series";

export type RaceLine = { id: string; name: string; points: ChartPoint[]; highlight?: boolean };

// Lines live in a stretched SVG (non-scaling strokes, round-cap zero-length paths for the end dots),
// so the plot fills any width at a fixed height; axis labels are HTML, so they stay 12px on every screen.
const W = 1000, H = 300;

export default function RaceChart({ lines, bench }: { lines: RaceLine[]; bench: ChartPoint[] }) {
  const all = [...lines.flatMap((l) => l.points), ...bench];
  if (all.length < 2) return <div className="pc-empty" style={{ height: 220 }}>The race starts at the 9:30 ET open, when every fund&apos;s first orders fill.</div>;
  const t0 = Math.min(...all.map((p) => p.t)), t1 = Math.max(...all.map((p) => p.t));
  const ys = all.map((p) => p.v);
  let lo = Math.min(0, ...ys), hi = Math.max(0, ...ys);
  const pad = (hi - lo) * 0.06 || 0.005;
  lo -= pad; hi += pad;
  const x = (t: number) => ((t - t0) / (t1 - t0 || 1)) * W;
  const y = (v: number) => (1 - (v - lo) / (hi - lo)) * H;
  const d = (pts: ChartPoint[]) => pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const step = [0.001, 0.0025, 0.005, 0.01, 0.02, 0.025, 0.05, 0.1, 0.2, 0.25, 0.5].find((s) => (hi - lo) / s <= 5) ?? 1;
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  const fmt = (v: number) => (v > 0 ? "+" : "") + (v * 100).toFixed(step < 0.01 ? 1 : 0) + "%";
  const sorted = lines.filter((l) => l.points.length > 0).sort((a, b) => Number(!!a.highlight) - Number(!!b.highlight));
  const days = (t1 - t0) / 86400e3;
  const tl = (t: number) => new Date(t).toLocaleString("en-US", { timeZone: "America/New_York", ...(days < 1.5 ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric" }) });
  const top = (v: number) => `${((y(v) / H) * 100).toFixed(2)}%`;
  return (
    <figure className="race">
      <div className="race-plot">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Return of each fund since inception">
          {ticks.map((v) => <line key={v} x1={0} x2={W} y1={y(v)} y2={y(v)} className={v === 0 ? "pc-ref" : "pc-grid"} vectorEffect="non-scaling-stroke" />)}
          {bench.length > 1 && <path d={d(bench)} className="race-bench"><title>S&amp;P 500 (SPY)</title></path>}
          {sorted.map((l) => {
            const lp = l.points.at(-1)!;
            return (
              <g key={l.id} data-f={l.id} className={`race-line${l.highlight ? " hi" : ""}`}>
                <path d={d(l.points)} />
                <path d={d(l.points)} className="hit" />
                <path d={`M${x(lp.t).toFixed(1)},${y(lp.v).toFixed(1)}h0`} className="end" />
                <title>{`${l.name}: ${fmt(lp.v)}`}</title>
              </g>
            );
          })}
        </svg>
        <div className="race-y" aria-hidden>
          {ticks.map((v) => <span key={v} style={{ top: top(v) }}>{fmt(v)}</span>)}
        </div>
      </div>
      <div className="race-x" aria-hidden><span>{tl(t0)}</span><span>{tl(t1)}</span></div>
      <figcaption className="muted small">
        <span className="key"><i /> Claude&apos;s Book</span>
        <span className="key"><i className="dash" /> S&amp;P 500</span>
        <span className="key"><i className="gray" /> Quant funds</span>
        <span className="hint">Hover a line or a row to highlight it.</span>
      </figcaption>
    </figure>
  );
}
