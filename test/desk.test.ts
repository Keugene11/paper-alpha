// The research desk edits desk.json files unattended: a malformed or out-of-bounds edit must fail the build, and the
// runtime must clamp anything that slips through.
import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { DESK_FUNDS, PARAM_SPECS, resolveParams, activeExclusions, validateDesk, type Desk } from "@/lib/desk";
import { FUNDS } from "@/lib/fund-meta";

const base = (id: string): Desk => ({
  version: 1, updated: "2026-12-10", view: "", params: {}, exclude: [], reading: [], experiments: [],
  changelog: [{ date: "2026-12-10", version: 1, change: "x", why: "y" }],
});

describe("desk files", () => {
  it("every desk fund exists and every desk.json is valid", () => {
    for (const id of DESK_FUNDS) {
      expect(FUNDS.some((f) => f.id === id), id).toBe(true);
      const p = `data/funds/${id}/desk.json`;
      expect(existsSync(p), p).toBe(true);
      validateDesk(id, JSON.parse(readFileSync(p, "utf8")));
    }
  });
  it("param defaults sit inside their bounds", () => {
    for (const specs of Object.values(PARAM_SPECS)) for (const s of specs) expect(s.def >= s.min && s.def <= s.max, s.key).toBe(true);
  });
});

describe("desk rules", () => {
  it("clamps params at runtime and ignores unknown keys", () => {
    const p = resolveParams("dip", { params: { rsiEntry: 99, slots: 7.6, bogus: 1 } as any });
    expect(p.rsiEntry).toBe(25);
    expect(p.slots).toBe(8);
    expect("bogus" in p).toBe(false);
    expect(resolveParams("dip", null).rsiEntry).toBe(10);
  });
  it("rejects out-of-range params, unknown params, unsourced or overlong exclusions, and a version with no changelog", () => {
    expect(() => validateDesk("dip", { ...base("dip"), params: { rsiEntry: 99 } })).toThrow(/outside/);
    expect(() => validateDesk("dip", { ...base("dip"), params: { nope: 1 } })).toThrow(/unknown/);
    const ex = { symbol: "ABC", added: "2026-12-10", until: "2026-12-20", why: "fraud", url: "https://sec.gov/x" };
    expect(() => validateDesk("dip", { ...base("dip"), exclude: [{ ...ex, url: "" }] })).toThrow(/source/);
    expect(() => validateDesk("dip", { ...base("dip"), exclude: [{ ...ex, until: "2027-06-01" }] })).toThrow(/92/);
    expect(() => validateDesk("dip", { ...base("dip"), version: 2 })).toThrow(/changelog/);
    validateDesk("dip", { ...base("dip"), exclude: [ex] });
  });
  it("exclusions expire", () => {
    const d = { exclude: [{ symbol: "A", added: "2026-12-01", until: "2026-12-09", why: "x", url: "https://x" }, { symbol: "B", added: "2026-12-01", until: "2026-12-10", why: "x", url: "https://x" }] };
    expect(activeExclusions(d, "2026-12-10").map((e) => e.symbol)).toEqual(["B"]);
  });
});
