"""Pinned eight-replicate v2 matrix plus explicitly named expansion rounds.
python scripts/ug-opening-grid.py --round 0
This module does not read any validation outcome or current account.
"""
from pathlib import Path
import json,hashlib
root=Path(__file__).resolve().parent/'ug-daily-fixtures'
special={71501,71502,73821,73831,73841,64601,64602}
keys=['flooded','volcanic','crystal','dark','ancient','galleries']
def read(name):
    with (root/name).open(encoding='utf-8-sig') as f:return json.load(f)
def check(d):
    assert d['build']=='5c4243f096' and d['gameVersion']=='0.6.232' and d['start']==150 and d['capSec']==8520 and d['keys']==keys
def write(name,d):
    (root/name).write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
snapshots=[read('ug232-150-%03d.json'%r) for r in range(8)]
members=read('ug232-eligibility.json')
assert members['build']=='5c4243f096'
dex=members['mons']
def body(i):
    return i if i in special else dex[str(i)]['base']
patch=read('ug232-training-profile-v2.json')
check(patch)
assert patch['replicates']==list(range(8)) and patch['nonShiny']==[64903]
replacement={(t['j'],tuple(t['ids'])):t['rows'] for t in patch['entries']}
consumed=set()
seen=set()
cols=[]
def add(j,ids,samples,source,token=None):
    if not source.startswith('ug232-expand-B-') and set(ids).intersection(patch['nonShiny']):
        key=(j,tuple(ids))
        assert key in replacement,('Missing repair',key)
        samples=replacement[key]
        consumed.add(key)
    body_ids=list(map(body,ids))
    if len(set(body_ids))<3:return
    assert len(ids)==3 and len(set(ids))==3 and 0<=j<6
    assert len(samples)==8 and all(0<r[1]<=8520 and 0<=r[0] and 149<=r[2]<=1000 for r in samples)
    idx=str(j)+':'+','.join(map(str,sorted(ids)))
    if idx in seen:return
    assert '/'.join(map(str,sorted(ids))) in members['validTeams']
    seen.add(idx)
    cols.append(dict(j=j,key=keys[j],ids=ids,bodyIds=body_ids,names=[dex[str(i)]['name'] for i in ids],
        source=source,letter=token,score=sum(round(r[0]*1_000_000) for r in samples),meanEq=round(sum(r[0] for r in samples)/8,6),
        meanMin=round(sum(r[1] for r in samples)/480,4),recalls=sum(int(r[4]>8520) for r in samples),
        floors=[r[2] for r in samples],sec=[r[1] for r in samples],eq=[r[0] for r in samples]))
for r,s in enumerate(snapshots):
    check(s)
    assert s['teams']==snapshots[0]['teams'] and s['r']==r
    for j,theme in enumerate(s['days']):
        assert theme['theme']==keys[j] and theme['seed']==((982317+r*131+j*17)*0x9e3779b1+1347249)&0xffffffff
for j in range(6):
    for i,t in enumerate(snapshots[0]['teams']):add(j,t['ids'],[s['days'][j]['rows'][i] for s in snapshots],'core',t['id'])
for path in sorted(root.glob('ug232-extra-*-150.json')):
    d=read(path);check(d)
    assert d['replicates']==list(range(8))
    for c in d['entries']:add(c['j'],c['ids'],c['rows'],path.stem)
assert len(consumed)==9 and len(cols)==165
def fingerprint():
    return hashlib.sha256(json.dumps(cols,sort_keys=True).encode()).hexdigest()
assert fingerprint()=='9ce111def7a2dac3a1c389914870998900313f1883b31751b5a6c1f7804ae050'
def load_rounds(k,independent=False):
    if independent:
        special.update([48701,64501,72001,64903,73801,73811,77191])
        for c in cols:c["bodyIds"]=list(map(body,c["ids"]))
    if not k:return cols
    proof=read('ug232-expansion-eligibility.json')
    assert proof['build']=='5c4243f096'
    dex.update(proof['mons'])
    members['validTeams'].extend(proof['validTeams'])
    for n in range(1,k+1):
        path='ug232-expand-B-r%d'%n
        d=read(path+'.json')
        check(d);assert d['replicates']==list(range(8))
        for t in d['entries']:
            if 64903 in t['ids']:
                assert 64903 in d.get('nonShiny',[]) or 64903 in t.get('nonShiny',[])
            add(t['j'],t['ids'],t['rows'],path)
    return cols
