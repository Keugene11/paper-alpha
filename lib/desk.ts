// The research desk: each fund's living strategy file (data/funds/<id>/desk.json).
// A Claude session researches every trading day (news on holdings, papers on the factor, filings of top names) and
// may rewrite a fund's tunable rules here. Code owns the bounds: every param is clamped to its spec, so a bad edit
// can't take a fund outside a sane version of its own strategy. Pure module (no fs) so the site can import it.

export type ParamSpec = { key: string; label: string; def: number; min: number; max: number; int?: boolean };
export type Exclusion = { symbol: string; until: string; why: string; url: string; added: string };
export type Desk = {
  version: number;
  updated: string;
  /** Date of the last deep review (the desk reviews the funds with the oldest date first). */
  lastReview?: string;
  /** The desk's current read on this strategy: regime, what's working, what it's watching. */
  view: string;
  params: Record<string, number>;
  /** Names the desk vetoed on news (fraud, guidance collapse, pending acquisition...). Buys skip them; holdings get sold. */
  exclude: Exclusion[];
  /** What the desk read to get here: papers, practitioner research, filings. */
  reading: { date: string; title: string; url: string; takeaway: string }[];
  experiments: { id: string; hypothesis: string; started: string; measure: string; status: "running" | "confirmed" | "rejected"; result?: string }[];
  changelog: { date: string; version: number; change: string; why: string }[];
};

const P = (key: string, label: string, def: number, min: number, max: number, int = true): ParamSpec => ({ key, label, def, min, max, int });

export const PARAM_SPECS: Record<string, ParamSpec[]> = {
  momentum: [
    P("lookbackMonths", "Momentum lookback (months)", 12, 3, 12),
    P("skipMonths", "Recent months skipped", 1, 0, 2),
    P("topN", "Positions held", 10, 5, 20),
    P("trendMaDays", "Trend filter: price above N-day average (0 = off)", 200, 0, 250),
  ],
  lowvol: [
    P("volWindowDays", "Volatility window (trading days)", 252, 63, 504),
    P("topN", "Positions held", 10, 5, 20),
    P("perSector", "Max per sector", 3, 2, 10),
  ],
  value: [
    P("topN", "Positions held", 10, 5, 20),
    P("perSector", "Max per sector", 3, 2, 10),
    P("minCapB", "Min market cap ($B)", 5, 1, 50, false),
  ],
  quality: [
    P("minRoe", "Min return on equity", 0.15, 0.08, 0.3, false),
    P("minGrossMargin", "Min gross margin", 0.4, 0.2, 0.7, false),
    P("maxDebtEquity", "Max debt/equity (%)", 150, 50, 300),
    P("topN", "Positions held", 10, 5, 20),
    P("perSector", "Max per sector", 3, 2, 10),
  ],
  street: [
    P("minAnalysts", "Min analysts covering", 15, 5, 40),
    P("maxRecMean", "Worst average rating allowed (1 = Strong Buy)", 2, 1.3, 2.5, false),
    P("minCapB", "Min market cap ($B)", 10, 2, 100, false),
    P("topN", "Positions held", 10, 5, 20),
  ],
  trend: [P("maDays", "Trend average (trading days)", 210, 100, 300)],
  dip: [
    P("rsiEntry", "Buy when RSI(2) closes below", 10, 2, 25, false),
    P("exitMaDays", "Sell on a close above the N-day average", 5, 3, 10),
    P("maxHoldDays", "Time stop (trading days)", 10, 3, 20),
    P("trendMaDays", "Only above the N-day average", 200, 50, 250),
    P("slots", "Max positions", 10, 5, 15),
  ],
  gurus: [P("topN", "Positions held", 10, 5, 20)],
  consensus: [P("topN", "Positions held", 20, 10, 30)],
  insiders: [
    P("minValueK", "Min combined insider buying ($k)", 250, 100, 5000),
    P("minCapM", "Min market cap ($M)", 300, 100, 10000),
    P("holdDays", "Holding period (trading days)", 126, 21, 252),
    P("slots", "Max positions", 10, 5, 15),
  ],
  sa: [],
  kullamagi: [
    P("risk", "Risk per trade (fraction of equity)", 0.005, 0.0025, 0.01, false),
    P("regime", "Market filter for longs: 2 = QQQ 10d>20d and both rising (book), 1 = 10d>20d, 0 = off", 2, 0, 2),
    P("epMinGap", "Episodic pivot: min opening gap", 0.1, 0.05, 0.2, false),
    P("breakoutMaxRangeAdtr", "Breakout: max base height (ADTRs)", 2.5, 1.5, 4, false),
    P("breakoutTopPct", "Breakout: leader cutoff (top fraction by 1/3/6m gain)", 0.02, 0.01, 0.05, false),
    P("parabolicMinRun", "Parabolic short: min run (3 = +300%)", 3, 1.5, 5, false),
    P("maxNewPerRun", "Max new trades per scan", 3, 1, 5),
  ],
};

/** Funds the desk reviews. Quant funds get params; Claude-run funds (library, sacalls) get reviewed and may be traded under their own rules. */
export const DESK_FUNDS = [...Object.keys(PARAM_SPECS), "library", "sacalls"];

export function clampParam(spec: ParamSpec, v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return spec.def;
  const c = Math.min(spec.max, Math.max(spec.min, v));
  return spec.int ? Math.round(c) : c;
}

/** Effective params for a fund: defaults overlaid with the desk's values, clamped. Unknown keys are ignored. */
export function resolveParams(fundId: string, desk?: Partial<Desk> | null): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of PARAM_SPECS[fundId] ?? []) out[s.key] = clampParam(s, desk?.params?.[s.key]);
  return out;
}

export function activeExclusions(desk: Partial<Desk> | null | undefined, today: string): Exclusion[] {
  return (desk?.exclude ?? []).filter((e) => e.until >= today);
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Throws on a malformed desk. Out-of-range params are an error here (the test suite), even though runtime clamps them. */
export function validateDesk(fundId: string, d: Desk) {
  const fail = (m: string) => { throw new Error(`${fundId}/desk.json: ${m}`); };
  if (!Number.isInteger(d.version) || d.version < 1) fail("version must be an integer >= 1");
  if (!DATE.test(d.updated)) fail("updated must be YYYY-MM-DD");
  if (typeof d.view !== "string") fail("view must be a string");
  for (const k of ["exclude", "reading", "experiments", "changelog"] as const) if (!Array.isArray(d[k])) fail(`${k} must be an array`);
  const specs = PARAM_SPECS[fundId] ?? [];
  for (const [k, v] of Object.entries(d.params ?? {})) {
    const s = specs.find((x) => x.key === k);
    if (!s) fail(`unknown param ${k}`);
    else if (typeof v !== "number" || v < s.min || v > s.max) fail(`param ${k}=${v} outside [${s.min}, ${s.max}]`);
  }
  for (const e of d.exclude) {
    if (!/^[A-Z0-9.\-]{1,10}$/.test(e.symbol)) fail(`bad exclude symbol ${e.symbol}`);
    if (!DATE.test(e.until) || !DATE.test(e.added)) fail(`exclude ${e.symbol}: dates must be YYYY-MM-DD`);
    if ((Date.parse(e.until) - Date.parse(e.added)) / 86400e3 > 92) fail(`exclude ${e.symbol}: max 92 days, then re-research it`);
    if (!e.why || !/^https?:\/\//.test(e.url)) fail(`exclude ${e.symbol}: needs a why and a source url`);
  }
  if (d.exclude.length > 15) fail("max 15 exclusions");
  if (!d.changelog.some((c) => c.version === d.version)) fail("changelog must describe the current version");
  for (const x of d.experiments) if (!["running", "confirmed", "rejected"].includes(x.status)) fail(`experiment ${x.id}: bad status`);
}
