// Daily OHLC + live quote from Yahoo Finance's public chart endpoint (no key).
export type Bars = {
  t: number[]; // ms, session open
  o: number[];
  h: number[];
  l: number[];
  c: number[];
  last: number;
  prevClose: number;
  lastTime: number;
  name: string;
  marketState: string;
};

const HOSTS = ["query1.finance.yahoo.com", "query2.finance.yahoo.com"];

export async function getBars(symbol: string, fromSec: number): Promise<Bars> {
  const to = Math.floor(Date.now() / 1000) + 86400;
  let lastErr: unknown;
  for (const host of HOSTS) {
    try {
      const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&period1=${fromSec}&period2=${to}&includePrePost=false`;
      const res = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36" },
        next: { revalidate: 60 },
      });
      // 404 = unknown/delisted symbol: empty bars. Any other failure throws, so a Yahoo hiccup never
      // renders (or trades on) a book with positions silently missing; ISR keeps the last good page.
      if (res.status === 404) return { t: [], o: [], h: [], l: [], c: [], last: 0, prevClose: 0, lastTime: 0, name: symbol, marketState: "closed" };
      if (!res.ok) throw new Error(`${symbol} ${res.status}`);
      const r = (await res.json()).chart.result[0];
      const q = r.indicators.quote[0];
      const out: Bars = { t: [], o: [], h: [], l: [], c: [], last: 0, prevClose: 0, lastTime: 0, name: "", marketState: "" };
      (r.timestamp ?? []).forEach((ts: number, i: number) => {
        if (q.open[i] == null || q.close[i] == null) return;
        out.t.push(ts * 1000);
        out.o.push(q.open[i]);
        out.h.push(q.high[i]);
        out.l.push(q.low[i]);
        out.c.push(q.close[i]);
      });
      const m = r.meta;
      out.last = m.regularMarketPrice ?? out.c.at(-1) ?? 0;
      out.lastTime = (m.regularMarketTime ?? 0) * 1000;
      // the last bar is always the most recent session (live or closed), so "today" = last vs the bar before
      const n = out.c.length;
      out.prevClose = n > 1 ? out.c[n - 2] : (m.chartPreviousClose ?? out.last);
      out.name = m.longName ?? m.shortName ?? symbol;
      const tp = m.currentTradingPeriod?.regular;
      const now = Date.now() / 1000;
      out.marketState = tp && now >= tp.start && now < tp.end ? "open" : "closed";
      return out;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

export type Series = { t: number[]; c: number[]; prevClose: number; last: number; lastTime: number; name: string };

/** Close series at any interval/range (e.g. 5m/1d, 30m/5d, 1h/1mo, 1d/1y). */
export async function getSeries(symbol: string, interval: string, range: string): Promise<Series> {
  let lastErr: unknown;
  for (const host of HOSTS) {
    try {
      const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}&includePrePost=false`;
      const res = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36" },
        next: { revalidate: 60 },
      });
      if (!res.ok) throw new Error(`${symbol} ${res.status}`);
      const r = (await res.json()).chart.result[0];
      const q = r.indicators.quote[0];
      const t: number[] = [], c: number[] = [];
      (r.timestamp ?? []).forEach((ts: number, i: number) => {
        if (q.close[i] != null) { t.push(ts * 1000); c.push(q.close[i]); }
      });
      const m = r.meta;
      return { t, c, prevClose: m.chartPreviousClose ?? m.previousClose ?? c[0], last: m.regularMarketPrice ?? c.at(-1), lastTime: (m.regularMarketTime ?? 0) * 1000, name: m.longName ?? m.shortName ?? symbol };
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}
