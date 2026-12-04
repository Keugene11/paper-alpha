// Tiny intraday line (Robinhood list style). Server-rendered SVG.
export default function Sparkline({ c, prevClose, w = 80, h = 32 }: { c: number[]; prevClose: number; w?: number; h?: number }) {
  if (c.length < 2) return <svg width={w} height={h} aria-hidden />;
  const slots = Math.max(c.length - 1, 77);
  const lo = Math.min(...c, prevClose), hi = Math.max(...c, prevClose);
  const y = (v: number) => 2 + (1 - (v - lo) / (hi - lo || 1)) * (h - 4);
  const x = (i: number) => (i / slots) * w;
  const d = c.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const up = c[c.length - 1] >= prevClose;
  return (
    <svg width={w} height={h} aria-hidden>
      <line x1={0} x2={w} y1={y(prevClose)} y2={y(prevClose)} stroke="var(--muted)" strokeWidth={1} strokeDasharray="1 3" opacity={0.7} />
      <path d={d} fill="none" stroke={up ? "var(--up)" : "var(--down)"} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
