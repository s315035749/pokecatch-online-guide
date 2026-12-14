"""Robust across-reset bound, conditional on selecting the daily quota BEFORE dispatch.
No distribution or equal-probability assumption. The four bays are cleared
each batch, all rewards collected before the next reset. For an upper bound
allow up to ten batches AND feedback after each batch, with no deadline.
The score is a fixed training payoff per cell, not an actual loot guarantee.
"""
from functools import lru_cache
from itertools import combinations
from collections import Counter
from pathlib import Path
import json
root=Path(__file__).resolve().parent/'ug-daily-fixtures'
def read(n):return json.loads((root/n).read_text(encoding='utf-8-sig'))
g=read('ug232-opening-grid-r3-zones.json')
f=read('ug232-openings-v3-frozen.json')
assert f['trainHash']==g['trainHash']=='3fa791fe09456723da0ca167d6febd6871071ab415f976b25204b0900e3c74f4'
pairs=[(1<<i)|(1<<j) for i,j in combinations(range(6),2)]
def bits(mask):return tuple(i for i in range(6) if (1<<i)&mask)
def successors(m,p):
    if p.bit_count()>1:return tuple(h for h in pairs if h&p==h)
    return tuple(h for h in pairs if h&p and h&m)
actions={m:[(bits(p),successors(m,p)) for p in range(1,64) if not p&m] for m in pairs}
# Recompute all active-facing decisions; score states with simultaneous
# crystal AND galleries on the first screen (neither is in the absent pair).
high=lambda m:not m&((1<<2)|(1<<5))
def value(model,x):return sum(model['cols'][i]['score'] for i in x['idx'])
SCALE=8_000_000
V=value(g,g['universal']['revenue'])
D=max(value(g,x['revenue']) for x in g['screens'])-V
assert D>0
def h(m):return D if high(m) else 0
@lru_cache(None)
def dp(q,m):
    # -1: impossible to guarantee completion; 0: feasible but not guaranteed high next day;
    # 1: there exists a batch strategy forcing a next-day high screen for every draw.
    if not any(q):return int(high(m))
    z=-1
    for P,out in actions[m]:
        if any(not q[j] for j in P):continue
        rest=tuple(v-int(j in P) for j,v in enumerate(q))
        z=max(z,min(dp(rest,t) for t in out))
        if z==1:return z
    return z

def upper(model):
    rows=[];active=0;checked=0;equalities=0
    seen=Counter()
    for e in model['sols']:
        q=tuple(e['q'])
        w=value(model,e['solution'])
        vals=[]
        for i,m in enumerate(pairs):
            z=dp(q,m);vals.append(z)
            assert (z>=0)==(e['waves'][i]<99)
            if z<0:continue
            # For any strategy, the adversarial transition yields at most
            # W(q)+D*dp(q,m); telescoping the potential gives n*V+h(m0).
            slack=V+h(m)-(w+D*z)
            assert slack>=0,(m,q,w,z,slack)
            if not slack:equalities+=1
            seen[m]+=1;checked+=1
            if w>V-D:active+=1
        if w>V-D:rows.append(dict(q=q,eq=w/SCALE,delta=(w-V)/SCALE,terminalGuarantees=vals))
    assert all(seen[m]==363 for m in pairs) and checked==5445
    return dict(testCount=checked,tight=equalities,activeCases=active,activeQuotas=sorted(rows,key=lambda r:-r['eq']))
# Verify also the upper model allowing one independently acquired body per actual ID.
relax=read('ug232-opening-grid-r3-zones-all.json')
modes={}
for label in ('r3-short','r3-revenue','prepared-31','opening-revenue'):
    transitions=[]
    for m,r in zip(pairs,f['modes'][label]['routes']):
        reached={m}
        for batch in r['batches']:
            P=sum(1<<g['cols'][i]['j'] for i in batch)
            assert all(not P&x for x in reached)
            reached=set(t for x in reached for t in successors(x,P))
        transitions.append(dict(missing=r['missing'],q=r['q'],
          nextMissing=[[g['keys'][i] for i in bits(x)] for x in sorted(reached)],canReachHigh=any(map(high,reached))))
    modes[label]=transitions
for label in ('prepared-31','opening-revenue'):
    assert not any(r['canReachHigh'] for r in modes[label])
    assert all(r['cells']==b['cells'] for r,b in zip(f['modes'][label]['routes'],f['modes']['r3-revenue']['routes'])
               if {'crystal','galleries'}&set(r['missing']))
proof=dict(schema=3,trainHash=f['trainHash'],themeKeys=g['keys'],nextStateCarriedThroughReset=True,
    proofScope='Fixed daily target, arbitrary intraday feedback after complete batches, adversarial next pair over native support. Not a stochastic expectation or a claim about every game roster.',
    upperBound='Sum of n daily training values in worst case <= n*V + h(start); h=D if both crystal and galleries are shown at opening, else 0. V is attained by the universal 30-form fixed roster.',
    V=V/SCALE,D=D/SCALE,openingOrder=[[g['keys'][i] for i in bits(m)] for m in pairs],
    conservative=upper(g),distinctIdRelaxation=upper(relax),frozenTransitions=modes)
(root/'ug232-overday-v3-certificate.json').write_text(json.dumps(proof,indent=2)+'\n',encoding='utf-8')
print(json.dumps(dict(V=V/SCALE,D=D/SCALE,tested=proof['conservative']['testCount'],
    active=len(proof['conservative']['activeQuotas']),nDP=dp.cache_info().currsize,
    canReachHigh={k:sum(t['canReachHigh'] for t in rows) for k,rows in modes.items()})))
