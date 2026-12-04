"use client";
import { useRef, useState } from "react";

type Point = { t: number; equity: number; bench: number };
const W = 720, H = 260, PAD = { l: 56, r: 64, t: 16, b: 28 };
const money = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
const day = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });

export default function EquityChart({ points }: { points: Point[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  if (points.length < 2)
    return <div className="empty-chart">The curve starts once the first orders fill at the next market open.</div>;

  const vals = points.flatMap((p) => [p.equity, p.bench]);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = Math.max((hi - lo) * 0.15, 500);
  lo -= pad; hi += pad;
  const x = (i: number) => PAD.l + (i / (points.length - 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const path = (k: "equity" | "bench") => points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join("");
  const ticks = Array.from({ length: 4 }, (_, i) => lo + ((i + 0.5) * (hi - lo)) / 4);
  const last = points[points.length - 1];
  const h = hover ?? null;

  const onMove = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - PAD.l) / (W - PAD.l - PAD.r)) * (points.length - 1));
    setHover(Math.max(0, Math.min(points.length - 1, i)));
  };

  return (
    <div className="chart-wrap">
      <div className="legend">
        <span><i style={{ background: "var(--series-1)" }} />AI portfolio</span>
        <span><i style={{ background: "var(--series-2)" }} />S&amp;P 500 (SPY)</span>
      </div>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="chart" onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label="Portfolio value versus S&P 500">
        {ticks.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="grid" />
            <text x={PAD.l - 8} y={y(v) + 4} textAnchor="end" className="axis">{"$" + (v / 1000).toFixed(1) + "k"}</text>
          </g>
        ))}
        <line x1={PAD.l} x2={W - PAD.r} y1={y(100000)} y2={y(100000)} className="base" />
        <text x={PAD.l} y={H - 8} className="axis">{day(points[1]?.t ?? points[0].t)}</text>
        <text x={W - PAD.r} y={H - 8} textAnchor="end" className="axis">{day(last.t)}</text>
        <path d={path("bench")} fill="none" stroke="var(--series-2)" strokeWidth={2} strokeLinejoin="round" />
        <path d={path("equity")} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" />
        <text x={x(points.length - 1) + 8} y={y(last.equity) + 4} className="dlabel">{money(last.equity)}</text>
        <text x={x(points.length - 1) + 8} y={y(last.bench) + (Math.abs(y(last.bench) - y(last.equity)) < 14 ? (last.bench < last.equity ? 16 : -8) : 4)} className="dlabel muted">{money(last.bench)}</text>
        {h !== null && (
          <g>
            <line x1={x(h)} x2={x(h)} y1={PAD.t} y2={H - PAD.b} className="cross" />
            <circle cx={x(h)} cy={y(points[h].bench)} r={4} fill="var(--series-2)" stroke="var(--surface)" strokeWidth={2} />
            <circle cx={x(h)} cy={y(points[h].equity)} r={4} fill="var(--series-1)" stroke="var(--surface)" strokeWidth={2} />
          </g>
        )}
        <rect x={0} y={0} width={W} height={H} fill="transparent" />
      </svg>
      {h !== null && (
        <div className="tip" style={{ left: `${(x(h) / W) * 100}%` }}>
          <b>{h === 0 ? "Start" : day(points[h].t)}</b>
          <div><i style={{ background: "var(--series-1)" }} />Portfolio {money(points[h].equity)}</div>
          <div><i style={{ background: "var(--series-2)" }} />SPY {money(points[h].bench)}</div>
        </div>
      )}
    </div>
  );
}
