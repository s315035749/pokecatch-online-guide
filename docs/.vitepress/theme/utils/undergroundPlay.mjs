// Store observed dispatches only. Always rebuild from the current import.
import {begin,collect,command,send} from './undergroundBoxSession.mjs';
import {themeKeys} from './undergroundBranches.mjs';
import {marginal} from './undergroundBoxMidnight.mjs';
export const playKey='underground/dispatch-v1';
export const planMinutes=24*60;
// Match the solver's strict cutoff and millisecond rounding.
export const fitsWave=(start,duration)=>Math.round((start+duration)*60000)<planMinutes*60000;
const plain=x=>JSON.parse(JSON.stringify(x));
export const sentCount=log=>log.history.reduce((n,w)=>n+w.trips.length,0);
export const visible=log=>log.history.at(-1).next??log.history.at(-2)?.next??log.opening;
export const finished=log=>!log.pending&&sentCount(log)===10;
export function checkLog(log,revision){
  if(!log)return;
  if(log.revision!==revision||!Array.isArray(log.opening)||log.opening.length!==4||
    !Array.isArray(log.history)||!log.history.length||!Number.isFinite(log.minute)||
    !log.history.every(w=>Array.isArray(w?.trips)&&w.trips.length&&
      (w.duration===undefined||Number.isFinite(w.duration)&&w.duration>=0)&&
      w.trips.every(t=>Array.isArray(t?.order)&&Array.isArray(t.bans)&&Number.isFinite(t.minutes)&&t.minutes>=0))||
    (log.pending&&(!Array.isArray(log.draws)||log.draws.length!==4)))return 'INVALID_PREFIX';
}
// Parallel trips finish as a wave. Waiting between visits and computing
// recommendations consume none of the 24-hour expedition budget.
export function waveDuration(trips,offset=trips[0]?.sampleOffset??0){
  // Old history has only team averages. For new dispatches take the
  // slowest team in each paired sample, in policy order, before averaging.
  if(!trips.length)return 0;
  if(!trips.every(t=>t.clock))return Math.max(...trips.map(t=>t.minutes));
  const n=trips[0].trials,slowest=new Float64Array(n);
  const ordered=trips[0].dispatchOrder===undefined?trips:[...trips].sort((a,b)=>a.dispatchOrder-b.dispatchOrder);
  for(const [i,trip] of ordered.entries()){
    const {lengths}=marginal(trip,n,offset+i);
    for(let j=0;j<n;j++)slowest[j]=Math.max(slowest[j],Math.round(lengths[j]*60000));
  }
  return slowest.reduce((a,b)=>a+b,0)/n/60000;
}
export function restoreLog(log){
  if(log?.expires==null || checkLog(log,log.revision))return log;
  // Old saves used minutes of the calendar day. Retain the actual teams,
  // locked members and cave draws, rebuilding only the relative offsets.
  const {expires,...saved}=log;
  let minute=0;
  const history=log.history.map((w,i)=>{
    const start=minute;
    if(!log.pending||i<log.history.length-1)minute+=waveDuration(w.trips);
    return {...w,start,end:minute};
  });
  return {...saved,minute,history};
}
function session(input,log,minute){
  if(checkLog(log,input.revision))throw new RangeError('INVALID_PREFIX');
  if(log&&minute<log.minute)throw new RangeError('TIME_REVERSED');
  const request=plain(input);
  delete request.resume;
  if(log)request.target.themes=visible(log);
  const state=begin(request,{minute});
  if(log)Object.assign(state,{opening:log.opening,history:log.history,pending:log.pending});
  return state;
}
export function playRequest(input,log){
  if(!input.target||input.target.slots!==4||input.context.undergroundResume){
    return log?{...input,target:null}:input;
  }
  if(log&&(log.pending||finished(log)))return {...input,target:null};
  return command(session({...input,windowMinutes:planMinutes},log,log?.minute??0));
}
function snapshot(state){
  const {request,history,opening,minute,pending=false}=state;
  return {revision:request.revision,opening,history,minute,pending};
}
export function dispatch(input,log,trips,minute=log?.minute??0){
  const duration=waveDuration(trips);
  if(!fitsWave(minute,duration))throw new RangeError('DAY_EXPIRED');
  const state=session(input,log,minute);
  const next=send(state,plain(trips));
  const wave=next.history.at(-1);
  wave.duration=duration;
  const swaps=trips.filter(t=>t.swap).map(t=>t.swap);
  if(swaps.length)wave.loanSwaps=plain(swaps);
  if(trips[0].sampleOffset!==undefined)wave.sampleOffset=trips[0].sampleOffset;
  const draws=state.request.target.themes.map((key,i)=>trips.some(t=>t.slot===i)?'':key);
  return {...snapshot(next),draws};
}
export function claim(input,log,minute){
  const wave=log.history.at(-1);
  minute??=log.minute+(wave.duration??waveDuration(wave.trips));
  const state=session(input,log,log.minute);
  return snapshot(collect(state,log.draws,minute));
}
export const refreshChoices=log=>themeKeys.filter(t=>!visible(log).includes(t));

// A dynamic graph has conditional edges. Display only the current decision.
export function currentPlans(report,bays){
  const d=report.dynamic,layouts=Object.keys(d.hist);
  const income={...d,sizes:layouts.length===1?[...layouts[0]].map(Number):null,
    today:{...d.today,borrowed:d.expectedLoans},paths:Object.values(d.paths).reduce((s,n)=>s+n,0)};
  const {easy}=report;
  return {income,easy:{...easy,paths:easy.branches.paths,trips:easy.branches.nodes[''].trips.map(t=>({...t,slot:bays.indexOf(t.theme)}))}};
}
export function currentWave(plan,now){
  const claim=now+waveDuration(plan.trips);
  return plan.trips.map((t,dispatchOrder)=>({...t,dispatchOrder,start:now,end:now+t.minutes,claim})).sort((a,b)=>a.slot-b.slot);
}
