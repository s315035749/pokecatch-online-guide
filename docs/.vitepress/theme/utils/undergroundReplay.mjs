import {replayGuests,tripAction as action} from './undergroundLoanSwap.mjs';
import {borrowKey,reportAlgorithm} from './boxTeam/request.mjs';
import {nextScreens,screenKey} from './undergroundBranches.mjs';
import {fromOriginal,price,waveBook} from './undergroundBoxDynamic.mjs';
import {dispatch,finished,planMinutes,playRequest,waveDuration} from './undergroundPlay.mjs';

// Matches useBoxRecommendations's underground signature. Dynamic plans use
// assumed lenders only. The Box and decision graphs stay out of localStorage.
export function replayKey({box,mode,revision,...settings}){
  const identity=[revision,settings,reportAlgorithm(mode)];
  if(settings.context.borrowTier!==undefined)identity.push(borrowKey);
  return JSON.stringify(identity);
}

export function anchor(input,log,plan){
  return {key:replayKey(input),start:log?.history.length??0,plan};
}

// Reconstruct the request at the last explicit optimization, which may have
// included protected dispatches. It must still match the active settings.
export function originalKey(base,log){
  if(!base?.target || !log?.replay || log.pending || finished(log))return;
  const {start,key,plan}=log.replay;
  if(!Number.isInteger(start)||start<0||start>=log.history.length||!['income','easy'].includes(plan))return;
  const prefix=start?{...log,history:log.history.slice(0,start),minute:log.history[start].start}:null;
  const initial=playRequest(base,prefix);
  if(initial.target && key===replayKey(initial))return key;
}

const easyGraphs=new WeakMap();
function graphOf(report,id){
  if(id==='income')return report.dynamic?.branches;
  const plan=report.easy;
  if(!plan?.branches?.nodes?.[''])return;
  if(!easyGraphs.has(plan)){
    // The native converter dereferences each refresh row. A partial stored
    // table cannot price a suffix, but should not hide a valid income plan.
    try{easyGraphs.set(plan,fromOriginal(plan));}
    catch(error){
      if(!(error instanceof TypeError))throw error;
      easyGraphs.set(plan,null);
    }
  }
  return easyGraphs.get(plan);
}
const place=(node,bays)=>node.trips.map(t=>({...t,slot:bays.indexOf(t.theme)}));

// Follow actual edges. Looking up just the last set of themes would lose
// reservations when two prefixes arrive at the same screen with different UIDs.
export function follow(report,log,id,input){
  const graph=graphOf(report,id);
  if(!(graph?.nodes instanceof Map))return;
  const {start}=log.replay;
  let cursor=graph.root,bays=start?log.history[start-1].next:log.opening;
  let minute=start?log.history[start-1].end:0;
  // Count from this optimization's anchor, not from the start of the day.
  let offset=0;
  for(const entry of log.history.slice(start)){
    const node=graph.nodes.get(cursor);
    if(!node?.children || node.offset!==offset || screenKey(node.screen)!==screenKey(bays) || !entry.next)return;
    // Old logs used local columns for each wave. Validate the recorded
    // duration with its original rule and never rewrite an elapsed wave.
    if(entry.sampleOffset!==undefined&&entry.sampleOffset!==offset)return;
    const ordered=replayGuests(place(node,bays),entry.loanSwaps,report,input);
    if(!ordered)return;
    const wave=ordered.slice().sort((a,b)=>a.slot-b.slot);
    if(entry.start!==minute || JSON.stringify(entry.trips.map(action))!==JSON.stringify(wave.map(action)) ||
       entry.duration!==waveDuration(ordered,entry.sampleOffset??0) || entry.end!==entry.start+entry.duration)return;
    minute=entry.end;
    offset+=wave.length;
    bays=entry.next;
    const key=screenKey(bays);
    cursor=node.children.find(k=>{
      const next=graph.nodes.get(k);
      return next && screenKey(next.screen)===key;
    });
    if(cursor===undefined)return;
  }
  if(log.minute!==minute)return;
  const node=graph.nodes.get(cursor);
  if(!node?.trips?.length||node.offset!==offset)return;
  const trips=place(node,bays);
  for(const t of trips)t.sampleOffset=offset;
  return {graph,cursor,trips};
}

// A missing descendant must not cause the price routine to silently average
// fewer routes. Only check the reachable suffix, once per distinct node.
function complete(graph,cursor,seen=new Set()){
  if(seen.has(cursor))return true;
  seen.add(cursor);
  const node=graph.nodes.get(cursor);
  if(!node?.trips?.length || !node.children)return false;
  if(node.offset+node.trips.length===graph.remaining)return !node.children.length;
  const draws=nextScreens(node.screen,node.trips.map(t=>t.theme));
  if(node.children.length!==draws.length)return false;
  // An edge can be duplicated without changing the number of children.
  // Every distinct screen must occur once at the correct trip offset.
  const expected=new Set(draws.map(screenKey));
  return node.children.every(id=>{
    const child=graph.nodes.get(id);
    return child?.offset===node.offset+node.trips.length&&expected.delete(screenKey(child.screen))&&complete(graph,id,seen);
  });
}
function remaining(report,log,input,id,actionsOnly){
  const step=follow(report,log,id,input);
  if(!step)return;
  const {graph,cursor,trips}=step;
  if(!complete(graph,cursor))return;
  // Reuse the real admission, reservation, guest and 24-hour checks on a
  // throwaway snapshot before showing the action. No solver is involved.
  dispatch(input,log,trips);
  // Page replay only needs the validated wave and trip budget. Reviews
  // still request the complete conditional quote by default.
  if(actionsOnly)return {trips,count:graph.remaining-graph.nodes.get(cursor).offset};
  const stats=price(graph,report.goal,report.profile,planMinutes-log.minute,cursor,waveBook(0));
  const layouts=Object.keys(stats.hist);
  return {...stats,trips,sizes:layouts.length===1?[...layouts[0]].map(Number):null,
    paths:Object.values(stats.paths).reduce((a,b)=>a+b,0),
    today:{...stats.today,borrowed:stats.expectedLoans}};
}
export function continuation(report,log,input,{actionsOnly=false}={}){
  if(!input?.target || !report?.dynamic || report.revision!==input.revision)return;
  const id=log.replay.plan,alternate=id==='income'?'easy':'income';
  const planned=remaining(report,log,input,id,actionsOnly);
  if(!planned)return;
  let other;
  try{other=remaining(report,log,input,alternate,actionsOnly);}
  catch(error){
    // A different next wave can exceed the budget even with the same prefix.
    if(!(error instanceof RangeError && error.message==='DAY_EXPIRED'))throw error;
  }
  return other?{[id]:planned,[alternate]:other}:{[id]:planned};
}
