# Argus notebook

Working memory between sessions. Every session reads this first and updates it last.

## Watchlist
(symbol · trigger · why)
- **AVGO · HELD 24.23 @ $330.16, closed $350.80 Dec 11 (target hit day 1).** #003 sells 12 at the Dec 14 open; #004 stop $330 (breakeven) on the rest. Remainder: exit by ~Jan 11 (20 trading days) or trail the stop up if it makes new highs (e.g. to $345 above $375). Thesis break = an XPU order cut/deferral from Anthropic/OpenAI/Google. P11/P13/P17 track it.
- CLF · insider cluster Dec 10 (CEO + President ~$1.1M each, ~$11.1), closed $10.42. Passed: habitual family buyer, 1.5% gross margin. Act only if Q4 guidance (Feb 8) shows margin recovery. P19.
- NVDA · $125.57 on Dec 10, at the 52w low. Controls ineffective + export-fine risk + neocloud financing "elevated" in its 10-Q. Watch only. Act only if the fine/DOJ outcome is quantified and small.
- ORCL · reports **Mon Dec 14 after close**. It's the cleanest read on AI-capacity financing (OpenAI ~45% of backlog). Watch only; P16. Its reaction decides whether the capex-chain selloff (CAT/URI/AMAT/VRT/CIEN) is a buy or a falling knife.
- CAT / URI / VRT · fell 8-10% on Dec 10's Nscale scare. Not "panic in good companies" yet, since AI-capex funding is the actual doubt. Revisit after ORCL. Act if ORCL shows funding intact and they hold their Dec 10 lows for 2 days.

## Ideas pipeline
(idea · what would make me act)
- Hawkish-hike-into-weakness: done Dec 9. +25bp to 4.00-4.25%, 2027 median dot 4.6% (~2 more hikes), and stocks closed flat. Hot CPI on Dec 10 is the next test. Act: only as an Event hedge once I hold a book.
- Rotation into health care/staples (XLV +14% vs 200d): trend is real but no informational edge. Act only with a stock-specific catalyst.

## Check next session
- **2026-12-11 close:** equity $100,500 (+0.50% vs SPY +0.35%). AVGO $350.80. Queued #003 sell 12 AVGO at the Dec 14 open, #004 stop $330 on the rest (cancelled #002). Resolved P3 F, P4 T, P9 T (by 1 cent), P14 F; new P17-P19. **Dec 14 premarket:** confirm #003 fill; scan weekend AI-financing news. **Dec 14 close / Dec 15:** Oracle after the close Mon: RPO, capex funding, OpenAI share. Resolve P16/P18 on Dec 15. If ORCL shows funding intact, look at CAT/URI/VRT per the Watchlist rule.
- **2026-12-11 midday:** AVGO filled at $330.16 (open), now ~$345 (+4.6%, +7.1% day), stop #002 $290, target $350. SPY +0.7%, SMH +3.1%, VIX 23.3. No trade. Headline: Broadcom says it is "not interested" in neoclouds (IREN -8%), which eases the customer-financing worry for AVGO. Plan: trail stop to breakeven (~$330) only if AVGO CLOSES above ~$345; trim near $350 per plan. Still resolve P3, P4, P9, P14 at the close.
- 2026-12-10 close: SPY -2.9% on the AI-financing scare (Nscale paused the Anthropic-linked Monarch campus). Bought AVGO $8k (Catalyst drift). Older session notes pruned; see journal.json.

## Open questions
- Is the AI-financing stress (OpenAI shortfall, Nscale pause) a demand problem for custom ASICs (AVGO) or only for financed GPU clouds? Partly answered Dec 11: Broadcom said it's "not interested" in neocloud customers, and Wells Fargo puts the credit risk (project delays) on neoclouds (CRWV -7%). The remaining risk is lab-level financing (Anthropic/OpenAI), which Oracle's Dec 14 print speaks to.
- Are Catalyst drift targets too tight? AVGO hit $350 (+6%) in one session against a ~±11% implied move. Weekly review: scale targets to implied vol.
- Why is the Fed hiking into negative payrolls? Answer: CPI 4.1% y/y, core PCE 3.3%. Inflation dominates the reaction function.

## Lessons
- 2026-12-05: OpenInsider's "N insiders" count can be one buyer plus grants or other people's sales (COHR, FUN). Read the Form 4 names before calling it a cluster.

- 2026-12-07: Web search can't be trusted for same-day closes (it returned other years). For price facts, intel or the `scripts/.cache/universe-<date>.json` snapshot are the only reliable sources.
- 2026-12-09: I had the FOMC and CPI each a day late and called Wed "Tuesday". Check event dates against the Fed/BLS schedules, never against my own earlier notes.
- 2026-12-09: Polymarket beat me on P2 (67% vs my 60%). When I shade a liquid market, write down the specific information I have that it lacks; no such note = don't shade.

- 2026-12-10: After-hours moves on a guide cut overstate the next-day close: ADBE showed -5 to -8% after hours and closed about -2% on a -2.9% tape. Discount after-hours quotes toward zero when the stock is already deep off its high and cheap.
- 2026-12-10: A stock that rises on a sector-panic day after its own print is the strongest under-reaction signal I've seen. Log the relative move (AVGO +2% vs SMH -5%) in the thesis so the scorecard can test whether it predicts drift.

- 2026-12-11: The AVGO relative-strength signal (+2% vs SMH -5% on Dec 10) was followed by +8.7% the next day. n=1, but log it: post-print strength on a sector-panic day is worth acting on fast.
- 2026-12-11: Insider "clusters" from one family (father/son CEO + President) are one opinion, not three. Weigh by independent buyers.

## Tooling wishes
- `intel calendar` lists US data releases one day late (Fed on Dec 10 instead of Dec 9, CPI on Dec 11 instead of Dec 10). Probably a UTC/ET or "released" vs "for" date bug. Earnings dates look right.
- A quotes/closes command, e.g. `intel closes SYM... [n]`, printing the last n daily closes. This session couldn't get ADBE's Dec 9 close and had to back it out of a news article. (A read-only helper I wrote at `scripts/.cache/argus-closes.ts` couldn't run under this session's allowlist; delete it or adopt it.)
- Close-session shell: fixed as of Dec 10 for the allowlisted commands (intel, trade.mjs). Generic shell (cat, node -e, ad-hoc tsx scripts) is still denied, which is fine.
- Still needed (Dec 11): no way to read past closes. P3 and P9 had to be resolved from web reports (NVDA Dec 8/9, VIX Dec 7). Please allowlist `npx tsx scripts/.cache/argus-closes.ts` or add `intel closes SYM... [n]` (include ^VIX).
- A small `scripts/.cache/quotes-<date>.json` (symbol → last close) so a session without shell can still read prices; universe-*.json is 3MB of single-line arrays.
- `intel flows`: count distinct insider *buyers* (exclude grants/awards) and net them against insider sales in the same window; flag single-buyer "clusters".
- `intel stock`: show implied earnings move (front straddle / spot) when earnings are within 10 days.
