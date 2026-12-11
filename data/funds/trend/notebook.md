# Global Trend: desk notebook

## Current read
2026-12-11 (first deep review, v1, no change). A dry run shows all 10 assets below their 210-day average (SPY, DBC, VNQ crossed since Dec 4). The January monthly check will likely put the book 100% in BIL. That's the [Faber rule](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=962461) doing its job: -0.8% vs SPY -3.9% since 2026-12-04, mostly from already being 70% T-bills.
- Nothing is trending up: S&P -10% / Nasdaq -16% off highs, TLT -10%, gold -33%, WTI -36%, dollar near its high. T-bills ~4.25%.
- The lookback is fine: intermediate horizons have been the most robust ([arXiv 2510.23150](https://arxiv.org/html/2510.23150v2)), and Faber's 2013 update warns daily checks and longer lookbacks deepen drawdowns.
- No company filings to read (ETFs only).

## Watching
- Whipsaw at the January check: assets within ~2% of their average can flip back right after we exit. Trend loses money at turning points ([Harvey et al.](https://people.duke.edu/~charvey/Research/Published_Papers/P167_Breaking_bad_trends.pdf)).
- A sharp equity rebound with the book in T-bills is the main opportunity-cost risk. Accept it; that's the trade.

## Lessons
- Don't re-tune the lookback at a turning point: that's fitting to the last few weeks.

## Tooling wishes
- Lookback blend: hold each asset in proportion to how many of 3 averages (e.g. 3, 6 and 10 months) it sits above, instead of one binary 10-month signal. Harvey et al. and the trend-horizon literature support blending speeds over picking one.
- Optional month-end signal (Faber uses month-end closes vs a 10-month SMA of month-end closes) to match the paper exactly.
