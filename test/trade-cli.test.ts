// scripts/trade.mjs is the only way orders get into Claude's ledger, so its guards are tested against a
// throwaway copy of the repo layout (it resolves ../data relative to itself). Limit/stop orders only, so no network.
import { describe, it, expect, beforeEach } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

let root: string;
const ledger = () => JSON.parse(readFileSync(join(root, "data/orders.json"), "utf8"));
const run = (orders: unknown, ...extra: string[]) => {
  const f = join(root, "in.json");
  writeFileSync(f, JSON.stringify(orders));
  return execFileSync("node", [join(root, "scripts/trade.mjs"), f, ...extra], { encoding: "utf8", stdio: "pipe" });
};
const fails = (orders: unknown, re: RegExp) => {
  const before = readFileSync(join(root, "data/orders.json"), "utf8");
  expect(() => run(orders)).toThrow(re);
  expect(readFileSync(join(root, "data/orders.json"), "utf8")).toBe(before); // nothing half-written
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "pa-trade-"));
  mkdirSync(join(root, "scripts"));
  mkdirSync(join(root, "data/funds/momentum"), { recursive: true });
  copyFileSync("scripts/trade.mjs", join(root, "scripts/trade.mjs"));
  writeFileSync(join(root, "data/orders.json"), "[]\n");
  writeFileSync(join(root, "data/funds/momentum/orders.json"), "[]\n");
});

describe("trade.mjs", () => {
  it("stamps ids and placedAt itself, and links children to parents by ref", () => {
    const t0 = Date.now();
    run([
      { ref: "e", symbol: "AAPL", side: "buy", type: "limit", limit: 100, notional: 1000, reason: "test" },
      { parent: "e", symbol: "AAPL", side: "sell", type: "stop", stop: 90, qty: "all" },
    ]);
    const L = ledger();
    expect(L.map((o: any) => o.id)).toEqual(["001", "002"]);
    expect(L[1].parent).toBe("001");
    expect(L[0].ref).toBeUndefined();
    expect(Date.parse(L[0].placedAt)).toBeGreaterThanOrEqual(t0 - 1000);
  });

  it.each([
    ["a caller-supplied placedAt (backdating)", { symbol: "AAPL", side: "buy", type: "limit", limit: 1, notional: 1, placedAt: "2020-01-01T00:00:00Z" }, /placedAt/],
    ["a caller-supplied fill price", { symbol: "AAPL", side: "buy", type: "limit", limit: 1, notional: 1, fillPrice: 1 }, /fillPrice/],
    ["a caller-supplied id", { id: "007", symbol: "AAPL", side: "buy", type: "limit", limit: 1, notional: 1 }, /id/],
    ["a bad symbol", { symbol: "$(rm -rf)", side: "buy", type: "limit", limit: 1, notional: 1 }, /symbol/],
    ["a limit order with no limit", { symbol: "AAPL", side: "buy", type: "limit", notional: 1 }, /limit/],
    ["an entry with no size", { symbol: "AAPL", side: "buy", type: "limit", limit: 1 }, /notional or qty/],
    ["an unknown parent", { symbol: "AAPL", side: "sell", type: "stop", stop: 1, qty: "all", parent: "999" }, /parent/],
  ])("rejects %s and writes nothing", (_, o, re) => fails([o], re));

  it("rejects the whole batch if any order is bad", () => {
    fails([{ symbol: "AAPL", side: "buy", type: "limit", limit: 1, notional: 1 }, { symbol: "BAD SYMBOL", side: "buy", type: "limit", limit: 1, notional: 1 }], /symbol/);
  });

  it("cancels by id once, and refuses to cancel twice", () => {
    run([{ symbol: "AAPL", side: "buy", type: "limit", limit: 100, notional: 1000 }]);
    execFileSync("node", [join(root, "scripts/trade.mjs"), "--cancel", "001"], { stdio: "pipe" });
    const c = ledger()[0].cancelledAt;
    expect(Date.parse(c)).toBeGreaterThan(0);
    expect(() => execFileSync("node", [join(root, "scripts/trade.mjs"), "--cancel", "001"], { stdio: "pipe" })).toThrow(/already cancelled/);
    expect(ledger()[0].cancelledAt).toBe(c);
  });

  it("writes to another fund's ledger with --fund, and rejects path tricks", () => {
    run([{ symbol: "AAPL", side: "buy", type: "limit", limit: 100, notional: 1000 }], "--fund", "momentum");
    expect(JSON.parse(readFileSync(join(root, "data/funds/momentum/orders.json"), "utf8"))).toHaveLength(1);
    expect(ledger()).toHaveLength(0);
    expect(() => run([{ symbol: "AAPL", side: "buy", type: "limit", limit: 1, notional: 1 }], "--fund", "../../etc")).toThrow(/bad --fund/);
  });
});
