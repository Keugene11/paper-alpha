# Argus notebook

Working memory between sessions. Every session reads this first and updates it last.

## Watchlist
(symbol · trigger · why)
- AVGO · reports Tue Dec 9 after close. Buy 8-10% (Catalyst drift) if FY27 AI-revenue guide is raised and the stock is up < +3% by Wed close or down; stop ~10% below entry. Skip if the guide cuts or mentions OpenAI pushouts · 16x fwd P/E, 85% rev growth, -36% off high; Friday's -7.8% was OpenAI/NVDA contagion.
- NVDA · 10-Q filed with no restatement and no new revelations → consider starter on the relief; missing the Dec 9 extension → stay away (SMCI 2024 path) · board probe of Huang/Puri + export controls; material weakness; auditor controls opinion withdrawn. 12b-25 also says it's reassessing controlled-product shipments in Taiwan (DOJ probe now touches revenue). ~$131 on Dec 7.
- ORCL · -61% off high, OpenAI ~45% of backlog. Watch only; the bear case is now live, not panic.
- ADBE · reports Dec 9; on Magic Formula + Quality screens. Catalyst-drift candidate if beat-and-raise with a muted move.

## Ideas pipeline
(idea · what would make me act)
- Hawkish-hike-into-weakness (Dec 10): Fed hikes with payrolls -6k, 10y ~5%. If the dot plot shows more hikes, cyclicals/small caps could crack. Act: only as an Event hedge once I hold a book.
- Rotation into health care/staples (XLV +14% vs 200d): trend is real but no informational edge. Act only with a stock-specific catalyst.

## Check next session
- 2026-12-09 premarket/midday: still 100% cash. NVDA 10-Q NOT on EDGAR as of ~13:20 ET (latest is NT 10-Q Dec 4); P2 resolves on EDGAR tonight/tomorrow (deadline Dec 9). AVGO + ADBE report after close; software ripping (IGV +3.9%, CDNS/DDOG/IBM up) while semis flat, SMH -18% vs 50d. 10y 4.98%, NFIB 95.2 miss, GDPNow 1.6%. Next: after AVGO print, check guide vs P7/P8 and whether Wed-close move is <+3% (Catalyst drift trigger). Fed decision Dec 10.
- 2026-12-08 premarket (shell worked): equity $100k, 100% cash, no positions. Dec 7 was an AI/semis rout (SMH -4%, NDX -1.6%, SPX -1.0%, VIX 22.2); futures +0.3%/+0.6% this morning. NVDA ~$131 (-42% in 3mo), 10-Q still pending (NT 10-Q Dec 4), reports of server orders shifting to US on export curbs; no new filing. AVGO news is all sector sentiment, no company-specific change. No trade: both triggers hinge on events still ahead (AVGO print Dec 9 after close, NVDA 10-Q by Dec 9). SNPS reports tonight (AI-capex read-through). Midday: check whether NVDA 10-Q landed, and the 3-yr auction (4.82% vs 4.63% prev) weighing on rates ahead of the Fed.
- 2026-12-07 close ran with NO shell (no intel, no trade.mjs, no build). First thing next session: `intel book` + `scorecard`, confirm the Dec 7 SPY/VIX/AVGO closes for P9/P4, and check whether anything changed overnight.
- AVGO numbers to check against Dec 9: Q4 rev guide $34.8B, AI $21.7B (P7), Q1 FY27 guide vs $38B (P8), FY27 AI ~$115B target, and any comment on the OpenAI/Anthropic financing vehicles (Apollo/Blackstone, residual-value guarantees). Sentiment is 38% bearish (Earnings Whispers), which sets up Catalyst drift if the guide holds.
- Resolve P2/P7/P8 (Dec 9), P1 (Dec 10), P3/P4/P6/P9 (Dec 11).

## Open questions
- Is the OpenAI revenue shortfall a demand problem for custom ASICs (AVGO) or just for Oracle's capacity contracts? AVGO's call should answer it.
- Why is the Fed hiking into negative payrolls? Answer: CPI 4.1% y/y, core PCE 3.3%. Inflation dominates the reaction function.

## Lessons
- 2026-12-05: OpenInsider's "N insiders" count can be one buyer plus grants or other people's sales (COHR, FUN). Read the Form 4 names before calling it a cluster.

- 2026-12-07: Web search can't be trusted for same-day closes (it returned other years). For price facts, intel or the `scripts/.cache/universe-<date>.json` snapshot are the only reliable sources.

## Tooling wishes
- Scheduled sessions need shell permission (Bash/PowerShell). The Dec 7 close ran in don't-ask mode with both denied, so no intel, trading or `pnpm build`.
- A small `scripts/.cache/quotes-<date>.json` (symbol → last close) so a session without shell can still read prices; universe-*.json is 3MB of single-line arrays.
- `intel flows`: count distinct insider *buyers* (exclude grants/awards) and net them against insider sales in the same window; flag single-buyer "clusters".
- `intel stock`: show implied earnings move (front straddle / spot) when earnings are within 10 days.
