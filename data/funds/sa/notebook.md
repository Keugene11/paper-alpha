# Situational Awareness: desk notebook

## Current read
- 2026-12-16 (first deep review): no change. +1.8% vs SPY in 9 trading days (noise).
- Q3 13F (filed 2026-11-16): $1.58B, $1.04B call notional (BE, NBIS, SNDK, DRAM), $533M shares (SHAZ, CLSK, IREN, BTDR, FRMI), $0 puts. Long-only copy is directionally faithful this quarter.
- The 13F is a small slice of the real fund: per the Q3 letter, book flipped to ~70% private by August, Anthropic the large majority of it (https://valueaddvc.com/blog/situational-awareness-lp-q3-2026-letter-aschenbrenner-fund-lost-65-percent). Our 25% ANT pin probably understates it.
- 13F cloning works for low-turnover, high-conviction managers (Angelini-Iqbal-Jivraj 2019). SALP turned over its book in one quarter, so this clone will lag the real fund badly at turning points.

## Watching
- Next 13F (quarter ending 2026-12-31) due ~mid-Feb 2027. Check for puts (Q1 2026 was 62% puts) and whether Anthropic appears as a 13F line now that it's public (double count vs the 25% pin).
- SHAZ: beta 6.6, op margin -422%, convertible notes outstanding (2031 6%, 2032 4.75%). Watch for new converts/ATM dilution 8-Ks.
- Letter 6 (Q4) for any stated Anthropic weight.

## Lessons
- 2026-12-16: a 13F's option lines are underlying notional, not premium. Our clone holds stock at that notional, which is a reasonable delta proxy for deep calls but overstates exposure for OTM calls.

## Tooling wishes
- Make the ANT pin a desk param (e.g. 15-60%) so it can follow what each letter says. Current 25% vs the letter's ~70% private book.
- When a pinned private name (ANT) shows up on a 13F, drop the pin and use the filed weight, so it isn't counted twice.
- Show the put share of each 13F on the screen, and warn when puts exceed ~20% of reported value (the long-only copy then misstates the fund's direction).
