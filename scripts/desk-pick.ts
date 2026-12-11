// Prints the research desk's fund list for scripts/desk.sh.
//   npx tsx scripts/desk-pick.ts review [n=3]   the n funds whose last deep review is oldest (never reviewed first)
//   npx tsx scripts/desk-pick.ts all            every desk fund
//   npx tsx scripts/desk-pick.ts validate       throws if any desk.json is malformed
import { existsSync, readFileSync } from "node:fs";
import { DESK_FUNDS, validateDesk } from "../lib/desk";

const read = (id: string) => {
  const p = `data/funds/${id}/desk.json`;
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null;
};
const [cmd, n] = process.argv.slice(2);
if (cmd === "review") {
  const last = (id: string) => read(id)?.lastReview ?? "";
  process.stdout.write([...DESK_FUNDS].sort((a, b) => last(a).localeCompare(last(b))).slice(0, Number(n ?? 3)).join(" "));
} else if (cmd === "validate") {
  for (const id of DESK_FUNDS) { const d = read(id); if (d) validateDesk(id, d); }
  console.log("desk files valid");
} else process.stdout.write(DESK_FUNDS.join(" "));
