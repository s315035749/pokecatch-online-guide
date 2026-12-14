"""V4 pre-holdout freeze. Natural endpoints, no standard recall.
Time is sum of per-wave maxima. Reserve a real deadline relative to the first
departure and Paris reset. Early completion feeds the next wave's allowance.
"""
from itertools import permutations,product
import re
from pathlib import Path
from itertools import combinations
from functools import lru_cache
from collections import Counter
import json,math,sys,hashlib
root=Path(__file__).resolve().parent/'ug-daily-fixtures'
def read(n):return json.loads((root/n).read_text(encoding='utf-8-sig'))
grid=read('ug232-wall-grid-r3-zones.json')
old=read('ug232-openings-v3-frozen.json')
cols=grid['cols']
keys=['flooded','volcanic','crystal','dark','ancient','galleries']
pairs=[(1<<i)|(1<<j) for i,j in combinations(range(6),2)]
def indices(n):return [i for i in range(n.bit_length()) if n&(1<<i)]
def transitions(m,p):
    if p.bit_count()==1:return [p|(1<<i) for i in indices(m)]
    return [q for q in pairs if q&p==q]

def compile_profile(z,only=None):
    teams=[dict(t,id=chr(65+i),fromFloor=150) for i,t in enumerate(z['teams'])]
    assert len({i for t in teams for i in t['bodyIds']})==30
    assert [sum(1 for t in teams if t['j']==j) for j in range(6)]==z['q']
    wave={}
    for b in range(1,1<<10):
        if b.bit_count()>4:continue
        ix=indices(b)
        p=sum({1<<teams[i]['j'] for i in ix})
        if p.bit_count()!=b.bit_count():continue
        durations=[max(round(teams[i]['sec'][r]*1000) for i in ix) for r in range(8)]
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
        routes.append(dict(missing=[keys[i] for i in indices(m)],waves=waves,
                           trainWallMin=c/480000,verifiedBranches=sum(paths.values())))
    return {**z,'teams':teams,'routes':routes,'waveCounts':dict(Counter(len(r['waves']) for r in routes))}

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
           verifiedBranches=route['verifiedBranches']))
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
for k in ['revenue','short']:
    add_mode('v4-'+k,[grid['universal'][k]]*15)
add_mode('opening-revenue',[s['revenue'] for s in grid['screens']])
# V3 cohorts: preserve their actual deployed route and team order. Compare both
# natural and legacy-142 endpoints on the same never-before-seen validation seeds.
for k in ['revenue','short']:
    a=old['modes']['r3-'+k]
    routes=[]
    for r in a['routes']:
        ix=r['cells'];all_used.update(ix)
        routes.append(dict(missing=r['missing'],q=r['q'],cells=ix,batches=r['batches'],
                       verifiedBranches=r['verifiedBranches'],trainEq=sum(cols[i]['score'] for i in ix)/8e6))
    name='v3-'+k
    modes[name]={**a,'name':name,'routes':routes}
# Advanced control only: a previously verified native staggered 123103 schedule.
# Consecutive + entries mean one simultaneous wave. - means collect only that
# designated completed trip. Any other completed trips stay in their occupied bay.
special={
'12':'+5+0-0-5+2+1-1+3-2+5-5+2-2+5-3-5+1+2',
'15':'+2+0-0-2+5+1-1+3-5+2-2+5-3-5+1+2-1-2+5',
'23':'+5+1-1+0-5+2-2+5-0-5+2+1-1-2+3+5-3-5+2',
'25':'+1+0-0-1+2+3-2+5-5+2-2+5-3-5+1+2-1-2+5',
'35':'+2+1-1+0-2+5-5+2-0-2+5+1-1-5+2+3-2-3+5',
'02':'+5+1-1+3-5+2-2+5-3-5+2+0-0-2+1+5-1-5+2',
'05':'+2+1-1+3-2+5-5+2-2+5-3-5+0+1-0-1+2+5'}
# Explicit release order verified in the native UI.
special['24']=special['23'];special['45']=special['35']
common='+2+5-2-5+0+1-0-1+2+5-2-5+1+3-1-3+2+5'
def stats(batches):
    elapsed=[];worst=[];triggers=0
    for r in range(8):
        t=0;flt=0
        for bno,b in enumerate(batches):
            n=len(batches)-bno
            L=(1380-15-t)//n-5
            a=max(cols[k]['sec'][r] for k in b)/60
            flt+=a
            # One minute of possible stagger inside a launch, plus five
            # minutes after the last finisher/recall for all actions.
            if 1+a>L:triggers+=1
            t+=min(1+math.ceil(a),L)+5
        elapsed.append(flt);worst.append(t)
    return triggers,sum(elapsed)/8,max(elapsed),max(worst)
x=next(z for z in grid['sols'] if z['q']==[1,2,3,1,0,3])
ix=sorted(x['solution']['idx'],key=lambda k:(cols[k]['j'],-cols[k]['score']))
all_used.update(ix)
groups=[[k for k in ix if cols[k]['j']==j] for j in range(6)]
adv=[]
for m,screen in zip(pairs,grid['screens']):
    p=''.join(map(str,indices(m)))
    code=special.get(p,common)
    tokens=re.findall(r'(?:[+]\d)+|(?:[-]\d)+',code)
    order=[[int(v) for v in t[1::2]] for t in tokens if t[0]=='+']
    def permuted():
        for perm in product(*(permutations(g) for g in groups)):
            z=[iter(v) for v in perm];batches=[[next(z[j]) for j in b] for b in order]
            assert sorted(k for b in batches for k in b)==sorted(ix)
            yield stats(batches),batches
    summary,batches=min(permuted())
    adv.append(dict(missing=screen['missing'],q=x['q'],cells=ix,batches=batches,
        trainEq=x['solution']['eq'],ops=code))
modes['staggered']={'name':'staggered','routes':adv,'forms':30,'bodies':30,
    'requiredIds':sorted({i for k in ix for i in cols[k]['ids']}),
    'requiredBodies':sorted({i for k in ix for i in cols[k]['bodyIds']}),
    'dailyIds':30,'comboCount':10,'distinctDayLists':1}
for name,m in modes.items():
    a=m['routes'];assert len(a)==15
    for r in a:
        ids=r['cells'];assert len(set(ids))==10
        assert len({i for k in ids for i in cols[k]['bodyIds']})==30
        assert len({i for k in ids for i in cols[k]['ids']})==30
        assert sorted(ids)==sorted(k for b in r['batches'] for k in b)
        s=stats(r['batches'])
        r.update(trainTriggered=s[0],trainWallMin=s[1],trainMaxWallMin=s[2],trainConservativeMin=s[3])
    v=[r['trainEq'] for r in a]
    m.update(meanTrainEq=sum(v)/15,minTrainEq=min(v),maxTrainEq=max(v),
       minWaves=min(len(r['batches']) for r in a),maxWaves=max(len(r['batches']) for r in a))
    print(name,round(m['meanTrainEq'],3),'Mean/max wall',round(sum(r['trainWallMin'] for r in a)/15,2),round(max(r['trainMaxWallMin'] for r in a),2),'triggers',sum(r['trainTriggered'] for r in a))
    if name.startswith('v4-') or name=='opening-revenue':assert not any(r['trainTriggered'] for r in a)
entries=[]
for k in sorted(all_used):
    c=cols[k]
    entries.append(dict(cell=k,j=c['j'],ids=c['ids'],key=c['key'],bodyIds=c['bodyIds'],namesZh=c['names'],
                        trainEq=c['meanEq'],trainMin=c['meanMin'],source=c['source']))
assert len({(c['j'],tuple(sorted(c['ids']))) for c in entries})==len(entries)
out=dict(schema=4,gameVersion='0.6.232',build='5c4243f096',keys=keys,
  trainHash=grid['trainHash'],candidateCount=278,replicates=list(range(8)),start=150,
  slots=4,maxTrips=10,nonShiny=[64903],openingSets=15,feasiblePerOpening=363,universalTargets=201,
  timing=dict(objective='natural',elapsed='sum(max(seconds per trip in each wave))',
    reset='Europe/Paris',absoluteMinutes=1440,endMargin=15,launchAllowance=1,
    collectAllowance=5,commonWaveDeadline='now + floor((min(firstStart+1440, reset)-15-now) / wavesLeft) - 5',
    manualEmergencyOnly=True),
  entries=entries,modes=modes)
blob=json.dumps(out,ensure_ascii=False,separators=(',',':'))+'\n'
final=root/'ug232-openings-v4-frozen.json'
if final.exists():assert final.read_text(encoding='utf-8')==blob,'Never overwrite a sealed manifest'
else:final.write_bytes(blob.encode())
print(len(entries),'SHA256',hashlib.sha256(blob.encode()).hexdigest(),grid['trainHash'])
