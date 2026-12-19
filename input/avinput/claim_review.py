"""Check the support of field suggestions. Suggestions never become declarations here."""
from collections import defaultdict
from .base import Invalid, Unknown, digest, need
from .compiler import duration
from .intake import extract, make_claim, span

TIME_FIELDS={"T","D","C","S","phase"}


def normalized(k,value,clock):
    if k not in TIME_FIELDS:
        return ("field",digest(value))
    if isinstance(value,str) and value.startswith("$"):
        raise Unknown("symbolic_value")
    if not clock and isinstance(value,str):
        return ("us",duration(value,1,k,int(k in {"T","D","C"})))
    return ("ticks",duration(value,clock,k,int(k in {"T","D","C"})))


def matches(whole,part):
    a,b=whole["start"],whole["end"]
    c,d=part["start"],part["end"]
    # Whitespace and a balanced pair of inline math delimiters may be omitted.
    if not (a<=c<d<=b):
        return False
    left=whole["quote"][:c-a].strip()
    right=whole["quote"][d-a:].strip()
    return left==right and left in ("","$")


def review(src,candidates):
    """Do not use the proposed form, MIR, target text or LLM explanation as a premise."""
    need(isinstance(candidates,list) and len(candidates)<=128,"claim_review_size")
    raw=extract(src)
    clocks={c["value"] for c in raw["claims"] if c["field"]=="tick_us"}
    clock=next(iter(clocks)) if len(clocks)==1 else None
    by_key=defaultdict(list)
    for r in raw["claims"]:
        by_key[r["field"],r["task"]].append(r)
    def assess(c):
        whole=make_claim(src,c["origin"],c["field"],c["task"],c["value"],"agent")
        need(digest(c)==digest(whole),"advisory_claim_drift")
        rows=[r for r in raw["claims"] if matches(r["origin"],c["origin"])]
        if len(rows)!=1:
            covered=[r for r in raw["claims"] if r["origin"]["start"]<=c["origin"]["start"]
                     and c["origin"]["end"]<=r["origin"]["end"]]
            if covered:
                return "incomplete_quote",[]
            conditional=any(i["code"]=="conditional_scope" and i["origin"]["start"]<
                            c["origin"]["end"] and c["origin"]["start"]<i["origin"]["end"]
                            for i in raw["issues"])
            return ("conditional_scope" if conditional else "uninterpreted"),[]
        ref=rows[0]
        key=(ref["field"],ref["task"])
        control=by_key[key]
        ids=[r["id"] for r in control]
        if key!=(c["field"],c["task"]):
            return "different_field_or_owner",ids
        try:
            if c["field"] in TIME_FIELDS and len(clocks)>1:
                return "conflicting_clock",ids
            wanted={normalized(r["field"],r["value"],clock) for r in control}
            proposed=normalized(c["field"],c["value"],clock)
        except Invalid as e:
            return e.code,ids
        if len({k for k,v in wanted}|{proposed[0]})>1:
            return "clock_required",ids
        if len(wanted)!=1:
            return "conflicting_source",ids
        return ("matches_clause" if proposed in wanted else "different_value"),ids

    out=[]
    for candidate in candidates:
        reason,refs=assess(candidate)
        out.append({"candidate":candidate["id"],"result":reason,"evidence":refs})
    return {"scope":"agreement with controlled field clauses only, no acceptance or binding",
            "source":digest(src),"entries":out,
            "require_attention":[i for i,r in enumerate(out) if r["result"]!="matches_clause"]}


def report(src,advice):
    role=advice.get("mapping")
    if not role or role.get("status")!="candidate":
        return {"state":"unavailable" if role else "not_requested"}
    return {"state":"checked",**review(src,role["result"]["claims"])}
