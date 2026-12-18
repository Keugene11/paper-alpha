// Chart series for the portfolio and single symbols at Robinhood-style ranges.
// The portfolio curve is rebuilt from the fill list: at each timestamp,
// equity = cash + sum(qty * price * multiplier) using that symbol's price series.
import { computeBook, multiplier, parseOption, BENCHMARK, START_CASH, type Book } from "./engine";
import { getSeries, type Series } from "./yahoo";

export const RANGES = ["1D", "1W", "1M", "3M", "YTD", "1Y", "ALL"] as const;
export type Range = (typeof RANGES)[number];
const CFG: Record<Range, { interval: string; range: string }> = {
  "1D": { interval: "5m", range: "1d" },
  "1W": { interval: "30m", range: "5d" },
  "1M": { interval: "1h", range: "1mo" },
  "3M": { interval: "1d", range: "3mo" },
  YTD: { interval: "1d", range: "ytd" },
  "1Y": { interval: "1d", range: "1y" },
  ALL: { interval: "1d", range: "5y" },
};

export type ChartPoint = { t: number; v: number; b?: number }; // v = value, b = benchmark value
export type ChartData = { points: ChartPoint[]; baseline: number; benchBaseline?: number; intraday: boolean; label?: string; markers?: { t: number; side: string; price: number; label: string }[] };

const at = (s: Series, t: number, from: number) => {
  let i = from;
  while (i + 1 < s.t.length && s.t[i + 1] <= t) i++;
  return i;
};

export async function portfolioSeries(range: Range, book?: Book): Promise<ChartData> {
  book ??= await computeBook();
  const intraday = range === "1D" || range === "1W" || range === "1M";
  if (!book.started) return { points: [], baseline: START_CASH, intraday };
  const { interval, range: r } = CFG[range];
  const fills = [...book.fills].sort((a, b) => a.at - b.at);
  const syms = Array.from(new Set(fills.map((f) => f.symbol)));
  const series: Record<string, Series> = Object.fromEntries(
    await Promise.all([BENCHMARK, ...syms].map(async (s) => [s, await getSeries(s, interval, r).catch(() => null)] as const))
  ) as Record<string, Series>;
  const spy = series[BENCHMARK];
  const start = book.started;

  const qty = new Map<string, number>();
  const fillPx = new Map<string, number>();
  const idx = new Map<string, number>();
  let cash = START_CASH;
  let fi = 0;
  const applyUntil = (t: number) => {
    while (fi < fills.length && fills[fi].at <= t) {
      const f = fills[fi++];
      const m = multiplier(f.symbol);
      const cur = qty.get(f.symbol) ?? 0;
      const dq = f.side === "buy" || f.side === "cover" ? f.qty : f.side === "expire" ? -cur : -f.qty;
      qty.set(f.symbol, cur + dq);
      cash -= dq * f.price * m;
      fillPx.set(f.symbol, f.price);
    }
  };
  const value = (t: number) => {
    let eq = cash;
    for (const [s, q] of qty) {
      if (!q) continue;
      const ser = series[s];
      let px = fillPx.get(s)!;
      if (ser && ser.t.length && ser.t[0] <= t) {
        const i = at(ser, t, idx.get(s) ?? 0);
        idx.set(s, i);
        if (ser.t[i] >= (fills.find((f) => f.symbol === s)?.at ?? 0) - 6 * 3600e3) px = ser.c[i];
      }
      eq += q * px * multiplier(s);
    }
    return eq;
  };

  const points: ChartPoint[] = [];
  let si = 0;
  for (let k = 0; k < spy.t.length; k++) {
    const t = spy.t[k];
    if (t < start - 1) continue;
    applyUntil(t);
    si = at(spy, t, si);
    points.push({ t, v: value(t), b: book.benchQty * spy.c[k] });
  }
  // live tip
  if (points.length && book.asOf > points[points.length - 1].t) points.push({ t: book.asOf, v: book.equity, b: book.benchQty * spy.last });
  else if (points.length) Object.assign(points[points.length - 1], { v: book.equity });

  // Baselines: 1D compares to the previous close; longer ranges to the first point (or the starting cash).
  let baseline = points[0]?.v ?? START_CASH;
  let benchBaseline = points[0]?.b ?? START_CASH;
  if (range === "1D") {
    const prev = [...book.curve].reverse().find((p) => p.t < (spy.t[0] ?? 0) - 3600e3);
    baseline = prev?.equity ?? START_CASH;
    benchBaseline = prev?.bench ?? START_CASH;
  } else if (points.length && points[0].t <= start + 3600e3) {
    baseline = START_CASH;
    benchBaseline = START_CASH;
    points.unshift({ t: start - 60e3, v: START_CASH, b: START_CASH });
  }
  return { points, baseline, benchBaseline, intraday };
}

export async function symbolSeries(symbol: string, range: Range, book?: Book): Promise<ChartData & { name: string; last: number; prevClose: number }> {
  const { interval: iv, range: r } = CFG[range];
  // Options trade a few times an hour at best: Yahoo's 30m/1h bars for them skip whole days (1M drew 4 points and
  // missed a -35% day), so ranges past 1D use daily closes.
  const interval = parseOption(symbol) && range !== "1D" ? "1d" : iv;
  let s = await getSeries(symbol, interval, r);
  // Thinly traded contracts (most options) have no intraday bars: fall back to daily bars for 1W/1M.
  if (s.t.length < 2 && range !== "1D" && interval !== "1d") {
    const daily = await getSeries(symbol, "1d", r).catch(() => null);
    if (daily && daily.t.length > s.t.length) s = daily;
  }
  // 1D with no bars today (thin stock that hasn't traded yet): show the most recent session instead of an empty box.
  let label: string | undefined;
  if (range === "1D" && s.t.length < 2) {
    const wk = await getSeries(symbol, "5m", "5d").catch(() => null);
    if (wk && wk.t.length >= 2) {
      const day = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
      const lastDay = day(wk.t[wk.t.length - 1]);
      const keep = wk.t.map((t, i) => i).filter((i) => day(wk.t[i]) === lastDay);
      if (keep.length >= 2) {
        s = { ...s, t: keep.map((i) => wk.t[i]), c: keep.map((i) => wk.c[i]) };
        label = "Last session, " + new Date(s.t[0]).toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" });
      }
    }
  }
  // Showing an earlier session: compare it to the close of the day before it, not to the latest close.
  // Compared by New York date, since daily bars are stamped at the open for stocks but at midnight for options.
  let prevClose = s.prevClose;
  if (label) {
    const daily = await getSeries(symbol, "1d", "1mo").catch(() => null);
    const nyDay = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
    const sessionDay = nyDay(s.t[0]);
    for (let k = (daily?.t.length ?? 0) - 1; k >= 0; k--) {
      if (nyDay(daily!.t[k]) < sessionDay) { prevClose = daily!.c[k]; break; }
    }
  }
  book ??= await computeBook();
  const t0 = s.t[0] ?? 0;
  const markers = book.fills
    .filter((f) => f.symbol === symbol && f.at >= t0 - 3600e3)
    .map((f) => ({ t: f.at, side: f.side, price: f.price, label: `${f.side} ${f.qty.toFixed(f.qty % 1 ? 2 : 0)} @ $${f.price.toFixed(2)}` }));
  const points = s.t.map((t, i) => ({ t, v: s.c[i] }));
  if (points.length && s.lastTime > points[points.length - 1].t + 60e3 && range !== "1D") points.push({ t: s.lastTime, v: s.last });
  // Most option contracts have no 5m bars on Yahoo: without this the 1D header shows yesterday's close.
  if (!points.length && s.last && s.lastTime) points.push({ t: s.lastTime, v: s.last });
  return {
    points,
    baseline: range === "1D" ? prevClose : (points[0]?.v ?? prevClose),
    intraday: range === "1D" || range === "1W" || range === "1M",
    markers,
    label,
    name: s.name,
    last: s.last,
    prevClose,
  };
}
