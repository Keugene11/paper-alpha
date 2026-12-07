// Top-down "compute economy" model, in the style of Situational Awareness: follow the dollars from hyperscaler
// capex to the suppliers that receive them, to the revenue that comes back, and convert dollars into gigawatts.
// Every number is computed from the filings in data/models/*.json. The only outside inputs are the unit-economics
// constants below, from Situational Awareness LP Letter 5 (paraphrased, cited by page).
import { ALL_MODELS, type Model, type Num } from "@/lib/models";

export const LEOPOLD = {
  capexPerKw: 50_000, // a cluster built today costs ~$50k per kW of capacity (Letter 5, p.102)
  amortizedPerKwh: 1.2, // that capex amortized is ~$1.2/kWh; long-term contracts sell for ~$1.4 (p.102)
  spotPerKwh: [4.5, 5.5] as const, // short-term "spot" compute deals in 2026 (pp.104-105)
  antCostPerGwYear: 14e9, // Anthropic pays ~$14B a year per GW of compute and earns ~$24B on it (p.78)
  antRevPerKwh: 2.7, // Anthropic revenue per kWh of all compute, up ~4x (p.~95)
};
export const KWH_PER_GW_YEAR = 1e6 * 8760; // 1 GW = 1e6 kW, 8,760 hours

/** Calendar quarter a fiscal quarter mostly falls in: the quarter containing (period end − 45 days). */
export function calQ(end: string) {
  const d = new Date(end + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - 45);
  return `${d.getUTCFullYear()}Q${Math.floor(d.getUTCMonth() / 3) + 1}`;
}
export function lastCalQuarters(n: number, endQ = "2026Q3") {
  let [y, q] = [Number(endQ.slice(0, 4)), Number(endQ.slice(5))];
  const out: string[] = [];
  for (let i = 0; i < n; i++) { out.unshift(`${y}Q${q}`); q--; if (q === 0) { q = 4; y--; } }
  return out;
}

export type Row = { label: string; symbol?: string; values: Num[]; note?: string; kind?: "total" | "ratio" | "sub" };

function align(m: Model | undefined, series: Num[] | undefined, cols: string[], scale = 1): Num[] {
  if (!m || !series) return cols.map(() => null);
  const map = new Map<string, Num>();
  m.quarters.forEach((qe, i) => map.set(calQ(qe), series[i] == null ? null : (series[i] as number) * scale));
  return cols.map((c) => map.get(c) ?? null);
}
const sum = (rows: Num[][], cols: number): Num[] =>
  Array.from({ length: cols }, (_, j) => (rows.every((r) => r[j] != null) ? rows.reduce((a, r) => a + (r[j] as number), 0) : null));
const div = (a: Num[], b: Num[]): Num[] => a.map((x, i) => (x != null && b[i] ? x / (b[i] as number) : null));
const qoq = (a: Num[]): Num[] => a.map((x, i) => (i > 0 && x != null && a[i - 1] ? x / (a[i - 1] as number) - 1 : null));
const yoy = (a: Num[]): Num[] => a.map((x, i) => (i >= 4 && x != null && a[i - 4] ? x / (a[i - 4] as number) - 1 : null));

export function buildEconomy(twdPerUsd: number, krwPerUsd: number) {
  const M = ALL_MODELS;
  const cols = lastCalQuarters(8);
  const n = cols.length;

  // 1. Capex: the money going in.
  const capexSyms = [["MSFT", "Microsoft"], ["GOOGL", "Alphabet"], ["AMZN", "Amazon (incl. retail)"], ["META", "Meta"], ["ORCL", "Oracle"], ["CRWV", "CoreWeave"]] as const;
  const capexRows: Row[] = capexSyms.map(([s, label]) => ({ label, symbol: s, values: align(M[s], M[s]?.lines.capex, cols) }));
  const capexTotal = sum(capexRows.map((r) => r.values), n);

  // 2. Where it lands: supplier revenue.
  const nvdaDC = align(M.NVDA, M.NVDA?.segments?.revenue?.["Compute And Networking"], cols);
  const tsmHPC = align(M.TSM, M.TSM?.products?.HPC, cols, 1 / twdPerUsd);
  const avgoSemi = align(M.AVGO, M.AVGO?.segments?.revenue?.["Semiconductor Solutions"], cols);
  const amdDC = align(M.AMD, M.AMD?.segments?.revenue?.["Data Center"], cols);
  const mu = align(M.MU, M.MU?.lines.revenue, cols);
  const sndk = align(M.SNDK, M.SNDK?.lines.revenue, cols);
  const skhy = align(M.SKHY, M.SKHY?.lines.revenue, cols, 1 / krwPerUsd);
  const lite = align(M.LITE, M.LITE?.lines.revenue, cols);
  const supplierRows: Row[] = [
    { label: "Nvidia data center (compute + networking)", symbol: "NVDA", values: nvdaDC },
    { label: "TSMC high-performance computing (USD)", symbol: "TSM", values: tsmHPC, note: `converted at ${twdPerUsd.toFixed(1)} NT$/USD` },
    { label: "Broadcom semiconductors", symbol: "AVGO", values: avgoSemi },
    { label: "AMD data center", symbol: "AMD", values: amdDC },
    { label: "Micron (all memory)", symbol: "MU", values: mu },
    { label: "SanDisk (NAND)", symbol: "SNDK", values: sndk },
    { label: "SK hynix (USD)", symbol: "SKHY", values: skhy, note: `converted at ${krwPerUsd.toFixed(0)} KRW/USD` },
    { label: "Lumentum (optics)", symbol: "LITE", values: lite },
  ];
  const memory = sum([mu, sndk, skhy], n);

  // 3. Revenue coming back.
  const aws = align(M.AMZN, M.AMZN?.segments?.revenue?.["Amazon Web Services"], cols);
  const gcp = align(M.GOOGL, M.GOOGL?.segments?.revenue?.["Google Cloud"], cols);
  const azure = align(M.MSFT, M.MSFT?.products?.["Server products and cloud (Azure)"], cols);
  const oci = align(M.ORCL, M.ORCL?.products?.["Cloud Infrastructure"], cols);
  const crwv = align(M.CRWV, M.CRWV?.lines.revenue, cols);
  const ant = align(M.ANT, M.ANT?.lines.revenue, cols);
  const backRows: Row[] = [
    { label: "AWS", symbol: "AMZN", values: aws },
    { label: "Google Cloud", symbol: "GOOGL", values: gcp },
    { label: "Microsoft server products & cloud", symbol: "MSFT", values: azure, note: "tagging stops after the 2026 segment change" },
    { label: "Oracle cloud infrastructure", symbol: "ORCL", values: oci },
    { label: "CoreWeave", symbol: "CRWV", values: crwv },
    { label: "Anthropic", symbol: "ANT", values: ant },
  ];
  const cloudCore = sum([aws, gcp, crwv], n); // the series with full coverage

  // 4. Anthropic unit economics, checked against Leopold's numbers.
  const antCompute = align(M.ANT, (M.ANT as Model & { kpis?: Record<string, Num[]> })?.kpis?.["Compute and infrastructure expense"], cols);
  const antGW = antCompute.map((c) => (c == null ? null : (c * 4) / LEOPOLD.antCostPerGwYear));
  const antPerKwh = ant.map((r, i) => (r != null && antGW[i] ? (r * 4) / ((antGW[i] as number) * KWH_PER_GW_YEAR) : null));

  // 5. Dollars -> gigawatts.
  const capexRunRate = capexTotal.map((x) => (x == null ? null : x * 4));
  const gwPerYear = capexRunRate.map((x) => (x == null ? null : x / (LEOPOLD.capexPerKw * 1e6)));

  const latest = <T,>(xs: T[]) => [...xs].reverse().find((x) => x != null) ?? null;
  const li = n - 1;
  const headline = {
    capexQ: capexTotal[li], capexRunRate: capexRunRate[li], capexYoY: yoy(capexTotal)[li],
    gwPerYear: gwPerYear[li],
    nvdaShare: div(nvdaDC, capexTotal)[li] ?? latest(div(nvdaDC, capexTotal)),
    memoryShare: div(memory, capexTotal)[li],
    cloudBackShare: div(cloudCore, capexTotal)[li],
    antRunRate: ant[li] != null ? (ant[li] as number) * 4 : null,
    antGW: antGW[li], antPerKwh: antPerKwh[li],
    antQoQ: qoq(ant),
  };

  return {
    cols,
    capex: { rows: capexRows, total: capexTotal, qoq: qoq(capexTotal), yoy: yoy(capexTotal), runRate: capexRunRate, gw: gwPerYear },
    suppliers: { rows: supplierRows, shareOfCapex: supplierRows.map((r) => ({ label: r.label, values: div(r.values, capexTotal) })), memory, memoryShare: div(memory, capexTotal) },
    back: { rows: backRows, cloudCore, cloudYoY: yoy(cloudCore), ratio: div(cloudCore, capexTotal) },
    ant: { revenue: ant, compute: antCompute, computeShare: div(antCompute, ant), gw: antGW, perKwh: antPerKwh, qoq: qoq(ant) },
    headline,
  };
}
