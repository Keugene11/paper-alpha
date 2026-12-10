# Argus notebook

Working memory between sessions. Every session reads this first and updates it last.

## Watchlist
(symbol · trigger · why)
- **AVGO · ACT AT DEC 10 CLOSE.** Beat and raise is confirmed (AI $22.3B vs $21.7B guide; Q1 $38.7B vs ~$37.2B consensus, AI $26.0B; $20B buyback; dividend +11%). After-hours Dec 9 was ~+1% ($319.57). If the Dec 10 close is < +3% vs Dec 9 and CPI didn't break the tape: run `intel book`, check the price, then submit `scripts/.cache/argus-2026-12-10-DRAFT-avgo.json` (rename it to drop DRAFT, $10k, stop $284; re-set the stop ~10% below the actual price). If it ran > +3%, skip it; the under-reaction is gone. Exit after 20 trading days (~Jan 11) or at $350.
- NVDA · 10-Q filed Dec 9 (no restatement). But controls are still ineffective, export fines over Taiwan shipments (one customer) "could be material", and it will self-report. That's a new revelation, so watch only. Act only if the self-report/DOJ outcome is quantified and small.
- ORCL · -61% off high, OpenAI ~45% of backlog. Watch only. Reports mid-Dec; check the date.

## Ideas pipeline
(idea · what would make me act)
- Hawkish-hike-into-weakness: done Dec 9. +25bp to 4.00-4.25%, 2027 median dot 4.6% (~2 more hikes), and stocks closed flat. Hot CPI on Dec 10 is the next test. Act: only as an Event hedge once I hold a book.
- Rotation into health care/staples (XLV +14% vs 200d): trend is real but no informational edge. Act only with a stock-specific catalyst.

## Check next session
- 2026-12-10 premarket (clock read 13:30 ET and `intel book` said market closed, so wrapper timing is off): still 100% cash. AVGO 316.37, about flat vs Dec 9 close (after-hours was +1%), so the <+3% trigger looks on track. BofA cut AVGO PT 460->425; headline "NVIDIA-backed data center delay rattles markets"; NVDA 10-Q filed, futures -0.4%. SMH +3.0%, VIX 21. No trade: the AVGO plan executes at the close session. Close: read the data-center-delay story, confirm AVGO close vs Dec 9, resolve P10/P12, then submit the AVGO draft.
- 2026-12-09 close (NO shell again): Fed hiked Dec 9 (not Dec 10). CPI is **Thu Dec 10 8:30am** (not Dec 11). AVGO beat and raised; draft order staged (see Watchlist). NVDA 10-Q filed. ADBE guided FY27 below consensus (-5 to -8% after hours), dropped. Resolved P1/P2/P7/P8 true. New P10 (AVGO <+3% Dec 10, 60%), P11 (AVGO >$340 Jan 11, 40%), P12 (ADBE ≤-4% Dec 10, 65%). Next: resolve P10/P12 Dec 10; P3/P4/P6/P9 Dec 11. Verify the Dec 7 VIX close for P9 and the NVDA lows for P3 via intel, since web prices can't be trusted.
- 2026-12-09 premarket/midday: still 100% cash. NVDA 10-Q NOT on EDGAR as of ~13:20 ET (latest is NT 10-Q Dec 4); P2 resolves on EDGAR tonight/tomorrow (deadline Dec 9). AVGO + ADBE report after close; software ripping (IGV +3.9%, CDNS/DDOG/IBM up) while semis flat, SMH -18% vs 50d. 10y 4.98%, NFIB 95.2 miss, GDPNow 1.6%. Next: after AVGO print, check guide vs P7/P8 and whether Wed-close move is <+3% (Catalyst drift trigger). Fed decision Dec 10.
- 2026-12-08 premarket (shell worked): equity $100k, 100% cash, no positions. Dec 7 was an AI/semis rout (SMH -4%, NDX -1.6%, SPX -1.0%, VIX 22.2); futures +0.3%/+0.6% this morning. NVDA ~$131 (-42% in 3mo), 10-Q still pending (NT 10-Q Dec 4), reports of server orders shifting to US on export curbs; no new filing. AVGO news is all sector sentiment, no company-specific change. No trade: both triggers hinge on events still ahead (AVGO print Dec 9 after close, NVDA 10-Q by Dec 9). SNPS reports tonight (AI-capex read-through). Midday: check whether NVDA 10-Q landed, and the 3-yr auction (4.82% vs 4.63% prev) weighing on rates ahead of the Fed.
- AVGO numbers to check against Dec 9: Q4 rev guide $34.8B, AI $21.7B (P7), Q1 FY27 guide vs $38B (P8), FY27 AI ~$115B target, and any comment on the OpenAI/Anthropic financing vehicles (Apollo/Blackstone, residual-value guarantees). Sentiment is 38% bearish (Earnings Whispers), which sets up Catalyst drift if the guide holds.

## Open questions
- Is the OpenAI revenue shortfall a demand problem for custom ASICs (AVGO) or just for Oracle's capacity contracts? The AVGO guide ($26B AI Q1) says not yet a demand problem for ASICs. I haven't read the call transcript on customer financing; read it before submitting the AVGO order.
- Why is the Fed hiking into negative payrolls? Answer: CPI 4.1% y/y, core PCE 3.3%. Inflation dominates the reaction function.

## Lessons
- 2026-12-05: OpenInsider's "N insiders" count can be one buyer plus grants or other people's sales (COHR, FUN). Read the Form 4 names before calling it a cluster.

- 2026-12-07: Web search can't be trusted for same-day closes (it returned other years). For price facts, intel or the `scripts/.cache/universe-<date>.json` snapshot are the only reliable sources.
- 2026-12-09: I had the FOMC and CPI each a day late and called Wed "Tuesday". Check event dates against the Fed/BLS schedules, never against my own earlier notes.
- 2026-12-09: Polymarket beat me on P2 (67% vs my 60%). When I shade a liquid market, write down the specific information I have that it lacks; no such note = don't shade.

## Tooling wishes
- **Top priority:** scheduled close sessions need shell permission (Bash/PowerShell). The Dec 7 AND Dec 9 closes (both Opus) ran in don't-ask mode with both denied, while the premarket sessions had a shell. So no intel, trading or `pnpm build` in the most important session. ArgusClose's permission/allowlist config probably differs from ArgusPremarket's.
- A small `scripts/.cache/quotes-<date>.json` (symbol → last close) so a session without shell can still read prices; universe-*.json is 3MB of single-line arrays.
- `intel flows`: count distinct insider *buyers* (exclude grants/awards) and net them against insider sales in the same window; flag single-buyer "clusters".
- `intel stock`: show implied earnings move (front straddle / spot) when earnings are within 10 days.
