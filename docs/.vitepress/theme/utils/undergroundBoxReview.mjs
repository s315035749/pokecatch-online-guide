import {playRequest,dispatch,planMinutes} from './undergroundPlay.mjs';
import {price,fromOriginal,samePolicy} from './undergroundBoxDynamic.mjs';
import {compareRemainder} from './undergroundBoxCompare.mjs';
import {loanUsage} from './undergroundBoxBorrow.mjs';
import {boxTripRequest} from './undergroundSimulation.mjs';
import {budgets} from './boxTeam/statistics.mjs';

const maxVisits=plan=>Math.max(...Object.keys(plan.hist).map(k=>k.length));
const stale={status:'stale'};
const signature=({base,log,card})=>JSON.stringify([base,log,card]);

// Read the F63 anchor through its own adapter. No graph copies, history
// changes, solver jobs or cache writes are needed for the ordinary replay.
export function referencePlan(replay,base,log,card,report){
  const input=playRequest(base,log);
  if(!input.target||!report||!replay.originalKey(base,log))return;
  const planned=replay.continuation(report,log,input)?.[card];
  if(!planned)return;
  const {graph,cursor}=replay.follow(report,log,card,input);
  return {...planned,branches:graph,from:cursor};
}

function peerReport(input,report,peer){
  const graph=peer.branches;
  const trips=graph.nodes.get(graph.root).trips.map(t=>({...t,slot:input.target.themes.indexOf(t.theme)}));
  const dynamic={...peer,trips,mode:'income',sameAsEasy:samePolicy(graph,fromOriginal(report.easy)),
    compared:report.dynamic.compared};
  const {borrow}=report;
  const income={...dynamic,trips:[...input.resume.trips,...trips]};
  return {...report,dynamic,...borrow&&{borrow:loanUsage(borrow.tier,borrow.search,income,report.easy)}};
}

// Compare a full suffix, never a single wave or a point score taken from
// a different card. A longer winning search has a separate, optional slot.
export function assessRemainder(input,card,original,report){
  const graph=card==='easy'?fromOriginal(report.easy):report.dynamic.branches;
  const budget=maxVisits(original);
  function assess(branches,result){
    const quote=price(branches,report.goal,report.profile,planMinutes-input.resume.now);
    const next={...quote,branches};
    const gain=compareRemainder(report,original,next);
    return {gain,plan:next,report:result,addedVisits:quote.visits-original.visits,
      extra:maxVisits(next)>budget||quote.visits-original.visits>1e-9};
  }
  const main=assess(graph,report);
  const peer=card==='income'&&report.dynamic.peer;
  const matched=!main.extra?main:peer?assess(peer.branches,peerReport(input,report,peer)):null;
  return {matched,extra:main.extra?main:null,
    suggestion:matched&&!matched.extra&&matched.gain.improves?matched:null};
}

// Optionally confirm a disputed last wave on one preselected, disjoint
// quick panel. Freeze both actions before the scan. No new nominations,
// future screens or changes to the reported values are allowed here.
async function confirmWave(input,report,waves,{seed,scan}){
  const runs=budgets.quick.verify;
  if(!Number.isInteger(seed)||seed<1||seed+runs-1>2147483647||
      ['screen','verify'].some(k=>seed<report.seeds[k]+budgets.quick[k]&&report.seeds[k]<seed+runs))
    throw new RangeError('INVALID_CONFIRMATION_SEEDS');
  const night=input.night??input.context.night??false;
  const jobs=waves.flatMap(node=>node.trips.map(t=>{
    const {mode,target,fromFloor,autoSwitch,team}=boxTripRequest(input.box,t,{night,seed});
    return {mode,target,fromFloor,night,autoSwitch,boxClock:true,team};
  }));
  const {status,reason,stats,computed,reused}=await scan(input.revision,jobs,[{seed,runs}]);
  if(status!=='complete')return {status,reason};
  let i=0;
  const plans=waves.map(node=>{
    const trips=node.trips.map(t=>{
      const {counts,clock,n}=stats[i++];
      return {...t,terminal:counts,clock,trials:n};
    });
    const branches={root:0,remaining:trips.length,nodes:new Map([[0,{offset:0,trips,children:[]}]])};
    return {...price(branches,report.goal,report.profile,planMinutes-input.resume.now),branches};
  });
  return {status,seed,runs,computed,reused,gain:compareRemainder(report,...plans)};
}

// The caller owns the running job and its cancellation. Read state again
// across asynchronous boundaries. Never install a report or advance a
// replay anchor automatically. Accepting an option uses the ordinary input
// returned here (without the solver-only comparison budget).
export async function reviewContinuation({read,replay,lookup,solve,confirmation}){
  const view=read(),{base,log}=view;
  const card=view.card??log?.replay?.plan??'income';
  const stamp=signature(view),current=()=>signature(read())===stamp;
  const input=playRequest(base,log);
  if(!input.target||input.context.undergroundExpires!==undefined)return stale;
  const key=replay.originalKey(base,log);
  const saved=key&&await lookup(key);
  if(!current())return stale;
  const original=referencePlan(replay,base,log,card,saved);
  const request=original&&card==='income'?
    {...input,dynamic:{...input.dynamic,compareVisits:maxVisits(original)}}:input;
  const report=await solve(request);
  if(!current())return stale;
  if(!report.dynamic)return {status:report.status,reason:report.reason,original};
  if(!original)return {status:'fresh',input,report};
  // The replay key identifies the request. Check the returned panels too:
  // unlike a plain replay, a paired comparison needs identical seed ranges.
  const panel=r=>JSON.stringify([r.revision,r.rules,r.quality,r.seeds,r.themeSeed,r.goal,r.profile,r.focus,r.windowMinutes]);
  if(panel(saved)!==panel(report))return stale;
  const result=assessRemainder(input,card,original,report);
  const {matched}=result;
  if(confirmation&&report.quality==='quick'&&report.focus==='stones'&&matched&&!matched.extra&&
      matched.gain.reason==='PRIMARY_UNCERTAIN'&&
      matched.plan.today.scheduled.scores[0]>original.today.scheduled.scores[0]){
    const waves=[original,matched.plan].map(p=>p.branches.nodes.get(p.from??p.branches.root));
    if(waves.every(w=>!w.children.length)){
      const check=await confirmWave(input,report,waves,confirmation);
      if(!current())return stale;
      if(check.status!=='complete')return {...check,original};
      result.confirmation=check;
      if(check.gain.improves)
        result.suggestion={...matched,gain:{...check.gain,reason:'CONFIRMED_PRIMARY'}};
    }
  }
  // Check the actual send against this prefix (including the strict day
  // boundary). The UI repeats dispatch against the live log on acceptance.
  for(const row of [result.suggestion,result.extra]){
    if(!row?.gain.improves)continue;
    const g=row.plan.branches;
    dispatch(input,log,g.nodes.get(g.root).trips.map(t=>({...t,slot:input.target.themes.indexOf(t.theme)})));
  }
  return {status:'review',input,card,original,...result};
}
