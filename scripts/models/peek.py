import json,sys
for s in sys.argv[1:]:
    try: m=json.load(open(f"data/models/{s}.json"))
    except Exception as e: print(s,"MISSING"); continue
    q=m["quarters"]; L=m["lines"]
    f=lambda x: "-" if x is None else (f"{x/1e6:,.0f}" if abs(x)>1e5 else f"{x:.2f}")
    print(f"== {s} {m['name']} {len(q)}q {q[0]}..{q[-1]} lines={','.join(L)}")
    for k in ["revenue","cogs","grossProfit","opex","opIncome","netIncome","eps","shares","cfo","capex"]:
        if k in L: print(f"  {k:12}", " ".join(f(x) for x in L[k][-6:]))
    for k,v in (m.get("segments") or {}).get("revenue",{}).items(): print(f"  SEG {k[:28]:28}", " ".join(f(x) for x in v[-6:]))
    for k,v in (m.get("products") or {}).items(): print(f"  PRD {k[:28]:28}", " ".join(f(x) for x in v[-6:]))
    for k,v in (m.get("segments") or {}).get("opIncome",{}).items(): print(f"  SOI {k[:28]:28}", " ".join(f(x) for x in v[-6:]))
    print("  bal", {k:(round(v['value']/1e6) if v else None) for k,v in m["balance"].items()})
