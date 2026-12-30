import data from '../../../data/win-targets.json' with {type:'json'};
import {factoryRewards} from '../winFloors.mjs';
import {averageFainted,captureRates,interval,partyTotals} from '../winRate.mjs';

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

// Old blocks may lack timing. Never price a full set of attempts from a subset.
const addKnown=(sum,value)=>sum===undefined||value===undefined?undefined:sum+value;

function mergeParty(out,part){
  if(part.damage.length!==out.damage.length||part.alive.length!==out.alive.length)
    throw new RangeError('Mismatched party slots');
  for(let i=0;i<out.damage.length;i++){
    out.damage[i]+=part.damage[i];
    out.alive[i]+=part.alive[i];
  }
  out.min=Math.min(out.min,part.min);
  out.max=Math.max(out.max,part.max);
  out.stage+=part.stage;
  out.cleared+=part.cleared;
}

export function summarize(condition,batches){
  const {mode,flavor,fromFloor}=condition;
  const elite=mode==='elite';
  const counts={};
  let n=0,wins=0,exits=0,turns=0,winTurns=0,damage=0,multiTieRuns=0,steps=0,directDefeats=0;
  let battleSteps=0;
  if(elite&&!batches.length)throw new RangeError('Missing battle samples');
  const first=batches[0].seed;
  // Never mutate a cached block or divide partial member totals by all runs.
  let party=elite&&batches[0].party?partyTotals(batches[0].party.damage.length):undefined;
  for(const batch of batches){
    if(batch.seed!==first+n)throw new RangeError('Overlapping or missing samples');
    n+=batch.n;
    wins+=batch.wins;
    exits+=batch.exits;
    turns+=batch.turns;
    damage+=batch.damage;
    multiTieRuns+=batch.multiTieRuns??0;
    if(elite){
      if(!(batch.n>0))throw new RangeError('Missing battle samples');
      winTurns=addKnown(winTurns,batch.winTurns);
      battleSteps=addKnown(battleSteps,batch.battleSteps);
      steps=addKnown(steps,batch.steps);
      directDefeats=addKnown(directDefeats,batch.directDefeats);
      if(!batch.party)party=undefined;
      else if(party)mergeParty(party,batch.party);
    }else{
      for(const [value,k] of Object.entries(batch.counts))counts[value]=(counts[value]??0)+k;
    }
  }
  const out={n,first,last:first+n-1,exits,avgTurns:turns/n,avgDamage:damage/n};
  if(multiTieRuns)out.multiTieRuns=multiTieRuns;
  if(elite){
    const rate=wins/n;
    if(battleSteps!==undefined)out.battleSteps=battleSteps;
    if(winTurns!==undefined)Object.assign(out,{winTurns,avgWinTurns:wins?winTurns/wins:null});
    if(party)Object.assign(out,party,{total:damage,turns,avgFainted:averageFainted(party.alive,n),
      avgStage:party.stage/n,avgCleared:party.cleared/n});
    if(steps!==undefined){
      out.steps=steps;
      out.avgSteps=steps/n;
      if(directDefeats!==undefined)out.directDefeats=directDefeats;
    }
    return {...out,wins,rate,interval:interval(wins,n),...captureRates(rate,batches[0].catchRate??0)};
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
