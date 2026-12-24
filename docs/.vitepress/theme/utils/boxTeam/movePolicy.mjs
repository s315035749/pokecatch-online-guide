import {candidates,locked} from './movePolicyCandidates.mjs';
import {factoryRewards} from '../winFloors.mjs';
import {flavors,lootTable} from '../blocBoxRewards.mjs';
import {lootModel,withFriendBonus} from '../undergroundBoxLoot.mjs';

const limits={
  elite:{single:6,same:2,cross:2,pilot:100,decision:1000,rare:10000},
  underground:{single:4,same:1,cross:2,pilot:20,decision:300},
  candy:{single:4,same:1,cross:2,pilot:20,decision:300},
  bloc:{single:6,same:2,cross:2,pilot:100,decision:1000}
};
const objectives={elite:['win'],underground:['eq'],bloc:['rainbow','blocks'],candy:['rare','big','xl']};
const mean=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const id=row=>JSON.stringify(row.bans);
const edits=row=>row.kind==='open'?0:row.kind==='single'?1:2;
const best=(a,b)=>b.value-a.value||edits(a)-edits(b);

// Pass state.row and state.request directly to pool.evaluate. No worker,
// RNG or player storage is accessed here. Seeds refer to individual trials.
export function planMoves({condition,team},{revision,seed,decisionSeed,metric,friendBonus=0}){
  const {mode}=condition;
  if(!Object.hasOwn(limits,mode))throw new RangeError('INVALID_MODE');
  const budget=limits[mode],max=budget.rare??budget.decision;
  metric??=objectives[mode][0];
  if(!objectives[mode].includes(metric))throw new RangeError('INVALID_METRIC');
  if(!Number.isInteger(seed)||!Number.isInteger(decisionSeed)||seed<1||decisionSeed<seed+budget.pilot||
     decisionSeed+max>2147483648)throw new RangeError('INVALID_PANELS');
  const row={condition,team:team.map(m=>({...m,ban:locked(m)?[...m.ban]:[]}))};
  const pilot=candidates(row,budget);
  // One single, one double per family, both of each double's single subsets, plus open.
  const decisionCap=1+Number(pilot.some(x=>x.kind==='single'))+
    3*Number(pilot.some(x=>x.kind==='same'))+3*Number(pilot.some(x=>x.kind==='cross'));
  const upperBound=pilot.length*budget.pilot+decisionCap*max;
  return {row,decisionSeed,metric,friendBonus,upperBound,spent:0,
    request:{revision,phase:'pilot',seed,runs:budget.pilot,candidates:pilot}};
}

// Reward projection only. Stage means terminal stage (Bloc) or last fully
// cleared floor. An Underground estimate cannot replace a full-day replay.
export function moveRewards(condition,friendBonus=0){
  const {mode,fromFloor}=condition;
  if(mode==='elite')return t=>({win:Number(t.win)});
  if(mode==='bloc'){
    const table=lootTable(condition);
    return ({stage})=>{
      const {colors,blocks,rainbow}=table[stage];
      return {blocks,rainbow,...colors};
    };
  }
  if(mode==='candy'){
    const nodes=factoryRewards().filter(([floor])=>floor>=fromFloor);
    return ({stage})=>{
      let rare=0,big=0,xl=0;
      for(const [floor,r,x,b] of nodes){
        if(floor>stage)break;
        rare+=r;xl+=x;big+=b;
      }
      return {rare,big,xl};
    };
  }
  if(mode!=='underground')throw new RangeError('INVALID_MODE');
  const loot=lootModel();
  return ({stage})=>{
    const raw=loot(fromFloor,{n:1,counts:{[stage]:1}});
    const {eq,shards,geodeEq}=withFriendBonus(raw,friendBonus);
    return {eq,shards,geodeEq};
  };
}

function panel({row,request,metric,friendBonus},response){
  const {phase,candidates,seed,runs}=request;
  if(response.status!=='complete'||response.phase!==phase||response.rows.length!==candidates.length)
    throw new RangeError('INCOMPLETE_PANEL');
  const score=moveRewards(row.condition,friendBonus);
  return candidates.map((entry,i)=>{
    const result=response.rows[i];
    if(id(result)!==id(entry)||result.trials.length!==runs)throw new RangeError('UNPAIRED_PANEL');
    const totals={};
    const values=result.trials.map((trial,j)=>{
      if(trial.seed!==seed+j||trial.exits||!Number.isInteger(trial.stage)||trial.stage<0)
        throw new RangeError('INVALID_TRIAL');
      const rewards=score(trial);
      if(!Number.isFinite(rewards[metric]))throw new RangeError('INVALID_TRIAL');
      for(const [k,v] of Object.entries(rewards))totals[k]=(totals[k]??0)+v;
      return rewards[metric];
    });
    const means=Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,v/runs]));
    return {...entry,value:means[metric],means,values};
  });
}

function finalists(team,pilot){
  const ranked=pilot.slice(1).sort(best),base=pilot[0].bans;
  const rows=new Map();
  const add=(kind,bans)=>rows.set(JSON.stringify(bans),{kind,bans});
  add('open',base);
  for(const kind of ['single','same','cross']){
    const top=ranked.find(x=>x.kind===kind);
    if(!top)continue;
    add(kind,top.bans);
    // Every proper subset of a legal two-move cut keeps a damaging move.
    if(kind!=='single')top.bans.forEach((keys,i)=>{
      if(!locked(team[i]))for(const key of keys)add('single',base.with(i,[key]));
    });
  }
  return [...rows.values()];
}

export function pairedGain(before,after){
  if(before.length!==after.length||before.length<2)throw new RangeError('UNPAIRED_PANEL');
  const deltas=after.map((x,i)=>x-before[i]),delta=mean(deltas);
  const n=deltas.length,se=Math.sqrt(deltas.reduce((s,d)=>s+(d-delta)**2,0)/n/(n-1));
  const plus=deltas.filter(d=>d>0).length,minus=deltas.filter(d=>d<0).length;
  return {delta,se,plus,minus,deltas,stable:plus>=5&&delta>2.8*se};
}

const summary=({values,...entry})=>entry;
export function advanceMoves(state,response){
  const {row,request,decisionSeed,metric,upperBound}=state;
  const {mode}=row.condition,budget=limits[mode];
  const rows=panel(state,response);
  const spent=state.spent+rows.length*request.runs;
  if(request.phase==='pilot'&&rows.length>1){
    const rare=budget.rare&&(rows[0].value<=.02||rows[0].value>=.98);
    const runs=rare?budget.rare:budget.decision;
    return {...state,spent,pilot:rows.map(summary),request:{revision:request.revision,phase:'decision',
      seed:decisionSeed,runs,candidates:finalists(row.team,rows)}};
  }
  const preserve=mode==='bloc'?['rainbow',...flavors]:mode==='candy'?objectives.candy:[];
  const comparisons=[];
  const selected=rows.toSorted(best).find(x=>{
    const against=rows.filter(y=>edits(y)<edits(x)).map(y=>{
      const {deltas,...gain}=pairedGain(y.values,x.values);
      const losses=preserve.filter(k=>x.means[k]<y.means[k]);
      return {bans:y.bans,...gain,losses};
    });
    comparisons.push({bans:x.bans,against});
    return against.every(p=>p.stable&&!p.losses.length);
  });
  const bans=selected.bans;
  const final=row.team.map((m,i)=>({slot:i+1,key:m.key,id:m.id,ban:bans[i],fixed:locked(m)}));
  return {metric,seed:request.seed,runs:request.runs,spent,upperBound,bans,final,
    pilot:state.pilot??[],decision:rows.map(summary),comparisons,
    gain:pairedGain(rows[0].values,selected.values),baseline:rows[0].means,selected:selected.means};
}
