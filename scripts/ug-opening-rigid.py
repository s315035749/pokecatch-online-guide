"""Shared preparation frontier: minimum three waves on every opening with a common
roster of exactly 30 forms prepared. Solve all 15 prescribed opening quotas jointly.
Usage: python -B scripts/ug-opening-rigid.py <round>-zones [time_limit_s]
"""
import os,sys,json,time
os.environ['OMP_NUM_THREADS']='1';os.environ['OPENBLAS_NUM_THREADS']='1'
from pathlib import Path
import numpy as np
from scipy.optimize import milp,Bounds,LinearConstraint
from scipy.sparse import csc_matrix,hstack,vstack,eye,kron
root=Path(__file__).resolve().parent/'ug-daily-fixtures'
tag=sys.argv[1]
assert tag.replace('-','').isalnum()
grid=json.loads((root/('ug232-opening-grid-r'+tag+'.json')).read_text(encoding='utf-8'))
cols=grid['cols'];n=len(cols);D=15
ids=sorted({i for c in cols for i in c['ids']});N=len(ids)
base={i:b for c in cols for i,b in zip(c['ids'],c['bodyIds'])}
bodies=sorted(set(base.values()))
Z=csc_matrix(np.array([[int(base[i]==b) for i in ids] for b in bodies]))
U=csc_matrix(np.array([[int(i in c['ids']) for c in cols] for i in ids]))
T=csc_matrix(np.array([[int(j==c['j']) for c in cols] for j in range(6)]))
B=hstack([csc_matrix((len(bodies),D*n)),Z],format='csc')
E=hstack([kron(eye(D),U),-kron(np.ones((D,1)),eye(N))],format='csc')
F=hstack([kron(eye(D),T),csc_matrix((6*D,N))],format='csc')
q=np.concatenate([s['fast']['q'] for s in grid['screens']])
c=np.r_[np.tile([-r['score']/8e6 for r in cols],D),np.zeros(N)]
constraint=[LinearConstraint(B,0,1),LinearConstraint(E,0,0),LinearConstraint(F,q,q)]
t=time.monotonic()
res=milp(c,integrality=np.ones(len(c)),bounds=Bounds(0,1),constraints=constraint,
    options={'mip_rel_gap':0.0,'time_limit':float(sys.argv[2]) if len(sys.argv)>2 else 90})
assert res.x is not None,res.message
prep=[i for v,i in zip(res.x[-N:],ids) if v>.5]
assert len(prep)==30 and len({base[i] for i in prep})==30
routes=[]
for d in range(D):
    ix=[int(i) for i in np.flatnonzero(res.x[d*n:(d+1)*n]>.5)]
    assert len(ix)==10 and sorted(i for k in ix for i in cols[k]['ids'])==prep
    target=[sum(cols[k]['j']==j for k in ix) for j in range(6)]
    assert target==grid['screens'][d]['fast']['q']
    routes.append(dict(q=target,idx=ix,eq=sum(cols[k]['score'] for k in ix)/8e6))
score=sum(c['eq'] for c in routes)/D
ub=-res.mip_dual_bound/D
assert abs(score+res.fun/D)<1e-4
sol=dict(trainHash=grid['trainHash'],status=res.status,roster=prep,meanEq=score,
      freeMeanEq=sum(r['fast']['eq'] for r in grid['screens'])/D,
      dualBound=ub,mipGap=res.mip_gap,routes=routes,
      cells=sorted({i for x in routes for i in x['idx']}),nodes=int(res.mip_node_count))
print('Three waves common 30',score,'unrestricted',sol['freeMeanEq'],'upper',ub,'gap',res.mip_gap,
      'cells',len(sol['cells']),'nodes',res.mip_node_count,'sec',round(time.monotonic()-t,2))
(root/('ug232-opening-rigid-r'+tag+'.json')).write_text(json.dumps(sol,indent=2)+'\n',encoding='utf-8')
