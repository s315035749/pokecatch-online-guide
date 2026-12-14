"""V4 natural endpoint certification. Uses offline training records only.
Observe that an earlier recall cannot improve cumulative floor reward. Therefore
a finite unconstrained natural optimum reached without an emergency trigger on
ALL training scenarios is also optimal under the deadline, on those scenarios.
The deadline itself is guaranteed only conditional on timely manual action.
"""
import math
from pathlib import Path
from collections import Counter
from itertools import combinations
import json,hashlib,os
os.environ['OMP_NUM_THREADS']='1'
os.environ['OPENBLAS_NUM_THREADS']='1'
import numpy as np
from scipy.optimize import Bounds,LinearConstraint,milp
from ug_wall_data import read,write,load_rounds,fingerprint,keys
from ug_opening_data import special
root=Path(__file__).resolve().parent/'ug-daily-fixtures'
frozen='ug232-openings-v4-frozen.json'
def digest(path):
    return hashlib.sha256((root/path).read_text(encoding='utf-8-sig').encode()).hexdigest()
assert digest(frozen)=='f5e68c3b3c36358d30ad61605c6c09fbc8e964722a789ec1d2ef6ceb27eee5e3'
f=read(frozen)
g=read('ug232-wall-grid-r3-zones.json')
policy=read('ug232-wall-v4-policy.json')
assert digest('ug232-wall-v4-policy.json')=='ce40ae87d1bc77a107ea9670fab1a031d6fbe31244b7d9aa831c95702184fdab'
cols=load_rounds(3,True)
assert len(cols)==278 and cols==g['cols']
assert fingerprint()==f['trainHash']==g['trainHash']=='a93b8b69cabbb4ab202dbd39dcefb3f480400fa06e9c643fa0f1069ed6f42147'
n=len(cols)
# Check 696 exact finite assignments, and the 45,045-state screen-derived filters.
pairs=list(combinations(keys,2))
qmap={tuple(s['q']):s for s in g['sols']}
assert len(qmap)==696 and all(z['solution'] for z in qmap.values())
for q,z in qmap.items():
    s=z['solution'];ix=s['idx']
    assert len(ix)==len(set(ix))==10
    assert len({i for a in ix for i in cols[a]['bodyIds']})==30
    assert all(sum(cols[a]['j']==j for a in ix)==q[j] for j in range(6))
    assert s['gap']<=1e-10 and abs(s['bound']-s['eq'])<1e-5
    assert sum(cols[a]['score'] for a in ix)/8e6==s['eq']
short={q for q,z in qmap.items() if max(z['waves'])<=4}
allq={q for q,z in qmap.items() if max(z['waves'])<=7}
assert len(short)==21 and len(allq)==201
assert short=={q for q,z in qmap.items() if max(q)<=2}
assert allq=={q for q,z in qmap.items() if sum(max(0,v-2) for v in q)<=1}
for i,pair in enumerate(pairs):
    screen=g['screens'][i]
    assert list(pair)==screen['missing']
    assert Counter(z['waves'][i] for z in qmap.values() if z['waves'][i]<99)=={3:1,4:20,5:234,6:60,7:48}
    assert short=={q for q,z in qmap.items() if z['waves'][i]<=4}
    for field,limit in zip(['fast','short','five','six','revenue'],range(3,8)):
        assert screen[field]['eq']==max(z['solution']['eq'] for z in qmap.values() if z['waves'][i]<=limit)
# Verify the two universal optima and true second-best distinct lineup,
# independent of the decomposition into exact quotas.
bodies=sorted({v for x in cols for v in x['bodyIds']})
raw_ids=sorted({v for x in cols for v in x['ids']})
expand=lambda a:np.r_[np.array(a),np.zeros(6)]
objective=-expand([x['score']/8e6 for x in cols])
body_mat=np.array([expand([i in c['bodyIds'] for c in cols]) for i in bodies])
T=np.array([expand([x['j']==j for x in cols]) for j in range(6)])
T[:,n:]=-np.eye(6)
def solve(threes,exclude=None):
    con=[LinearConstraint(body_mat,0,1),LinearConstraint(expand(np.ones(n)),10,10),
         LinearConstraint(T,-np.inf,2),LinearConstraint(np.r_[np.zeros(n),np.ones(6)],0,threes)]
    if exclude is not None:
        con.append(LinearConstraint(expand([int(i in exclude) for i in range(n)]),0,9))
    z=milp(objective,integrality=np.ones(n+6),bounds=Bounds(0,1),constraints=con,
           options={'mip_rel_gap':0.0,'time_limit':60})
    assert z.status==0 and z.mip_gap<=1e-10 and z.x is not None
    ix=[int(i) for i in np.flatnonzero(z.x[:n]>.5)]
    assert len(ix)==10 and len({v for i in ix for v in cols[i]['bodyIds']})==30
    assert not exclude or len(set(ix)&set(exclude))<=9
    score=sum(cols[i]['score'] for i in ix)/8e6
    assert abs(score+z.fun)<1e-5 and abs(score+z.mip_dual_bound)<1e-4
    return dict(idx=ix,trainEq=score,dualBound=-z.mip_dual_bound,mipGap=z.mip_gap)
universal={}
for mode,k in [('short',0),('revenue',1)]:
    target=g['universal'][mode]
    w=solve(k)
    assert w['trainEq']==target['eq']
    alt=solve(k,target['idx'])
    universal[mode]=dict(**w,runnerUp=alt,runnerUpDelta=w['trainEq']-alt['trainEq'])
# Check that all modes were frozen before testing: never change selected cells here.
assert len(f['entries'])==len({x['cell'] for x in f['entries']})==18
lookup={x['cell']:x for x in f['entries']}
for k,c in lookup.items():
    assert all(c[key]==cols[k][key] for key in ['ids','bodyIds','source','j','key'])
    assert 64903 not in c['ids']
branches=routes=0
for name,m in f['modes'].items():
    selected=set()
    assert len(m['routes'])==15
    for i,r in enumerate(m['routes']):
        assert list(pairs[i])==r['missing']
        assert sorted(k for a in r['batches'] for k in a)==sorted(r['cells'])
        assert len(r['cells'])==10
        assert len({u for k in r['cells'] for u in lookup[k]['bodyIds']})==30
        assert len({u for k in r['cells'] for u in lookup[k]['ids']})==30
        assert [sum(lookup[k]['j']==j for k in r['cells']) for j in range(6)]==r['q']
        assert abs(sum(cols[k]['score'] for k in r['cells'])/8e6-r['trainEq'])<1e-6
        selected.update(u for k in r['cells'] for u in lookup[k]['ids'])
        weights=policy['scenarioWeights'][name][i]['weights']
        assert weights==[math.ceil(max(max(cols[k]['sec']) for k in batch)/60) for batch in r['batches']]
        assert sum(weights)+6*len(weights)+15<1380
        if name=='staggered':
            # Interleaving is a separately tested control, not a claim that the
            # complete-collection transition below supports it.
            assert r['q']==[1,2,3,1,0,3] and len(weights)<=7
            assert len(r['batches'])==len(weights)
            assert r['trainEq']==qmap[tuple(r['q'])]['solution']['eq']
            continue
        assert len(r['batches'])==qmap[tuple(r['q'])]['waves'][i]
        if name.startswith('v4-'):
            assert sorted(r['cells'])==g['universal'][name[3:]]['idx']
        if name=='opening-revenue':assert r['trainEq']==g['screens'][i]['revenue']['eq']
        poss=Counter({frozenset(pairs[i]):1})
        for b in r['batches']:
            P={lookup[k]['key'] for k in b}
            assert 1<=len(P)==len(b)<=4
            nxt=Counter()
            for miss,weight in poss.items():
                assert not miss&P
                pool=P if len(P)>=2 else P|set(miss)
                for out in combinations(pool,2):
                    if len(P)>=2 or P<=set(out):nxt[frozenset(out)]+=weight
            poss=nxt
        assert sum(poss.values())==r['verifiedBranches']
        routes+=1;branches+=sum(poss.values())
    assert sorted(selected)==m['requiredIds']
assert routes==75
# Maximum supported six-wave raw slice on the shortest Paris day. Even all
# 278*8 observations fit, including delayed launches of up to one whole minute.
minRunning=(1380-15)//6-6
peak=max(max(c['sec']) for c in cols)/60
assert minRunning==221 and peak<minRunning
timing={}
for name,m in f['modes'].items():
    points=[];protected=[];triggers=[];hybrid=[];minRemaining=[]
    for k,r in enumerate(m['routes']):
        w=policy['scenarioWeights'][name][k]['weights']
        hybrid.append(sum(w)+6*len(w))
        for seed in range(8):
            t=elapsed=hits=0
            for j,b in enumerate(r['batches']):
                left=len(w)-j;remaining=1380-15-t-6*left
                cap=remaining*w[j]//sum(w[j:]) if name=='staggered' else remaining//left
                assert cap>=1
                actual=max(cols[i]['sec'][seed] for i in b)/60
                elapsed+=actual
                minRemaining.append(cap-actual)
                if actual>cap:hits+=1
                t+=6+min(cap,math.ceil(actual))
            assert t<=1365
            points.append(elapsed);protected.append(t);triggers.append(hits)
    assert len(points)==120 and sum(triggers)==0
    timing[name]=dict(count=len(points),meanNaturalWallMin=sum(points)/120,maxNaturalWallMin=max(points),
       naiveDailyMaxMin=max(protected),independentWaveEnvelopeMin=max(hybrid),minMarginMin=min(minRemaining),
       emergencyScenarios=sum(t>0 for t in triggers))
# Relaxing every cave and observation constraint gives a universal training
# ceiling, including any interleaved schedule, but still fixed to 278 cells.
def unrestricted(model):
    A=model['cols']
    ids=sorted({i for c in A for i in c['bodyIds']})
    B=np.asarray([[int(i in c['bodyIds']) for c in A] for i in ids])
    z=milp(objective[:n],integrality=np.ones(n),bounds=Bounds(0,1),
        constraints=[LinearConstraint(B,0,1),LinearConstraint(np.ones(n),10,10)],
        options={'mip_rel_gap':0.0,'time_limit':30})
    assert z.status==0 and z.mip_gap<=1e-10
    ix=[int(i) for i in np.flatnonzero(z.x>.5)]
    assert len(ix)==10 and len({i for k in ix for i in A[k]['bodyIds']})==30
    best=sum(A[i]['score'] for i in ix)/8e6
    assert abs(best+z.mip_dual_bound)<1e-6
    return dict(idx=ix,q=[sum(A[i]['j']==j for i in ix) for j in range(6)],unrestrictedCeiling=best,
                improvementPercent=(best/universal['revenue']['trainEq']-1)*100,mipGap=z.mip_gap)
relax=read('ug232-wall-grid-r3-zones-all.json')
for s in relax['sols']:
    assert s['solution']['gap']<=1e-10
    assert s['solution']['eq']>=qmap[tuple(s['q'])]['solution']['eq']-1e-6
for k in ('short','revenue'):
    assert relax['universal'][k]['idx']==g['universal'][k]['idx']
    assert all(x[k]['eq']==y[k]['eq'] for x,y in zip(g['screens'],relax['screens']))
free=unrestricted(g)
assert unrestricted(relax)==free
both=sorted(set(f['modes']['v4-revenue']['requiredIds'])|set(f['modes']['v4-short']['requiredIds']))
out=dict(schema=4,gameVersion=f['gameVersion'],build=f['build'],frozenLF=digest(frozen),
         trainHash=f['trainHash'],cells=n,forms=len(raw_ids),bodies=len(bodies),special=sorted(special),
         completeBatchRoutes=routes,completeBatchBranches=branches,feasibleQuotas=len(qmap),feasiblePerOpening=363,
         openingQuotaPairs=15*363,universalTargets=len(allq),shortTargets=len(short),universal=universal,
         unionFixedIds=both,unrestricted=free,longestTrainTripMin=peak,minPrimaryServiceMinutes=minRunning,
         timing=timing,policySHA256=digest('ug232-wall-v4-policy.json'))
write('ug232-wall-v4-certificate.json',out)
print(json.dumps(dict(universal=universal,branches=branches,both=len(both),timing=timing,free=free)))
