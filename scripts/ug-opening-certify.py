"""V3 precommitted-plan audit. All inputs are offline training data.
python -B scripts/ug-opening-certify.py
First run ug-opening-grid for round 3 --zones and both sensitivity tests, plus
ug-opening-prep 3-zones --cap31, ug-opening-rigid 3-zones and ug-opening-freeze 3.
"""
from pathlib import Path
from collections import Counter
from itertools import combinations
import json,hashlib,os
os.environ['OMP_NUM_THREADS']='1'
os.environ['OPENBLAS_NUM_THREADS']='1'
import numpy as np
from scipy.optimize import Bounds,LinearConstraint,milp
from ug_opening_data import read,write,special,load_rounds,fingerprint,keys
root=Path(__file__).resolve().parent/'ug-daily-fixtures'
frozen='ug232-openings-v3-frozen.json'
def digest(path):
    return hashlib.sha256((root/path).read_text(encoding='utf-8-sig').encode()).hexdigest()
assert digest(frozen)=='8bdbe611b588b5f9e267f8fab11824d5fe1a95de947935043b94678e58762aec'
f=read(frozen)
g=read('ug232-opening-grid-r3-zones.json')
prep=read('ug232-opening-prep-r3-zones.json')
rigid=read('ug232-opening-rigid-r3-zones.json')
cols=load_rounds(3,True)
assert len(cols)==278 and cols==g['cols']
assert fingerprint()==f['trainHash']==g['trainHash']==prep['trainHash']==rigid['trainHash']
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
assert len(f['entries'])==len({x['cell'] for x in f['entries']})==45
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
        q=tuple(r['q'])
        assert qmap[q]['waves'][i]==len(r['batches'])
        assert r['maxWallMin']==142*len(r['batches'])<=994 and f['budgetMin']==1420
        if name in ['r3-short','r3-revenue']:
            assert r['trainEq']==universal[name[3:]]['trainEq']
            assert sorted(r['cells'])==g['universal'][name[3:]]['idx']
        if name.startswith('opening-'):
            assert r['trainEq']==g['screens'][i][name[8:]]['eq']
        if name in ('opening-revenue','prepared-31'):
            assert q==((1,2,3,1,0,3) if not {'crystal','galleries'}&set(r['missing']) else (2,2,3,1,0,2))
        # Independent set-valued transitions over actual absent pairs.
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
assert branches==3167 and routes==255
p=prep['exactForms'];m=f['modes']
assert p['best']['mean']==m['prepared-30']['meanTrainEq'] and p['cap31']['mean']==m['prepared-31']['meanTrainEq']
assert len(p['minimumUnion'])==m['opening-revenue']['forms']==32
assert rigid['status']==0 and rigid['mipGap']<=1e-10
assert rigid['meanEq']==m['fast-prepared-30']['meanTrainEq']
assert all(r['cells']==m['r3-revenue']['routes'][0]['cells'] for r in m['prepared-30']['routes'])
both=sorted(set(m['r3-short']['requiredIds'])|set(m['r3-revenue']['requiredIds']))
assert len(both)==33
sensitivity={}
for variant in ['verified','all']:
    other=read('ug232-opening-grid-r3-zones-'+variant+'.json')
    assert other['sensitivity']==variant and other['n']==n
    assert len(other['sols'])==696
    for z in other['sols']:
        assert z['solution']['gap']<=1e-10 and z['solution']['eq']>=qmap[tuple(z['q'])]['solution']['eq']-1e-6
    for mode in ('short','revenue'):
        assert g['universal'][mode]['idx']==other['universal'][mode]['idx']
    same=sum(a[mode]['eq']==b[mode]['eq'] for a,b in zip(g['screens'],other['screens']) for mode in ['fast','short','five','six','revenue'])
    assert same==75
    sensitivity[variant]=dict(trainHash=other['trainHash'],identicalScreenFrontiers=same,
           improvedQuotaCount=sum(z['solution']['eq']>qmap[tuple(z['q'])]['solution']['eq']+1e-6 for z in other['sols']))
out=dict(schema=3,gameVersion=f['gameVersion'],build=f['build'],frozenLF=digest(frozen),
         trainHash=f['trainHash'],cells=n,forms=len(raw_ids),bodies=len(bodies),special=sorted(special),
         routes=routes,branches=branches,feasibleQuotas=len(qmap),feasiblePerOpening=363,openingQuotaPairs=15*363,
         universalTargets=len(allq),shortTargets=len(short),universal=universal,unionFixedIds=both,
         minimumPreparedForOpeningOptimum=len(p['minimumUnion']),sensitivity=sensitivity)
write('ug232-opening-v3-certificate.json',out)
print(json.dumps(out))
