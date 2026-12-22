import data from '../../../data/win-targets.json' with {type:'json'};
import {factoryRewards} from '../winFloors.mjs';
import {interval} from '../winRate.mjs';

const rewards=factoryRewards();
export const budgets=Object.freeze({
  quick:{screen:10,verify:100},
  standard:{screen:30,verify:1000},
  deep:{screen:100,verify:10000}
});
export function ranges(quality,phase,seeds){
  const count=budgets[quality][phase];
  const first=seeds[phase],size=phase==='screen'?10:100;
  const list=[];
  for(let i=0;i<count;i+=size)list.push({seed:first+i,runs:size});
  return list;
}

export function summarize(condition,batches){
  const {mode,flavor,fromFloor}=condition;
  const counts={};
  let n=0,wins=0,exits=0,turns=0,damage=0;
  const first=batches[0].seed;
  for(const batch of batches){
    if(batch.seed!==first+n)throw new RangeError('Overlapping or missing samples');
    for(const [value,k] of Object.entries(batch.counts))counts[value]=(counts[value]??0)+k;
    n+=batch.n;
    wins+=batch.wins;
    exits+=batch.exits;
    turns+=batch.turns;
    damage+=batch.damage;
  }
  const out={n,first,last:first+n-1,exits,avgTurns:turns/n,avgDamage:damage/n};
  const multiTieRuns=batches.reduce((sum,b)=>sum+(b.multiTieRuns??0),0);
  if(multiTieRuns)out.multiTieRuns=multiTieRuns;
  if(mode==='elite'){
    if(batches.every(b=>b.steps!==undefined)){
      out.avgSteps=batches.reduce((sum,b)=>sum+b.steps,0)/n;
      out.directDefeats=batches.reduce((sum,b)=>sum+b.directDefeats,0);
      out.catchRate=batches[0].catchRate??0;
    }
    return {...out,wins,rate:wins/n,interval:interval(wins,n)};
  }
  const rows=Object.entries(counts).map(([k,v])=>[Number(k),v]).sort((a,b)=>a[0]-b[0]);
  const at=index=>{
    let rank=0;
    return rows.find(([,k])=>(rank+=k)>=index)[0];
  };
  const mean=rows.reduce((s,[value,k])=>s+value*k,0)/n;
  Object.assign(out,{counts,mean,low:at(Math.ceil(.1*n)),high:at(Math.ceil(.9*n)),
    median:(at(Math.ceil(n/2))+at(Math.floor(n/2)+1))/2,lowest:rows[0][0],highest:rows.at(-1)[0]});
  if(mode==='underground')return {...out,metric:'floors',lootVerified:false};
  if(mode==='bloc'){
    const steps=flavor==='all'?data.bloc.weekend:data.bloc.steps;
    let remaining=n,blocks=0,rainbow=0;
    for(const [i,step] of steps.entries()){
      blocks+=step.g*remaining;
      rainbow+=step.rb*remaining;
      remaining-=counts[i]??0;
    }
    return {...out,metric:'stages',blocks:blocks/n,rainbow:rainbow/n};
  }
  let rare=0,xl=0,big=0;
  for(const [floor,r,x,b] of rewards){
    if(floor<fromFloor)continue;
    if(floor>out.highest)break;
    const claims=rows.reduce((s,[f,k])=>s+(f>=floor?k:0),0);
    rare+=r*claims;
    xl+=x*claims;
    big+=b*claims;
  }
  return {...out,metric:'floors',rare:rare/n,xl:xl/n,big:big/n};
}
