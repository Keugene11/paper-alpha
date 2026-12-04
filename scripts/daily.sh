#!/usr/bin/env bash
# Paper Alpha daily session (weekdays 4:30pm ET): Opus Claude Code run on the subscription (not the API)
# that reviews the book, trades, journals, pushes and deploys. Prompt: scripts/daily.md.
# First the eleven quant funds rebalance by pure rules (scripts/quant.ts, no LLM tokens), then
# scripts/justify.ts writes the public "why" for each new quant trade.
# Scheduled by Windows Task Scheduler (task "PaperAlphaDaily"). Run by hand: bash scripts/daily.sh
set -e
cd "$(dirname "$0")/.."
mkdir -p scripts/logs
LOG="scripts/logs/$(date +%F).log"
git pull --rebase --autostash -q || true
npx tsx scripts/quant.ts >"scripts/logs/$(date +%F)-quant.log" 2>&1 || true
# Written justification for each new quant trade (Sonnet, subscription, WebSearch only).
npx tsx scripts/justify.ts >>"scripts/logs/$(date +%F)-quant.log" 2>&1 || true
"$HOME/.local/bin/claude.exe" -p "Today is $(date +%F). $(cat scripts/daily.md)" \
  --model opus --dangerously-skip-permissions >"$LOG" 2>&1
tail -6 "$LOG"
