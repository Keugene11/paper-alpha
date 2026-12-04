// Market data for the quant funds: S&P 500 list, daily bars, fundamentals, 13F and insider feeds.
// All free, no API keys. Yahoo's fundamentals endpoints need a cookie + crumb, fetched once per run.
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36" };

export async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    })
  );
  return out;
}

async function retry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  let err: unknown;
  for (let k = 0; k < tries; k++) {
    try {
      return await fn();
    } catch (e) {
      err = e;
      await new Promise((r) => setTimeout(r, 800 * (k + 1)));
    }
  }
  throw err;
}

export type Member = { symbol: string; name: string; sector: string };

/** S&P 500 constituents from the github.com/datasets/s-and-p-500-companies dataset. */
export async function sp500(): Promise<Member[]> {
  const csv = await (await fetch("https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv", { headers: UA })).text();
  const rows = csv.trim().split(/\r?\n/).slice(1);
  return rows.map((line) => {
    const cells: string[] = [];
    let cur = "", q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (ch === "," && !q) (cells.push(cur), (cur = ""));
      else cur += ch;
    }
    cells.push(cur);
    return { symbol: cells[0].replace(".", "-"), name: cells[1], sector: cells[2] };
  });
}

export type Daily = { t: number[]; c: number[]; adj: number[] };

export async function daily(symbol: string, range = "2y"): Promise<Daily | null> {
  try {
    return await retry(async () => {
      const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=${range}`, { headers: UA });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`${symbol} ${r.status}`);
      const res = (await r.json()).chart.result?.[0];
      if (!res?.timestamp) return null;
      const c0 = res.indicators.quote[0].close as (number | null)[];
      const a0 = (res.indicators.adjclose?.[0]?.adjclose ?? c0) as (number | null)[];
      const out: Daily = { t: [], c: [], adj: [] };
      res.timestamp.forEach((ts: number, i: number) => {
        if (c0[i] == null || a0[i] == null) return;
        out.t.push(ts * 1000);
        out.c.push(c0[i]!);
        out.adj.push(a0[i]!);
      });
      return out;
    });
  } catch {
    return null;
  }
}

let session: { cookie: string; crumb: string } | null = null;
async function yahooSession() {
  if (session) return session;
  const r1 = await fetch("https://fc.yahoo.com", { headers: UA, redirect: "manual" });
  const cookie = (r1.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
  const crumb = await (await fetch("https://query1.finance.yahoo.com/v1/test/getcrumb", { headers: { ...UA, cookie } })).text();
  return (session = { cookie, crumb });
}

export type Fundamentals = {
  symbol: string;
  price?: number;
  marketCap?: number;
  ev?: number;
  ebitda?: number;
  roa?: number;
  roe?: number;
  grossMargin?: number;
  debtToEquity?: number;
  fcf?: number;
  revenueGrowth?: number;
  forwardPE?: number;
  recMean?: number;
  recKey?: string;
  analysts?: number;
  targetMean?: number;
};

const raw = (x: any) => (x && typeof x === "object" && "raw" in x ? (x.raw as number) : undefined);

export async function fundamentals(symbol: string): Promise<Fundamentals | null> {
  const { cookie, crumb } = await yahooSession();
  try {
    return await retry(async () => {
      const u = `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=financialData,defaultKeyStatistics,summaryDetail,price&crumb=${encodeURIComponent(crumb)}`;
      const r = await fetch(u, { headers: { ...UA, cookie } });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`${symbol} ${r.status}`);
      const res = (await r.json()).quoteSummary?.result?.[0];
      if (!res) return null;
      const f = res.financialData ?? {}, k = res.defaultKeyStatistics ?? {}, s = res.summaryDetail ?? {}, p = res.price ?? {};
      return {
        symbol,
        price: raw(f.currentPrice) ?? raw(p.regularMarketPrice),
        marketCap: raw(p.marketCap) ?? raw(s.marketCap),
        ev: raw(k.enterpriseValue),
        ebitda: raw(f.ebitda),
        roa: raw(f.returnOnAssets),
        roe: raw(f.returnOnEquity),
        grossMargin: raw(f.grossMargins),
        debtToEquity: raw(f.debtToEquity),
        fcf: raw(f.freeCashflow),
        revenueGrowth: raw(f.revenueGrowth),
        forwardPE: raw(k.forwardPE) ?? raw(s.forwardPE),
        recMean: raw(f.recommendationMean),
        recKey: f.recommendationKey,
        analysts: raw(f.numberOfAnalystOpinions),
        targetMean: raw(f.targetMeanPrice),
      };
    });
  } catch {
    return null;
  }
}

/** Batch quotes (market cap, price, name) via Yahoo's v7 quote endpoint. */
export async function quotes(symbols: string[]): Promise<Record<string, { price: number; marketCap: number; name: string; type: string }>> {
  const { cookie, crumb } = await yahooSession();
  const out: Record<string, { price: number; marketCap: number; name: string; type: string }> = {};
  for (let i = 0; i < symbols.length; i += 40) {
    const batch = symbols.slice(i, i + 40);
    const j = await retry(async () => {
      const r = await fetch(`https://query1.finance.yahoo.com/v7/finance/quote?symbols=${batch.map(encodeURIComponent).join(",")}&crumb=${encodeURIComponent(crumb)}`, { headers: { ...UA, cookie } });
      if (!r.ok) throw new Error("quote " + r.status);
      return r.json();
    });
    for (const q of j.quoteResponse?.result ?? [])
      out[q.symbol] = { price: q.regularMarketPrice ?? 0, marketCap: q.marketCap ?? 0, name: q.longName ?? q.shortName ?? q.symbol, type: q.quoteType };
  }
  return out;
}

const strip = (h: string) => h.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();
const num = (s: string) => Number(s.replace(/[$,+%]/g, ""));

/** Dataroma: stocks most bought by ~80 tracked superinvestors in the latest 13F quarter. */
export async function superinvestorBuys(): Promise<{ symbol: string; name: string; buys: number; pct: number }[]> {
  const html = await (await fetch("https://www.dataroma.com/m/g/portfolio_b.php?q=q&o=c", { headers: UA })).text();
  const body = html.slice(html.indexOf("<tbody>"), html.indexOf("</tbody>"));
  return body
    .split("</tr>")
    .map((tr) => [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => strip(m[1])))
    .filter((c) => c.length >= 4 && c[0])
    .map((c) => ({ symbol: c[0].replace(".", "-"), name: c[1], pct: num(c[2]), buys: num(c[3]) }));
}

export type ClusterBuy = { filed: string; traded: string; symbol: string; name: string; insiders: number; price: number; value: number; ownChange: string };

/** OpenInsider: latest cluster buys (2+ insiders buying the same stock on the open market), ~1 month of filings. */
export async function clusterBuys(): Promise<ClusterBuy[]> {
  const html = await (await fetch("http://openinsider.com/latest-cluster-buys", { headers: UA })).text();
  const t = html.indexOf('class="tinytable"');
  const body = html.slice(html.indexOf("<tbody>", t), html.indexOf("</tbody>", t));
  return body
    .split("</tr>")
    .map((tr) => [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]))
    .filter((c) => c.length >= 13)
    .map((raw) => [raw, raw.map(strip)] as const)
    .map(([raw, c]) => ({ filed: c[1].slice(0, 10), traded: c[2], symbol: (/href="\/([A-Z.\-]+)"/.exec(raw[3])?.[1] ?? "").replace(".", "-"), name: c[4], insiders: num(c[6]), price: num(c[8]), value: num(c[12]), ownChange: c[11] }));
}

// ---- indicators ----
export const sma = (x: number[], n: number) => (x.length < n ? NaN : x.slice(-n).reduce((a, b) => a + b, 0) / n);

/** Wilder RSI over the whole series, returns the last value. */
export function rsi(c: number[], n = 2) {
  if (c.length < n + 20) return NaN;
  let up = 0, dn = 0;
  for (let i = 1; i <= n; i++) {
    const d = c[i] - c[i - 1];
    up += Math.max(d, 0);
    dn += Math.max(-d, 0);
  }
  up /= n;
  dn /= n;
  for (let i = n + 1; i < c.length; i++) {
    const d = c[i] - c[i - 1];
    up = (up * (n - 1) + Math.max(d, 0)) / n;
    dn = (dn * (n - 1) + Math.max(-d, 0)) / n;
  }
  return dn === 0 ? 100 : 100 - 100 / (1 + up / dn);
}

export function vol(adj: number[], n = 252) {
  const x = adj.slice(-(n + 1));
  const r = x.slice(1).map((v, i) => Math.log(v / x[i]));
  const m = r.reduce((a, b) => a + b, 0) / r.length;
  return Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1)) * Math.sqrt(252);
}
