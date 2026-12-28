// Match the selected strategy's real search axes. Lower stone tiers
// break ties, while an optional normalized pass belongs only to balance.
export function rewardAxes(goal,focus='balanced'){
  const stones=!goal||goal.stones.length===5?['stone-equivalent']:
    goal.stones.map(tier=>'stone-'+tier).reverse();
  if(!goal?.candy)return stones;
  if(!stones.length||focus==='candy')return ['candy'];
  return focus==='stones'?stones:['candy',...stones];
}

const row=name=>({name,steps:['waiting','waiting','waiting']});
export function startSteps(input){
  const goal=input.goal??input.context?.goal;
  const axes=rewardAxes(goal,input.undergroundFocus);
  if(goal?.candy&&goal.stones.length&&(input.undergroundFocus??'balanced')==='balanced')axes.push('mixed');
  return {status:'running',prepare:'running',loans:input.context?.borrowTier!==undefined?'waiting':null,
    rows:axes.map(row),final:'waiting'};
}

// Keep counters outside this small ledger. Never retain a worker event,
// candidate, trip or battle outcome in the visible progress state.
function settle(state,status){
  const stop=v=>v==='running'?status:v;
  return {...state,prepare:stop(state.prepare),loans:stop(state.loans),final:stop(state.final),
    rows:state.rows.map(r=>({...r,steps:r.steps.map(stop)}))};
}
export function advanceSteps(state,event){
  if(event.phase==='borrow')return {...settle(state,'done'),loans:'running'};
  if(event.phase==='finalize')return {...settle(state,'done'),final:'running'};
  if(event.stage===undefined)return state;
  const name=event.axis?.name??'stone-equivalent';
  if(state.rows.some(r=>r.name===name&&r.steps[event.stage]==='running'))return state;
  const next=settle(state,'done');
  const current=next.rows.find(r=>r.name===name);
  current.steps=current.steps.map((v,i)=>i===event.stage?'running':i<event.stage&&v==='waiting'?'skipped':v);
  return next;
}
export function endSteps(state,status){
  const next=settle(state,status);
  if(status==='done'){
    next.final='done';
    if(next.loans==='waiting')next.loans='skipped';
    for(const r of next.rows)r.steps=r.steps.map(v=>v==='waiting'?'skipped':v);
  }
  return {...next,status};
}
