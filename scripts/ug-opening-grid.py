"""All first screens and their exact finite team assignments. No site changes.
python scripts/ug-opening-grid.py --round 0
Round 0 is the frozen corrected 165-column matrix. Set --round N to add r1..rN.
"""
import argparse,math,time,os
os.environ['OMP_NUM_THREADS']='1';os.environ['OPENBLAS_NUM_THREADS']='1'
from functools import lru_cache
from itertools import combinations
from collections import Counter
import numpy as np
from scipy.optimize import Bounds,LinearConstraint,milp
from scipy.sparse import csc_matrix
from ug_opening_data import load_rounds,keys,write,fingerprint
ap=argparse.ArgumentParser()
ap.add_argument('--round',type=int,default=0)
ap.add_argument('--zones',action='store_true',help='use independently obtainable form-zone IDs')
ap.add_argument('--sensitivity',choices=('verified','all'))
args=ap.parse_args()
cols=load_rounds(args.round,args.zones)
if args.sensitivity:
    verified={70061,70062,71301,72141,72481,72821,73731,73761,74451}
    for c in cols:c['bodyIds']=[i if args.sensitivity=='all' or i in verified else b for i,b in zip(c['ids'],c['bodyIds'])]
start=time.monotonic()
# A precommitted list can only use themes outside the union U of possible absences.
# After a single, U'=U union P. Otherwise U'=P. This gives identical values to
# full feedback for all 45,045 states as verified independently by verify-ug-waves.py.
pairs=[(1<<i)|(1<<j) for i,j in combinations(range(6),2)]
trans=[[p for p in range(1,64) if p.bit_count()<=4 and p&h==0] for h in range(64)]
digits=[11**i for i in range(6)]
take=[sum(x for i,x in enumerate(digits) if p&(1<<i)) for p in range(64)]
@lru_cache(None)
def positive(t):return sum(1<<i for i,d in enumerate(digits) if (t//d)%11)
@lru_cache(None)
def waves(t,u):
    if not t:return 0
    best=99
    for p in trans[u]:
        if p&~positive(t):continue
        best=min(best,1+waves(t-take[p],p|u if p.bit_count()==1 else p))
    return best
def comp(n,k=6):
    if k==1:
        yield (n,);return
    for i in range(n+1):
        for tail in comp(n-i,k-1):yield (i,*tail)
quota=[]
for q in comp(10):
    t=sum(v*d for v,d in zip(q,digits));ws=[waves(t,h) for h in pairs]
    if min(ws)>=99:continue
    quota.append((q,ws))
assert len(quota)==696 and sum(max(ws)<99 for q,ws in quota)==201
assert all(sum(ws[i]<99 for q,ws in quota)==363 for i in range(15))
n=len(cols);bodies=sorted(set(i for c in cols for i in c['bodyIds']))
c=-np.array([x['score']/8e6 for x in cols])
A=LinearConstraint(csc_matrix(np.array([[int(i in x['bodyIds']) for x in cols] for i in bodies])),0,1)
C=csc_matrix(np.array([[int(j==x['j']) for x in cols] for j in range(6)]))
def exact(q):
    z=milp(c,integrality=np.ones(n),bounds=Bounds(0,1),constraints=[A,LinearConstraint(C,q,q)],
           options={'mip_rel_gap':0.0,'time_limit':60})
    if z.status==2:return None
    assert z.status==0 and z.x is not None and z.mip_gap<=1e-10,(q,z.message)
    ix=[int(i) for i in np.flatnonzero(z.x>.5)]
    assert len(ix)==10 and len(set(i for k in ix for i in cols[k]['bodyIds']))==30
    assert tuple(sum(cols[k]['j']==j for k in ix) for j in range(6))==q
    value=sum(cols[i]['score'] for i in ix)/8e6
    assert abs(value+z.fun)<1e-5 and abs(value+z.mip_dual_bound)<1e-4
    return dict(idx=ix,eq=value,bound=-z.mip_dual_bound,gap=z.mip_gap)
sols=[]
for q,ws in quota:
    sols.append(dict(q=q,waves=ws,solution=exact(q)))
feasible=[z for z in sols if z['solution']]
def front(i,limit):
    offers=[z for z in feasible if (max(z['waves']) if i is None else z['waves'][i])<=limit]
    if not offers:return None
    z=max(offers,key=lambda s:s['solution']['eq'])
    return dict(q=z['q'],n=max(z['waves']) if i is None else z['waves'][i],**z['solution'])
universal={'short':front(None,4),'revenue':front(None,7)}
screens=[]
for i,h in enumerate(pairs):
    miss=[keys[j] for j in range(6) if (1<<j)&h]
    tier={str(k):sum(z['waves'][i]==k for z in sols) for k in range(3,8)}
    assert sum(tier.values())==363 and tier['3']==1 and tier['4']==20
    screens.append(dict(missing=miss,targets=tier,fast=front(i,3),short=front(i,4),five=front(i,5),six=front(i,6),revenue=front(i,7)))
result=dict(round=args.round,distinctZones=args.zones,sensitivity=args.sensitivity,trainHash=fingerprint(),replicates=list(range(8)),keys=keys,
            n=n,cols=cols,sols=sols,universal=universal,screens=screens)
write('ug232-opening-grid-r%d%s.json'%(args.round,('-zones' if args.zones else '')+('-'+args.sensitivity if args.sensitivity else '')),result)
print('count',n,'within-model feasible',len(feasible),'time',round(time.monotonic()-start,3),'s',flush=True)
print('universal',universal)
for name in ('fast','short','five','six','revenue'):
    chosen=[s[name] for s in screens]
    if None in chosen:print(name,'not universally covered');continue
    v=[z['eq'] for z in chosen]
    ids={i for z in chosen for k in z['idx'] for i in cols[k]['ids']}
    bod={i for z in chosen for k in z['idx'] for i in cols[k]['bodyIds']}
    print(name,'mean',round(sum(v)/15,4),'minmax',round(min(v),2),round(max(v),2),'IDs',len(ids),'bodies',len(bod),
          'quotas',Counter(''.join(map(str,z['q'])) for z in chosen))
