import { describe, it, expect } from "vitest";
import { sma, rsi, vol } from "../scripts/lib/market";

describe("indicators", () => {
  it("sma averages the last n values and is NaN without enough history", () => {
    expect(sma([1, 2, 3, 4, 5], 2)).toBe(4.5);
    expect(sma([1, 2], 5)).toBeNaN();
  });
  it("rsi is 100 on a straight rally, ~0 on a straight selloff, NaN on short history", () => {
    const up = Array.from({ length: 40 }, (_, i) => 100 + i);
    expect(rsi(up)).toBe(100);
    expect(rsi(up.slice().reverse())).toBeLessThan(1);
    expect(rsi([1, 2, 3])).toBeNaN();
  });
  it("rsi(2) drops below 10 after a sharp two-day dip in an uptrend (the Buy the Dip signal)", () => {
    const c = [...Array.from({ length: 30 }, (_, i) => 100 + i), 120, 112];
    expect(rsi(c)).toBeLessThan(10);
  });
  it("vol is zero for a constant growth path and annualizes daily noise", () => {
    expect(vol(Array.from({ length: 300 }, (_, i) => 100 * 1.001 ** i))).toBeCloseTo(0, 6);
    const zig = Array.from({ length: 300 }, (_, i) => 100 * (i % 2 ? 1.01 : 1));
    expect(vol(zig)).toBeGreaterThan(0.1);
  });
});
