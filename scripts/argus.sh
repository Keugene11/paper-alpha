#!/usr/bin/env bash
# Argus sessions. Scheduled by Windows Task Scheduler:
#   ArgusPremarket  weekdays 8:30am  -> bash scripts/argus.sh premarket   (Sonnet; orders fill at the open)
#   ArgusMidday     weekdays 12:30pm -> bash scripts/argus.sh midday      (Sonnet; live fills)
#   ArgusClose      weekdays 6:00pm  -> bash scripts/argus.sh close       (Opus; after PaperAlphaDaily finishes)
#   ArgusWeekly     Saturday 10:00am -> bash scripts/argus.sh weekly      (Opus; rewrites strategy.json)
# The prompt is scripts/argus.md with the mode's text from scripts/argus-modes.json. The session can only edit
# data/funds/argus/ and scripts/.cache/ and run the read-only intel/chain scripts and trade.mjs --fund argus.
# This wrapper then builds, tests, commits data/funds/argus, pushes, and deploys the pushed commit from a clean checkout.
set -uo pipefail
cd "$(dirname "$0")/.."
MODE="${1:-close}"
mkdir -p scripts/logs scripts/.cache
D=$(date +%F)
LOG="scripts/logs/$D-argus.log"
log() { echo "[$(date +%T)] [$MODE] $*" >>"$LOG"; }

MODEL=$(node -e 'const m=require("./scripts/argus-modes.json")[process.argv[1]];if(!m){process.exit(1)}process.stdout.write(m.model)' "$MODE") || { log "unknown mode"; exit 1; }
PROMPT=$(node -e 'const fs=require("fs");const m=require("./scripts/argus-modes.json")[process.argv[1]];process.stdout.write(fs.readFileSync("scripts/argus.md","utf8").replace("MODE_INSTRUCTIONS",m.text).replace("## Session: MODE","## Session: "+process.argv[1]))' "$MODE")

# One pipeline run at a time (Argus sessions and the daily run share git and the deploy).
LOCK="scripts/.cache/pipeline.lock"
# A run killed mid-way (sleep, Ctrl+C, task kill) skips the EXIT trap and orphans the lock: break any lock older than 3h.
find "$LOCK" -maxdepth 0 -mmin +180 -exec rmdir {} \; 2>/dev/null
for i in $(seq 1 60); do mkdir "$LOCK" 2>/dev/null && break; [ "$i" = 60 ] && { log "lock held for 30 min, skipping"; exit 1; }; sleep 30; done
trap 'rmdir "$LOCK" 2>/dev/null' EXIT

TOKEN_FILE="$HOME/.config/paper-alpha/claude-token"
if [ -f "$TOKEN_FILE" ]; then export CLAUDE_CODE_OAUTH_TOKEN="$(tr -d '\r\n' <"$TOKEN_FILE")"; else log "WARN no $TOKEN_FILE; using interactive login (expires)"; fi

git pull --rebase --autostash -q || log "WARN git pull failed"

ALLOW=(
  "Read(./**)" "Glob" "Grep" "WebSearch" "WebFetch"
  "Edit(./data/funds/argus/**)" "Edit(./scripts/.cache/**)"
  "Bash(npx tsx scripts/intel.ts:*)" "Bash(node scripts/trade.mjs --fund argus:*)" "Bash(node scripts/chain.mjs:*)"
  "Bash(pnpm build)" "Bash(git status:*)" "Bash(git diff:*)" "Bash(git log:*)"
)
CLAUDE="$HOME/.local/bin/claude.exe"
if ! "$CLAUDE" auth status 2>/dev/null | grep -q '"loggedIn": true'; then
  log "ERROR Claude is not logged in; session skipped. Run 'claude setup-token' and save it to $TOKEN_FILE"
  exit 1
fi
log "start ($MODEL)"
"$CLAUDE" -p "Today is $D ($(date +%A), $(node -e "process.stdout.write(new Date().toLocaleTimeString('en-US',{timeZone:'America/New_York',hour12:false,hour:'2-digit',minute:'2-digit'}))") ET). $PROMPT" --model "$MODEL" \
  --permission-mode dontAsk --allowedTools "${ALLOW[@]}" >>"$LOG" 2>&1 || log "WARN claude exited non-zero"
grep -qiE "invalid api key|please run /login|oauth token (has )?expired|authentication_error" "$LOG" && log "ERROR Claude auth failed: run 'claude setup-token' and save it to $TOKEN_FILE"

# Ship: only Argus's data, and only if the site builds and every ledger passes the integrity tests.
if ! pnpm build >"scripts/logs/$D-argus-build.log" 2>&1; then log "BUILD FAILED; nothing committed"; exit 1; fi
if ! pnpm test >"scripts/logs/$D-argus-test.log" 2>&1; then log "TESTS FAILED; nothing committed"; exit 1; fi
git add data/funds/argus
if git diff --cached --quiet -- data/funds/argus; then log "no changes"; exit 0; fi
TITLE=$(node -e 'const j=require("./data/funds/argus/journal.json");const e=j[j.length-1];process.stdout.write(e&&e.date===process.argv[1]?e.title:"session notes")' "$D")
git commit -q -m "Argus $D $MODE: $TITLE" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- data/funds/argus || { log "commit failed"; exit 1; }
for i in 1 2 3; do git push -q && break; log "push rejected, rebasing"; git pull --rebase --autostash -q; done

# The site only changes when orders, the journal, the strategy or forecasts change; skip deploys for notebook-only sessions.
if git diff --name-only HEAD~1 HEAD | grep -qvE 'notebook\.md$'; then
  git fetch -q origin
  WT="${TEMP:-/tmp}/pa-argus-$RANDOM"
  if git worktree add --detach -q "$WT" origin/main && cp -r .vercel "$WT/"; then
    (cd "$WT" && vercel deploy --prod --yes) >>"$LOG" 2>&1 && log "deployed" || log "DEPLOY FAILED"
  fi
  rm -rf "$WT"; git worktree prune
fi
log "done"
tail -5 "$LOG"
