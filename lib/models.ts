// Operating models (data/models/<SYM>.json, built by scripts/models/sec_model.py from SEC XBRL, or from company IR
// reports for foreign filers) and the valuation math behind each pick (data/models/valuation.json).
import { MODELS } from "@/data/models";
import VALUATION from "@/data/models/valuation.json";

export type Num = number | null;
export type Model = {
  symbol: string;
  name: string;
  source: string;
  built: string;
  currency?: string;
  adr?: { ratio: number; note?: string };
  quarters: string[];
  lines: Record<string, Num[]>;
  segments?: Record<string, Record<string, Num[]>>;
  products?: Record<string, Num[]>;
  balance: Record<string, { value: number; asOf: string } | null>;
  sourcesList?: { title: string; url: string }[];
  sharesForValuation?: { value: number; source: string; reason: string };
};
export type Scenario = { p: number; growth: number; margin: number; multiple: number; why: string };
export type Valuation = {
  method: "pe" | "evSales" | "pb";
  basis?: "ttm" | "runRate" | "override";
  baseOverride?: { value: number; label: string }; // e.g. a company-reported annualized run-rate
  // run-rate = last quarter x 4, for companies growing too fast for TTM to mean anything
  shareDivisor?: number; // BRK: XBRL per-share figures are per Class A share; a B share is 1/1500
  scenarios?: { bear: Scenario; base: Scenario; bull: Scenario }; // absent = not valued (verdict explains why)
  dividendYield?: number; // expected cash dividends over the next 12 months as % of price, added to the price return
  role?: "return" | "hedge"; // hedges are held for what they do in a bad scenario, not for expected return
  thesis: string;
  verdict: string;
};

export const ALL_MODELS = MODELS as Record<string, Model>;
export const ALL_VALUATIONS = VALUATION as unknown as Record<string, Valuation>;

const last = (xs: Num[] | undefined, n = 1) => (xs ?? []).slice(-n);
const nn = (xs: Num[]) => xs.every((x) => x != null);
export function ttm(m: Model, line: string): number | null {
  const xs = last(m.lines[line], 4);
  return xs.length === 4 && nn(xs) ? (xs as number[]).reduce((a, b) => a + b, 0) : null;
}
/** Year-over-year growth for every quarter that has a value four quarters earlier. */
export function yoy(xs: Num[] | undefined): Num[] {
  return (xs ?? []).map((v, i, a) => (i >= 4 && v != null && a[i - 4] ? v / (a[i - 4] as number) - 1 : null));
}
export function latestShares(m: Model): number | null {
  if (m.sharesForValuation) return m.sharesForValuation.value;
  const s = m.lines.shares?.filter((x) => x != null).at(-1) ?? null;
  return s ?? m.balance.sharesOut?.value ?? null;
}

export type Step = { label: string; formula: string; value: string };
export type ScenarioResult = { name: string; p: number; value: number; ret: number; steps: Step[]; why: string };
export type Calc = {
  price: number; // USD per traded share
  localPerShare: number; // price in the model's currency per model share
  fx: number; // local currency per USD
  marketCap: number; netCash: number; ev: number;
  revTTM: number | null; revBase: number | null; gpTTM: number | null; opTTM: number | null; niTTM: number | null; fcfTTM: number | null;
  pe: number | null; evSales: number | null; evEbit: number | null; fcfYield: number | null; grossMargin: number | null; opMargin: number | null; netMargin: number | null;
  cagr3: number | null;
  scenarios: ScenarioResult[];
  expected: number; priceRet: number; dividend: number; expectedRet: number;
};

const fmtBig = (n: number, cur = "$") => {
  const a = Math.abs(n), s = n < 0 ? "-" : "";
  if (a >= 1e12) return `${s}${cur}${(a / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `${s}${cur}${(a / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${s}${cur}${(a / 1e6).toFixed(0)}M`;
  return `${s}${cur}${a.toFixed(2)}`;
};
export const curSym = (m: Model) => (m.currency === "TWD" ? "NT$" : m.currency === "KRW" ? "₩" : "$");
export { fmtBig };

export function compute(m: Model, v: Valuation | undefined, priceUSD: number, fx = 1): Calc {
  const cur = curSym(m);
  const div = v?.shareDivisor ?? 1;
  const ratio = m.adr?.ratio ?? 1;
  const shares = latestShares(m) ?? 0; // model shares (ordinary / Class A)
  // price per model share in the model's currency
  const localPerShare = (priceUSD / ratio) * fx * div;
  const marketCap = localPerShare * shares;
  const b = m.balance;
  const cash = (b.cash?.value ?? 0) + (b.stInvest?.value ?? 0);
  const debt = (b.ltDebt?.value ?? 0) + (b.stDebt?.value ?? 0);
  const netCash = cash - debt;
  const ev = marketCap - netCash;
  const revTTM = ttm(m, "revenue");
  const lastRev = m.lines.revenue?.filter((x) => x != null).at(-1) ?? null;
  const revBase = v?.basis === "override" && v.baseOverride ? v.baseOverride.value : v?.basis === "runRate" && lastRev != null ? lastRev * 4 : revTTM;
  const gpTTM = ttm(m, "grossProfit");
  const opTTM = ttm(m, "opIncome");
  const niTTM = ttm(m, "netIncome");
  const cfo = ttm(m, "cfo"), capex = ttm(m, "capex");
  const fcfTTM = cfo != null && capex != null ? cfo - capex : null;
  const rev = m.lines.revenue ?? [];
  const r0 = rev.at(-1), r12 = rev.at(-13);
  const cagr3 = (() => {
    const a = last(rev, 4), bq = rev.slice(-16, -12);
    if (a.length === 4 && bq.length === 4 && nn(a) && nn(bq)) {
      const s1 = (a as number[]).reduce((x, y) => x + y, 0), s0 = (bq as number[]).reduce((x, y) => x + y, 0);
      return s0 > 0 ? Math.pow(s1 / s0, 1 / 3) - 1 : null;
    }
    return r0 && r12 ? Math.pow(r0 / r12, 1 / 3) - 1 : null;
  })();

  const scenarios: ScenarioResult[] = [];
  if (v?.scenarios && revBase != null && shares > 0) {
    for (const name of ["bear", "base", "bull"] as const) {
      const s = v.scenarios[name];
      if (!s) continue;
      const steps: Step[] = [];
      const baseLabel = v.basis === "override" && v.baseOverride ? v.baseOverride.label : v.basis === "runRate" ? "Revenue run-rate (last quarter × 4)" : "TTM revenue (last 4 quarters)";
      steps.push({ label: baseLabel, formula: v.basis === "override" ? "company-reported" : v.basis === "runRate" ? `${fmtBig(lastRev!, cur)} × 4` : "sum of last 4 quarters", value: fmtBig(revBase, cur) });
      const revNext = revBase * (1 + s.growth);
      steps.push({ label: "Next-12-month revenue", formula: `${fmtBig(revBase, cur)} × (1 ${s.growth >= 0 ? "+" : "−"} ${Math.abs(s.growth * 100).toFixed(0)}%)`, value: fmtBig(revNext, cur) });
      let valueLocal: number;
      if (v.method === "evSales") {
        const evT = revNext * s.multiple;
        steps.push({ label: "Enterprise value", formula: `${fmtBig(revNext, cur)} × ${s.multiple}x sales`, value: fmtBig(evT, cur) });
        const eq = evT + netCash;
        steps.push({ label: "Equity value", formula: `EV ${netCash >= 0 ? "+" : "−"} net ${netCash >= 0 ? "cash" : "debt"} ${fmtBig(Math.abs(netCash), cur)}`, value: fmtBig(eq, cur) });
        valueLocal = eq / shares;
        steps.push({ label: "Per share", formula: `${fmtBig(eq, cur)} ÷ ${(shares / 1e6).toFixed(0)}M shares`, value: `${cur}${valueLocal.toFixed(2)}` });
        steps.push({ label: "Implied net margin (check)", formula: `${(s.margin * 100).toFixed(0)}% of revenue`, value: fmtBig(revNext * s.margin, cur) });
      } else {
        const ni = revNext * s.margin;
        steps.push({ label: "Net income", formula: `${fmtBig(revNext, cur)} × ${(s.margin * 100).toFixed(1)}% net margin`, value: fmtBig(ni, cur) });
        const eps = ni / shares;
        steps.push({ label: "EPS", formula: `${fmtBig(ni, cur)} ÷ ${(shares / 1e6).toFixed(0)}M shares`, value: `${cur}${eps.toFixed(2)}` });
        valueLocal = eps * s.multiple;
        steps.push({ label: "Value per share", formula: `${cur}${eps.toFixed(2)} × ${s.multiple}x P/E`, value: `${cur}${valueLocal.toFixed(2)}` });
      }
      const valueUSD = (valueLocal / fx / div) * ratio;
      if (fx !== 1 || div !== 1 || ratio !== 1)
        steps.push({ label: "Per traded share (USD)", formula: [fx !== 1 && `÷ ${fx.toFixed(fx > 100 ? 0 : 2)} ${m.currency}/USD`, ratio !== 1 && `× ${ratio} shares per ADR`, div !== 1 && `÷ ${div} (B share)`].filter(Boolean).join(" "), value: `$${valueUSD.toFixed(2)}` });
      scenarios.push({ name, p: s.p, value: valueUSD, ret: valueUSD / priceUSD - 1, steps, why: s.why });
    }
  }
  const expected = scenarios.reduce((a, s) => a + s.p * s.value, 0);
  const priceRet = scenarios.length ? expected / priceUSD - 1 : 0;
  const dividend = v?.dividendYield ?? 0;
  return {
    price: priceUSD, localPerShare, fx, marketCap, netCash, ev, revTTM, revBase, gpTTM, opTTM, niTTM, fcfTTM,
    pe: niTTM && niTTM > 0 ? marketCap / niTTM : null,
    evSales: revTTM ? ev / revTTM : null,
    evEbit: opTTM && opTTM > 0 ? ev / opTTM : null,
    fcfYield: fcfTTM != null && marketCap > 0 ? fcfTTM / marketCap : null,
    grossMargin: gpTTM != null && revTTM ? gpTTM / revTTM : null,
    opMargin: opTTM != null && revTTM ? opTTM / revTTM : null,
    netMargin: niTTM != null && revTTM ? niTTM / revTTM : null,
    cagr3,
    scenarios, expected, priceRet, dividend, expectedRet: scenarios.length ? priceRet + dividend : 0,
  };
}

/** Live USD price and, for foreign models, local currency per USD. */
export async function livePrice(symbol: string, currency?: string): Promise<{ price: number; fx: number }> {
  const q = async (s: string) => {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s)}?interval=1d&range=5d`, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36" },
      next: { revalidate: 300 },
    });
    if (!r.ok) throw new Error(`${s} ${r.status}`);
    return (await r.json()).chart.result[0].meta.regularMarketPrice as number;
  };
  const price = await q(symbol);
  const fx = currency && currency !== "USD" ? await q(`${currency}=X`) : 1;
  return { price, fx };
}
