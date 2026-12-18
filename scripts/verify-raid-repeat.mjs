import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { context, pool, signature, summarizeHoldouts, wilson } from './raid-repeat.mjs';

const [dir, phase='verify']=process.argv.slice(2);
const read=name=>JSON.parse(fs.readFileSync(path.join(dir,name+'.json'),'utf8'));
const save=(name,x)=>fs.writeFileSync(path.join(dir,name+'.json'),JSON.stringify(x),{flag:'wx'});
const {foeId,build,results}=read('search');
const {cfg,g}=await context(foeId);
assert.equal(cfg.build,build);
const cost=(a,b)=>a.costScore-b.costScore || b.winRate-a.winRate;
const high=(a,b)=>b.winRate-a.winRate || cost(a,b);
const pick=new Map();
const add=row=>{ if(row) pick.set(signature(row),row); };
for(const lane of results){
  const best=lane.finalists.slice().sort(high)[0];
  const low=lane.finalists.filter(x=>x.winRate>=cfg.minRate).sort(cost);
  add(low[0]);
  if(low[0]?.winRate<cfg.minRate+4)add(low[1]);
  if(!low[0]||best.winRate>=low[0].winRate+4||low[0].winRate<cfg.minRate+4)add(best);
}
const chosen=[...pick.values()].sort(cost);
assert(chosen.length>0 && chosen.length<100);
const stage=async (targets,n,offset)=>{
  const tasks=targets.flatMap(({row,i})=>Array.from({length:n/500},(_,j)=>({foeId,row,n:500,start:100000000+i*100000+offset+j*500})));
  if(!tasks.length)return [];
  const batches=await pool(tasks);
  return targets.map(({row,i},idx)=>{
    const group=batches.slice(idx*n/500,(idx+1)*n/500);
    const start=100000000+i*100000+offset;
    assert(group.every((b,j)=>signature(b)===signature(row)&&b.costScore===row.costScore&&b.evidence.start===start+j*500));
    const wins=group.reduce((s,b)=>s+b.evidence.wins,0);
    const avg=k=>+(group.reduce((s,b)=>s+b[k],0)/group.length).toFixed(2);
    return {...group[0],winRate:100*wins/n,_wins:wins,avgTurns:avg('avgTurns'),avgSteps:avg('avgSteps'),avgKo:avg('avgKo'),evidence:{wins,n,start,ci95:wilson(wins,n)}};
  });
};
console.log('Independent holdout',chosen.length,chosen.map(x=>[x.costScore,+x.winRate.toFixed(1)]));
const first=phase==='resume'?read('first'):await stage(chosen.map((row,i)=>({row,i})),10000,0);
if(phase!=='resume')save('first',first);
assert(first.length===chosen.length&&first.every((r,i)=>signature(r)===signature(chosen[i])));
const borderline=first.map((row,i)=>({row,i})).filter(({row})=>Math.abs(row.winRate-cfg.minRate)<=2 || (row.evidence.ci95[0]<=cfg.minRate&&row.evidence.ci95[1]>=cfg.minRate));
console.log('extra independent samples',borderline.length);
const extra=await stage(borderline,30000,10000);
const final=first.map((v,i)=>{
  const j=borderline.findIndex(o=>o.i===i);
  if(j===-1)return v;
  const b=extra[j],wins=v._wins+b._wins,n=40000;
  const avg=k=>+((v[k]+3*b[k])/4).toFixed(2);
  return {...v,_wins:wins,winRate:100*wins/n,avgTurns:avg('avgTurns'),avgSteps:avg('avgSteps'),avgKo:avg('avgKo'),
    evidence:{start:v.evidence.start,wins,n,ci95:wilson(wins,n),initialWins:v._wins}};
});
const {eligible,categories}=summarizeHoldouts({cfg,g},results,final);
save('verified',{build,foeId,final,eligible,categories});
console.log(JSON.stringify({categories,eligible:eligible.map(x=>[x.costScore,x.winRate,x.evidence.n,x.ids])}));
