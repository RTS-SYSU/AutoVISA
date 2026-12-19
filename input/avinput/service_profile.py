"""Optional per-task restriction on when suspension is allowed, measured in service."""
from .base import Unknown, integer, need, shape

TAG="segments"
VERSION="av.segments/1"


def profile(expr):
    return isinstance(expr,list) and bool(expr) and expr[0]==TAG


def validate(expr):
    need(profile(expr) and len(expr)==3,"segment_syntax")
    runs,gaps=expr[1:]
    need(isinstance(runs,list) and isinstance(gaps,list) and 1<=len(runs)<=32
         and len(gaps)==len(runs)-1,"segment_arity")
    for ranges,minimum in [(runs,1),(gaps,0)]:
        total=0
        for pair in ranges:
            need(isinstance(pair,list) and len(pair)==2,"segment_interval")
            lo=integer(pair[0],"lower",minimum)
            total+=integer(pair[1],"upper",lo)
        integer(total,"interval_sum")
    return runs,gaps


def plan(fields):
    shape(fields,["cost","suspensions"])
    c=integer(fields["cost"],"cost")
    rows=fields["suspensions"]
    need(isinstance(rows,list) and len(rows)<=64,"plan_length")
    obs={}
    for row in rows:
        shape(row,["after","length"])
        a=integer(row["after"],"after",0,c-1)
        need(a not in obs,"duplicate_suspend")
        obs[a]=integer(row["length"],"length",1)
    return c,sorted(obs.items())


def merged(candidates):
    """Keep non-convex sets when intervals cannot safely be joined."""
    out=[]
    for a,b in sorted(candidates):
        if a>b:
            continue
        if out and a<=out[-1][1]+1:
            out[-1]=(out[-1][0],max(b,out[-1][1]))
        else:
            out.append((a,b))
    return out


def matches(expr,cost,events):
    """Existence of a split into positive service segments with nonnegative pauses.

    events must have strictly increasing positions and positive lengths. A zero
    gap produces no event. There is no initial or trailing suspension in this profile.
    """
    runs,gaps=validate(expr)
    integer(cost,"cost")
    last=-1
    for a,d in events:
        integer(a,"after",last+1,cost-1)
        integer(d,"length",1)
        last=a
    if len(events)>len(gaps) or cost==0:
        return False
    # front[j] is the set of possible service totals after exactly j observed pauses.
    front={0:[(0,0)]}
    for i,(low,high) in enumerate(runs):
        new={}
        for j,ranges in front.items():
            a,d=events[j] if j<len(events) else (cost+1,0)
            for x,y in ranges:
                left=x+low
                right=min(y+high,cost)
                if left>right:
                    continue
                if i==len(gaps):
                    if j==len(events) and left<=cost<=right:
                        return True
                    continue
                lo,hi=gaps[i]
                if lo==0 and left<a:
                    new.setdefault(j,[]).append((left,min(a-1,right)))
                if j<len(events) and left<=a<=right and lo<=d<=hi:
                    new.setdefault(j+1,[]).append((a,a))
        front={k:merged(v) for k,v in new.items()}
        if not front:
            return False
    return False


def bounds(expr):
    runs,gaps=validate(expr)
    return {k:{"min":sum(p[0] for p in pairs),"max":sum(p[1] for p in pairs)}
            for k,pairs in [("C",runs),("S",gaps)]}

def transitions(expr,start):
    """Emit a block of service up to a positive gap, or the end of the job.

    For a block all skipped gaps must admit zero. The sum of integer
    intervals is an integer interval, so each point in the range is attainable.
    """
    runs,gaps=expr[1:]
    low=high=0
    edges=[]
    for i in range(start,len(runs)):
        low+=runs[i][0]
        high+=runs[i][1]
        if i==len(gaps):
            edges.insert(0,(None,low,high,0,0))
        else:
            a,b=gaps[i]
            if b>0:
                edges.append((i+1,low,high,max(1,a),b))
            if a>0:
                break
    return edges


def intersect(exprs,C,S,limit=30000,*,minimum=0,charge=None):
    """Find a common single-job witness under caps, or None on exhaustive emptiness.

    All events are visible to each profile. Synchronize the visible pauses of
    all automata. Keep the total reachable service interval, plus the minimum
    suspension needed. A requested minimum may require distributing slack.
    """
    from itertools import product
    integer(C,"C")
    integer(minimum,"minimum",0,C)
    integer(S,"S")
    integer(limit,"limit",1,1000000)
    need(isinstance(exprs,list) and exprs,"empty_profile_list")
    for e in exprs:
        validate(e)
    if len(exprs)>8:
        raise Unknown("profile_arity_budget")
    cache={}
    steps=0
    def search(state,c,ceiling,s,blocks):
        nonlocal steps
        key=(state,c,ceiling,s)
        if key in cache:
            return None
        choices=[transitions(e,i) for e,i in zip(exprs,state)]
        for edges in product(*choices):
            if charge:
                charge(1)
            steps+=1
            if steps>limit:
                raise Unknown("profile_product_budget")
            done=edges[0][0] is None
            if any((x[0] is None)!=done for x in edges):
                continue
            width=max(a[1] for a in edges)
            upper=min(a[2] for a in edges)
            duration=max(a[3] for a in edges)
            if width>upper or duration>min(a[4] for a in edges):
                continue
            if c+width>C or s+duration>S:
                continue
            ranges=blocks+[(width,upper,duration)]
            if done:
                if ceiling+upper<minimum:
                    continue
                slack=max(0,minimum-c-width)
                elapsed=0
                events=[]
                for a,b,d in ranges:
                    add=min(slack,b-a)
                    elapsed+=a+add
                    slack-=add
                    if d:
                        events.append({"after":elapsed,"length":d})
                need(not slack and minimum<=elapsed<=C,"profile_service_range")
                return {"cost":elapsed,"suspensions":events}
            witness=search(tuple(x[0] for x in edges),c+width,min(C,ceiling+upper),s+duration,ranges)
            if witness is not None:
                return witness
        cache[key]=False
        return None

    found=search((0,)*len(exprs),0,0,0,[])
    if found is not None:
        need(all(matches(e,*plan(found)) for e in exprs),"profile_witness_mismatch")
    return found


def inspect_domain(task,exprs,symbols,limit=30000):
    """Distinguish existence for all, some, no or incomplete budget declarations."""
    pairs=[]
    for k in ("C","S"):
        if k not in task:
            return {"state":"unknown","reason":"missing_budget"}
        value=task[k]
        if isinstance(value,dict):
            b=symbols[value["param"]]
            pairs.append((b["min"],b.get("max",2**53-1)))
        else:
            pairs.append((value,value))
    try:
        least=tuple(p[0] for p in pairs)
        most=tuple(p[1] for p in pairs)
        witness=intersect(exprs,*least,limit)
        if witness is not None:
            return {"state":"nonempty","witness":witness}
        if most!=least:
            possible=intersect(exprs,*most,limit)
            if possible is not None:
                return {"state":"depends_on_parameter","witness_at_max":possible}
        return {"state":"empty"}
    except Unknown as exc:
        return {"state":"unknown","reason":exc.code}
