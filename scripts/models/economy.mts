// Prints the top-down compute-economy tables (lib/compute-economy.ts) for review.
import { buildEconomy } from "../../lib/compute-economy";
const E = buildEconomy(31.5, 1311);
const b = (x: number | null) => (x == null ? "    –" : (x / 1e9).toFixed(1).padStart(6));
const p = (x: number | null) => (x == null ? "    –" : `${(x * 100).toFixed(0)}%`.padStart(6));
console.log("".padEnd(40), E.cols.map((c) => c.padStart(6)).join(""));
for (const r of E.capex.rows) console.log(r.label.padEnd(40), r.values.map(b).join(""));
console.log("TOTAL capex".padEnd(40), E.capex.total.map(b).join(""));
console.log("  y/y".padEnd(40), E.capex.yoy.map(p).join(""));
console.log("  GW/yr at $50B/GW".padEnd(40), E.capex.gw.map((x) => (x == null ? "    –" : x.toFixed(1).padStart(6))).join(""));
for (const r of E.suppliers.rows) console.log(r.label.slice(0, 40).padEnd(40), r.values.map(b).join(""));
for (const r of E.suppliers.shareOfCapex) console.log(("  % " + r.label).slice(0, 40).padEnd(40), r.values.map(p).join(""));
for (const r of E.back.rows) console.log(r.label.slice(0, 40).padEnd(40), r.values.map(b).join(""));
console.log("cloud core / capex".padEnd(40), E.back.ratio.map(p).join(""));
console.log("ANT compute".padEnd(40), E.ant.compute.map(b).join(""));
console.log("ANT compute % rev".padEnd(40), E.ant.computeShare.map(p).join(""));
console.log("ANT GW".padEnd(40), E.ant.gw.map((x) => (x == null ? "    –" : x.toFixed(2).padStart(6))).join(""));
console.log("ANT $/kWh".padEnd(40), E.ant.perKwh.map((x) => (x == null ? "    –" : x.toFixed(2).padStart(6))).join(""));
console.log("ANT q/q".padEnd(40), E.ant.qoq.map(p).join(""));
