import {branchView} from './undergroundBranchView.mjs';
import {boxMembers} from './box.mjs';
import {budgets} from './boxTeam/statistics.mjs';
import {loanPool} from './undergroundLoanPool.mjs';
import {tierBonus} from './undergroundBoxBorrow.mjs';
import {lootModel,withFriendBonus} from './undergroundBoxLoot.mjs';
import {boxTripRequest} from './undergroundSimulation.mjs';

export const tripAction=t=>[t.slot,t.theme,t.fromFloor,t.order,t.bans,t.loan,t.loanShinyBonus,t.borrowTier,t.fb,t.minutes,t.eq];
export const canCycle=t=>!!t.loan&&!t.protected&&Number.isInteger(t.borrowTier)&&
  t.fb===tierBonus[t.borrowTier]&&t.order.length===3&&t.bans?.length===3;

// Reuse the original assumed lender reservation, not the original copy's UID.
// A new template has its own moves. Neither owner moves nor team order change.
export function replaceGuest(base,guest){
  const {id,level,rank,shiny,up,h,ban,shinyBonus}=guest;
  const {owner}=base.loan;
  const key=base.loan.key+'_'+id+(shiny?'s':'n');
  const loan={owner,key,id,level,rank,shiny,up,h,ban,regionOk:true,usedToday:false,away:false};
  const index=base.order.findIndex(k=>k.startsWith('loan:'));
  const order=base.order.slice();
  order[index]=order[index].slice(0,order[index].lastIndexOf(':')+1)+key;
  const bans=base.bans.map((moves,i)=>i===index?ban:moves);
  const {slot,theme,fromFloor,borrowTier,fb,sampleOffset,wave,start,dispatchOrder}=base;
  return {slot,theme,fromFloor,borrowTier,fb,sampleOffset,wave,start,dispatchOrder,
    loan,loanShinyBonus:shinyBonus,order,bans};
}

export function cycleInput(stock,trip,night){
  const {mode,target,fromFloor,autoSwitch,team}=boxTripRequest(stock,trip,{night});
  return {mode,target,fromFloor,night,autoSwitch,boxClock:true,team};
}

// Persist the paired clock, not just a mean. Restoring the exact wave maximum
// requires its original sample positions. Bind the panel to both lineups.
export function measuredTrip(base,trip,input,report,clock,value=lootModel(report.profile)){
  const trials=budgets[report.quality].verify;
  if(!Array.isArray(clock)||clock.length!==trials)throw new RangeError('INVALID_BATCH');
  const terminal={};
  let floors=0,ms=0;
  for(const sample of clock){
    const floor=sample%1024;
    if(!Number.isSafeInteger(sample)||sample<1024||floor<trip.fromFloor-1||floor>1000)throw new RangeError('INVALID_BATCH');
    terminal[floor]=(terminal[floor]??0)+1;
    floors+=floor;
    ms+=Math.floor(sample/1024);
  }
  const raw=withFriendBonus(value(trip.fromFloor,{counts:terminal,n:trials}),trip.fb);
  const binding=JSON.stringify([tripAction(base),report.quality,report.seeds.verify,report.rules,report.goal,report.focus,input]);
  return {...trip,...raw,minutes:ms/trials/60000,clock,trials,terminal,meanFloor:floors/trials,
    cleared:floors/trials-trip.fromFloor+1,swap:{slot:base.slot,id:trip.loan.id,shiny:trip.loan.shiny,binding,clock}};
}

// A substitution can only explain its own bay. The caller still compares
// every saved action and validates the day locks and accumulated clock.
export function replayGuests(wave,proofs,report,input){
  try{return restoreWave(wave,proofs,report,input);}
  catch(error){
    if(error instanceof RangeError)return;
    throw error;
  }
}
function restoreWave(wave,proofs,report,input){
  if(proofs===undefined)return wave;
  if(!input||!Array.isArray(proofs)||!proofs.length||proofs.length>wave.length)return;
  const next=wave.slice(),used=new Set();
  const pool=loanPool({linkTo:input.box.linkTo});
  for(const proof of proofs){
    if(!proof||used.has(proof.slot))return;
    used.add(proof.slot);
    const index=wave.findIndex(t=>t.slot===proof.slot);
    const base=wave[index];
    if(!base||!canCycle(base)||base.borrowTier!==input.context.borrowTier)return;
    const template=pool.find(t=>t.id===proof.id&&t.shiny===proof.shiny);
    if(!template||template.id===base.loan.id)return;
    const [guest]=boxMembers({mons:[template],shinyDex:input.box.shinyDex});
    const trip=replaceGuest(base,guest);
    const battle=cycleInput(input.box,trip,input.night);
    const result=measuredTrip(base,trip,battle,report,proof.clock);
    if(proof.binding!==result.swap.binding)return;
    next[index]=result;
  }
  return next;
}

// One to three bays use the route stepper. Its node order is independent of
// physical bay order. Edits to the active draw must not confirm a departure.
export function loanBranchView(plan,state,{report,box,target,night,borrowTier}){
  const input={box,night,context:{borrowTier}};
  return branchView(plan.branches,target.themes,plan.count,state,(t,ordinal)=>{
    const proof=state.swaps?.[ordinal];
    if(!proof)return {...t,ordinal};
    const restored=replayGuests([{...t,slot:proof.slot}],[proof],report,input);
    return restored&&{...restored[0],ordinal,protected:true};
  });
}
export function confirmLoanBranch(state,next,view,shown){
  const advancing=next.done||next.refreshes.length>state.refreshes.length;
  const confirmed=view.waves.slice(0,next.done?view.waves.length:next.refreshes.length);
  const end=confirmed.reduce((sum,w)=>sum+w.trips.length,0);
  const swaps=Array.isArray(state.swaps)?state.swaps.slice(0,end):[];
  if(advancing)for(const trip of shown)if(trip.swap)swaps[trip.ordinal]=trip.swap;
  return swaps.length?{...next,swaps}:next;
}
