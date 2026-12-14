"""0.6.232 V4: raw natural endpoints for the SAME 278 screened cells.
The legacy 142-minute endpoint is checked for provenance, never optimized.
Reads training seeds only. The sealed V3 inputs and outputs are read-only.
"""
import hashlib,json
import ug_opening_data as v3
from ug_opening_data import keys,write,read
cols=[]
def fingerprint():return hashlib.sha256(json.dumps(cols,sort_keys=True).encode()).hexdigest()
def load_rounds(k=3,independent=True):
    assert k==3 and independent and not cols
    original=v3.load_rounds(k,independent)
    assert len(original)==278 and v3.fingerprint()=='3fa791fe09456723da0ca167d6febd6871071ab415f976b25204b0900e3c74f4'
    raw={}
    for j in range(6):
        for i,t in enumerate(v3.snapshots[0]['teams']):
            raw[j,tuple(t['ids'])]=[s['days'][j]['rows'][i] for s in v3.snapshots]
    for f in ['extra-solver-150','extra-fresh-150','expand-B-r1','expand-B-r2','expand-B-r3','training-profile-v2']:
        data=read('ug232-'+f+'.json')
        assert data['replicates']==list(range(8))
        for c in data['entries']:
            key=c['j'],tuple(c['ids'])
            assert (key in raw)==(f=='training-profile-v2')
            raw[key]=c['rows']
    assert len(raw)==278
    for i,c in enumerate(original):
        rows=raw[c['j'],tuple(c['ids'])]
        for r,z in enumerate(rows):
            assert [c['eq'][r],c['sec'][r],c['floors'][r]]==z[:3]
            assert z[1]==min(8520,z[4]) and z[5]>=z[2] and z[3]>=z[0]
        a={k:v for k,v in c.items() if k not in ['recalls']}
        a.update(eq=[r[3] for r in rows],sec=[r[4] for r in rows],floors=[r[5] for r in rows],
                 score=sum(round(r[3]*1_000_000) for r in rows),meanEq=round(sum(r[3] for r in rows)/8,6),
                 meanMin=round(sum(r[4] for r in rows)/480,4))
        cols.append(a)
    return cols
