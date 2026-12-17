# Kullamägi: desk notebook

## Current read
- 2026-12-16 (first deep review): no change. 2 live sessions, 2 trades (CNEY short stopped out -$500 = planned 0.5% risk; CNEY re-shorted Dec 16 at $2.68, stop $3.10).
- Market filter (regime=2) is blocking longs: QQQ 10d 647.19 < 20d 647.20 on Dec 16, during the AI selloff. Working as designed.
- Evidence: news-day drift is robust (Brandt et al. EAR ~7.5%/yr, https://papers.ssrn.com/sol3/papers.cfm?abstract_id=909563); 52-week-high/breakout premium insignificant in US since 2002 (https://dmurav.com/replications/releases/v2026-09-06/reports/paper-4ce600986423.pdf). The breakout edge, if any, is in his execution rules.
- Parabolic shorts in microcaps ignore borrow; fees spike for extreme winners (Engelberg-Reed-Ringgenberg 2018). Treat short P&L as optimistic.

## Watching
- CNEY: $37M-cap, sold 16.3M shares at $0.135 for USDT on Dec 16 (https://www.sec.gov/Archives/edgar/data/1780785/000147793226007597/cney_6k.htm). Short premise holds; executability doesn't.
- BRZE exclusion (Salesforce $47.50 cash deal) to 2027-03-10; drop early if the deal closes and it delists.
- When QQQ's 10d turns back above a rising 20d, the 60-name breakout watchlist goes live: watch how many entries fire on day one (maxNewPerRun=3 caps it).
- Don't tune anything until there are ~30 closed trades.

## Lessons
- 2026-12-16: the scanner treats a $0.31 → $3 Chinese microcap the same as a liquid large-cap parabolic. The rules as coded are broader than Kullamägi's practice.

## Tooling wishes
- Short-side liquidity floor: min price (e.g. $5), min market cap (e.g. $300M) and min 20-day dollar volume (e.g. $20M) for parabolic shorts; a borrow-availability or fee input if a feed exists.
- Count the parabolic "day" from the first up day of the run consistently (CNEY was "day 3" on both Dec 15 and Dec 16).
- A per-setup P&L split (EP / breakout / parabolic short) on the fund page, so future reviews can judge each leg separately.
