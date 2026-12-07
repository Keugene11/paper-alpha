"""Build a quarterly operating model for a US SEC filer from the XBRL in its 10-Q/10-K filings.

Usage: python -I scripts/models/sec_model.py SYM [SYM ...]
Writes data/models/<SYM>.json with, per quarter: revenue by segment and by product, COGS, gross profit,
R&D / S&M / G&A / opex, operating income, pretax, tax, net income, diluted EPS and shares, plus segment
operating income and the latest balance sheet (cash, debt). Q4 is derived as fiscal year minus 9-month YTD.
Downloads are cached in scripts/.cache/sec/.
"""
import json, os, re, sys, time, urllib.request
import xml.etree.ElementTree as ET
from datetime import date

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CACHE = os.path.join(ROOT, "scripts", ".cache", "sec")
OUT = os.path.join(ROOT, "data", "models")
UA = {"User-Agent": "PaperAlpha research script admin@paperalpha.example"}
os.makedirs(CACHE, exist_ok=True)
os.makedirs(OUT, exist_ok=True)
CFG_PATH = os.path.join(os.path.dirname(__file__), "config.json")
CONFIG = json.load(open(CFG_PATH)) if os.path.exists(CFG_PATH) else {}

LINES = {
    "revenue": ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "RevenueFromContractWithCustomerIncludingAssessedTax", "SalesRevenueNet", "RevenuesNetOfInterestExpense"],
    "cogs": ["CostOfRevenue", "CostOfGoodsAndServicesSold", "CostOfGoodsSold", "CostOfServices", "CostOfGoodsAndServiceExcludingDepreciationDepletionAndAmortization"],
    "grossProfit": ["GrossProfit"],
    "rnd": ["ResearchAndDevelopmentExpense", "ResearchAndDevelopmentExpenseExcludingAcquiredInProcessCost"],
    "sm": ["SellingAndMarketingExpense", "MarketingAndAdvertisingExpense", "SellingExpense"],
    "ga": ["GeneralAndAdministrativeExpense"],
    "sga": ["SellingGeneralAndAdministrativeExpense"],
    "opex": ["OperatingExpenses", "CostsAndExpenses", "BenefitsLossesAndExpenses"],
    "opIncome": ["OperatingIncomeLoss"],
    "pretax": ["IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest", "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments", "IncomeLossFromContinuingOperationsBeforeIncomeTaxesDomestic"],
    "tax": ["IncomeTaxExpenseBenefit"],
    "netIncome": ["NetIncomeLoss", "ProfitLoss", "NetIncomeLossAvailableToCommonStockholdersBasic"],
    "eps": ["EarningsPerShareDiluted", "EarningsPerShareBasicAndDiluted", "EarningsPerShareBasic"],
    "shares": ["WeightedAverageNumberOfDilutedSharesOutstanding", "WeightedAverageNumberOfShareOutstandingBasicAndDiluted", "WeightedAverageNumberOfSharesOutstandingBasic"],
    "capex": ["PaymentsToAcquirePropertyPlantAndEquipment", "PaymentsToAcquireProductiveAssets", "PaymentsForCapitalImprovements", "PaymentsToAcquireOtherPropertyPlantAndEquipment"],
    "cfo": ["NetCashProvidedByUsedInOperatingActivities"],
    "sbc": ["ShareBasedCompensation", "AllocatedShareBasedCompensationExpense"],
    "da": ["DepreciationDepletionAndAmortization", "DepreciationAmortizationAndAccretionNet", "DepreciationAndAmortization"],
}
BALANCE = {
    "cash": ["CashAndCashEquivalentsAtCarryingValue", "CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents"],
    "stInvest": ["ShortTermInvestments", "MarketableSecuritiesCurrent", "AvailableForSaleSecuritiesDebtSecuritiesCurrent"],
    "ltDebt": ["LongTermDebtNoncurrent", "LongTermDebt", "DebtInstrumentCarryingAmount", "DebtLongtermAndShorttermCombinedAmount", "LongTermDebtFairValue", "LongTermDebtAndCapitalLeaseObligations", "SeniorLongTermNotes", "ConvertibleNotesPayable"],
    "stDebt": ["LongTermDebtCurrent", "DebtCurrent", "ShortTermBorrowings", "CommercialPaper"],
    "equity": ["StockholdersEquity", "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest"],
    "sharesOut": ["CommonStockSharesOutstanding", "EntityCommonStockSharesOutstanding"],
}
# Flows are summed across quarters; YTD cash-flow lines need de-accumulation too.
SEG_AXES = ["StatementBusinessSegmentsAxis"]
PROD_AXES = ["ProductOrServiceAxis"]
SEG_LINES = {"revenue": LINES["revenue"], "opIncome": ["OperatingIncomeLoss", "SegmentReportingInformationOperatingIncomeLoss"], "opex": ["CostsAndExpenses", "OperatingExpenses", "OperatingCostsAndExpenses"]}


def get(url, binary=False):
    key = re.sub(r"[^\w.]", "_", url.split("://", 1)[1])[-180:]
    path = os.path.join(CACHE, key)
    if os.path.exists(path) and (not url.endswith("submissions") and "submissions" not in url or time.time() - os.path.getmtime(path) < 86400):
        with open(path, "rb") as f:
            data = f.read()
    else:
        for attempt in range(4):
            try:
                time.sleep(0.15)
                with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                    data = r.read()
                break
            except Exception as e:
                if attempt == 3:
                    raise
                time.sleep(2 + attempt * 3)
        with open(path, "wb") as f:
            f.write(data)
    return data if binary else data.decode("utf-8", "replace")


def cik_for(sym):
    m = json.loads(get("https://www.sec.gov/files/company_tickers.json"))
    s = sym.upper().replace("-", ".")
    for v in m.values():
        if v["ticker"].upper() in (s, s.replace(".", "-")):
            return int(v["cik_str"]), v["title"]
    return None, None


def filings(cik, years=5):
    sub = json.loads(get(f"https://data.sec.gov/submissions/CIK{cik:010d}.json"))
    rec = sub["filings"]["recent"]
    rows = list(zip(rec["form"], rec["accessionNumber"], rec["filingDate"], rec["primaryDocument"], rec.get("isXBRL", [1] * len(rec["form"]))))
    for extra in sub["filings"].get("files", []):
        if extra["filingTo"] >= f"{date.today().year - years}":
            r2 = json.loads(get("https://data.sec.gov/submissions/" + extra["name"]))
            rows += list(zip(r2["form"], r2["accessionNumber"], r2["filingDate"], r2["primaryDocument"], r2.get("isXBRL", [1] * len(r2["form"]))))
    cutoff = f"{date.today().year - years}-{date.today():%m-%d}"
    out = [r for r in rows if r[0] in ("10-Q", "10-K", "10-Q/A", "10-K/A", "10-KT") and r[2] >= cutoff]
    return sorted(out, key=lambda r: r[2]), sub.get("fiscalYearEnd")


def instance_url(cik, acc, primary):
    base = f"https://www.sec.gov/Archives/edgar/data/{cik}/{acc.replace('-', '')}/"
    idx = json.loads(get(base + "index.json"))
    names = [i["name"] for i in idx["directory"]["item"]]
    for n in names:
        if n.endswith("_htm.xml"):
            return base + n
    for n in names:
        if n.endswith(".xml") and not re.search(r"(_cal|_def|_lab|_pre|FilingSummary|MetaLinks)", n) and "R" != n[:1]:
            return base + n
    return None


def localname(tag):
    return tag.split("}", 1)[1] if "}" in tag else tag


def parse_instance(xml):
    root = ET.fromstring(xml)
    ctx = {}
    for c in root.iter():
        if localname(c.tag) != "context":
            continue
        cid = c.get("id")
        start = end = inst = None
        dims = []
        for e in c.iter():
            ln = localname(e.tag)
            if ln == "startDate": start = e.text.strip()
            elif ln == "endDate": end = e.text.strip()
            elif ln == "instant": inst = e.text.strip()
            elif ln == "explicitMember": dims.append((e.get("dimension").split(":")[-1], e.text.strip().split(":")[-1]))
            elif ln == "typedMember": dims.append((e.get("dimension").split(":")[-1], "typed"))
        dims = [d for d in dims if not (d[0] == "ConsolidationItemsAxis" and d[1] in ("OperatingSegmentsMember", "SegmentReconcilingItemsMember"))]
        ctx[cid] = (start, end or inst, tuple(sorted(dims)), inst is not None)
    facts = []
    for e in root:
        cref = e.get("contextRef")
        if not cref or e.text is None or cref not in ctx:
            continue
        try:
            v = float(e.text.strip())
        except ValueError:
            continue
        unit = e.get("unitRef") or ""
        facts.append((localname(e.tag), ctx[cref], v, unit))
    return facts


def days(a, b):
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


def humanize(member):
    m = re.sub(r"(Segment)?Member$", "", member)
    m = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", m)
    m = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1 \2", m)
    return m.strip()


def build(sym):
    cik, name = cik_for(sym)
    if not cik:
        print(f"{sym}: not an SEC filer with a ticker entry"); return None
    fl, fye = filings(cik)
    store = {}  # (concept, dims, start, end) -> value ; later filings overwrite (restatements)
    inst = {}   # (concept, dims, end) -> value
    used = 0
    for form, acc, filed, primary, isx in fl:
        try:
            url = instance_url(cik, acc, primary)
            if not url: continue
            facts = parse_instance(get(url, binary=True))
        except Exception as e:
            print(f"  {sym} {acc}: {e}"); continue
        used += 1
        for concept, (start, end, dims, is_inst), v, unit in facts:
            if is_inst:
                inst[(concept, dims, end)] = v
            elif start and end:
                store[(concept, dims, start, end)] = v
    if not used:
        print(f"{sym}: no XBRL instances"); return None

    def series(concepts, dims=()):
        """Quarterly values, de-accumulating YTD and annual figures. Companies switch tags over time, so each
        quarter takes the first concept (in priority order) that has it."""
        merged, first = {}, None
        for c in concepts:
            q = {}
            durs = {k[2:]: v for k, v in store.items() if k[0] == c and k[1] == dims}
            if not durs: continue
            for (s, e), v in durs.items():
                if 80 <= days(s, e) <= 100: q[e] = (s, v)
            for _ in range(3):
                for (s, e), v in durs.items():
                    d = days(s, e)
                    if d <= 100 or e in q: continue
                    inside = sorted([(qe, qs, qv) for qe, (qs, qv) in q.items() if qs >= s and qe < e])
                    need = round(d / 91) - 1
                    if len(inside) == need and need >= 1 and inside[0][1] == s:
                        q[e] = (inside[-1][0], v - sum(x[2] for x in inside))
            if q and first is None: first = c
            for e, sv in q.items():
                merged.setdefault(e, sv)
        return (first, merged) if merged else None

    quarters = {}
    concept_used = {}
    for line, concepts in LINES.items():
        r = series(concepts)
        if not r: continue
        concept_used[line] = r[0]
        for e, (s, v) in r[1].items():
            quarters.setdefault(e, {})[line] = v
    for e, q in quarters.items():
        parts = [q.get("rnd"), q.get("sga") if q.get("sga") is not None else (None if q.get("sm") is None and q.get("ga") is None else (q.get("sm") or 0) + (q.get("ga") or 0))]
        if "opex" in q: q["totalCosts"] = q.pop("opex")
        if any(x is not None for x in parts): q["opex"] = sum(x or 0 for x in parts)
        if "grossProfit" not in q and q.get("revenue") is not None and q.get("cogs") is not None: q["grossProfit"] = q["revenue"] - q["cogs"]
    # EPS and shares don't de-accumulate cleanly from YTD; drop derived values for them
    for line in ("eps", "shares"):
        for c in LINES[line]:
            vals = {k[3]: v for k, v in store.items() if k[0] == c and k[1] == () and 80 <= days(k[2], k[3]) <= 100}
            if vals:
                for e in quarters: quarters[e].pop(line, None)
                for e, v in vals.items(): quarters.setdefault(e, {})[line] = v
                concept_used[line] = c
                break
    prev = None
    for e in sorted(quarters):
        q = quarters[e]
        if q.get("shares") is None and prev is not None and q.get("netIncome") is not None:
            q["shares"] = prev; q["sharesCarried"] = True
        if q.get("shares") is not None: prev = q["shares"]
    # Q4 EPS: derive from net income / shares if missing
    for e, q in quarters.items():
        if "eps" not in q and q.get("netIncome") and q.get("shares"):
            q["eps"] = q["netIncome"] / q["shares"]; q["epsDerived"] = True

    def segs(axes, lines):
        out = {}
        for line, concepts in lines.items():
            members = {}
            for (c, dims, s, e), v in store.items():
                if c in concepts and len(dims) == 1 and dims[0][0] in axes:
                    members.setdefault(dims[0][1], set()).add(c)
            for m in members:
                r = series(concepts, ((next(a for a in axes if any(k[1] == ((a, m),) for k in store)), m),))
                if not r: continue
                for e, (s, v) in r[1].items():
                    out.setdefault(line, {}).setdefault(humanize(m), {})[e] = v
        return out

    # product facts often come crossed with a business segment (META: Family of Apps x Advertising); sum over segments
    # Sum per crossing axis separately, then use one crossing (segment first, else geography) so a quarter tagged
    # both ways isn't counted twice.
    agg = {}
    for (c, dims, st, en), v in list(store.items()):
        if c not in LINES["revenue"] or len(dims) != 2: continue
        pm = next((m for a, m in dims if a in PROD_AXES), None)
        other = next((a for a, m in dims if a not in PROD_AXES), None)
        if pm and other and (other in SEG_AXES or other == "StatementGeographicalAxis"):
            k = (c, (("ProductOrServiceAxis", pm),), st, en)
            agg.setdefault(k, {}).setdefault(other, 0)
            agg[k][other] += v
    for k, by in agg.items():
        val = next((by[a] for a in SEG_AXES + ["StatementGeographicalAxis"] if a in by), None)
        if val is not None: store.setdefault(k, val)
    seg = segs(SEG_AXES, SEG_LINES)
    prod = segs(PROD_AXES, {"revenue": LINES["revenue"]})

    ends = sorted(e for e, q in quarters.items() if "revenue" in q or "netIncome" in q)[-16:]
    def latest_bal(concepts):
        for c in concepts:
            vals = sorted((e, v) for (cc, dims, e), v in inst.items() if cc == c and dims == ())
            if vals: return {"value": vals[-1][1], "asOf": vals[-1][0], "concept": c}
        return None
    bal = {k: latest_bal(v) for k, v in BALANCE.items()}

    def trim(d):
        recent = set(ends[-12:])
        return {name: {e: v for e, v in vals.items() if e in ends} for name, vals in d.items() if sum(1 for e in vals if e in recent) >= 2}

    def fit(d):
        """Drop a breakdown row that makes the parts overshoot total revenue (e.g. a gross interest line tagged as revenue)."""
        if not d or not ends: return d
        e = ends[-1]; total = quarters.get(e, {}).get("revenue")
        if not total: return d
        parts = {k: v.get(e) for k, v in d.items() if v.get(e) is not None}
        s_ = sum(parts.values())
        if s_ <= total * 1.05: return d
        for k in sorted(parts, key=lambda k: -parts[k]):
            if total * 0.9 <= s_ - parts[k] <= total * 1.05:
                return {kk: vv for kk, vv in d.items() if kk != k}
        return d

    cfg = CONFIG.get(sym.upper(), {})
    if cfg.get("products"):
        prod_rev = {k: v for k, v in prod.get("revenue", {}).items() if k in cfg["products"]}
        prod = {"revenue": {cfg["products"][k] or k: v for k, v in prod_rev.items()}}
    if cfg.get("noProducts"): prod = {}
    if cfg.get("segments"):
        seg = {line: {k: v for k, v in d.items() if k in cfg["segments"]} for line, d in seg.items()}
    # "Reportable" / "Consolidated" members are totals, not segments
    seg = {line: {k: v for k, v in d.items() if k not in ("Reportable", "Consolidated", "Operating")} for line, d in seg.items()}
    if cfg.get("noSegments"): seg = {}
    model = {
        "symbol": sym.upper(), "name": name, "cik": cik, "source": "SEC XBRL (10-Q/10-K)", "built": date.today().isoformat(),
        "fiscalYearEnd": fye, "quarters": ends,
        "lines": {line: [quarters[e].get(line) for e in ends] for line in list(LINES) + ["totalCosts"] if any(quarters[e].get(line) is not None for e in ends)},
        "segments": {line: {k: [v.get(e) for e in ends] for k, v in (fit(trim(d)) if line == "revenue" else trim(d)).items()} for line, d in seg.items()},
        "products": {k: [v.get(e) for e in ends] for k, v in fit(trim(prod.get("revenue", {}))).items()},
        "balance": bal, "concepts": concept_used, "filingsParsed": used,
    }
    with open(os.path.join(OUT, f"{sym.upper()}.json"), "w") as f:
        json.dump(model, f, indent=1)
    rev = model["lines"].get("revenue", [])
    print(f"{sym}: {used} filings, {len(ends)} quarters ({ends[0] if ends else '-'}..{ends[-1] if ends else '-'}), revenue last={rev[-1] if rev else None}, segments={list(model['segments'].get('revenue', {}))[:6]}, products={list(model['products'])[:6]}")
    return model


if __name__ == "__main__":
    for s in sys.argv[1:]:
        try:
            build(s)
        except Exception as e:
            print(f"{s}: FAILED {e}")
