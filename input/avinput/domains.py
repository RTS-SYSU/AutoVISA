"""Release-domain checks independent of scheduling and of the supplied probe horizon.

For a concrete task and a fixed actual cost, the scalar expression language
is piecewise affine in a single natural index. On each cell its comparisons
are constant; constant-divisor divisibility is periodic. Probe one period of
each cell. No abstraction of a job schedule is used for this calculation.
"""
from math import gcd,lcm
from .base import Invalid,Unknown,integer,need
from .library import evaluate
from .service_profile import intersect


class Meter:
    def __init__(self,limit):
        self.limit=integer(limit,"domain_limit",1,5000000)
        self.used=0

    def step(self,count=1):
        self.used+=count
        if self.used>self.limit:
            raise Unknown("domain_partition_budget")


class Cell:
    """At index k, collect the next possible branch change and a common period."""

    def __init__(self,k,variable,step,offset,charge):
        self.k=k
        self.variable=variable
        self.var=(step,offset)
        self.charge=charge
        self.end=None
        self.period=1

    def split(self,a,b):
        if a:
            root=(-b)//a
            for point in (root,root+1):
                if point>self.k and (self.end is None or self.end>point):
                    self.end=point

    def visit(self,node,fields):
        self.charge()
        if type(node) is int:
            return 0,node
        if isinstance(node,str):
            return self.var if node==self.variable else (0,fields[node])
        op,left,right=node
        x=self.visit(left,fields)
        y=self.visit(right,fields)
        if op in ("and","or"):
            return None
        a,b=x
        c,d=y
        if op=="plus":
            return a+c,b+d
        if op=="multiple":
            if c:
                raise Unknown("domain_variable_divisor")
            if d>0:
                self.period=lcm(self.period,d//gcd(d,a))
                if self.period.bit_length()>128:
                    raise Unknown("domain_period_budget")
            return None
        self.split(a-c,b-d)
        diff=(a-c)*self.k+b-d
        if op=="min":
            return x if diff<=0 else y
        if op=="max":
            return x if diff>=0 else y
        if op=="monus":
            return (a-c,b-d) if diff>=0 else (0,0)
        if op not in ("eq","lt","le"):
            raise Unknown("domain_operator")
        return None


def contains(expr,name):
    if isinstance(expr,list):
        return any(contains(arg,name) for arg in expr[1:])
    return expr==name


def plans(task,scalars,profiles,meter):
    """Represent the costs on which the scalar predicates can differ."""
    if task["body"]=="body.dag@1":
        return [(task["C"],None)]
    if not any(contains(item["expr"],"cost") for item in scalars):
        if not profiles:
            return [(1,None)]
        p=intersect(profiles,task["C"],task["S"],charge=meter.step)
        return [] if p is None else [(p["cost"],p)]
    rows=[]
    low,high=0,task["C"]
    if profiles:
        low=max(sum(a for a,b in e[1]) for e in profiles)
        high=min([high]+[sum(b for a,b in e[1]) for e in profiles])
    if high-low>=4096:
        raise Unknown("domain_cost_budget")
    for c in range(low,high+1):
        meter.step()
        p=None
        if profiles:
            p=intersect(profiles,c,task["S"],minimum=c,charge=meter.step)
            if p is None:
                continue
        rows.append((c,p))
    return rows


def display(n):
    # Cross-language JSON number limit, including for derived points.
    return n if n<2**53 else str(n)

def scan(task,rules,choices,meter,*,gap=False):
    """Check ∀ mandatory releases ∃ plan, or ∃ single admissible optional job."""
    periodic=not gap and task["arrival"]=="arrive.periodic@1"
    offset=task["T"] if gap else task["phase"] if periodic else 0
    stride=task["T"] if periodic else 1
    variable="gap" if gap else "release"
    k=count=cells=0
    witness=positive=hole=None
    while True:
        cell=Cell(k,variable,stride,offset,meter.step)
        before=meter.used
        for cost,_ in choices:
            for item in rules:
                cell.visit(item["expr"],{**task,"cost":cost})
        charge=max(1,meter.used-before)
        cells+=1
        width=cell.period if cell.end is None else min(cell.end-k,cell.period)
        need(width>=1,"nonpositive_partition")
        for index in range(k,k+width):
            meter.step(charge)
            count+=1
            point=offset+index*stride
            any_cost=False
            for c,p in choices:
                if all(evaluate(item,{**task,"cost":c,variable:point}) for item in rules):
                    r={variable:display(point)}
                    if not gap:
                        r["cost"]=c
                        if p:
                            r["suspensions"]=p["suspensions"]
                    witness=witness or r
                    any_cost=True
                    if c>0 or gap:
                        positive=positive or r
                        break
            if not any_cost and hole is None:
                hole={variable:display(point),"index":display(index)}
        if cell.end is None:
            break
        k=cell.end
    if gap:
        state="gap_exists" if witness else "at_most_one"
    elif periodic and hole:
        state="forced_hole"
    elif witness is None:
        state="empty"
    elif not positive:
        state="zero_only"
    else:
        state="supported"
    return {"state":state,"cells":cells,"representatives":count,
            "variable":variable,"offset":offset,"stride":stride,
            "first_excluded":hole,"witness":positive or witness}


def domains(tasks,active,lib,limit=500000):
    """Only check selected custom constraints. No facts, schedules or extra arrivals."""
    meter=Meter(limit)
    groups={}
    for key,name in sorted(active):
        groups.setdefault(name,[]).append(key)
    rows=[]
    for name,t in sorted(tasks.items()):
        keys=groups.get(name,[])
        arrival=t.get("arrival","")
        scalar=[lib.get(k) for k in keys if "profile" not in lib.get(k)]
        profiles=[lib.get(k)["expr"] for k in keys if "profile" in lib.get(k)]
        for gap in (False,True):
            if (gap and not arrival.startswith("custom.")) or (not gap and not scalar):
                continue
            refs=[arrival] if gap else keys
            row={"task":name,"predicates":refs,"axis":"gap" if gap else "release",
                 "scope":"Adjacent spacing alone" if gap else
                 "Existence of job plans per required release or at some optional first release. No dispatch checks."}
            fields=["T"] if gap else ["T","C","S","D"]
            if not gap and arrival=="arrive.periodic@1":
                fields.append("phase")
            try:
                if not gap and (not arrival or "body" not in t):
                    raise Unknown("domain_missing_model")
                if any(type(t.get(k)) is not int for k in fields):
                    raise Unknown("domain_needs_concrete_fields")
                choices=[(0,None)] if gap else plans(t,scalar,profiles,meter)
                rules=[lib.get(arrival,"arrival")] if gap else scalar
                result=scan(t,rules,choices,meter,gap=gap)
            except Unknown as e:
                result={"state":"unknown","reason":e.code}
            rows.append({**row,**result})
    return rows


def blocking(row):
    """Empty optional domains and zero-only demands are vacuity hazards, not contradictions."""
    return {"empty":"no_admissible_job","zero_only":"no_positive_job",
            "forced_hole":"impossible_required_release","unknown":"unresolved_job_domain"}.get(row["state"])
