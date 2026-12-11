# Quality Compounders: desk notebook

## Current read
2026-12-11 (first deep review, v1, no change). Quality is out of favour, not broken: last globally in Q1 2026 ([Morningstar](https://indexes.morningstar.com/insights/perspective/bltdb8e8f3b5e6c5bbf/why-quality-stocks-arent-doing-better-this-year)), mostly because AI winners sit outside quality indexes ([Cambridge Associates](https://www.cambridgeassociates.com/insight/has-quality-lost-its-edge/)). Profitability does best when growth and yields fall together ([MSCI](https://www.msci.com/research-and-insights/blog-post/repositioning-for-slower-growth-the-case-for-quality)); 10y still ~4.9%.
- The book's real flaw: trailing ratios only, so it holds two cyclicals at peak margins. MU gross margin ~87% vs 44.7% a year ago ([FQ4 remarks](https://s25.q4cdn.com/621799436/files/doc_financials/2026/q4/Q4-FY26-Prepared-Remarks.pdf)); APA is an E&P with WTI ~36% off its high.
- APP checks out: Q3 revenue +55%, adj. EBITDA margin 84%, FCF ~$1.4B ([8-K](https://www.sec.gov/Archives/edgar/data/0001751008/000175100826000068/exhibit991-3q26earningspre.htm)). Its 210% ROE is buyback-shrunk equity, so the ROE rank flatters it.
- Return since 2026-12-04: -1.8% vs SPY -3.9%. Noise at 1 week.

## Watching
- MU reports 2026-12-17 (guide $61.5B, ~86% GM). Memory-peak debate: Bernstein downgrade vs Samsung Q4 DRAM contract +~20%. A guide-down would be the first crack in the trailing data.
- APA: oil -6% on 2026-12-11, stock -12% in a week. Trailing ROE 33% / GM 79% will fall with realized prices; Q4 report 2027-02-24.
- Experiment quality-cyclicals: MU+APA vs other 8 holdings until next rebalance (~2027-03-04).

## Lessons
- A single-period quality screen can't tell a compounder from a cyclical at peak (QMJ uses 5-year growth and volatility of profitability for this reason).
- ROE is distorted by buybacks/negative equity; gross margin and FCF are the cleaner legs.

## Tooling wishes
- Profitability stability: 5-year average and standard deviation of gross margin / ROE (QMJ "safety"), with a param like maxGrossMarginStd or min 5y average ROE. Would have kept MU and APA out.
- Gross profits / total assets (Novy-Marx) instead of ROE, which buybacks inflate.
- Sector exclusion param (e.g. energy E&P, memory) as a cruder fallback.
