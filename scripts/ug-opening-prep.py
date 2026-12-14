"""Minimum-preparation audit for the all-idle four-bay model.
There is a 30-ID feasible plan with value V = the best universally feasible
single quota. For any common 30-ID roster to beat V on the 15-opening mean,
at least ONE feasible day must score > V. Enumerate all such days exactly,
then solve the exact-cover/assignment problem on just those candidate rosters.
This is a proof for the finite library, not a statement about all game lineups.
"""
import sys, itertools, time, json
from functools import lru_cache
from collections import defaultdict,Counter
from pathlib import Path
root=Path(__file__).resolve().parent/'ug-daily-fixtures'
tag=sys.argv[1] if len(sys.argv)>1 else '0'
assert tag.replace('-','').isalnum()
def read(name):return json.loads((root/name).read_text(encoding='utf-8-sig'))
grid=read('ug232-opening-grid-r'+tag+'.json')
cols=grid['cols']
qmap={tuple(z['q']):z for z in grid['sols'] if z['solution']}
feasible={q:sum(1<<i for i,t in enumerate(z['waves']) if t<99) for q,z in qmap.items()}
value=[int(c['score']) for c in cols]
def score(ix):return sum(value[k] for k in ix)
def indices(ix,field='ids'):return tuple(sorted(set(i for k in ix for i in cols[k][field])))
def pp(s):return s/8_000_000
base=grid['universal']['revenue']['idx'];V=score(base)
all_ids=sorted(set(i for c in cols for i in c['ids']))
all_body=sorted(set(i for c in cols for i in c['bodyIds']))
bm={i:1<<j for j,i in enumerate(all_body)}
masks=[sum(bm[i] for i in c['bodyIds']) for c in cols]
def disjoint(ix):
    m=0
    for k in ix:
        if masks[k]&m:return None
        m|=masks[k]
    return m
# Enumerate every allocation scoring at or above the best universal payoff V.
# Equality cases are useful for establishing the minimum union cost of tied optima.
@lru_cache(None)
def options(theme,count):
    group=[i for i,c in enumerate(cols) if c['j']==theme]
    out=[]
    for ix in itertools.combinations(group,count):
        m=disjoint(ix)
        if m is not None:out.append((score(ix),m,ix))
    return sorted(out,reverse=True)
high=[]
nodes=0
def enumerate_high(q,groups,occupied=0,s=0,ix=()):
    global nodes
    nodes+=1
    if not groups:
        assert len(ix)==10 and len(indices(ix))==30 and s>=V
        high.append((s,q,tuple(sorted(ix))))
        return
    # Upper bound: best compatible option in each unassigned theme, ignoring
    # clashes BETWEEN those themes. Tighten by rechecking against selected bodies.
    ub=s
    maxima={}
    for j in groups:
        for a,b,_ in options(j,q[j]):
            if not b&occupied:
                maxima[j]=a;ub+=a;break
        else:return
    if ub<V:return
    best=None
    for j in groups:
        bound=ub-maxima[j];ok=[]
        for a,b,part in options(j,q[j]):
            if a+bound<V:break
            if not b&occupied:
                ok.append((a,b,part))
                if best and len(ok)>=len(best[1]):break
        if not ok:return
        if best is None or len(ok)<len(best[1]):best=(j,ok)
    j,arr=best
    for a,b,part in arr:enumerate_high(q,groups-{j},occupied|b,s+a,ix+part)
for q,z in qmap.items():
    if score(z['solution']['idx'])>=V:
        before=len(high)
        enumerate_high(q,{j for j,t in enumerate(q) if t})
        assert max(s for s,_,_ in high[before:])==score(z['solution']['idx'])
print('High allocations',len(high),'distinct quotas',len(set(q for _,q,_ in high)),'nodes',nodes,flush=True)
def within(field):
    # Fixed ID: same exact form on every day. Body-only yields an upper bound
    # allowing swaps among candidate forms of one non-independent body.
    codes={id_:1<<j for j,id_ in enumerate(sorted({i for c in cols for i in c[field]}))}
    candidates=defaultdict(list)
    for i,c in enumerate(cols):
        m=sum(codes[id_] for id_ in c[field])
        for id_ in c[field]:candidates[codes[id_]].append((m,c['j'],i))
    @lru_cache(None)
    def cover(rem):
        if not rem:return {(0,0,0,0,0,0):(0,())}
        s=rem;smallest=None
        # Every legal solution covers the chosen member exactly once.
        while s:
            b=s&-s;s^=b
            choices=[k for k in candidates[b] if not k[0]&~rem]
            if not choices:return {}
            if smallest is None or len(choices)<len(smallest):smallest=choices
        out={}
        for m,j,i in smallest:
            for q,(v,ix) in cover(rem^m).items():
                if q[j]>=4:continue
                t=q[:j]+(q[j]+1,)+q[j+1:]
                a=v+value[i]
                if a>out.get(t,(-1,))[0]:out[t]=(a,ix+(i,))
        return out
    def evaluate(ids):
        menu=cover(sum(codes[x] for x in ids))
        winning=[None]*15
        count=0
        for q,(v,ix) in menu.items():
            avail=feasible.get(q,0)
            if not avail:continue
            count+=1
            for i in range(15):
                if avail&(1<<i) and (winning[i] is None or v>winning[i][0]):winning[i]=(v,q,ix)
        if not all(winning):return dict(usable=False,covered=sum(bool(x) for x in winning),options=count,ids=ids)
        return dict(usable=True,options=count,ids=ids,
          mean=sum(pp(w[0]) for w in winning)/15,worst=pp(min(w[0] for w in winning)),
          routes=[dict(eq=pp(v),idx=ix,q=q) for v,q,ix in winning])
    frozen=read('ug232-batches-extended-special-v2.json')['profiles']
    seed={k:tuple(sorted({v for t in p['teams'] for v in t[field]})) for k,p in frozen.items()}
    seed['newUniversal']=indices(base,field)
    seed['newShort']=indices(grid['universal']['short']['idx'],field)
    tested=set(indices(ix,field) for v,_,ix in high if v>V)
    baseline={label:evaluate(ids) for label,ids in seed.items()}
    best=baseline['newUniversal']
    ok=0
    for ids in sorted(tested):
        r=evaluate(ids)
        if not r['usable']:continue
        ok+=1
        if r['mean']>best['mean']+1e-7:best=r
    print(field,'candidate rosters',len(tested),'working',ok,'best',round(best['mean'],5),'fixed',[(k,round(v['mean'],4),v['options']) for k,v in baseline.items()],flush=True)
    # Even the unconstrained per-opening optimum may have ties. Determine
    # the smallest union of prepared IDs (or bodies) attaining every such
    # daily optimum simultaneously. Discarding superset unions is exact.
    unions={frozenset()}
    for j,screen in enumerate(grid['screens']):
        goal=score(screen['revenue']['idx'])
        menus={frozenset(indices(ix,field)) for v,q,ix in high if v==goal and feasible[q]&(1<<j)}
        assert menus
        merged={u|roster for u in unions for roster in menus}
        unions=set()
        for item in sorted(merged,key=len):
            if not any(z<=item for z in unions):unions.add(item)
    unique=min(unions,key=lambda z:(len(z),sorted(z)))
    print(field,'minimum preparation attaining all per-screen maxima',len(unique),flush=True)
    # If 31 slots are allowed, every strictly improving menu must include
    # one of the high-scoring 30-member sets, plus at most one more member.
    # For each such roster, every day uses exactly 30; take the better of all
    # 30-subsets separately for each opening. Different IDs with a shared body
    # may not count as two usable members on the same day.
    @lru_cache(None)
    def menu(ids):
        if field=='ids' and len({native[x] for x in ids})!=30:return ()
        rem=sum(codes[x] for x in ids)
        return tuple((v,feasible[q],q,ix) for q,(v,ix) in cover(rem).items() if q in feasible)
    native={i:b for c in cols for i,b in zip(c['ids'],c['bodyIds'])}
    best31=best;already=set()
    if '--cap31' in sys.argv:
        for ids in tested:
            for extra in codes.keys()-set(ids):
                sup=tuple(sorted(ids+(extra,)))
                if sup in already:continue
                already.add(sup)
                w=[None]*15
                for pos in range(31):
                    for v,flags,q,ix in menu(sup[:pos]+sup[pos+1:]):
                        for i in range(15):
                            if flags&(1<<i) and (w[i] is None or v>w[i][0]):w[i]=(v,q,ix)
                if not all(w):continue
                val=sum(pp(v) for v,q,ix in w)/15
                if val>best31['mean']+1e-7:
                    best31=dict(usable=True,ids=sup,mean=val,worst=pp(min(v for v,q,ix in w)),
                                routes=[dict(eq=pp(v),q=q,idx=ix) for v,q,ix in w])
        print(field,'cap31 examined',len(already),'best',round(best31['mean'],5),flush=True)
    return dict(best=best,tested=len(tested),working=ok,baseline=baseline,minimumUnion=sorted(unique),
                cap31=best31 if '--cap31' in sys.argv else None,cap31Tested=len(already))
out=dict(trainHash=grid['trainHash'],robust=pp(V),highAllocations=sum(v>V for v,q,ix in high),tiedUniversal=sum(v==V for v,q,ix in high),
    highQuotaCount=len(set(q for _,q,_ in high)),nodes=nodes,
    exactForms=within('ids'),sameBodies=within('bodyIds'))
(root/('ug232-opening-prep-r'+tag+'.json')).write_text(json.dumps(out,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
