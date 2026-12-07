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
  implied: Implied | null; // what the price already assumes
  rdcf: ReverseDcf | null; // reverse DCF: the 10-year growth the price implies
  payback: Payback | null; // "abbreviated DCF": cash earned in 3 years vs the price
  grid: Grid | null; // growth x multiple sensitivity
  test: QuarterTest | null; // the next print that confirms or breaks the base case
};
export type QuarterTest = { quarterAfter: string; base: number; bear: number; how: string };
export type Implied = { growth: number; baseGrowth: number; steps: Step[] };
export type ReverseDcf = { growth: number; e0: number; discount: number; terminal: number; steps: Step[] };
export type Payback = { years: { year: number; growth: number; cash: number }[]; total: number; pctOfCap: number; steps: Step[] };
export type Grid = { margin: number; growths: number[]; multiples: number[]; returns: number[][]; method: Valuation["method"] };

export const DISCOUNT = 0.09; // ~5% T-bills + ~4% equity risk premium
export const TERMINAL = 0.03;
/** Present value of earnings growing at g for 10 years, then at the terminal rate forever. */
function dcf(e0: number, g: number, r = DISCOUNT, tg = TERMINAL) {
  let pv = 0, e = e0;
  for (let t = 1; t <= 10; t++) { e *= 1 + g; pv += e / Math.pow(1 + r, t); }
  return pv + (e * (1 + tg)) / (r - tg) / Math.pow(1 + r, 10);
}
const spread = (a: number, b: number, c: number) => [a, (a + b) / 2, b, (b + c) / 2, c];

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
  // ---- What the price already assumes (Leopold: back out the market's forecast, then argue with it) ----
  let implied: Implied | null = null, rdcf: ReverseDcf | null = null, payback: Payback | null = null, grid: Grid | null = null;
  const base = v?.scenarios?.base;
  if (base && revBase != null && revBase > 0 && shares > 0 && marketCap > 0) {
    const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
    const st: Step[] = [{ label: "Market cap", formula: `${cur}${localPerShare.toFixed(2)} × ${(shares / 1e6).toFixed(0)}M shares`, value: fmtBig(marketCap, cur) }];
    let g: number;
    if (v!.method === "evSales") {
      st.push({ label: "Enterprise value", formula: `market cap ${netCash >= 0 ? "−" : "+"} net ${netCash >= 0 ? "cash" : "debt"}`, value: fmtBig(ev, cur) });
      const rev = ev / base.multiple;
      st.push({ label: "Revenue the price needs", formula: `${fmtBig(ev, cur)} ÷ ${base.multiple}x sales (base multiple)`, value: fmtBig(rev, cur) });
      g = rev / revBase - 1;
      st.push({ label: "Growth the price needs", formula: `${fmtBig(rev, cur)} ÷ ${fmtBig(revBase, cur)} − 1`, value: pct(g) });
    } else {
      const ni = marketCap / base.multiple;
      st.push({ label: "Earnings the price needs", formula: `${fmtBig(marketCap, cur)} ÷ ${base.multiple}x P/E (base multiple)`, value: fmtBig(ni, cur) });
      const rev = ni / base.margin;
      st.push({ label: "Revenue the price needs", formula: `${fmtBig(ni, cur)} ÷ ${(base.margin * 100).toFixed(1)}% net margin (base)`, value: fmtBig(rev, cur) });
      g = rev / revBase - 1;
      st.push({ label: "Growth the price needs", formula: `${fmtBig(rev, cur)} ÷ ${fmtBig(revBase, cur)} − 1`, value: pct(g) });
    }
    st.push({ label: "Our base case", formula: "growth assumed in the base scenario", value: pct(base.growth) });
    implied = { growth: g, baseGrowth: base.growth, steps: st };

    // Reverse DCF on normalized earnings (base margin on today's revenue).
    const e0 = revBase * base.margin;
    const target = marketCap - netCash;
    if (e0 > 0) {
      let lo = -0.5, hi = 1.5;
      if (dcf(e0, hi) >= target && dcf(e0, lo) <= target) {
        for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (dcf(e0, mid) < target) lo = mid; else hi = mid; }
        const gr = (lo + hi) / 2;
        rdcf = {
          growth: gr, e0, discount: DISCOUNT, terminal: TERMINAL,
          steps: [
            { label: "Normalized earnings today", formula: `${fmtBig(revBase, cur)} × ${(base.margin * 100).toFixed(1)}% (base margin)`, value: fmtBig(e0, cur) },
            { label: "Value to explain", formula: `market cap ${netCash >= 0 ? "−" : "+"} net ${netCash >= 0 ? "cash" : "debt"}`, value: fmtBig(target, cur) },
            { label: "Solve for g", formula: `Σ(t=1..10) E₀(1+g)ᵗ/1.09ᵗ + terminal at ${TERMINAL * 100}% growth = ${fmtBig(target, cur)}`, value: `g = ${pct(gr)}/yr` },
            { label: "Earnings in year 10", formula: `${fmtBig(e0, cur)} × (1+${pct(gr)})¹⁰`, value: `${fmtBig(e0 * Math.pow(1 + gr, 10), cur)} (${Math.pow(1 + gr, 10).toFixed(1)}x)` },
          ],
        };
      }
    }

    // Abbreviated DCF: how much of the price comes back as earnings in 3 years (growth fades 100% -> 75% -> 50%).
    if (base.margin > 0) {
      const years: Payback["years"] = [];
      let r = revBase;
      [1, 0.75, 0.5].forEach((f, i) => { const gy = base.growth * f; r *= 1 + gy; years.push({ year: i + 1, growth: gy, cash: r * base.margin }); });
      const total = years.reduce((a, y) => a + y.cash, 0);
      payback = {
        years, total, pctOfCap: total / marketCap,
        steps: [
          ...years.map((y) => ({ label: `Year ${y.year} earnings`, formula: `revenue +${pct(y.growth)} × ${(base.margin * 100).toFixed(1)}% margin`, value: fmtBig(y.cash, cur) })),
          { label: "3-year total", formula: years.map((y) => fmtBig(y.cash, cur)).join(" + "), value: fmtBig(total, cur) },
          { label: "Share of today's price", formula: `${fmtBig(total, cur)} ÷ ${fmtBig(marketCap, cur)}`, value: pct(total / marketCap) },
        ],
      };
    }

    // Sensitivity: growth x multiple at the base margin.
    const sc = v!.scenarios!;
    // Axes run low -> high with the base case in the middle cell. For cyclicals the bear multiple is often the
    // highest (trough earnings), so the range is taken from the min/max of all three scenarios.
    const gs = [sc.bear.growth, sc.base.growth, sc.bull.growth], ms = [sc.bear.multiple, sc.base.multiple, sc.bull.multiple];
    const growths = spread(Math.min(...gs, sc.base.growth - 0.1), sc.base.growth, Math.max(...gs, sc.base.growth + 0.1));
    const multiples = spread(Math.min(...ms, sc.base.multiple * 0.7), sc.base.multiple, Math.max(...ms, sc.base.multiple * 1.3));
    const val = (gg: number, mult: number) => {
      const rn = revBase * (1 + gg);
      const local = v!.method === "evSales" ? (rn * mult + netCash) / shares : ((rn * base.margin) / shares) * mult;
      return ((local / fx / div) * ratio) / priceUSD - 1;
    };
    grid = { margin: base.margin, growths, multiples, returns: growths.map((gg) => multiples.map((mm) => val(gg, mm))), method: v!.method };
  }

  // ---- The falsification test: what next quarter's revenue has to be ----
  let test: QuarterTest | null = null;
  const sc2 = v?.scenarios;
  const qs = m.lines.revenue ?? [];
  if (sc2 && revBase != null && qs.length) {
    const yAgo = qs.at(-4);
    if (v!.basis === "runRate" || v!.basis === "override") {
      // compounding quarter-on-quarter growth x with sum_{i=1..4} q(1+x)^i = revBase(1+g), q = revBase/4
      const need = (g: number) => {
        const q = revBase / 4, target = revBase * (1 + g);
        let lo = -0.9, hi = 3;
        for (let i = 0; i < 80; i++) { const x = (lo + hi) / 2; const sum = [1, 2, 3, 4].reduce((a, k) => a + q * Math.pow(1 + x, k), 0); if (sum < target) lo = x; else hi = x; }
        return q * (1 + (lo + hi) / 2);
      };
      test = { quarterAfter: m.quarters.at(-1)!, base: need(sc2.base.growth), bear: need(sc2.bear.growth), how: "quarter-on-quarter path from the run-rate" };
    } else if (yAgo != null && revTTM) {
      // same y/y growth as the scenario, so seasonality is respected
      test = { quarterAfter: m.quarters.at(-1)!, base: yAgo * (revBase * (1 + sc2.base.growth)) / revTTM, bear: yAgo * (revBase * (1 + sc2.bear.growth)) / revTTM, how: "same quarter a year earlier, grown at the scenario's rate" };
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
    implied, rdcf, payback, grid, test,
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
