import { describe, it, expect, vi, beforeEach } from "vitest";
import { fakeGetBars, setMarket, flat, at, open, type Bar } from "./fake-market";

vi.mock("@/lib/yahoo", () => ({ getBars: (s: string) => fakeGetBars(s) }));
const { computeBook, validateOrders, parseOption, labelOf, START_CASH } = await import("@/lib/engine");
type Order = import("@/lib/engine").Order;

// DAYS: Dec 1, 2, 3, 4, 7, 8, 9
const spy = [flat(100), flat(100), flat(100), flat(100), flat(100), flat(100), { o: 100, h: 111, l: 100, c: 110 }];
let n = 0;
const ord = (o: Partial<Order>): Order => ({ id: String(++n).padStart(3, "0"), type: "market", side: "buy", symbol: "AAA", ...o } as Order);
const fillOf = (b: Awaited<ReturnType<typeof computeBook>>, id: string) => b.orders.find((o) => o.id === id)!;
const close = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

beforeEach(() => {
  n = 0;
  setMarket({ SPY: spy, AAA: [flat(50), flat(50), flat(50), flat(50), flat(50), flat(50), flat(50)] });
});

describe("market orders", () => {
  it("fill at the next session's open, never the session they were placed in", async () => {
    setMarket({ SPY: spy, AAA: [flat(50), { o: 40, h: 45, l: 39, c: 44 }, { o: 60, h: 62, l: 58, c: 61 }, flat(61), flat(61), flat(61), flat(61)] });
    const b = await computeBook([
      ord({ placedAt: at("2026-12-01", "20:00"), notional: 10_000 }), // after Dec 1 close -> Dec 2 open @40
      ord({ placedAt: at("2026-12-02", "10:00"), notional: 6_000, symbol: "AAA" }), // mid-session Dec 2 -> Dec 3 open @60
    ]);
    expect(fillOf(b, "001").fill!.price).toBe(40);
    expect(fillOf(b, "001").fill!.at).toBe(open("2026-12-02"));
    close(fillOf(b, "001").fill!.qty, 250);
    expect(fillOf(b, "002").fill!.price).toBe(60);
    close(fillOf(b, "002").fill!.qty, 100);
    close(b.cash, START_CASH - 10_000 - 6_000);
  });

  it("weekend orders wait for Monday", async () => {
    const b = await computeBook([ord({ placedAt: at("2026-12-05", "12:00"), notional: 1000 })]);
    expect(fillOf(b, "001").fill!.at).toBe(open("2026-12-07"));
  });

  it("wait while the symbol has no bar (halt / no trades) and fill on the next bar", async () => {
    setMarket({ SPY: spy, AAA: [flat(50), null, null, flat(55), flat(55), flat(55), flat(55)] });
    const b = await computeBook([ord({ placedAt: at("2026-12-01", "20:00"), notional: 5500 })]);
    expect(fillOf(b, "001").fill!.at).toBe(open("2026-12-04"));
    expect(fillOf(b, "001").fill!.price).toBe(55);
  });

  it("a buy never spends more cash than the book has", async () => {
    const b = await computeBook([
      ord({ placedAt: at("2026-12-01", "20:00"), notional: 70_000 }),
      ord({ placedAt: at("2026-12-01", "20:01"), notional: 70_000, symbol: "AAA" }),
    ]);
    expect(b.cash).toBeGreaterThanOrEqual(-1e-6);
    close(fillOf(b, "002").fill!.qty * 50, 30_000);
  });

  it("an entry with no cash left is skipped, not filled at zero", async () => {
    const b = await computeBook([
      ord({ placedAt: at("2026-12-01", "20:00"), notional: 100_000 }),
      ord({ placedAt: at("2026-12-01", "20:01"), notional: 1_000 }),
    ]);
    expect(fillOf(b, "002").status).toBe("skipped");
  });
});

describe("live fills recorded during market hours", () => {
  it("are honoured at the recorded price when inside the day's range", async () => {
    setMarket({ SPY: spy, AAA: [{ o: 50, h: 55, l: 48, c: 52 }, flat(52), flat(52), flat(52), flat(52), flat(52), flat(52)] });
    const b = await computeBook([ord({ placedAt: at("2026-12-01", "11:00"), filledAt: at("2026-12-01", "11:00"), fillPrice: 53, notional: 5300 })]);
    expect(fillOf(b, "001").fill!.price).toBe(53);
  });

  it("are rejected when the price is outside the real high/low, and fill at the next open instead", async () => {
    setMarket({ SPY: spy, AAA: [{ o: 50, h: 55, l: 48, c: 52 }, { o: 51, h: 51, l: 51, c: 51 }, flat(51), flat(51), flat(51), flat(51), flat(51)] });
    const b = await computeBook([ord({ placedAt: at("2026-12-01", "11:00"), filledAt: at("2026-12-01", "11:00"), fillPrice: 30, notional: 3000 })]);
    expect(fillOf(b, "001").fill!.price).toBe(51);
  });

  it("are rejected when timestamped before the order was placed (backdating)", async () => {
    setMarket({ SPY: spy, AAA: [{ o: 40, h: 55, l: 40, c: 52 }, { o: 51, h: 51, l: 51, c: 51 }, flat(51), flat(51), flat(51), flat(51), flat(51)] });
    const b = await computeBook([ord({ placedAt: at("2026-12-01", "15:00"), filledAt: at("2026-12-01", "09:31"), fillPrice: 40, notional: 4000 })]);
    expect(fillOf(b, "001").fill!.price).toBe(51);
  });
});

describe("limit and stop orders", () => {
  it("a buy limit fills at the limit when touched, at the open when it gaps through, and not at all otherwise", async () => {
    setMarket({
      SPY: spy,
      AAA: [flat(50), { o: 49, h: 50, l: 47, c: 48 }, flat(48), flat(48), flat(48), flat(48), flat(48)],
      BBB: [flat(50), { o: 44, h: 46, l: 43, c: 45 }, flat(45), flat(45), flat(45), flat(45), flat(45)],
      CCC: [flat(50), { o: 49, h: 50, l: 48.5, c: 49 }, flat(49), flat(49), flat(49), flat(49), flat(49)],
    });
    const b = await computeBook([
      ord({ placedAt: at("2026-12-01", "20:00"), type: "limit", limit: 48, notional: 4800 }),
      ord({ placedAt: at("2026-12-01", "20:00"), type: "limit", limit: 48, notional: 4800, symbol: "BBB" }),
      ord({ placedAt: at("2026-12-01", "20:00"), type: "limit", limit: 48, notional: 4800, symbol: "CCC" }),
    ]);
    expect(fillOf(b, "001").fill!.price).toBe(48);
    expect(fillOf(b, "002").fill!.price).toBe(44);
    expect(fillOf(b, "003").status).toBe("pending");
  });

  it("does not trigger on the bar of the session it was placed in", async () => {
    setMarket({ SPY: spy, AAA: [{ o: 50, h: 50, l: 40, c: 50 }, flat(50), flat(50), flat(50), flat(50), flat(50), flat(50)] });
    const b = await computeBook([ord({ placedAt: at("2026-12-01", "15:00"), type: "limit", limit: 45, notional: 4500 })]);
    expect(fillOf(b, "001").status).toBe("pending");
  });

  it("a protective stop only arms the session after its entry fills, then sells at the stop (or the gap open)", async () => {
    setMarket({
      SPY: spy,
      // Dec 2 entry @50 with a low of 40 (stop must NOT fire the same day); Dec 3 low 44 fires the 45 stop.
      AAA: [flat(50), { o: 50, h: 51, l: 40, c: 50 }, { o: 48, h: 48, l: 44, c: 46 }, flat(46), flat(46), flat(46), flat(46)],
      BBB: [flat(50), flat(50), { o: 40, h: 41, l: 39, c: 40 }, flat(40), flat(40), flat(40), flat(40)],
    });
    const b = await computeBook([
      ord({ placedAt: at("2026-12-01", "20:00"), notional: 5000 }),
      ord({ placedAt: at("2026-12-01", "20:00"), side: "sell", type: "stop", stop: 45, qty: "all", parent: "001" }),
      ord({ placedAt: at("2026-12-01", "20:00"), notional: 5000, symbol: "BBB" }),
      ord({ placedAt: at("2026-12-01", "20:00"), side: "sell", type: "stop", stop: 45, qty: "all", parent: "003", symbol: "BBB" }),
    ]);
    expect(fillOf(b, "002").fill!.at).toBe(open("2026-12-03"));
    expect(fillOf(b, "002").fill!.price).toBe(45);
    close(fillOf(b, "002").fill!.realized!, -500);
    expect(fillOf(b, "004").fill!.price).toBe(40); // gapped below the stop: fills at the open, not the stop
    expect(b.positions).toHaveLength(0);
    close(b.cash, START_CASH - 500 - 1000);
    close(b.realized, -1500);
  });

  it("closing a position cancels its other exits (stop + take-profit act as one-cancels-other)", async () => {
    setMarket({ SPY: spy, AAA: [flat(50), flat(50), { o: 50, h: 61, l: 50, c: 60 }, { o: 60, h: 60, l: 30, c: 30 }, flat(30), flat(30), flat(30)] });
    const b = await computeBook([
      ord({ placedAt: at("2026-12-01", "20:00"), notional: 5000 }),
      ord({ placedAt: at("2026-12-01", "20:00"), side: "sell", type: "stop", stop: 45, qty: "all", parent: "001" }),
      ord({ placedAt: at("2026-12-01", "20:00"), side: "sell", type: "limit", limit: 60, qty: "all", parent: "001" }),
    ]);
    expect(fillOf(b, "003").fill!.price).toBe(60);
    expect(fillOf(b, "002").status).toBe("cancelled");
    expect(b.fills.filter((f) => f.side === "sell")).toHaveLength(1);
  });
});

describe("cancels", () => {
  it("a cancel before the trigger means it never fills; a cancel after a fill can't un-fill it", async () => {
    setMarket({ SPY: spy, AAA: [flat(50), flat(50), flat(50), { o: 50, h: 50, l: 40, c: 45 }, flat(45), flat(45), flat(45)] });
    const b = await computeBook([
      ord({ placedAt: at("2026-12-01", "20:00"), type: "limit", limit: 42, notional: 4200, cancelledAt: at("2026-12-02", "20:00") }),
      ord({ placedAt: at("2026-12-01", "20:00"), notional: 5000, cancelledAt: at("2026-12-03", "20:00") }),
    ]);
    expect(fillOf(b, "001").status).toBe("cancelled");
    expect(fillOf(b, "002").status).toBe("filled");
  });
});

describe("sells, shorts and P&L", () => {
  it("partial sells realize P&L on the shares sold and keep the cost basis on the rest", async () => {
    setMarket({ SPY: spy, AAA: [flat(50), flat(50), flat(60), flat(60), flat(70), flat(70), flat(70)] });
    const b = await computeBook([
      ord({ placedAt: at("2026-12-01", "20:00"), qty: 100 }),
      ord({ placedAt: at("2026-12-02", "20:00"), side: "sell", qty: 40 }),
    ]);
    close(fillOf(b, "002").fill!.realized!, 400);
    expect(b.positions[0].qty).toBe(60);
    close(b.positions[0].avgCost, 50);
    close(b.positions[0].pnl, 60 * 20);
  });

  it("can't sell more than it holds, and leftover sells on a flat position never fill", async () => {
    const b = await computeBook([
      ord({ placedAt: at("2026-12-01", "20:00"), qty: 10 }),
      ord({ placedAt: at("2026-12-02", "20:00"), side: "sell", qty: 25 }),
      ord({ placedAt: at("2026-12-02", "20:00"), side: "sell", qty: 5, symbol: "AAA" }),
    ]);
    expect(fillOf(b, "002").fill!.qty).toBe(10);
    expect(fillOf(b, "003").status).toBe("cancelled"); // the position went flat, so its leftover exits are cancelled
    expect(fillOf(b, "003").fill).toBeUndefined();
    expect(b.positions).toHaveLength(0);
  });

  it("shorts make money when the price falls and cover back to flat", async () => {
    setMarket({ SPY: spy, AAA: [flat(50), flat(50), flat(40), flat(40), flat(40), flat(40), flat(40)] });
    const b = await computeBook([
      ord({ placedAt: at("2026-12-01", "20:00"), side: "short", notional: 5000 }),
      ord({ placedAt: at("2026-12-02", "20:00"), side: "cover", qty: "all" }),
    ]);
    close(fillOf(b, "002").fill!.realized!, 1000);
    close(b.equity, START_CASH + 1000);
    expect(b.positions).toHaveLength(0);
  });

  it("an open short is marked as negative value and counted as short exposure", async () => {
    setMarket({ SPY: spy, AAA: [flat(50), flat(50), flat(55), flat(55), flat(55), flat(55), flat(55)] });
    const b = await computeBook([ord({ placedAt: at("2026-12-01", "20:00"), side: "short", qty: 100 })]);
    close(b.positions[0].value, -5500);
    close(b.shortExposure, 5500);
    close(b.equity, START_CASH - 500);
  });
});

describe("options", () => {
  it("parses OCC symbols", () => {
    expect(parseOption("QQQ261218P00640000")).toEqual({ underlying: "QQQ", expiry: "2026-12-18", right: "P", strike: 640 });
    expect(parseOption("AAPL")).toBeUndefined();
    expect(labelOf("QQQ261218P00640000")).toBe("QQQ 12/18 $640 Put");
  });

  it("fill against midnight-stamped option bars and settle at intrinsic value after expiry", async () => {
    const put = "QQQ261204P00600000";
    setMarket(
      { SPY: spy, QQQ: [flat(610), flat(605), flat(600), { o: 598, h: 600, l: 585, c: 590 }, flat(590), flat(590), flat(590)], [put]: [flat(4), flat(5), flat(6), flat(10), null, null, null] },
      { midnightStamped: [put] },
    );
    const b = await computeBook([ord({ placedAt: at("2026-12-01", "20:00"), symbol: put, qty: 2 })]);
    const buy = fillOf(b, "001").fill!;
    expect(buy.price).toBe(5);
    const exp = b.fills.find((f) => f.side === "expire")!;
    expect(exp.price).toBe(10); // 600 strike - 590 close on expiry day
    close(exp.realized!, (10 - 5) * 2 * 100);
    expect(b.positions).toHaveLength(0);
    close(b.cash, START_CASH + 1000);
  });

  it("an option that expires worthless settles at zero", async () => {
    const call = "QQQ261204C00700000";
    setMarket({ SPY: spy, QQQ: Array(7).fill(flat(600)), [call]: [flat(1), flat(1), flat(0.5), flat(0.05), null, null, null] }, { midnightStamped: [call] });
    const b = await computeBook([ord({ placedAt: at("2026-12-01", "20:00"), symbol: call, qty: 3 })]);
    close(b.fills.find((f) => f.side === "expire")!.realized!, -300);
    close(b.equity, START_CASH - 300);
  });
});

describe("book accounting", () => {
  it("equity = cash + marked positions, and the benchmark tracks SPY from the first session", async () => {
    setMarket({ SPY: spy, AAA: [flat(50), flat(50), flat(55), flat(60), flat(60), flat(60), { o: 60, h: 66, l: 60, c: 66 }] });
    const b = await computeBook([ord({ placedAt: at("2026-12-01", "20:00"), notional: 50_000 })]);
    const marked = b.positions.reduce((s, p) => s + p.value, 0);
    close(b.equity, b.cash + marked);
    close(b.equity, 50_000 + 1000 * 66);
    close(b.ret, b.equity / START_CASH - 1);
    close(b.benchRet, 0.1); // SPY 100 -> 110
    expect(b.curve[0].equity).toBe(START_CASH);
    for (const p of b.curve) expect(Number.isFinite(p.equity) && Number.isFinite(p.bench)).toBe(true);
    close(b.positions[0].weight, 66_000 / b.equity);
  });

  it("an empty ledger is a flat $100k book that hasn't started", async () => {
    const b = await computeBook([]);
    expect(b.equity).toBe(START_CASH);
    expect(b.started).toBeNull();
    expect(b.positions).toHaveLength(0);
  });

  it("is deterministic: the same ledger always produces the same book", async () => {
    const L = [ord({ placedAt: at("2026-12-01", "20:00"), notional: 12_345 }), ord({ placedAt: at("2026-12-03", "20:00"), side: "sell", qty: 10 })];
    const a = await computeBook(L), c = await computeBook(L);
    expect(JSON.stringify(a)).toBe(JSON.stringify(c));
  });
});

describe("validateOrders", () => {
  const ok = { id: "001", placedAt: at("2026-12-01", "20:00"), symbol: "AAA", side: "buy", type: "market", notional: 1000 } as Order;
  const bad: [string, Partial<Order>][] = [
    ["duplicate id", {}],
    ["bad symbol", { id: "002", symbol: "aaa; rm" }],
    ["bad side", { id: "002", side: "steal" as never }],
    ["limit without price", { id: "002", type: "limit" }],
    ["stop without price", { id: "002", type: "stop" }],
    ["negative qty", { id: "002", qty: -5, notional: undefined }],
    ["entry with no size", { id: "002", notional: undefined }],
    ["parent from the future", { id: "002", parent: "999" }],
    ["half a live fill", { id: "002", fillPrice: 50 }],
    ["bad date", { id: "002", placedAt: "yesterday" }],
  ];
  it.each(bad)("rejects %s", (_, patch) => {
    expect(() => validateOrders([ok, { ...ok, ...patch } as Order])).toThrow();
  });
  it("accepts a clean ledger", () => expect(() => validateOrders([ok])).not.toThrow());
  it("computeBook refuses a malformed ledger instead of mis-pricing it", async () => {
    await expect(computeBook([ok, { ...ok }])).rejects.toThrow(/duplicate/);
  });
});
