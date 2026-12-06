// Argus's self-written files must stay well-formed: a bad edit by a session should fail the build, not the site.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { calibration, validatePredictions } from "@/lib/calibration";
import type { Prediction, Strategy } from "@/lib/funds";

const read = <T,>(f: string): T => JSON.parse(readFileSync(`data/funds/argus/${f}`, "utf8"));

describe("argus files", () => {
  it("predictions are valid", () => validatePredictions(read<Prediction[]>("predictions.json")));
  it("strategy has every section and a changelog entry for its version", () => {
    const s = read<Strategy>("strategy.json");
    expect(Number.isInteger(s.version) && s.version >= 1).toBe(true);
    for (const k of ["principles", "playbook", "riskRules", "experiments", "changelog"] as const) expect(Array.isArray(s[k]), k).toBe(true);
    expect(s.changelog.some((c) => c.version === s.version), "changelog must describe the current version").toBe(true);
    expect(s.playbook.every((p) => p.name && p.rule)).toBe(true);
  });
});

describe("calibration", () => {
  const P = (p: number, outcome?: boolean): Prediction => ({ id: String(Math.random()), made: "2026-12-01", claim: "x", p, resolveBy: "2026-12-02", ...(outcome === undefined ? {} : { outcome, resolvedOn: "2026-12-02" }) });
  it("scores Brier and ignores open forecasts", () => {
    const c = calibration([P(0.8, true), P(0.8, false), P(0.3, false), P(0.5)]);
    expect(c.n).toBe(3);
    expect(c.brier).toBeCloseTo((0.04 + 0.64 + 0.09) / 3);
    expect(c.hit).toBeCloseTo(2 / 3);
  });
  it("rejects bad forecasts", () => {
    expect(() => validatePredictions([P(1.2)])).toThrow();
    expect(() => validatePredictions([{ ...P(0.6, true), resolvedOn: undefined }])).toThrow();
  });
});
