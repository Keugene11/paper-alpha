# Buy the Dip: desk notebook

## Current read
- 2026-12-14 (first deep review): **no change.** The book is full (10/10), all red, -7.5% vs SPY -5.0% since Dec 4. That's 7 sessions of noise in a broad selloff (S&P -11% off high, VIX 25, only 46% of the S&P above its 200d).
- Regime argues *for* the strategy: Nagel 2012 ([NBER](https://www.nber.org/papers/w17653)) shows reversal returns and Sharpe rise with VIX. The edge is thin, though: last-decade index RSI(2) backtests made 1.7% CAGR vs 13.5% buy-and-hold ([Backtrex](https://backtrex.com/en/backtests/connors-rsi-2-sp-500)).
- The screen is overflowing (82 names under RSI 10), so rsiEntry doesn't bind. Most-oversold-first ranking already picks the extremes.
- Top 2 holdings check out. CSX: Q3 EPS beat, +12% revenue, still above its 200d ([10-Q](https://www.sec.gov/Archives/edgar/data/277948/000027794826000040/csx-20260930.htm)). AIZ: Q3 EPS +31% vs est, probably a light-cat quarter, still 13% above its 200d.

## Watching
- FISV: bought Dec 4 barely above its 200d ($54.34). It's now $48.45 vs a $54.00 200d and down 30% over the past year, so the uptrend premise is gone, but the rule only checks the trend at entry. The time stop exits it by ~Dec 18.
- Sector clustering: 6 of 10 positions are financials/insurers (AIZ, BLK, AMP, PRU, MET, FISV). It's one bet, not ten.
- Experiment dip-highvix (to 2027-03-31): trade returns for entries with VIX > 20 vs < 20.
- If the S&P loses another ~10% and most names drop under their 200d, the screen empties on its own. That's the design working, not a bug.

## Lessons
- The 200-day SMA lags badly after a long decline. "Above the 200d" can include a stock that's one bad week from a 30% yearly loss (FISV).

## Tooling wishes
- Trend filter that also requires the 200d to be rising (or 12m return > 0). It would likely have blocked FISV.
- Per-sector cap on concurrent positions (e.g. max 3), so one sector's selloff doesn't fill the book.
- Optional exit on a close below the 200d while held (Connors has no stop, so keep it as an experiment flag, off by default).
