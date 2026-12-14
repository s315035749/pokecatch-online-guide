"""Create a pre-holdout manifest. Does not read any holdout or modify the site.
python scripts/ug-opening-freeze.py N [--freeze]
N identifies the latest completed expansion round. Always use independently
verified zone identities. The final manifest is immutable once written.
"""
from pathlib import Path
from itertools import combinations
from functools import lru_cache
from collections import Counter
import json,math,sys,hashlib
root=Path(__file__).resolve().parent/'ug-daily-fixtures'
def read(n):return json.loads((root/n).read_text(encoding='utf-8-sig'))
def get(r,kind='grid'):return read('ug232-opening-'+kind+'-r'+str(r)+('-zones' if r else '')+'.json')
n=int(sys.argv[1])
grid=get(n)
prep=get(n,'prep')
assert prep['trainHash']==grid['trainHash']
cols=grid['cols']
keys=['flooded','volcanic','crystal','dark','ancient','galleries']
pairs=[(1<<i)|(1<<j) for i,j in combinations(range(6),2)]
def indices(n):return [i for i in range(n.bit_length()) if n&(1<<i)]
def transitions(m,p):
    if p.bit_count()==1:return [p|(1<<i) for i in indices(m)]
    return [q for q in pairs if q&p==q]

def compile_profile(z,only=None):
    teams=[dict(t,id=chr(65+i),fromFloor=150,capMin=142) for i,t in enumerate(z['teams'])]
    assert len({i for t in teams for i in t['bodyIds']})==30
    assert [sum(1 for t in teams if t['j']==j) for j in range(6)]==z['q']
    wave={}
    for b in range(1,1<<10):
        if b.bit_count()>4:continue
        ix=indices(b)
        p=sum({1<<teams[i]['j'] for i in ix})
        if p.bit_count()!=b.bit_count():continue
        durations=[max(math.ceil(teams[i]['sec'][r]/60) for i in ix) for r in range(8)]
        wave[b]=(p,sum(durations))
    @lru_cache(None)
    def best(rem,blocked):
        # U=union of all still possible missing pairs. For a fixed future list,
        # ignoring observations after opening, an action is safe iff P & U == 0.
        # Single: U' = U | P. Other sizes: U' = P. Exact, not a random forecast.
        if not rem:return 0,0,()
        result=99,10**9,()
        available=sum(1<<i for i in indices(rem) if not (blocked & (1<<teams[i]['j'])))
        b=available
        while b:
            if b in wave:
                p,d=wave[b]
                nxt=blocked|p if p.bit_count()==1 else p
                n,c,sub=best(rem^b,nxt)
                trial=n+1,c+d,(b,)+sub
                if trial<result:result=trial
            b=(b-1)&available
        return result
    routes=[]
    for m in (pairs if only is None else [pairs[only]]):
        n,c,schedule=best(1023,m)
        assert n<=7 and (max(z['q'])>2 or n<=4)
        assert n==len(schedule)
        # Independently replay every branch, not just the uncertainty union.
        paths=Counter({m:1})
        waves=[]
        for b in schedule:
            p,_=wave[b]
            nxt=Counter()
            for missing,count in paths.items():
                assert not p&missing
                for q in transitions(missing,p):nxt[q]+=count
            assert nxt
            paths=nxt
            waves.append([teams[i]['id'] for i in indices(b)])
        assert sorted(t for batch in waves for t in batch)==list('ABCDEFGHIJ')
        routes.append(dict(missing=[keys[i] for i in indices(m)],waves=waves,maxWallMin=142*n,
                           trainWallMin=c/8,verifiedBranches=sum(paths.values())))
    return {**z,'teams':teams,'routes':routes,'waveCounts':dict(Counter(len(r['waves']) for r in routes)),
           'maxWallMin':max(r['maxWallMin'] for r in routes)}

modes={}
all_used=set()
def add_mode(name,items):
    grants=set()
    prep_ids=set();prep_bodies=set()
    routes=[]
    for i,x in enumerate(items):
        ids=sorted(x['idx'],key=lambda k:(cols[k]['j'],-cols[k]['score']))
        grants.update(ids)
        for k in ids:
            prep_ids.update(cols[k]['ids'])
            prep_bodies.update(cols[k]['bodyIds'])
        z=compile_profile(dict(q=x['q'],teams=[cols[k] for k in ids]),i)
        route=z['routes'][0]
        assert route['missing']==grid['screens'][i]['missing']
        # Use cell references, not temporary per-route letters, for all computations.
        batches=[[ids[ord(t)-65] for t in w] for w in route['waves']]
        assert len(set(k for w in batches for k in w))==10
        assert abs(sum(cols[k]['score'] for k in ids)/8e6-x['eq'])<1e-5
        routes.append(dict(missing=route['missing'],q=x['q'],cells=ids,
           batches=batches,trainEq=x['eq'],trainWallMin=route['trainWallMin'],
           maxWallMin=route['maxWallMin'],verifiedBranches=route['verifiedBranches']))
    assert len(routes)==15
    all_used.update(grants)
    eq=[r['trainEq'] for r in routes]
    obj=dict(name=name,requiredIds=sorted(prep_ids),requiredBodies=sorted(prep_bodies),
      dailyIds=30,forms=len(prep_ids),bodies=len(prep_bodies),comboCount=len(grants),
      distinctDayLists=len(set(tuple(x['cells']) for x in routes)),meanTrainEq=sum(eq)/len(eq),
      minTrainEq=min(eq),maxTrainEq=max(eq),minWaves=min(len(x['batches']) for x in routes),
      maxWaves=max(len(x['batches']) for x in routes),routes=routes)
    modes[name]=obj
    print(name,'cells',len(grants),'prepared',len(prep_ids),'mean',round(obj['meanTrainEq'],2),
          'waves',obj['minWaves'],obj['maxWaves'],flush=True)
for r in range(n+1):
    g=get(r)
    for key in ('short','revenue'):
        x=g['universal'][key]
        for k in x['idx']:
            for field in ('j','ids','score'):assert g['cols'][k][field]==cols[k][field]
        add_mode('r%d-%s'%(r,key),[x]*15)
for key in ('fast','five','six','revenue'):
    add_mode('opening-'+key,[s[key] for s in grid['screens']])
p=prep['exactForms']
add_mode('prepared-30',p['best']['routes'])
if p.get('cap31'):add_mode('prepared-31',p['cap31']['routes'])
for k in ('fourWaves','allRobust'):add_mode('existing-'+k,p['baseline'][k]['routes'])
if (root/('ug232-opening-rigid-r%d-zones.json'%n)).exists():
    rigid=read('ug232-opening-rigid-r%d-zones.json'%n)
    if rigid['status']==0 and rigid['mipGap']<1e-10:
        assert rigid['trainHash']==grid['trainHash']
        add_mode('fast-prepared-30',rigid['routes'])
entries=[]
for k in sorted(all_used):
    c=cols[k]
    entries.append(dict(cell=k,j=c['j'],ids=c['ids'],key=c['key'],bodyIds=c['bodyIds'],namesZh=c['names'],
                        trainEq=c['meanEq'],trainMin=c['meanMin'],source=c['source']))
assert len({(c['j'],tuple(sorted(c['ids']))) for c in entries})==len(entries)
out=dict(schema=3,gameVersion='0.6.232',build='5c4243f096',round=n,keys=keys,
  trainHash=grid['trainHash'],candidateCount=grid['n'],replicates=list(range(8)),
  start=150,capSec=8520,slots=4,maxTrips=10,budgetMin=1420,nonShiny=[64903],
  openingSets=15,feasiblePerOpening=363,universalTargets=201,
  scope='Four visible idle bays; no refill until all trips in the current batch are collected.',
  entries=entries,modes=modes)
blob=json.dumps(out,ensure_ascii=False,separators=(',',':'))+'\n'
(root/('ug232-openings-v3-r%d.json'%n)).write_text(blob,encoding='utf-8')
print('Sample manifest',len(entries),'cells fingerprint',hashlib.sha256(blob.encode()).hexdigest())
if '--freeze' in sys.argv:
    final=root/'ug232-openings-v3-frozen.json'
    if final.exists():assert final.read_text(encoding='utf-8')==blob,'Not overwriting an existing holdout manifest'
    else:final.write_text(blob,encoding='utf-8')
