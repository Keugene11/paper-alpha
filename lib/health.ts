// Is the daily after-close run keeping up? Claude's Book writes a journal entry every weekday it runs,
// so the newest journal date says when the pipeline last completed.
import { FUNDS, fundData } from "./funds";

const nyDate = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const nyHour = (t: number) => Number(new Date(t).toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/New_York" })) % 24;

/** The most recent weekday whose after-close run should have finished by `now` (runs at 4:30pm ET; allow until 8pm). */
export function expectedRunDate(now: number): string {
  let t = now;
  if (nyHour(t) < 20) t -= 86400e3;
  for (;;) {
    const wd = new Date(nyDate(t) + "T12:00:00Z").getUTCDay();
    if (wd !== 0 && wd !== 6) return nyDate(t);
    t -= 86400e3;
  }
}

/** Weekdays strictly after `last` up to and including `expected` (0 = on time). Market holidays count, so 1 can be a holiday. */
export function missedRuns(last: string | null, expected: string): number {
  if (!last) return Infinity;
  let n = 0;
  for (let d = new Date(last + "T12:00:00Z"); ; ) {
    d = new Date(d.getTime() + 86400e3);
    const s = d.toISOString().slice(0, 10);
    if (s > expected) return n;
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) n++;
  }
}

export function health(now = Date.now()) {
  const lastJournal = fundData("alpha")?.journal.at(-1)?.date ?? null;
  const expected = expectedRunDate(now);
  const missed = missedRuns(lastJournal, expected);
  const lastOrder = Math.max(0, ...FUNDS.flatMap((f) => (fundData(f.id)?.orders ?? []).map((o) => Date.parse(o.placedAt))));
  // one missed weekday can be a market holiday; two in a row means the daily run is broken
  return { ok: missed <= 1, lastJournal, expected, missed: Number.isFinite(missed) ? missed : null, lastOrderAt: lastOrder ? new Date(lastOrder).toISOString() : null };
}
