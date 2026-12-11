#!/usr/bin/env bash
# The research desk's Claude sessions (prompt: scripts/desk.md + scripts/desk-modes.json). Called by daily.sh, which
# holds the pipeline lock and commits data/ afterwards, so this script neither locks nor commits.
#   bash scripts/desk.sh news     Sonnet: news + filings sweep over every desk fund's holdings and next buys -> exclusions
#   bash scripts/desk.sh review   Opus: deep review of the 3 funds reviewed longest ago -> params, exclusions, views, journal
# The session can only edit desk files (desk.json, notebook.md, journal.json) of the funds it's working on, run the
# read-only intel/chain scripts and a dry quant preview, and trade library/sacalls via trade.mjs.
set -uo pipefail
cd "$(dirname "$0")/.."
MODE="${1:-news}"
D=$(date +%F)
LOG="scripts/logs/$D-desk.log"
log() { echo "[$(date +%T)] [$MODE] $*" >>"$LOG"; }

if [ "$MODE" = "review" ]; then
  # the funds whose last deep review is oldest (never reviewed first)
  FUNDS=$(npx tsx scripts/desk-pick.ts review "${DESK_N:-3}") || { log "could not pick funds"; exit 1; }
else
  FUNDS=$(npx tsx scripts/desk-pick.ts all)
fi
[ -n "$FUNDS" ] || { log "no funds"; exit 1; }

MODEL=$(node -e 'const m=require("./scripts/desk-modes.json")[process.argv[1]];if(!m)process.exit(1);process.stdout.write(m.model)' "$MODE") || { log "unknown mode"; exit 1; }
PROMPT=$(node -e '
  const fs=require("fs");const m=require("./scripts/desk-modes.json")[process.argv[1]];
  process.stdout.write(fs.readFileSync("scripts/desk.md","utf8").replace("MODE_INSTRUCTIONS",m.text.replace("FUNDS_TODAY",process.argv[2].split(" ").join(", "))).replace("## Session: MODE","## Session: "+process.argv[1]))' "$MODE" "$FUNDS")

ALLOW=("Read(./**)" "Glob" "Grep" "WebSearch" "WebFetch" "Edit(./scripts/.cache/**)" "Write(./scripts/.cache/**)"
  "Bash(npx tsx scripts/intel.ts:*)" "Bash(node scripts/chain.mjs:*)" "Bash(pnpm build)" "Bash(pnpm test)"
  "Bash(git status:*)" "Bash(git diff:*)" "Bash(git log:*)")
for f in $FUNDS; do
  ALLOW+=("Edit(./data/funds/$f/desk.json)" "Edit(./data/funds/$f/notebook.md)" "Edit(./data/funds/$f/journal.json)" "Bash(npx tsx scripts/quant.ts --dry --force --only $f)")
  case "$f" in library|sacalls) ALLOW+=("Bash(node scripts/trade.mjs --fund $f:*)") ;; esac
done

CLAUDE="$HOME/.local/bin/claude.exe"
log "start ($MODEL): $FUNDS"
"$CLAUDE" -p "Today is $D ($(date +%A), $(node -e "process.stdout.write(new Date().toLocaleTimeString('en-US',{timeZone:'America/New_York',hour12:false,hour:'2-digit',minute:'2-digit'}))") ET). $PROMPT" --model "$MODEL" \
  --permission-mode dontAsk --allowedTools "${ALLOW[@]}" >>"$LOG" 2>&1 || log "WARN claude exited non-zero"
log "done"
