// Integrity checks on the real ledgers, including their git history: the whole point of Paper Alpha is
// that nobody (Claude included) can rewrite a trade after seeing what the market did.
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { FUNDS } from "@/lib/fund-meta";
import { validateOrders, type Order } from "@/lib/engine";

const file = (id: string) => (id === "alpha" ? "data/orders.json" : `data/funds/${id}/orders.json`);
const git = (...a: string[]) => execFileSync("git", a, { encoding: "utf8", maxBuffer: 64 << 20 });
const hasGit = (() => { try { git("rev-parse", "HEAD"); return true; } catch { return false; } })();

// Fields that may change on an order after it was committed. Everything else is frozen forever.
const MUTABLE = new Set(["cancelledAt", "why"]);
// The run that writes orders commits them minutes later; allow slack for a slow daily session.
const MAX_COMMIT_LAG_H = 12;
// Orders placed live but committed late, each with its evidence. Never add one without a log proving the real-time placement.
// kullamagi 001-003: placed by KullamagiScan on Dec 15 at live prices (scripts/logs/2026-12-15-kullamagi.log, 09:50/09:55 ET);
// a killed Dec 14 daily run orphaned the pipeline lock, so nothing could commit until Dec 16 22:07 ET.
const LATE_COMMIT_OK = new Set(["kullamagi/001", "kullamagi/002", "kullamagi/003"]);

describe.each(FUNDS.map((f) => [f.id]))("ledger %s", (id) => {
  const path = file(id);
  const orders: Order[] = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : [];

  it("is valid, with sequential ids and non-decreasing placement times", () => {
    validateOrders(orders);
    orders.forEach((o, i) => expect(Number(o.id), `order ${o.id}`).toBe(i + 1));
    for (let i = 1; i < orders.length; i++) expect(Date.parse(orders[i].placedAt)).toBeGreaterThanOrEqual(Date.parse(orders[i - 1].placedAt));
  });

  it("has no order placed in the future", () => {
    for (const o of orders) expect(Date.parse(o.placedAt), `order ${o.id}`).toBeLessThanOrEqual(Date.now() + 60e3);
  });

  it("explains every entry", () => {
    for (const o of orders.filter((o) => o.side === "buy" || o.side === "short"))
      expect(Boolean(o.reason || o.thesis || o.why), `order ${o.id} ${o.symbol} has no reason`).toBe(true);
  });

  it.runIf(hasGit)("is append-only in git history, and no order was committed long after it was placed", () => {
    const commits = git("log", "--reverse", "--format=%H %cI", "--", path).trim().split("\n").filter(Boolean);
    if (orders.length) expect(commits.length, "ledger has orders but no git history").toBeGreaterThan(0);
    // every committed version, then the working tree (what the daily run is about to commit)
    const versions: { label: string; at: number; read: () => Order[] }[] = commits.map((line) => {
      const [sha, date] = line.split(" ");
      return { label: sha.slice(0, 7), at: Date.parse(date), read: () => JSON.parse(git("show", `${sha}:${path}`)) };
    });
    versions.push({ label: "working tree", at: Date.now(), read: () => orders });
    let prev: Order[] = [];
    const firstSeen = new Map<string, number>();
    for (const v of versions) {
      let cur: Order[];
      try { cur = v.read(); } catch { continue; } // file deleted/renamed in this commit
      expect(cur.length, `${v.label} removed orders`).toBeGreaterThanOrEqual(prev.length);
      prev.forEach((p, i) => {
        const c = cur[i];
        for (const k of new Set([...Object.keys(p), ...Object.keys(c)])) {
          if (MUTABLE.has(k)) continue;
          expect(JSON.stringify((c as never)[k]), `${v.label} rewrote order ${p.id}.${k}`).toBe(JSON.stringify((p as never)[k]));
        }
        if (p.cancelledAt) expect(c.cancelledAt, `${v.label} changed a cancel time on ${p.id}`).toBe(p.cancelledAt);
      });
      for (const o of cur.slice(prev.length)) firstSeen.set(o.id, v.at);
      prev = cur;
    }
    for (const o of prev) {
      const committed = firstSeen.get(o.id)!;
      const lagH = (committed - Date.parse(o.placedAt)) / 3600e3;
      if (!LATE_COMMIT_OK.has(`${id}/${o.id}`)) expect(lagH, `order ${o.id} committed ${lagH.toFixed(1)}h after its placedAt`).toBeLessThan(MAX_COMMIT_LAG_H);
      expect(lagH, `order ${o.id} committed before it was placed`).toBeGreaterThan(-0.1);
      if (o.cancelledAt) expect(Date.parse(o.cancelledAt)).toBeGreaterThanOrEqual(Date.parse(o.placedAt));
    }
  });
});
