# Insider Cluster Buys: desk notebook

## Current read
- 2026-12-16 (first deep review): -9.9% vs SPY -5.2% since Dec 4: noise at 9 trading days into a 126-day hold. Losers are high-beta AI/crypto names (FUN, APLD, GLXY, CTEV) hit by the selloff, not broken signals.
- Research supports the idea: CMP 2012 opportunistic buys +82 bp/mo VW (https://papers.ssrn.com/sol3/papers.cfm?abstract_id=1692517); effect is strongest in small firms (Lakonishok & Lee 2001). The edge after realistic costs is thin (2024 FRL Form 4 study).
- Biggest weakness is data quality, not params: OpenInsider's "P" code includes purchases inside underwritten offerings.
- Excluded OBIO to 2027-03-16: all 6 "buys" were at the $5.00 offering price on Nov 9 (https://www.globenewswire.com/news-release/2026/11/06/3397296/0/en/orchestra-biomed-announces-pricing-of-public-offering.html). Replacement on tonight's dry run: FLG (Mnuchin + 3 insiders, ~$51M open market, ~$9-10).
- Params untouched (minValueK 250, minCapM 300, holdDays 126, slots 10).

## Watching
- Every new buy: check the Form 4 prices. Many insiders buying the same day at one round price = an offering or private placement, not a signal.
- 10%-owner-only clusters (funds like RTW, Ares/ACOF at CTEV): less informative than officers buying; CTEV's cluster mixes CEO + Ares.
- PAM: Mindlin family keeps adding (Dec 8 +$0.55M). Q4 results 2027-02-24.
- FLG (if bought): regional bank, trailing P/E 61 on depressed earnings, ROE 1.2%; the thesis is the insiders' turnaround view.

## Lessons
- 2026-12-16: OpenInsider "cluster buys" can be offering participation. My mistake by omission at the Dec 4 open: nobody checked the Form 4 prices before buying OBIO.

## Tooling wishes
- Drop purchases made inside an offering: flag clusters where all buys share one date and one price, or match the date to an 8-K/424B pricing within ±3 days.
- CMP "routine trader" filter: drop insiders who bought in the same calendar month in each of the prior 3 years.
- Role weighting: rank officers' (CEO/CFO) dollars above 10%-owner funds' dollars, instead of pure total dollars (which favours big holders and large caps).
- PAM's screen price ($29.6) in the Dec 4 journal doesn't match the Form 4 prices ($60-64) or the ADR price: check how OpenInsider's price is parsed for ADRs.
