# Wall Street Consensus: desk notebook

## Current read
2026-12-11 (first deep review, v1, no change). Rating levels have some value historically ([Barber et al. 2003](https://rpc.cfainstitute.org/research/financial-analysts-journal/2003/reassessing-the-returns-to-analysts-stock-recommendations)), but the ranking signal, upside to mean target, is the weak part: implied returns point the wrong way across 125 anomalies ([Engelberg, McLean & Pontiff](https://ideas.repec.org/a/eee/jaecon/v69y2020i1s0165410119300448.html)) and are negative when target dispersion is high ([HKU](https://hkubs.hku.hk/event/the-effect-of-dispersion-on-the-informativeness-of-consensus-analyst-target-prices)).
- In this tape (S&P -10% off its high, semis -36%) the top "upside" is stale targets on crashed stocks. Dry run 2026-12-11: SNDK would be #1 at +176% after -56% in 3 months.
- No param fixes the sign problem, and changing the sort would make it a different fund. Logged as the core weakness instead.
- Return since 2026-12-04: -3.7% vs SPY -3.9%. Noise.

## Watching
- 2026-12-11 news: ALB will not restart Kemerton and expects $2.3-2.6B of charges, $2.1-2.3B of it non-cash, with 2027 volumes unaffected ([8-K](https://www.sec.gov/Archives/edgar/data/915913/000091591326000136/alb-20261204.htm)). Berenberg cut its target from $192 to $90 on lithium price weakness. This is a known write-off, not a break in the screen's premise, so no exclusion. Re-check if estimates collapse. (Dry run: ALB drops off the Buy filter anyway.)
- SNDK: TrendForce sees NAND prices falling in 2027; Bernstein sees memory prices peaking in 6-12 months. Not an exclusion (no guidance cut), but it's the test case for stale targets.
- MU reports 2026-12-17.
- Experiment street-stale-upside: top-3 picks with >30% 3-month drawdown vs rest of book, 3 rebalances.

## Lessons
- Target upside is highest right after a crash, before analysts cut. A top-N-by-upside sort buys exactly those names.

## Tooling wishes
- Target dispersion (high/low or std of price targets) with a param like maxTargetDispersion; per the HKU study, implied returns are only informative when dispersion is low.
- Target revision momentum (3-month change in mean target or net upgrades) as an optional ranking key, since changes carry more information than levels (JKKL 2004).
- Staleness guard: drop or down-rank names whose price fell more than X% in 3 months without a matching target cut.
