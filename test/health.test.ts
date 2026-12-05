import { describe, it, expect } from "vitest";
import { expectedRunDate, missedRuns } from "@/lib/health";

const et = (d: string, h: number) => Date.parse(`${d}T00:00:00Z`) + (h + 5) * 3600e3; // EST = UTC-5

describe("daily-run health", () => {
  it("expects today's run only after 8pm ET, and skips weekends", () => {
    expect(expectedRunDate(et("2026-12-08", 15))).toBe("2026-12-07"); // Tue 3pm -> Monday's run
    expect(expectedRunDate(et("2026-12-08", 21))).toBe("2026-12-08"); // Tue 9pm -> today's
    expect(expectedRunDate(et("2026-12-06", 12))).toBe("2026-12-04"); // Sunday -> Friday's
    expect(expectedRunDate(et("2026-12-07", 9))).toBe("2026-12-04"); // Monday morning -> Friday's
  });
  it("counts missed weekdays, not weekend days", () => {
    expect(missedRuns("2026-12-04", "2026-12-04")).toBe(0);
    expect(missedRuns("2026-12-04", "2026-12-07")).toBe(1); // Fri -> Mon
    expect(missedRuns("2026-12-03", "2026-12-08")).toBe(3);
    expect(missedRuns(null, "2026-12-08")).toBe(Infinity);
  });
});
