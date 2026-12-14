"""Universal four-bay certificate. No IO beyond the frozen fixture, no SciPy.
Run: python scripts/verify-ug-waves.py

For the local pinned game bundle, the other checks are:
  node scripts/verify-ug-inputs.mjs --spot    # or --all for all 1,656 VM replays
  python scripts/solve-ug-robust.py --special --corrected # rescore the immutable training rows
  node scripts/export-ug-batches.mjs          # check the UI projection, no writes
To regenerate only the derived output, add --save on the solver, run
  python scripts/ug-daily-batches.py extended-special-v2
then use --write on the export script. Do not refit on replicates 301..316.

Assumption: all four bays idle and showing distinct themes at each decision.
Send all trips in a batch, collect all of them before any refill. A slot can
be selected by its *visible theme*, never by its hidden next field or future ID.
For a single dispatch, the next absent pair is the dispatched theme plus one
of the previously absent pair. For k >= 2, either two of this batch may be
absent next time. These are support sets, not uniform probability assumptions.
"""
from functools import lru_cache
from pathlib import Path
from collections import Counter
from itertools import combinations
import json
M=range(64)
bits=[x.bit_count() for x in M]
pairs=[m for m in M if bits[m]==2]
symbols=[1<<i for i in range(6)]
digits=[11**i for i in range(6)]
take=[sum(n for n,b in zip(digits,symbols) if p&b) for p in M]
opts=[[p for p in range(1,64) if bits[p]<=4 and not p&m] for m in M]
def successor(m,p):
    if bits[p]==1:return [b|p for b in symbols if b&m]
    return [q for q in pairs if q&p==q]
next_mask={(m,p):successor(m,p) for m in pairs for p in opts[m]}
@lru_cache(None)
def positive(t):
    return sum(b for b,d in zip(symbols,digits) if (t//d)%11)
@lru_cache(None)
def adaptive(t,m):
    if not t:return 0
    best=99
    for p in opts[m]:
        if p & ~positive(t):continue
        result=1+max(adaptive(t-take[p],q) for q in next_mask[m,p])
        best=min(best,result)
    return best
@lru_cache(None)
def fixed(t,u):
    if not t:return 0
    # u = union of all possible currently absent pairs. An opening-specific
    # list fixed in advance cannot select a theme missing on any branch.
    best=99
    for p in opts[u]:
        if p & ~positive(t):continue
        after=u|p if bits[p]==1 else p
        best=min(best,1+fixed(t-take[p],after))
    return best
def compositions(n,k):
    if k==1:
        yield (n,)
        return
    for i in range(n+1):
        for tail in compositions(n-i,k-1):yield (i,*tail)
good=Counter();per_open=Counter();total=0
for q in compositions(10,6):
    t=sum(v*d for v,d in zip(q,digits));worst=0
    for m in pairs:
        total+=1
        a=adaptive(t,m);b=fixed(t,m)
        assert a==b,(q,m,a,b)
        if a<99:per_open[m]+=1
        worst=max(worst,a)
    assert (worst<99)==(max(q)<=3 and q.count(3)<=1),q
    assert (worst<=4)==(max(q)<=2),q
    if worst<99:good[worst]+=1
assert total==45045 and good=={4:21,6:180} and set(per_open.values())=={363}
root=Path(__file__).resolve().parent/'ug-daily-fixtures'
doc=json.loads((root/'ug232-batches-extended-special-v2.json').read_text(encoding='utf-8'))
for profile in doc['profiles'].values():
    t=sum(v*d for v,d in zip(profile['q'],digits))
    ids={x['id']:1<<x['j'] for x in profile['teams']}
    verified=set()
    for path in profile['routes']:
        m=sum(1<<doc['themeKeys'].index(k) for k in path['missing'])
        assert len(path['waves'])==adaptive(t,m)
        assert sorted(sum(path['waves'],[]))==list('ABCDEFGHIJ')
        states=Counter({m:1})
        for wave in path['waves']:
            p=sum({ids[x] for x in wave})
            assert bits[p]==len(wave)
            out=Counter()
            for h,n in states.items():
                assert not p&h
                for z in next_mask[h,p]:out[z]+=n
            states=out
        assert sum(states.values())==path['verifiedBranches']
        verified.add(m)
    assert verified==set(pairs)
print('Passed: 45045 states; 21 robust <=4-wave and 180 robust <=6-wave targets; both frozen profiles shortest on all 15 openings.')
