#!/usr/bin/env bash
# Kullamägi fund intraday scan (Windows task "KullamagiScan" via kullamagi-hidden.vbs: every 5 min, weekdays 9:40-15:55 ET). Pure rules, no LLM.
# Writes only data/funds/kullamagi/, then commits and pushes that folder. If another pipeline run holds the lock,
# it leaves the commit to daily.sh at 4:30pm (the ledger test allows up to 12h between placing and committing).
# Deploys happen in daily.sh. Run by hand: bash scripts/kullamagi.sh
set -uo pipefail
cd "$(dirname "$0")/.."
mkdir -p scripts/logs scripts/.cache
LOG="scripts/logs/$(date +%F)-kullamagi.log"
log() { echo "[$(date +%T)] $*" >>"$LOG"; }
log "scan start"
npx tsx scripts/kullamagi.ts scan >>"$LOG" 2>&1 || { log "scan FAILED"; exit 1; }
git diff --quiet -- data/funds/kullamagi && [ -z "$(git ls-files --others --exclude-standard data/funds/kullamagi)" ] && { log "no changes"; exit 0; }

LOCK="scripts/.cache/pipeline.lock"
# A run killed mid-way (sleep, Ctrl+C, task kill) skips the EXIT trap and orphans the lock: break any lock older than 3h.
find "$LOCK" -maxdepth 0 -mmin +180 -exec rmdir {} \; 2>/dev/null
for i in $(seq 1 8); do mkdir "$LOCK" 2>/dev/null && break; [ "$i" = 8 ] && { log "pipeline lock busy; daily.sh will commit"; exit 0; }; sleep 15; done
trap 'rmdir "$LOCK" 2>/dev/null' EXIT
if ! npx vitest run test/ledger.test.ts >>"$LOG" 2>&1; then log "ledger test FAILED; not committing"; exit 1; fi
git add data/funds/kullamagi
git commit -q -m "Kullamägi $(date +%F) $(date +%H:%M) scan" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- data/funds/kullamagi || { log "commit failed"; exit 1; }
git pull --rebase --autostash -q || log "WARN pull failed"
git push -q || log "WARN push failed"
log "committed and pushed"
