// A deterministic fake Yahoo for engine tests: weekday sessions stamped 9:30 ET (14:30Z in winter),
// option bars stamped at midnight ET like the real feed.
import type { Bars } from "@/lib/yahoo";

export type Bar = { o: number; h: number; l: number; c: number };
export const DAYS = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09"];
export const open = (d: string) => Date.parse(`${d}T14:30:00Z`); // 9:30 ET
export const at = (d: string, hhmmET: string) => {
  const [h, m] = hhmmET.split(":").map(Number);
  return new Date(Date.parse(`${d}T00:00:00Z`) + (h + 5) * 3600e3 + m * 60e3).toISOString();
};
export const flat = (px: number): Bar => ({ o: px, h: px, l: px, c: px });

let market: Record<string, (Bar | null)[]> = {};
let midnight = new Set<string>();

/** Set the fake market. Each symbol gets one bar per entry of DAYS (null = no trade that day). */
export function setMarket(m: Record<string, (Bar | null)[]>, opts: { midnightStamped?: string[] } = {}) {
  market = m;
  midnight = new Set(opts.midnightStamped ?? []);
}

export async function fakeGetBars(symbol: string): Promise<Bars> {
  const rows = market[symbol];
  if (!rows) return { t: [], o: [], h: [], l: [], c: [], last: 0, prevClose: 0, lastTime: 0, name: symbol, marketState: "closed" };
  const out: Bars = { t: [], o: [], h: [], l: [], c: [], last: 0, prevClose: 0, lastTime: 0, name: symbol + " Inc", marketState: "closed" };
  rows.forEach((b, i) => {
    if (!b) return;
    out.t.push(midnight.has(symbol) ? Date.parse(`${DAYS[i]}T05:00:00Z`) : open(DAYS[i]));
    out.o.push(b.o); out.h.push(b.h); out.l.push(b.l); out.c.push(b.c);
  });
  const n = out.c.length;
  out.last = out.c[n - 1] ?? 0;
  out.prevClose = n > 1 ? out.c[n - 2] : out.last;
  out.lastTime = n ? open(DAYS[rows.length - 1]) + 6.5 * 3600e3 : 0;
  return out;
}
