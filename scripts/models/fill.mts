// Post-process data/models/*.json: cross-check each model's share count against Yahoo's market cap. Where filings
// report per share class (Visa, Berkshire) or pre-split counts (SanDisk), or have none, the valuation uses Yahoo's
// class-adjusted count instead, recorded with its source in "sharesForValuation".
import fs from "fs";
import { quotes } from "../lib/market.ts";
const dir = "data/models";
const models = fs.readdirSync(dir).filter((f) => /^[A-Z0-9.-]+\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8")));
const us = models.filter((m) => !m.adr);
const q = await quotes(us.map((m) => m.symbol));
for (const m of us) {
  const x = q[m.symbol];
  const xb = (m.lines.shares ?? []).filter((v: number | null) => v).at(-1) ?? m.balance.sharesOut?.value;
  delete m.sharesForValuation;
  if (!x?.marketCap || !x.price) { console.log(`${m.symbol}: no Yahoo market cap`); }
  else {
    const ys = x.marketCap / x.price;
    const off = xb ? xb / ys - 1 : null;
    if (off == null || Math.abs(off) > 0.25) {
      m.sharesForValuation = { value: ys, source: `Yahoo market cap ÷ price on ${new Date().toISOString().slice(0, 10)}`, reason: off == null ? "filings report no total diluted share count" : `filings' count is ${(off * 100).toFixed(0)}% off (share classes or a split)` };
      console.log(`${m.symbol}: shares ${(ys / 1e6).toFixed(0)}M from Yahoo (${m.sharesForValuation.reason})`);
    }
  }
  fs.writeFileSync(`${dir}/${m.symbol}.json`, JSON.stringify(m, null, 1));
}
