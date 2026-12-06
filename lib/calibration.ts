import type { Prediction } from "./funds";

/** Brier score and reliability buckets over resolved forecasts. Brier = mean (p - outcome)^2; 0 is perfect, 0.25 is always saying 50%. */
export function calibration(preds: Prediction[]) {
  const done = preds.filter((p) => typeof p.outcome === "boolean" && Number.isFinite(p.p));
  const n = done.length;
  const brier = n ? done.reduce((a, p) => a + (p.p - (p.outcome ? 1 : 0)) ** 2, 0) / n : NaN;
  // "hit" = the side it leaned toward happened
  const hit = n ? done.filter((p) => (p.p >= 0.5) === p.outcome).length / n : NaN;
  const edges = [0, 0.4, 0.6, 0.75, 0.9, 1.0001];
  const buckets = edges.slice(0, -1).flatMap((lo, i) => {
    const hi = edges[i + 1];
    const xs = done.filter((p) => p.p >= lo && p.p < hi);
    if (!xs.length) return [];
    const label = `${Math.round(lo * 100)}-${Math.min(100, Math.round(hi * 100))}%`;
    return [{ label, n: xs.length, rate: xs.filter((p) => p.outcome).length / xs.length }];
  });
  return { n, brier, hit, buckets };
}

/** Throws on a malformed predictions file so a bad edit fails the build. */
export function validatePredictions(preds: Prediction[]) {
  const ids = new Set<string>();
  for (const p of preds) {
    const bad = (why: string) => { throw new Error(`prediction ${p?.id ?? "?"}: ${why}`); };
    if (typeof p.id !== "string" || ids.has(p.id)) bad("missing or duplicate id");
    if (typeof p.claim !== "string" || !p.claim) bad("needs a claim");
    if (!(typeof p.p === "number" && p.p >= 0 && p.p <= 1)) bad("p must be in [0, 1]");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.made ?? "") || !/^\d{4}-\d{2}-\d{2}$/.test(p.resolveBy ?? "")) bad("made/resolveBy must be YYYY-MM-DD");
    if (p.outcome !== undefined && typeof p.outcome !== "boolean") bad("outcome must be true/false");
    if (p.outcome !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(p.resolvedOn ?? "")) bad("resolved forecasts need resolvedOn");
    ids.add(p.id);
  }
}
