# Low Volatility: desk notebook

## Current read
- 2026-12-10 (first deep review): no change. A defensive rotation is underway (SPLV beat the S&P by 16 pts over two months). The fund is -3.0% vs SPY -4.2% in 4 sessions, which is noise but in the right direction.
- Book: FE/EVRG/ATO (utilities), REG/FRT/O (REITs), BRK-B/L/AFL (financials), KO. The sector cap of 3 binds on three sectors, so it's effectively a bond-proxy + insurer book.
- Top 2 checked: KO (Q3 organic +7%, guide raised) and REG (SP NOI +5.1%, FFO guide raised). Both fine.

## Watching
- Rates: the 10y is at 4.93%, +5.9% vs its 200d. If it pushes through ~5.2% while the book lags SPLV/USMV, that's the duration exposure (Man Group) showing up; then consider perSector 3 -> 2.
- Candidate change at a future review (not now, turnover): volWindowDays 252 -> 504. Robeco's research uses 36-month vol; longer windows are more stable and turn over less. Max allowed is 504.
- KO 2027: the CCBA refranchising cuts reported revenue ~8 pts (accounting). Don't misread it as a demand break.

## Lessons

## Tooling wishes
- Allow a 756-day (36-month) volatility window, as in Blitz & van Vliet's Conservative Formula.
- Option to rank on beta (or vol) within each sector (sector-neutral low risk) to strip the interest-rate bet; Man Group and BNP both show the rate exposure comes from the sector tilt.
