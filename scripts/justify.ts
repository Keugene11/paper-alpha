// Writes the public justification ("why") for every trade that doesn't have one yet, in every fund.
// The rules (or Claude's session) decide the trade; this explains it: what the company is, why it was
// picked, what's really behind the numbers (with a quick web check), and what would make it wrong.
// Runs Sonnet through the Claude Code CLI on the subscription (not the API), safe mode, WebSearch only.
//   npx tsx scripts/justify.ts            all funds
//   npx tsx scripts/justify.ts --only sa  one fund
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import type { Order, Why } from "../lib/engine";
import { FUNDS, type FundMeta } from "../lib/fund-meta";
import * as M from "./lib/market";

const args = process.argv.slice(2);
const ONLY = args.includes("--only") ? args[args.indexOf("--only") + 1].split(",") : null;
const ROOT = process.cwd();
const TODAY = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const CLAUDE = process.env.CLAUDE_BIN ?? join(homedir(), ".local", "bin", process.platform === "win32" ? "claude.exe" : "claude");
const CHUNK = 10;

const ledgerPath = (id: string) => join(ROOT, id === "alpha" ? "data/orders.json" : `data/funds/${id}/orders.json`);
const screenRow = (id: string, sym: string) => {
  const p = join(ROOT, `data/funds/${id}/screen.json`);
  if (!existsSync(p)) return "";
  const s = JSON.parse(readFileSync(p, "utf8"));
  const r = s.rows?.find((x: { symbol: string }) => x.symbol === sym);
  return r ? `Screen row (${s.title}): ${s.columns.map((c: string, i: number) => `${c} ${r.cells[i]}`).join(", ")}.` : "";
};

const SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          headline: { type: "string" },
          reasoning: { type: "array", items: { type: "string" } },
          risks: { type: "array", items: { type: "string" } },
          sources: { type: "array", items: { type: "object", properties: { title: { type: "string" }, url: { type: "string" } }, required: ["title", "url"] } },
        },
        required: ["id", "headline", "reasoning", "risks"],
      },
    },
  },
  required: ["items"],
};

function ask(prompt: string): Promise<{ items?: ({ id: string; sources?: { title: string; url: string }[] } & Why)[] }> {
  return new Promise((resolve, reject) => {
    const p = spawn(CLAUDE, ["-p", "--safe-mode", "--model", "sonnet", "--tools", "WebSearch", "--allowedTools", "WebSearch", "--output-format", "json", "--json-schema", JSON.stringify(SCHEMA)], { stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    const timer = setTimeout(() => p.kill(), 15 * 60e3);
    p.on("close", () => {
      clearTimeout(timer);
      try {
        const j = JSON.parse(out);
        if (j.is_error) throw new Error(j.result);
        resolve(j.structured_output ?? JSON.parse(j.result));
      } catch (e) {
        reject(new Error(`claude failed: ${(e as Error).message} ${err.slice(0, 300)} ${out.slice(0, 300)}`));
      }
    });
    p.stdin.end(prompt);
  });
}

function needsWhy(fund: FundMeta, o: Order) {
  if (o.why || o.cancelledAt || o.parent) return false;
  if (fund.id === "alpha" && o.thesis) return false; // Claude's entries already carry a full thesis
  return true;
}

async function promptFor(fund: FundMeta, orders: Order[], journal: string) {
  const blocks = await M.pool(orders, 4, async (o) => {
    const size = o.notional ? `$${o.notional.toLocaleString("en-US")}` : o.qty === "all" ? "the full position" : `${o.qty} shares`;
    return [
      `### Order ${o.id}: ${o.side.toUpperCase()} ${o.symbol} (${o.type}${o.limit ? ` @ ${o.limit}` : ""}${o.stop ? ` stop ${o.stop}` : ""}), ${size}, placed ${o.placedAt.slice(0, 10)}`,
      `Decision as recorded: ${o.reason ?? "(none)"}`,
      fund.id === "alpha" ? "" : screenRow(fund.id, o.symbol),
      await M.brief(o.symbol.length > 8 ? o.symbol.replace(/\d.*/, "") : o.symbol),
    ].filter(Boolean).join("\n");
  });
  const searches = Math.min(orders.length, 8);
  return `You write the public justification for trades in "${fund.name}", one of ${FUNDS.length} paper-trading funds ($100k each, benchmarked against the S&P 500) on a site called Paper Alpha. Today is ${TODAY}.

The fund: ${fund.tagline}
How it decides: ${fund.rules.join(" ")}
Idea source: ${fund.source}.
${fund.kind === "quant" ? "These trades were made by fixed rules in code. Your job is to explain each one honestly, not to second-guess or change it. If the rule picked something for a reason that looks fragile, say so in the risks." : `These trades were made by Claude (the fund manager). Recent journal for context:\n${journal}`}

For EACH order below, return an item with:
- id: the order id.
- headline: one plain-English sentence with the core reason and the key number.
- reasoning: 2-4 short paragraphs, 1-3 sentences each. Cover (1) what the company or asset is and how it makes money, in a sentence; (2) why ${fund.kind === "quant" ? "the rule" : "Claude"} ${"bought or sold"} it, with the numbers; (3) what is actually behind those numbers right now, the real-world story (earnings, guidance, news, sector moves), which you should check with web search; (4) for sells, what happened while it was held. Skip a part if it adds nothing.
- risks: 2-3 specific things that would make this trade wrong. No generic "market risk" or "past performance" filler.
- sources: up to 3 links you actually used from web search (title + url). Omit if none.

Rules: only state facts from the fact sheets below or from your searches. If you couldn't find why something moved, say that plainly instead of guessing. Specific numbers beat adjectives. No hype, no disclaimers, no markdown, no bullet characters inside strings. Use at most ${searches} web searches in total and spend them on the names that most need explaining (huge moves, extreme valuations, unfamiliar companies).

${blocks.join("\n\n")}`;
}

(async () => {
  await M.pool(FUNDS.filter((f) => !ONLY || ONLY.includes(f.id)), 3, async (fund) => {
    const p = ledgerPath(fund.id);
    if (!existsSync(p)) return;
    const ledger: Order[] = JSON.parse(readFileSync(p, "utf8"));
    const todo = ledger.filter((o) => needsWhy(fund, o));
    if (!todo.length) return;
    const jp = join(ROOT, fund.id === "alpha" ? "data/journal.json" : `data/funds/${fund.id}/journal.json`);
    const journal = existsSync(jp) ? JSON.parse(readFileSync(jp, "utf8")).slice(-2).map((j: { title: string; body: string[] }) => `${j.title}: ${j.body.join(" ")}`).join("\n").slice(0, 4000) : "";
    console.log(`${fund.name}: ${todo.length} trades to justify`);
    const chunks = Array.from({ length: Math.ceil(todo.length / CHUNK) }, (_, i) => todo.slice(i * CHUNK, (i + 1) * CHUNK));
    for (const chunk of chunks) {
      try {
        const res = await ask(await promptFor(fund, chunk, journal));
        // re-read in case another writer touched the ledger meanwhile
        const fresh: Order[] = JSON.parse(readFileSync(p, "utf8"));
        let n = 0;
        for (const it of res.items ?? []) {
          const o = fresh.find((x) => x.id === it.id);
          if (!o || o.why) continue;
          o.why = { headline: it.headline, reasoning: it.reasoning, risks: it.risks, ...(it.sources?.length ? { sources: it.sources.slice(0, 3) } : {}), by: "Claude Sonnet" };
          n++;
        }
        writeFileSync(p, JSON.stringify(fresh, null, 2) + "\n");
        console.log(`  ${fund.name}: wrote ${n}/${chunk.length}`);
      } catch (e) {
        console.error(`  ${fund.name} FAILED: ${(e as Error).message}`);
      }
    }
  });
})();
