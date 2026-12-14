"""Independent unrestricted daily ceiling and stronger adaptive overday certificate.
For nonnegative integer prices p_b and unit=max_i (w_i - sum_{b in i} p_b),
ten disjoint cells have payoff 10*unit + sum_b p_b, minus prices of unused
bodies and all selected reduced costs. Each subtraction is nonnegative. LP is
used only to suggest prices. Then an exhaustive integer branch search enumerates
all allocations >= V-D. Each branch either leaves a body unused or chooses the
unique cell covering it. The same ceiling is cross-checked with a separate MILP.
"""
from pathlib import Path
import numpy as np
import json
from scipy.optimize import milp,linprog,Bounds,LinearConstraint
from scipy.sparse import csc_matrix
from itertools import combinations
from functools import lru_cache
root=Path(__file__).resolve().parent/'ug-daily-fixtures'
def read(k):return json.loads((root/k).read_text(encoding='utf8'))
basis=read('ug232-overday-v3-certificate.json')
SC=8_000_000
V=round(basis['V']*SC);D=round(basis['D']*SC);T=V-D
assert V==733320004454 and D==1605162913
report={}
for s in ('','-all'):
 g=read('ug232-opening-grid-r3-zones'+s+'.json')
 cols=g['cols'];n=len(cols)
 R=sorted({i for c in cols for i in c['bodyIds']})
 A=np.array([[int(i in c['bodyIds']) for c in cols] for i in R])
 w=np.array([c['score']/8e6 for c in cols])
 z=linprog(-w,A_ub=A,b_ub=np.ones(len(R)),A_eq=np.ones((1,n)),b_eq=[10],bounds=(0,None))
 p=-z.ineqlin.marginals
 assert z.success
 # Keep every subsequent bound in the original integer score units.
 scores=[c['score'] for c in cols]
 dual={i:max(0,round(v*8e6)) for i,v in zip(R,p)}
 adj=[v-sum(dual[i] for i in c['bodyIds']) for v,c in zip(scores,cols)]
 unit=max(adj);cost=[unit-a for a in adj];U=sum(dual.values())+10*unit
 cutoff=U-T
 bmap={u:1<<k for k,u in enumerate(R)}
 m=[sum(bmap[u] for u in c['bodyIds']) for c in cols]
 options=sorted([i for i,c in enumerate(cost) if c<=cutoff],key=lambda i:cost[i])
 buckets={u:[i for i in options if bmap[u]&m[i]] for u in R}
 pivots=sorted([u for u in R if dual[u]],key=lambda u:-dual[u])
 count=0;nodes=0;top={}
 def search(blocked,credit,chosen,pos,start):
  global count,nodes
  nodes+=1
  if len(chosen)==10:
   val=sum(scores[i] for i in chosen)
   if val<T:return
   count+=1
   q=tuple(sum(cols[i]['j']==j for i in chosen) for j in range(6))
   if val>top.get(q,(-1,))[0]:top[q]=(val,chosen)
   return
  while pos<len(pivots) and blocked&bmap[pivots[pos]]:pos+=1
  if pos<len(pivots):
   u=pivots[pos]
   if credit>=dual[u]:search(blocked|bmap[u],credit-dual[u],chosen,pos+1,0)
   for k in buckets[u]:
    if cost[k]>credit:break
    if not blocked&m[k]:search(blocked|m[k],credit-cost[k],chosen+(k,),pos+1,0)
  else:
   for t in range(start,len(options)):
    k=options[t]
    if cost[k]>credit:break
    if not blocked&m[k]:search(blocked|m[k],credit-cost[k],chosen+(k,),pos,t+1)
 search(0,cutoff,(),0,0)
 assert count==269 and len(top)==10
 # Independent unrestricted integer-program cross-check. Ignore all cave limits.
 z=milp(-w,integrality=np.ones(n),bounds=Bounds(0,1),
        constraints=[LinearConstraint(csc_matrix(A),0,1),LinearConstraint(np.ones(n),10,10)],
        options={'mip_rel_gap':0.0,'time_limit':30})
 assert z.status==0 and z.mip_gap<=1e-10
 ix=[int(i) for i in np.flatnonzero(z.x>.5)]
 assert len(ix)==10 and len({i for k in ix for i in cols[k]['bodyIds']})==30
 best=sum(scores[i] for i in ix)
 assert best==max(top.values())[0] and abs(best/SC+z.mip_dual_bound)<1e-6
 # Work with a relaxed game whose daily team assignments need not be selected
 # before play: the best compatible ten cells may be assigned in hindsight.
 # A prefix which no high-scoring allocation can complete is safely replaced
 # by target value V (terminal bonus <=D, terminal score <= V-D).
 pairs=[(1<<i)|(1<<j) for i,j in combinations(range(6),2)]
 h=lambda m:0 if m&36 else D
 acts={m:[] for m in pairs}
 for m in pairs:
  for p in range(1,64):
   if p&m:continue
   if p.bit_count()==1:out=tuple(t for t in pairs if t&p and t&m)
   else:out=tuple(t for t in pairs if t&p==t)
   acts[m].append((tuple(int(p>>j&1) for j in range(6)),out))
 @lru_cache(None)
 def bellman(prefix,m):
  if sum(prefix)==10:return top[prefix][0]+h(m) if prefix in top else V
  if not any(all(x<=y for x,y in zip(prefix,q)) for q in top):return V
  upper=V
  for p,out in acts[m]:
   tail=tuple(x+y for x,y in zip(prefix,p))
   if sum(tail)>10:continue
   upper=max(upper,min(bellman(tail,t) for t in out))
  return upper
 answer=[bellman((0,)*6,m) for m in pairs]
 assert answer==[V+h(m) for m in pairs]
 table=[dict(q=q,idx=sorted(act),score=v/SC) for q,(v,act) in sorted(top.items(),key=lambda item:-item[1][0])]
 report[s or 'default']=dict(trainHash=g['trainHash'],unrestrictedCeiling=best/SC,
    improvementOverUniversal=(best-V)/SC,improvementPercent=(best/V-1)*100,mipGap=z.mip_gap,
    unrestrictedCells=ix,fullBoundAtOpening=[v/SC for v in answer],bellmanStates=bellman.cache_info().currsize,
    count=count,branches=nodes,winningQuotas=table,
    branchPruning=dict(prices=dual,perTrip=unit,bound=U,cutoff=T,units=SC))
 print(s,count,nodes,len(top),best/SC,report[s or 'default']['improvementPercent'],bellman.cache_info().currsize)
out=dict(schema=3,scope='Training matrix only. A no-quota ceiling for any 10 disjoint cells; the stronger daily Bellman inequality additionally assumes complete-batch observation and adversarial support, not arbitrary interleaving or expected iid draws.',
    V=V/SC,D=D/SC,openingOrder=basis['openingOrder'],models=report)
(root/'ug232-opening-unrestricted-v3.json').write_text(json.dumps(out,indent=2)+'\n',encoding='utf8')
