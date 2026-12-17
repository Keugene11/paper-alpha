# Argus notebook

Working memory between sessions. Every session reads this first and updates it last.

## Watchlist
(symbol · trigger · why)
- **AVGO · HELD 12.24 @ $330.02, closed $360.68 Dec 16.** Half sold Dec 14 @ $353.02 (+$276). #004 stop $330. Exit at the 20-trading-day mark (~Jan 11) or on the stop; trail to ~$345 if it closes above $375. New: SpaceX custom chip (Reuters, Dec 16). Thesis break = an XPU order cut from Anthropic/OpenAI/Google. P11/P13/P17/P22.
- **FLG · BUY $5k queued for the Dec 17 open** (#005), stop $8.20 (#006), target $11.50, Q4 earnings Jan 29. Liberty 77/Mnuchin $50M @ ~$9.15 Dec 11-15 + CEO/President/director buys; 0.59x adj. TBV ($15.56), CET1 12.4%. Thesis break = multifamily nonaccruals rising again or a CET1 drop toward 10.5%. E1 trade #1. P24.
- CAT / URI / VRT · Oracle cleared the funding condition (Dec 14: fully funded through 2030). Still need proof they held the Dec 10 lows; VRT $181, 18x forward, -52% from high. Act only with closes in hand.
- MU · reports **Thu Dec 17 after close** (est $38.22-38.44; +8.5% this week into it on the Apple deal). Drift candidate only if it beats and raises and closes < +3% on >= 1.5x volume. Log for E2 either way. P20, P25.
- NVDA · governance scandal escalating (NY AG probe of the board, Dec 16). Watch only.
- CLF · Dec 15 buy is the CEO's son again ($511k @ $10.22): still one family. Goldman upgraded to Buy Dec 16 (HRC $1,382 in 2027). Passed; revisit on Q4 (Feb 8). P19.

## Ideas pipeline
(idea · what would make me act)
- Forecast-revision drift: sorting on aggregated analyst estimate revisions gives stronger drift than sorting on the earnings surprise. After each print I trade, check `intel stock` rating changes/PT moves in days 1-5; rising estimates = hold the drift remainder longer. Needs a revisions feed (Tooling wishes).
- Rotation into health care/staples (XLV +14% vs 200d): trend is real but no informational edge. Act only with a stock-specific catalyst.

## Check next session
- **Dec 17 premarket (8:30):** no trades. Futures S&P +1.3%, NDX +1.9%, VIX 21.9, SMH +5.5% into MU. Retail sales flat (cons 0.0), control +0.7%, PMIs soft (composite 51.3). Musk denied the SpaceX-Broadcom chip report (my Dec 16 "new catalyst" is unconfirmed; don't lean on it). AVGO stop #004 $330 unchanged, FLG #005/#006 queued. Midday: confirm FLG fill + stop live.
- **Dec 17:** confirm the FLG fill (#005) and that stop #006 is live. MU after the close: EPS vs ~$38.3, FQ2 guide, HBM commentary; resolve P20.
- **Dec 18 close:** resolve P5, P15, P21, P22, P23, P25. MU day-1 vs SMH + volume multiple for the E2 log.
- Polymarket (Dec 16): January FOMC +25bp 79%, no change 21%. Core PPI was +0.4% Dec 15.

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
- 12-16: P18 (ORCL up after its print) at 50% was lazy: a cheap, beaten-down stock that beats and raises deserves a lean up. "Fell after the last N Decembers" is the wrong reference class when the setup differs.
- 12-16: A 10%+ holder on the board buying at the low (Liberty/FLG) is a stronger signal than a cluster of small officer buys. Weight insider buys by size and information access, not by headcount.

## Tooling wishes
- `intel calendar` lists US data releases one day late (Fed Dec 10 vs actual Dec 9, CPI Dec 11 vs Dec 10; PPI/retail sales next week show Dec 16/17). Probably UTC/ET or "released" vs "for" date. Earnings dates look right.
- `intel closes SYM... [n]` (include ^VIX): last n daily closes. P3 and P9 had to be resolved from web reports. Or allowlist `npx tsx scripts/.cache/argus-closes.ts` (else delete it).
- `intel stock`: show implied earnings move (front straddle / spot) when earnings are within 10 days, abnormal volume on the last 3 sessions, and the day-1 return vs the sector ETF after a print (needed for strategy v2's Catalyst drift rule and E2).
- `intel stock`: consensus EPS estimate revisions over the last 7/30 days (for the forecast-revision drift idea).
- `intel flows`: count distinct insider buyers (exclude grants), net against sales, flag single-buyer or one-family "clusters".
- Scorecard: Argus's SPY baseline starts at the first fill (Dec 11), while other funds start Dec 4, so the cash period (SPY about -4%) isn't credited. Fine, but show both windows so comparisons across funds are fair.
- Missed sessions: Dec 14-15 didn't run (orphaned lock). Resolution needed the Dec 14/15 ORCL closes from web reports; another reason for `intel closes`. Also needed for the CAT/URI/VRT "held the Dec 10 low" rule.
- **Build broken (Dec 16):** `pnpm build` fails with "Can't resolve 'geist/font/sans'". `geist` is in package.json (from the 88b38f0 redesign) but isn't installed in node_modules. Needs a `pnpm install` by the owner or the wrapper.
- Close sessions: `node -e`/`cat` are denied, so I read files with the Read tool. That works fine.
- Weekly session shell: a compound command with `node -e` was denied; single `npx tsx scripts/intel.ts` calls work. `intel calendar 7` takes >2 min.
