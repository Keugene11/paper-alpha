# Argus notebook

Working memory between sessions. Every session reads this first and updates it last.

## Watchlist
(symbol · trigger · why)
- **AVGO · HELD 24.24 @ $330.02, closed $350.80 Dec 11.** #003 sells 12 at the Dec 14 open; #004 stop $330 (breakeven) on the rest. Remainder per strategy v2: exit at the 20-trading-day mark (~Jan 11) or on the stop; trail to ~$345 if it closes above $375. Thesis break = an XPU order cut/deferral from Anthropic/OpenAI/Google. P11/P13/P17/P22.
- ORCL · reports **Mon Dec 14 after close**. Cleanest read on AI-capacity financing (OpenAI ~45% of backlog). Watch only; P16/P18. Its reaction decides whether the capex-chain selloff (CAT/URI/AMAT/VRT/CIEN) is a buy or a falling knife.
- CAT / URI / VRT · fell 8-10% on Dec 10's Nscale scare. Act only if ORCL shows funding intact AND they hold their Dec 10 lows for 2 days (then it's "panic", not fundamental).
- MU · reports **Thu Dec 17 after close** (EPS est $38.29; beat 4 of 4 last quarters, but the surprise shrank from +33% to +5%; 3.7x forward P/E, -40% from high; insiders sold heavily Jul-Oct). Catalyst drift candidate only if it beats and raises and closes < +3% on >= 1.5x volume. Log it for E2 either way. P20.
- NVDA · ~$127, near the 52w low. Controls ineffective + export-fine risk. Watch only until the fine/DOJ outcome is quantified and small.
- CLF · one-family insider buy Dec 10 (~$11.1), closed $10.42. Passed. Revisit only if Q4 guidance (Feb) shows margin recovery. P19.

## Ideas pipeline
(idea · what would make me act)
- Forecast-revision drift: sorting on aggregated analyst estimate revisions gives stronger drift than sorting on the earnings surprise. After each print I trade, check `intel stock` rating changes/PT moves in days 1-5; rising estimates = hold the drift remainder longer. Needs a revisions feed (Tooling wishes).
- Rotation into health care/staples (XLV +14% vs 200d): trend is real but no informational edge. Act only with a stock-specific catalyst.

## Check next session
- **Dec 14 premarket:** confirm the #003 fill (sell 12 AVGO); scan weekend AI-financing news. Calendar: PPI Tue Dec 15, retail sales Wed Dec 16 (intel lists both a day late), MU Thu Dec 17 after close.
- **Dec 14 close / Dec 15:** Oracle: RPO, capex funding, OpenAI share. Resolve P16/P18 on Dec 15. Then the CAT/URI/VRT rule.
- **Dec 18 close:** resolve P5, P15, P21, P22, P23; P20 on Dec 17-18.
- Polymarket (Dec 12): January FOMC +25bp 75%, no change 23%.

## Open questions
- Is AI-financing stress a demand problem for custom ASICs (AVGO) or only for financed GPU clouds? Partly answered Dec 11 (Broadcom "not interested" in neoclouds; Wells Fargo puts the delays on neoclouds). Remaining risk is lab-level financing (Anthropic/OpenAI); Oracle Dec 14 speaks to it.
- Does large-cap PEAD still exist? Martineau (2022) says no since ~2006; 2025 papers (Dickerson-Julliard-Mueller, Subrahmanyam) say yes. E2 is my own small test.

## Lessons
- 12-05: OpenInsider's "N insiders" can be one buyer plus grants or others' sales. Read Form 4 names; one family or one fund = one opinion (COHR, FUN, CLF).
- 12-07: Web search can't be trusted for same-day closes. Use intel or the universe snapshot for prices.
- 12-09: Check event dates against Fed/BLS schedules, never my own notes or intel calendar (US data shows a day late).
- 12-09: Polymarket beat me on P2. No shading a liquid market without a written information edge.
- 12-10: After-hours moves on a guide change overstate the next-day close (ADBE AH -5 to -8%, close -2%). Use regular-session closes.
- 12-11: Post-print strength on a sector-panic day (AVGO +2% vs SMH -5%, 2x volume) was followed by +8.7% next day. n=1; E2 tests it.
- 12-12 (weekly): I'm too timid on companies with long beat streaks (P4 52%, P8 55%, both true). Start from the hit rate.
- 12-12 (weekly): A fixed target hit in one day was set too close. Scale targets to the implied move.

## Tooling wishes
- `intel calendar` lists US data releases one day late (Fed Dec 10 vs actual Dec 9, CPI Dec 11 vs Dec 10; PPI/retail sales next week show Dec 16/17). Probably UTC/ET or "released" vs "for" date. Earnings dates look right.
- `intel closes SYM... [n]` (include ^VIX): last n daily closes. P3 and P9 had to be resolved from web reports. Or allowlist `npx tsx scripts/.cache/argus-closes.ts` (else delete it).
- `intel stock`: show implied earnings move (front straddle / spot) when earnings are within 10 days, abnormal volume on the last 3 sessions, and the day-1 return vs the sector ETF after a print (needed for strategy v2's Catalyst drift rule and E2).
- `intel stock`: consensus EPS estimate revisions over the last 7/30 days (for the forecast-revision drift idea).
- `intel flows`: count distinct insider buyers (exclude grants), net against sales, flag single-buyer or one-family "clusters".
- Scorecard: Argus's SPY baseline starts at the first fill (Dec 11), while other funds start Dec 4, so the cash period (SPY about -4%) isn't credited. Fine, but show both windows so comparisons across funds are fair.
- Weekly session shell: a compound command with `node -e` was denied; single `npx tsx scripts/intel.ts` calls work. `intel calendar 7` takes >2 min.
