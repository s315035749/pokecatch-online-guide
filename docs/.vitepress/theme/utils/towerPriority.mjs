import {towerRoster} from './winStats.mjs';
import {towerUnique} from './specialForms.mjs';
import {towerPlan,train} from './towerPriorityPlan.mjs';
import {createTowerTrials} from './towerPriorityTrials.mjs';
import {isTowerArceus,towerMembers} from './towerPriorityRules.mjs';
export {train,paired,inspectRanks,topTen} from './towerPriorityPlan.mjs';

const identity=m=>JSON.stringify([m.id,m.shiny,m.shinyBonus,m.level,m.rank,m.h,
  Object.entries(m.up).sort(),[...m.ban].sort()]);

// The simulator only sees eligible members in the two stable orders. The
// index into the unmodified Box is kept separately for display and replay.
export function candidates(team){
  const codes=new Map();
  function code(m){
    const k=identity(m);
    if(!codes.has(k))codes.set(k,codes.size);
    return codes.get(k);
  }
  const original=team.map(code),forms=new WeakMap();
  const current=towerMembers(team,forms),roster=towerRoster(current,1);
  function key(members,{eligible,reserves},slot,replacement){
    const id=r=>r.index===slot?replacement:original[r.index];
    const owner=eligible.find(r=>r.family===493);
    return JSON.stringify([eligible.map(id),reserves.map(id),owner?.forms,owner&&members[owner.index].arceusR5]);
  }
  const baseline=key(current,roster),byRoster=new Map(),skip={away:[],unique:[],maxed:[],unchanged:[]};
  team.forEach((m,slot)=>{
    if(m.away)return skip.away.push(slot);
    if(towerUnique(m.id))return skip.unique.push(slot);
    const after=train(m),result=code(after);
    if(original[slot]===result)return skip.maxed.push(slot);
    const members=isTowerArceus(m)?towerMembers(team.with(slot,after),forms):current.with(slot,after);
    const k=key(members,towerRoster(members,1),slot,result);
    if(k===baseline)return skip.unchanged.push(slot);
    const option={slot,result};
    if(byRoster.has(k))byRoster.get(k).options.push(option);
    else byRoster.set(k,{slot,after,options:[option]});
  });
  return {entered:roster.eligible.length>0,groups:[...byRoster.values()],skip};
}

// Keep the full Box and combat objects inside each worker. Only the first
// worker groups equivalent rosters. Other workers receive individual slots.
export function towerExecutor(input,makeTrials=createTowerTrials,onTrial){
  const reuse={};
  let team=input.team,applied=0,run=makeTrials(input,onTrial,{reuse});
  return ({phase,seed,n,slot,selected},partial)=>{
    // A lane can sit out one or more steps. Catch up by physical Box slot,
    // keeping identity, order, move bans and unselected members intact.
    if(selected&&applied<selected.length){
      team=team.slice();
      while(applied<selected.length){
        const index=selected[applied++];
        team[index]=train(team[index]);
      }
      run=makeTrials({...input,team},onTrial,{reuse});
    }
    if(phase==='roster'){
      const {entered,groups,skip}=candidates(team);
      return {entered,skip,groups:groups.map(({slot,options})=>({slot,options}))};
    }
    return run(seed,n,slot,partial);
  };
}

export function solveTower(input,notify=()=>{},record=()=>{},onTrial,makeTrials=createTowerTrials){
  const execute=towerExecutor(input,makeTrials,onTrial),plan=towerPlan(input,record);
  let step=plan.next();
  while(!step.done){
    const batch=step.value,{phase,seed,slots,n,base,selected,initialBase}=batch;
    const total=phase==='roster'?batch.total:n*slots.length;
    const progress=done=>notify({phase,base:selected?.length?initialBase:base,done,total,
      ...selected&&{step:selected.length+1,limit:input.steps}});
    progress(0);
    const value=phase==='roster'?execute(batch):slots.map((slot,i)=>{
      const floors=execute({phase,seed,n,slot,selected},done=>progress(i*n+done));
      progress((i+1)*n);
      return floors;
    });
    step=plan.next(value);
  }
  return step.value;
}
