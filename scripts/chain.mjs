// Options chain lookup for picking real contracts.
// Usage: node scripts/chain.mjs QQQ [expiryYYYY-MM-DD] [C|P] [moneynessPct=10]
// Prints contracts near the money: OCC symbol, strike, bid/ask/last, IV, open interest.
const [sym, expiry, right, band = "10"] = process.argv.slice(2);
if (!sym) throw new Error("usage: node scripts/chain.mjs SYMBOL [YYYY-MM-DD] [C|P] [pct]");
const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36" };

const r1 = await fetch("https://fc.yahoo.com", { headers: UA, redirect: "manual" });
const cookie = (r1.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; ");
const crumb = await (await fetch("https://query1.finance.yahoo.com/v1/test/getcrumb", { headers: { ...UA, cookie } })).text();
const get = async (date) => {
  const u = `https://query1.finance.yahoo.com/v7/finance/options/${sym}?crumb=${encodeURIComponent(crumb)}${date ? `&date=${date}` : ""}`;
  return (await (await fetch(u, { headers: { ...UA, cookie } })).json()).optionChain.result[0];
};
let res = await get();
const dates = res.expirationDates.map((d) => new Date(d * 1000).toISOString().slice(0, 10));
if (!expiry) {
  console.log(sym, "spot", res.quote.regularMarketPrice, "\nexpiries:", dates.slice(0, 16).join(" "));
  process.exit(0);
}
const ts = res.expirationDates[dates.indexOf(expiry)];
if (!ts) throw new Error(`no expiry ${expiry}; have ${dates.slice(0, 12).join(" ")}`);
res = await get(ts);
const spot = res.quote.regularMarketPrice;
const pick = (list, r) =>
  list
    .filter((o) => Math.abs(o.strike / spot - 1) <= Number(band) / 100)
    .forEach((o) => console.log(r, o.contractSymbol, "K", o.strike, "bid", o.bid, "ask", o.ask, "last", o.lastPrice, "iv", (o.impliedVolatility * 100).toFixed(0) + "%", "oi", o.openInterest));
console.log(sym, "spot", spot, "expiry", expiry);
const o = res.options[0];
if (!right || right === "C") pick(o.calls, "C");
if (!right || right === "P") pick(o.puts, "P");
