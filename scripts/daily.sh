#!/usr/bin/env bash
# Paper Alpha daily session (weekdays 4:30pm ET), scheduled by Windows Task Scheduler (task "PaperAlphaDaily").
#   0. the research desk (scripts/desk.sh): Sonnet news sweep -> exclusions; Opus deep review of 3 funds -> retuned params
#   1. quant funds rebalance by pure rules (scripts/quant.ts, no LLM), using the desk's params and exclusions
#   2. scripts/justify.ts writes the public "why" for new quant trades (Sonnet, WebSearch only)
#   3. Opus runs Claude's Book (prompt: scripts/daily.md) with a tight tool allowlist: it reads the web,
#      so it can only touch data/ and scripts/.cache/ and run the trading scripts. No git, no deploy.
#   4. this script builds, commits data/, pushes, and deploys the pushed commit from a clean checkout.
# Run by hand: bash scripts/daily.sh
#
# Auth: unattended runs need a long-lived token. Create one with `claude setup-token` and save it (one line)
# to ~/.config/paper-alpha/claude-token. Without it the run falls back to the interactive login, which expires.
set -uo pipefail
cd "$(dirname "$0")/.."
mkdir -p scripts/logs scripts/.cache
D=$(date +%F)
LOG="scripts/logs/$D.log"
QLOG="scripts/logs/$D-quant.log"
log() { echo "[$(date +%T)] $*" >>"$LOG"; }
# One pipeline run at a time (shared with scripts/argus.sh: same git tree, same deploy).
LOCK="scripts/.cache/pipeline.lock"
# A run killed mid-way (sleep, Ctrl+C, task kill) skips the EXIT trap and orphans the lock: break any lock older than 3h.
find "$LOCK" -maxdepth 0 -mmin +180 -exec rmdir {} \; 2>/dev/null
for i in $(seq 1 60); do mkdir "$LOCK" 2>/dev/null && break; [ "$i" = 60 ] && { log "lock held for 30 min, skipping"; exit 1; }; sleep 30; done
trap 'rmdir "$LOCK" 2>/dev/null' EXIT

TOKEN_FILE="$HOME/.config/paper-alpha/claude-token"
if [ -f "$TOKEN_FILE" ]; then export CLAUDE_CODE_OAUTH_TOKEN="$(tr -d '\r\n' <"$TOKEN_FILE")"; else log "WARN no $TOKEN_FILE; using interactive login (expires)"; fi

git pull --rebase --autostash -q || log "WARN git pull failed"
# Research desk first, so tonight's rebalances use what it learned (exclusions, retuned params). See scripts/desk.md.
if "$HOME/.local/bin/claude.exe" auth status 2>/dev/null | grep -q '"loggedIn": true'; then
  bash scripts/desk.sh news || log "WARN desk news failed"
  bash scripts/desk.sh review || log "WARN desk review failed"
  npx tsx scripts/desk-pick.ts validate >>"$LOG" 2>&1 \
    || { log "ERROR desk left an invalid desk.json; reverting desk files"; git checkout -- 'data/funds/*/desk.json'; }
fi
npx tsx scripts/quant.ts >"$QLOG" 2>&1 || log "WARN quant.ts exited non-zero (see $QLOG)"
npx tsx scripts/justify.ts >>"$QLOG" 2>&1 || log "WARN justify.ts exited non-zero"

ALLOW=(
  "Read(./**)" "Glob" "Grep" "WebSearch" "WebFetch"
  "Edit(./data/**)" "Edit(./scripts/.cache/**)"
  "Bash(npx tsx scripts/replay.ts:*)" "Bash(node scripts/trade.mjs:*)" "Bash(node scripts/chain.mjs:*)"
  "Bash(pnpm build)" "Bash(git status:*)" "Bash(git diff:*)" "Bash(git log:*)"
)
CLAUDE="$HOME/.local/bin/claude.exe"
# Preflight (free): a dead login used to fail silently inside the session; now it's logged loudly and the quant funds still ship.
if "$CLAUDE" auth status 2>/dev/null | grep -q '"loggedIn": true'; then
  "$CLAUDE" -p "Today is $D. $(cat scripts/daily.md)" --model opus \
    --permission-mode dontAsk --allowedTools "${ALLOW[@]}" >>"$LOG" 2>&1 || log "WARN claude exited non-zero"
  grep -qiE "invalid api key|please run /login|oauth token (has )?expired|authentication_error" "$LOG" && log "ERROR Claude auth failed: run 'claude setup-token' and save it to $TOKEN_FILE"
else
  log "ERROR Claude is not logged in; Claude's Book skipped today. Run 'claude setup-token' and save it to $TOKEN_FILE"
fi

# Ship: only data/ is committed, and only if the site still builds.
if ! pnpm build >"scripts/logs/$D-build.log" 2>&1; then
  log "BUILD FAILED; nothing committed or deployed (see $D-build.log)"
  exit 1
fi
# Never commit a ledger that fails the engine/ledger-integrity tests (append-only history, no backdating, valid orders).
if ! pnpm test >"scripts/logs/$D-test.log" 2>&1; then
  log "TESTS FAILED; nothing committed or deployed (see $D-test.log)"
  exit 1
fi
git add data
if git diff --cached --quiet; then log "no data changes"; exit 0; fi
TITLE=$(node -e 'const j=require("./data/journal.json");const e=j[j.length-1];process.stdout.write(e&&e.date===process.argv[1]?e.title:"quant funds")' "$D")
git commit -q -m "$D: $TITLE" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- data || { log "commit failed"; exit 1; }
for i in 1 2 3; do git push -q && break; log "push rejected, rebasing"; git pull --rebase --autostash -q; done

# Deploy exactly what was pushed (never the shared working tree, which may hold other sessions' edits).
git fetch -q origin
WT="${TEMP:-/tmp}/pa-dep-$RANDOM"
if git worktree add --detach -q "$WT" origin/main && cp -r .vercel "$WT/"; then
  (cd "$WT" && vercel deploy --prod --yes) >>"$LOG" 2>&1 && log "deployed" || log "DEPLOY FAILED"
fi
rm -rf "$WT"; git worktree prune
tail -8 "$LOG"
