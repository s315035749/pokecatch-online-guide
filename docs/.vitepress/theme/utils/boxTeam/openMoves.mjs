import {editMoves,moveOptions} from './party.mjs';

// A recommendation sees open owned moves before shortlisting. A member
// already sent is unavailable and must keep the original dispatch snapshot.
export function openRequest(request){
  const {box,resume=request.context?.undergroundResume}=request;
  if(box?.format!=='pc-box-1'||!Array.isArray(box.mons))throw new RangeError('INVALID_BOX');
  const held=new Set(resume?.trips?.flatMap(t=>t.order));
  return {...request,box:{...box,mons:box.mons.map((m,i)=>
    held.has(request.revision+':'+i)?m:{...m,ban:[]})}};
}

// The policy receives a detached team in formation order, not the opener
// order. No imported move choices or Box object are given to the policy.
export function policyInput({condition,team}){
  return structuredClone({condition,team:team.map(m=>m.source==='loan'?m:{...m,ban:[]})});
}

// Complete states replace the baseline. They are never applied as another
// edit on top of a previously evaluated variant.
export function withBans(team,bans){
  if(!Array.isArray(bans)||bans.length!==team.length)throw new RangeError('INVALID_MOVE');
  return team.map((member,i)=>{
    const ban=bans[i];
    if(!Array.isArray(ban))throw new RangeError('INVALID_MOVE');
    if(member.source==='loan'){
      if(ban.length!==member.ban.length||member.ban.some((k,j)=>ban[j]!==k))throw new RangeError('LOAN_MOVES_LOCKED');
      return member;
    }
    const open={...member,ban:[]};
    const result=ban.length?editMoves(open,{disable:ban}):open;
    if(!result)throw new RangeError('INVALID_MOVE');
    return result;
  });
}

export function restores(member,ban){
  if(!member.ban.length)return [];
  const learned=moveOptions(member);
  return member.ban.filter(k=>!ban.includes(k)&&learned.includes(k));
}

// Translate once, after ranking. Existing cards use changes for recovery
// instructions and the final ban list for moves to leave disabled.
export function recommendationReport(request,result){
  const report=result.conditional?.recommendation?result.conditional:result;
  const seen=new Set();
  function resolve(plan){
    if(!plan||plan.protected||seen.has(plan))return;
    seen.add(plan);
    const changes=[];
    plan.bans=plan.order.map((key,i)=>{
      if(key.startsWith('loan:'))return request.mode==='elite'?[]:[...plan.loan.ban];
      const ban=plan.bans?.[i]??plan.team?.[i].ban??plan.changes.find(c=>c.key===key)?.disable??[];
      // Dispatch cards use changes for measured gains. Keep that experiment
      // separate from restores, which are resolved at replay from the Box.
      if(request.mode==='underground')return [...ban];
      const member=request.box.mons[Number(key.split(':')[1])];
      const restore=restores(member,ban);
      const disable=ban.filter(k=>!member.ban.includes(k));
      if(restore.length||disable.length)changes.push({key,disable,restore});
      return [...ban];
    });
    if(request.mode!=='underground')plan.changes=changes;
    // Recovery alone can make the Factory comparison visible. Rejected
    // trials are not a payout delta for the formation actually selected.
    if(request.mode==='candy'&&plan.selected){
      for(const k of ['rare','xl','big'])plan.delta[k]=plan.selected[k]-plan.baseline[k];
    }
  }
  for(const plan of report.plans??report.finalists??[])resolve(plan);
  for(const plan of report.tieImpact?.plans??[])resolve(plan);
  for(const plan of new Set([report.income,report.easy])){
    for(const trip of plan?.trips??[])resolve(trip);
    const branches=plan?.branches;
    if(branches)for(const nodes of branches.byWave??[branches.nodes])
      for(const node of Object.values(nodes))for(const trip of node.trips)resolve(trip);
  }
  return result;
}

export function withOpenMoves(solver){
  function start(input,progress){
    const job=solver.start(input.box?openRequest(input):input,progress);
    return {...job,result:job.result.then(result=>recommendationReport(input,result))};
  }
  return {...solver,start};
}
