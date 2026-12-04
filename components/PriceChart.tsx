"use client";
// Robinhood-style scrubbable chart. Drag/hover snaps a crosshair to the nearest point and the
// headline number above updates live; release returns to the latest value.
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChartData } from "@/lib/series";

const RANGES = ["1D", "1W", "1M", "3M", "YTD", "1Y", "ALL"] as const;
type Range = (typeof RANGES)[number];
export type Level = { value: number; label: string; tone: "up" | "down" | "muted" };

const usd = (n: number) => "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (n: number, f: (x: number) => string) => (n >= 0 ? "+" : "-") + f(Math.abs(n));
const pct = (n: number) => signed(n * 100, (x) => x.toFixed(2) + "%");
const fmtTime = (t: number, r: Range) =>
  new Date(t).toLocaleString("en-US", {
    timeZone: "America/New_York",
    ...(r === "1D" ? { hour: "numeric", minute: "2-digit" } : r === "1W" || r === "1M" ? { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" } : { month: "short", day: "numeric", year: "numeric" }),
  }) + (r === "1D" || r === "1W" || r === "1M" ? " ET" : "");
const rangeLabel: Record<Range, string> = { "1D": "Today", "1W": "Past week", "1M": "Past month", "3M": "Past 3 months", YTD: "Year to date", "1Y": "Past year", ALL: "All time" };

function niceTicks(lo: number, hi: number, n = 4) {
  const span = hi - lo || 1;
  const step0 = span / n;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0)!;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
  return out;
}

export default function PriceChart({
  initial,
  initialRange = "1D",
  symbol,
  title,
  levels = [],
  compare = false,
  height = 300,
  fund,
}: {
  initial: ChartData;
  initialRange?: Range;
  symbol?: string;
  title?: string;
  levels?: Level[];
  compare?: boolean;
  height?: number;
  fund?: string;
}) {
  const [range, setRange] = useState<Range>(initialRange);
  const [cache, setCache] = useState<Partial<Record<Range, ChartData>>>({ [initialRange]: initial });
  const [loading, setLoading] = useState(false);
  const [vsSpy, setVsSpy] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const [w, setW] = useState(720);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  const pick = async (r: Range) => {
    setRange(r);
    setHover(null);
    if (cache[r]) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/series?range=${r}${symbol ? `&symbol=${encodeURIComponent(symbol)}` : ""}${fund ? `&fund=${encodeURIComponent(fund)}` : ""}`);
      const d = (await res.json().catch(() => null)) as ChartData | null;
      // A failed fetch (rate limit, Yahoo down) must not crash the chart: keep the current view; clicking again retries.
      if (res.ok && d && Array.isArray(d.points)) setCache((c) => ({ ...c, [r]: d }));
    } catch {
      // network error: same as above
    } finally {
      setLoading(false);
    }
  };

  const data = cache[range] ?? initial;
  const pts = data.points;
  const showBench = compare && vsSpy && pts.some((p) => p.b !== undefined);
  const base = data.baseline;
  const bBase = data.benchBaseline ?? pts[0]?.b ?? 1;

  const H = height;
  const PAD = { l: 8, r: 58, t: 28, b: 22 };
  const geo = useMemo(() => {
    const n = pts.length;
    const slots = range === "1D" ? Math.max(n - 1, 77) : Math.max(n - 1, 1);
    const val = (i: number) => (showBench ? pts[i].v / base - 1 : pts[i].v);
    const bval = (i: number) => (pts[i].b ?? 0) / bBase - 1;
    const ys: number[] = [];
    for (let i = 0; i < n; i++) {
      ys.push(val(i));
      if (showBench) ys.push(bval(i));
    }
    const ref = showBench ? 0 : base;
    ys.push(ref);
    let lo = Math.min(...ys), hi = Math.max(...ys);
    const padY = (hi - lo || Math.abs(hi) * 0.01 || 1) * 0.12;
    lo -= padY;
    hi += padY;
    const x = (i: number) => PAD.l + (i / slots) * (w - PAD.l - PAD.r);
    const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
    const line = (f: (i: number) => number) => pts.map((_, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(f(i)).toFixed(1)}`).join("");
    return { n, slots, x, y, lo, hi, ref, val, bval, main: line(val), bench: showBench ? line(bval) : "", ticks: niceTicks(lo, hi) };
  }, [pts, w, H, range, showBench, base, bBase]);

  const last = pts.length - 1;
  const i = hover ?? last;
  const cur = pts[i];
  const up = pts.length ? pts[last].v >= base : true;
  const color = up ? "var(--up)" : "var(--down)";
  const change = cur ? cur.v - base : 0;
  const benchChange = cur?.b !== undefined ? cur.b / bBase - 1 : null;

  const onMove = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    const px = clientX - r.left;
    const k = Math.round(((px - PAD.l) / (w - PAD.l - PAD.r)) * geo.slots);
    setHover(Math.max(0, Math.min(last, k)));
  };
  const markerIdx = (t: number) => {
    let best = 0;
    for (let k = 0; k < pts.length; k++) if (pts[k].t <= t + 60e3) best = k;
    return best;
  };
  const fmtAxis = (v: number) =>
    showBench ? (v * 100).toFixed((v * 100) % 1 ? 1 : 0) + "%" : v >= 1000 ? "$" + (v / 1000).toFixed(v >= 1e5 ? 0 : 1) + "k" : "$" + v.toFixed(v < 10 ? 2 : 0);

  // Levels outside the visible price range become edge tags instead of squashing the line.
  const offAbove = showBench ? [] : levels.filter((l) => l.value > geo.hi);
  const offBelow = showBench ? [] : levels.filter((l) => l.value < geo.lo);

  return (
    <div className="pc">
      <div className="pc-head">
        {title && <div className="pc-title">{title}</div>}
        <div className="pc-value">{usd(cur ? cur.v : base)}</div>
        <div className={`pc-change ${change >= 0 ? "up" : "down"}`}>
          {signed(change, (x) => usd(x))} ({pct(base ? change / base : 0)})
          <span className="pc-when">{hover !== null && cur ? fmtTime(cur.t, range) : rangeLabel[range]}</span>
        </div>
        {showBench && benchChange !== null && cur && (
          <div className="pc-legend">
            <span><i style={{ background: color }} />{symbol ?? "Portfolio"} {pct(cur.v / base - 1)}</span>
            <span><i style={{ background: "var(--bench)" }} />S&amp;P 500 {pct(benchChange)}</span>
          </div>
        )}
      </div>

      <div
        ref={box}
        className={`pc-plot ${loading ? "loading" : ""}`}
        style={{ height: H }}
        onPointerMove={(e) => pts.length > 1 && onMove(e.clientX)}
        onPointerDown={(e) => pts.length > 1 && onMove(e.clientX)}
        onPointerLeave={() => setHover(null)}
        onPointerUp={(e) => e.pointerType !== "mouse" && setHover(null)}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? last) - 1));
          if (e.key === "ArrowRight") setHover((h) => Math.min(last, (h ?? last) + 1));
          if (e.key === "Escape") setHover(null);
        }}
        role="img"
        aria-label={`${title ?? "Value"} chart, ${rangeLabel[range]}`}
      >
        {pts.length < 2 ? (
          <div className="pc-empty">{symbol ? "No price data for this range." : "The chart starts once the first orders fill at the market open."}</div>
        ) : (
          <svg width={w} height={H}>
            <defs>
              <linearGradient id={`g-${symbol ?? "p"}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.18} />
                <stop offset="100%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            {geo.ticks.map((v) => (
              <g key={v}>
                <line x1={PAD.l} x2={w - PAD.r} y1={geo.y(v)} y2={geo.y(v)} className="pc-grid" />
                <text x={w - PAD.r + 8} y={geo.y(v) + 4} className="pc-axis">{fmtAxis(v)}</text>
              </g>
            ))}
            <line x1={PAD.l} x2={w - PAD.r} y1={geo.y(geo.ref)} y2={geo.y(geo.ref)} className="pc-ref" />
            {!showBench &&
              levels
                .filter((l) => l.value >= geo.lo && l.value <= geo.hi)
                .map((l) => (
                  <g key={l.label}>
                    <line x1={PAD.l} x2={w - PAD.r} y1={geo.y(l.value)} y2={geo.y(l.value)} className={`pc-level ${l.tone}`} />
                    <text x={PAD.l + 4} y={geo.y(l.value) - 5} className="pc-level-label">{l.label} {usd(l.value)}</text>
                  </g>
                ))}
            {!showBench && (
              <path d={`${geo.main}L${geo.x(last).toFixed(1)},${H - PAD.b}L${geo.x(0).toFixed(1)},${H - PAD.b}Z`} fill={`url(#g-${symbol ?? "p"})`} />
            )}
            {showBench && <path d={geo.bench} fill="none" stroke="var(--bench)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
            <path d={geo.main} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {!showBench &&
              data.markers?.map((m) => {
                const k = markerIdx(m.t);
                const isBuy = m.side === "buy" || m.side === "cover";
                return (
                  <g key={m.t + m.side}>
                    <circle cx={geo.x(k)} cy={geo.y(pts[k].v)} r={9} fill="var(--surface)" stroke={isBuy ? "var(--up)" : "var(--down)"} strokeWidth={2} />
                    <text x={geo.x(k)} y={geo.y(pts[k].v) + 4} textAnchor="middle" className="pc-marker-text">{isBuy ? "B" : "S"}</text>
                    <title>{m.label}</title>
                  </g>
                );
              })}
            {hover === null && <circle cx={geo.x(last)} cy={geo.y(geo.val(last))} r={4} fill={color} className="pc-pulse" />}
            {hover !== null && cur && (
              <g>
                <line x1={geo.x(i)} x2={geo.x(i)} y1={PAD.t - 6} y2={H - PAD.b} className="pc-cross" />
                <text x={Math.min(Math.max(geo.x(i), 60), w - PAD.r - 60)} y={PAD.t - 12} textAnchor="middle" className="pc-axis">{fmtTime(cur.t, range)}</text>
                {showBench && <circle cx={geo.x(i)} cy={geo.y(geo.bval(i))} r={4.5} fill="var(--bench)" stroke="var(--surface)" strokeWidth={2} />}
                <circle cx={geo.x(i)} cy={geo.y(geo.val(i))} r={5} fill={color} stroke="var(--surface)" strokeWidth={2} />
              </g>
            )}
          </svg>
        )}
        {(offAbove.length > 0 || offBelow.length > 0) && pts.length > 1 && (
          <>
            {offAbove.length > 0 && <div className="pc-tags top">{offAbove.map((l) => <span key={l.label} className={l.tone}>{l.label} {usd(l.value)} &uarr;</span>)}</div>}
            {offBelow.length > 0 && <div className="pc-tags bottom">{offBelow.map((l) => <span key={l.label} className={l.tone}>{l.label} {usd(l.value)} &darr;</span>)}</div>}
          </>
        )}
      </div>

      <div className="pc-controls">
        <div className="pc-ranges" role="tablist">
          {RANGES.map((r) => (
            <button key={r} role="tab" aria-selected={r === range} className={r === range ? "on" : ""} style={r === range ? { color } : undefined} onClick={() => pick(r)}>
              {r}
            </button>
          ))}
        </div>
        {compare && (
          <button className={`pc-compare ${vsSpy ? "on" : ""}`} onClick={() => setVsSpy((v) => !v)} aria-pressed={vsSpy}>
            <i style={{ background: "var(--bench)" }} /> vs S&amp;P 500
          </button>
        )}
      </div>
    </div>
  );
}
