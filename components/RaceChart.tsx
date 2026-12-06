// Every fund's % return on one axis. Ten hues would be unreadable, so every fund is a thin
// gray line, Claude's Book is drawn in ink, SPY is dashed, and hovering a line (or its
// leaderboard row, via the :has() rules on the page) lights it up.
import type { ChartPoint } from "@/lib/series";

export type RaceLine = { id: string; name: string; points: ChartPoint[]; highlight?: boolean };

const W = 800, H = 300, P = { l: 8, r: 56, t: 12, b: 24 };

export default function RaceChart({ lines, bench }: { lines: RaceLine[]; bench: ChartPoint[] }) {
  const all = [...lines.flatMap((l) => l.points), ...bench];
  if (all.length < 2) return <div className="pc-empty" style={{ height: 220 }}>The race starts at the 9:30 ET open, when every fund&apos;s first orders fill.</div>;
  const t0 = Math.min(...all.map((p) => p.t)), t1 = Math.max(...all.map((p) => p.t));
  const ys = all.map((p) => p.v);
  let lo = Math.min(0, ...ys), hi = Math.max(0, ...ys);
  const pad = (hi - lo) * 0.08 || 0.005;
  lo -= pad; hi += pad;
  const x = (t: number) => P.l + ((t - t0) / (t1 - t0 || 1)) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - (v - lo) / (hi - lo)) * (H - P.t - P.b);
  const d = (pts: ChartPoint[]) => pts.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
  const step = [0.001, 0.0025, 0.005, 0.01, 0.02, 0.025, 0.05, 0.1, 0.2, 0.25, 0.5].find((s) => (hi - lo) / s <= 5) ?? 1;
  const ticks: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  const fmt = (v: number) => (v > 0 ? "+" : "") + (v * 100).toFixed(step < 0.01 ? 1 : 0) + "%";
  const sorted = lines.filter((l) => l.points.length > 0).sort((a, b) => Number(!!a.highlight) - Number(!!b.highlight));
  const days = (t1 - t0) / 86400e3;
  const tl = (t: number) => new Date(t).toLocaleString("en-US", { timeZone: "America/New_York", ...(days < 1.5 ? { hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric" }) });
  return (
    <figure className="race">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Return of each fund since inception">
        {ticks.map((v) => (
          <g key={v}>
            <line x1={P.l} x2={W - P.r} y1={y(v)} y2={y(v)} className={v === 0 ? "pc-ref" : "pc-grid"} />
            <text x={W - P.r + 6} y={y(v) + 4} className="pc-axis">{fmt(v)}</text>
          </g>
        ))}
        <text x={P.l} y={H - 6} className="pc-axis">{tl(t0)}</text>
        <text x={W - P.r} y={H - 6} className="pc-axis" textAnchor="end">{tl(t1)}</text>
        {bench.length > 1 && <path d={d(bench)} className="race-bench"><title>S&amp;P 500 (SPY)</title></path>}
        {sorted.map((l) => {
          const lp = l.points.at(-1)!;
          return (
            <g key={l.id} data-f={l.id} className={`race-line${l.highlight ? " hi" : ""}`}>
              <path d={d(l.points)} />
              <path d={d(l.points)} className="hit" />
              <circle cx={x(lp.t)} cy={y(lp.v)} r={3} />
              <title>{`${l.name}: ${fmt(lp.v)}`}</title>
            </g>
          );
        })}
      </svg>
      <figcaption className="muted small">Hover a line or a row to highlight it. Ink = Claude&apos;s Book, dashed = S&amp;P 500, gray = the quant funds.</figcaption>
    </figure>
  );
}
