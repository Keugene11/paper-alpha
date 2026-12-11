# Momentum: desk notebook

## Current read
- 2026-12-10 (first deep review): momentum crashed Jul-Oct 2026 as the crowded AI trade unwound (GS momentum -22% in 5 weeks from Jun 22; JPM: Q3 was momentum's 2nd-worst quarter globally). The 12-1 list has rotated to refiners (PSX/VLO/MPC), MRNA, cyber, healthcare. Memory names (SNDK, MU, STX, WDC) top the raw list but sit below their 200d, so the trend filter is doing real work.
- Changed topN 10 -> 20 (v2). The 10-name book was 31% refiners and lost 7.8% in 4 sessions vs SPY -4.2%. That's mostly noise, but concentration is the one risk we can cut with the params we have.
- Regime: S&P -10% off high, below 200d; VIX 26; semis -38% off high. That's a correction, not a Daniel-Moskowitz bear state yet.

## Watching
- Crash trigger: if the S&P passes -20% and then rips, losers snap back and this book lags hard (D-M 2016). Don't react by turning the trend filter off; that's exactly when it matters.
- Experiment mom-top20 (until 2027-03-10): realized vol/drawdown vs v1.
- MRNA: president sold $220M in Dec, analyst mean target $166 vs $239 price. Irrelevant to the signal unless the trend breaks.
- Refiners are peak-margin cyclicals (PSX Q3 EPS $14.08 vs $0.32). Real earnings, no one-off, but they're also in the value book, so the two funds overlap on them.

## Lessons
- The trend filter is only checked at the monthly rebalance. DELL/AMD/BE broke their 200d within 4 sessions of being bought on Dec 4.

## Tooling wishes
- Volatility-scaled exposure (Barroso & Santa-Clara 2015): scale gross exposure to a 12% target using the strategy's trailing 6-month realized vol, holding the rest in cash/T-bills. This is the best-documented crash fix we can't express.
- Sector cap param for momentum (code uses perSector=99): would stop 3 refiners from becoming 31% of a 10-name book.
- Residual momentum (Blitz, Huij & Martens 2011): rank on 12-1 residual returns after market/size/value betas. Lower crash exposure.
- Mid-month trend-filter check (sell on a close below the 200d) as an option.
