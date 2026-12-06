// Market data for the quant funds: S&P 500 list, daily bars, fundamentals, 13F and insider feeds.
// All free, no API keys. Yahoo's fundamentals endpoints need a cookie + crumb, fetched once per run.
export const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36" };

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

/** GET text with retries; throws on non-2xx or an empty/garbled body so a bad scrape can't look like "no data". */
async function getText(url: string, headers: Record<string, string>, mustContain?: string): Promise<string> {
  return retry(async () => {
    const r = await fetch(url, { headers });
    if (!r.ok) throw new Error(`${url} -> HTTP ${r.status}`);
    const t = await r.text();
    if (mustContain && !t.includes(mustContain)) throw new Error(`${url}: unexpected page (no ${mustContain})`);
    return t;
  });
}
/** Scraped issuer names end up in the ledger and in LLM prompts: keep them to plain text. */
export const cleanName = (n: string) => n.replace(/[^\w .,&'()\/-]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
const atLeast = <T>(rows: T[], n: number, what: string) => {
  if (rows.length < n) throw new Error(`${what}: only ${rows.length} rows (expected >= ${n}); refusing to trade on a broken feed`);
  return rows;
};

export type Member = { symbol: string; name: string; sector: string };

/** S&P 500 constituents from the github.com/datasets/s-and-p-500-companies dataset. */
export async function sp500(): Promise<Member[]> {
  const csv = await getText("https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv", UA, "Symbol");
  const rows = csv.trim().split(/\r?\n/).slice(1);
  return atLeast(rows, 450, "S&P 500 list").map((line) => {
    const cells: string[] = [];
    let cur = "", q = false;
    for (const ch of line) {
      if (ch === '"') q = !q;
      else if (ch === "," && !q) (cells.push(cur), (cur = ""));
      else cur += ch;
    }
    cells.push(cur);
    return { symbol: cells[0].replace(".", "-"), name: cleanName(cells[1]), sector: cells[2] };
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
export async function yahooSession() {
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
  const html = await getText("https://www.dataroma.com/m/g/portfolio_b.php?q=q&o=c", UA, "<tbody>");
  const body = html.slice(html.indexOf("<tbody>"), html.indexOf("</tbody>"));
  const rows = body
    .split("</tr>")
    .map((tr) => [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => strip(m[1])))
    .filter((c) => c.length >= 4 && c[0])
    .map((c) => ({ symbol: c[0].replace(".", "-"), name: cleanName(c[1]), pct: num(c[2]), buys: num(c[3]) }))
    .filter((r) => /^[A-Z0-9.\-]{1,10}$/.test(r.symbol));
  return atLeast(rows, 10, "Dataroma buys");
}

export type ClusterBuy = { filed: string; traded: string; symbol: string; name: string; insiders: number; price: number; value: number; ownChange: string };

/** OpenInsider: latest cluster buys (2+ insiders buying the same stock on the open market), ~1 month of filings. */
export async function clusterBuys(): Promise<ClusterBuy[]> {
  const html = await getText("http://openinsider.com/latest-cluster-buys", UA, "tinytable");
  const t = html.indexOf('class="tinytable"');
  const body = html.slice(html.indexOf("<tbody>", t), html.indexOf("</tbody>", t));
  return body
    .split("</tr>")
    .map((tr) => [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => m[1]))
    .filter((c) => c.length >= 13)
    .map((raw) => [raw, raw.map(strip)] as const)
    .map(([raw, c]) => ({ filed: c[1].slice(0, 10), traded: c[2], symbol: (/href="\/([A-Z.\-]+)"/.exec(raw[3])?.[1] ?? "").replace(".", "-"), name: cleanName(c[4]), insiders: num(c[6]), price: num(c[8]), value: num(c[12]), ownChange: c[11] }))
    .filter((r) => /^[A-Z0-9.\-]{1,10}$/.test(r.symbol));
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

// ---- SEC 13F (EDGAR) ----
// SEC asks automated clients for a descriptive User-Agent; this one is generic on purpose.
export const SEC_UA = { "User-Agent": "PaperAlpha research script admin@paperalpha.example" };

export type Holding13F = { name: string; cusip: string; value: number; shares: number; putCall: "" | "Put" | "Call" };
export type Filing13F = { fund: string; filed: string; period: string; accession: string; holdings: Holding13F[] };

/** Latest 13F-HR (or amendment) for a filer CIK, parsed from its information table XML. */
export async function latest13F(cik: number): Promise<Filing13F> {
  const pad = String(cik).padStart(10, "0");
  const sub = await retry(async () => (await fetch(`https://data.sec.gov/submissions/CIK${pad}.json`, { headers: SEC_UA })).json());
  const r = sub.filings.recent;
  const i = (r.form as string[]).findIndex((f) => f === "13F-HR");
  if (i < 0) throw new Error(`no 13F for CIK ${cik}`);
  const acc = (r.accessionNumber[i] as string).replace(/-/g, "");
  const base = `https://www.sec.gov/Archives/edgar/data/${cik}/${acc}`;
  const ix = await retry(async () => (await fetch(`${base}/index.json`, { headers: SEC_UA })).json());
  const xml = (ix.directory.item as { name: string }[]).find((x) => /\.xml$/i.test(x.name) && !/primary_doc/i.test(x.name));
  if (!xml) throw new Error("no info table");
  const t = await getText(`${base}/${xml.name}`, SEC_UA, "infoTable");
  const holdings = [...t.matchAll(/<(?:\w+:)?infoTable>([\s\S]*?)<\/(?:\w+:)?infoTable>/g)].map((m) => {
    const g = (k: string) => new RegExp(`<(?:\w+:)?${k}>([^<]*)<`).exec(m[1])?.[1]?.trim() ?? "";
    return { name: cleanName(g("nameOfIssuer")), cusip: g("cusip"), value: Number(g("value")), shares: Number(g("sshPrnamt")), putCall: g("putCall") as Holding13F["putCall"] };
  });
  atLeast(holdings, 5, `13F ${cik}`);
  return { fund: sub.name, filed: r.filingDate[i], period: r.reportDate[i], accession: r.accessionNumber[i], holdings };
}

/** CUSIP -> US ticker via OpenFIGI (free, no key). Foreign-domiciled CUSIPs retry without the exchange filter. */
export async function cusipTickers(cusips: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const ask = async (list: string[], us: boolean) => {
    for (let i = 0; i < list.length; i += 10) {
      const batch = list.slice(i, i + 10);
      const j = await retry(async () => {
        const r = await fetch("https://api.openfigi.com/v3/mapping", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(batch.map((c) => ({ idType: "ID_CUSIP", idValue: c, ...(us ? { exchCode: "US" } : {}) }))),
        });
        if (!r.ok) throw new Error("openfigi " + r.status);
        return r.json();
      });
      j.forEach((x: { data?: { ticker: string; exchCode: string }[] }, k: number) => {
        const d = x.data?.find((e) => e.exchCode === "US") ?? (us ? x.data?.[0] : undefined);
        if (d?.ticker) out[batch[k]] = d.ticker.replace("/", "-");
      });
    }
  };
  await ask(cusips, true);
  const missing = cusips.filter((c) => !out[c]);
  if (missing.length) await ask(missing, false);
  return out;
}

// SEC's own ticker list, for issuer-name matching when a CUSIP isn't in OpenFIGI (e.g. N.V./Ltd. issuers).
const norm = (n: string) =>
  n.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\b(inc|corp|corporation|co|ltd|limited|nv|n v|plc|sa|ag|group|holdings?|class|cl|a|the)\b/g, " ").replace(/\s+/g, " ").trim();
let secTickers: { name: string; ticker: string }[] | null = null;
export async function tickerByName(issuer: string): Promise<string | undefined> {
  secTickers ??= Object.values((await (await fetch("https://www.sec.gov/files/company_tickers.json", { headers: SEC_UA })).json()) as Record<string, { title: string; ticker: string }>).map((x) => ({ name: norm(x.title), ticker: x.ticker }));
  const want = norm(issuer);
  const hit = secTickers.find((x) => x.name === want) ?? secTickers.find((x) => x.ticker.toLowerCase() === want); // "IREN LIMITED" -> IREN
  return hit?.ticker.replace(".", "-");
}

/** Dataroma: the combined superinvestor portfolio, by how many hold each stock. */
export async function superinvestorConsensus(): Promise<{ symbol: string; name: string; pct: number; owners: number }[]> {
  const html = await getText("https://www.dataroma.com/m/g/portfolio.php?pct=0&o=c", UA, "<tbody>");
  const body = html.slice(html.indexOf("<tbody>"), html.indexOf("</tbody>"));
  const rows = body
    .split("</tr>")
    .map((tr) => [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => strip(m[1])))
    .filter((c) => c.length >= 4 && c[0])
    .map((c) => ({ symbol: c[0].replace(".", "-"), name: cleanName(c[1]), pct: num(c[2]), owners: num(c[3]) }))
    .filter((r) => /^[A-Z0-9.\-]{1,10}$/.test(r.symbol));
  return atLeast(rows, 20, "Dataroma consensus");
}

/** A compact fact sheet for one symbol, fed to the model that writes trade justifications. */
export async function brief(symbol: string): Promise<string> {
  const { cookie, crumb } = await yahooSession();
  const facts: string[] = [];
  try {
    const u = `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=assetProfile,price,financialData,defaultKeyStatistics,summaryDetail,fundProfile&crumb=${encodeURIComponent(crumb)}`;
    const r = (await (await fetch(u, { headers: { ...UA, cookie } })).json()).quoteSummary?.result?.[0] ?? {};
    const p = r.price ?? {}, a = r.assetProfile ?? {}, f = r.financialData ?? {}, k = r.defaultKeyStatistics ?? {}, s = r.summaryDetail ?? {};
    const v = (x: any) => x?.fmt ?? undefined;
    facts.push(`${p.longName ?? symbol} (${symbol}), ${p.quoteType ?? ""}${a.sector ? `, ${a.sector} / ${a.industry}` : ""}${v(p.marketCap) ? `, market cap ${v(p.marketCap)}` : ""}.`);
    if (a.longBusinessSummary) facts.push("Business: " + String(a.longBusinessSummary).slice(0, 420));
    const kv: [string, any][] = [
      ["price", p.regularMarketPrice], ["trailing P/E", s.trailingPE], ["forward P/E", k.forwardPE], ["EV/EBITDA", k.enterpriseToEbitda],
      ["revenue growth y/y", f.revenueGrowth], ["gross margin", f.grossMargins], ["operating margin", f.operatingMargins], ["ROE", f.returnOnEquity],
      ["debt/equity", f.debtToEquity], ["free cash flow", f.freeCashflow], ["dividend yield", s.dividendYield], ["beta", s.beta],
      ["analyst rating (1=strong buy)", f.recommendationMean], ["analysts", f.numberOfAnalystOpinions], ["mean target", f.targetMeanPrice],
      ["52w high", s.fiftyTwoWeekHigh], ["52w low", s.fiftyTwoWeekLow],
    ];
    facts.push(kv.filter(([, x]) => v(x) !== undefined).map(([n, x]) => `${n} ${v(x)}`).join("; ") + ".");
  } catch {}
  const d = await daily(symbol, "1y");
  if (d && d.c.length > 30) {
    const c = d.c, n = c.length, ch = (k: number) => (n > k ? ((c[n - 1] / c[n - 1 - k] - 1) * 100).toFixed(1) + "%" : "n/a");
    facts.push(`Price moves: 1 week ${ch(5)}, 1 month ${ch(21)}, 3 months ${ch(63)}, 1 year ${ch(n - 1)}. 200-day average ${sma(c, 200).toFixed(2)}.`);
  }
  return facts.join("\n");
}
