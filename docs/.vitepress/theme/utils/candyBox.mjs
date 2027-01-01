import {boxKey} from './box.mjs';
import {requestContext,orderedTeam,version} from './boxTeam/request.mjs';
import {createScheduler} from './boxTeam/scheduler.mjs';
import {reviewTies} from './boxTeam/tieImpact.mjs';
import {summarize,budgets} from './boxTeam/statistics.mjs';
import {simulateBatch} from './winRate.mjs';
import {profileRows,proposals,variants,openingSlots} from './candyBoxSearch.mjs';
import {assess,compareIncome,resources} from './candyBoxRewards.mjs';
import {compareImportedMoves} from './candyBoxControl.mjs';

export const candyBudgets={
  quick:{orders:24,swaps:6,pilot:4,finalists:2,edits:3},
  standard:{orders:60,swaps:18,pilot:12,finalists:3,edits:6},
  deep:{orders:144,swaps:30,pilot:24,finalists:3,edits:10}
};
const defaults={pilot:43001,screen:13001,verify:23001};
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
const cancelled={status:'cancelled'};
const invalid=reason=>({status:'invalid',reason});

function setup(input){
  const {box,context={},quality='quick',metric='rare',minGain=0}=input;
  const seeds={...defaults,...input.seeds};
  if(!box)return invalid('NO_BOX');
  // A projected Box missing its format must not be re-read as a raw save
  // (that would move deployed or unavailable members back into the pool).
  if(!Array.isArray(box.mons)||(!box.format&&box.mons.some(m=>m?.source||m?.away!==undefined)))
    return invalid('INVALID_BOX');
  if(input.mode!==undefined&&input.mode!=='candy')return invalid('INVALID_TARGET');
  const req={revision:input.revision??0,box,context,mode:'candy',night:input.night??false,
    target:{fromFloor:1,...input.target},quality,metric,minGain,seeds};
  let scope;
  try{scope=requestContext(req);}
  catch(error){
    if(error instanceof RangeError||error instanceof SyntaxError)return invalid('INVALID_BOX');
    throw error;
  }
  if(!scope.stock)return scope.reason==='FACTORY_RUNNING'?{...scope,reason:'FACTORY_BUSY'}:scope;
  if(context.playedToday===true)return {status:'locked',reason:'PLAYED_TODAY'};
  if(context.todayType&&context.todayType!==scope.target.type)return invalid('THEME_MISMATCH');
  const missing=[...scope.missing];
  if(context.simulation!==true&&context.factoryRunning===null)missing.push('factoryRunning');
  if(context.borrowed===null)missing.push('borrowed');
  if(context.todayType===null)missing.push('todayType');
  if(context.playedToday===null)missing.push('playedToday');
  if(missing.length){
    if(missing.length!==1||missing[0]!=='unlocked')return {status:'pending',reason:'MISSING_CONTEXT',missing};
    // Old exports do not carry entry progress. Keep this hypothetical plan
    // under a pending result, never advertise it as ready to enter.
    req.context={...context,unlocked:true};
    scope=requestContext(req,scope.stock);
  }
  const borrowed=context.borrowed??[];
  if(!Array.isArray(borrowed)||borrowed.some(k=>!scope.stock.byKey.has(k)))return invalid('INVALID_CONTEXT');
  const excluded=scope.eligibility.filter(x=>x.reason);
  for(const key of new Set(borrowed)){
    if(!scope.byKey.get(key)){
      scope.byKey.set(key,'BORROWED');
      excluded.push({key,reason:'BORROWED'});
    }
  }
  const members=scope.stock.members.filter(m=>!scope.byKey.get(m.key));
  const pool={total:scope.stock.members.length,available:members.length,excluded,
    required:1,shortOfSix:Math.max(0,6-members.length)};
  if(!members.length)return {status:'impossible',reason:'NO_LEGAL_TEAM',pool};
  if(!Object.hasOwn(candyBudgets,quality)||!resources.includes(metric)||
    !Number.isFinite(minGain)||minGain<0)return invalid('INVALID_BUDGET');
  const {pilot,screen,verify}=seeds;
  const intervals=[[pilot,candyBudgets.deep.pilot],[screen,budgets.deep.screen],[verify,budgets.deep.verify]];
  if(intervals.some(([s,n],i)=>!Number.isInteger(s)||s<1||s+n-1>2147483647||
    intervals.slice(0,i).some(([t,m])=>t<s+n&&s<t+m)))return invalid('INVALID_BUDGET');
  const limits=candyBudgets[quality];
  const limit=input.maxCandidates??limits.orders;
  if(!Number.isInteger(limit)||limit<0)return invalid('INVALID_BUDGET');
  if(!limit)return {status:'not-found',reason:'BUDGET_EXHAUSTED',checked:0,pool};
  const swaps=scope.stock.autoSwitch?0:limits.swaps;
  const count=input.maxCandidates??(limits.orders+swaps);
  // The original bans do not affect proposals or the per-block cache keys.
  const {candyOriginal,...searchContext}=req.context;
  req.context=searchContext;
  return {status:'ready',req,scope,members,limits,pool,missing,candyOriginal,limit:Math.min(limit,limits.orders),
    swaps:Math.max(0,Math.min(count-limits.orders,swaps))};
}

function shortlist(rows,n,metric){
  const ranked=rows.slice().sort((a,b)=>compareIncome(a.pilot,b.pilot,metric));
  const out=[],sets=new Set();
  for(const row of ranked){
    const key=JSON.stringify([...row.plan.order].sort());
    if(!sets.has(key)){sets.add(key);out.push(row);}
    if(out.length===n)break;
  }
  for(const row of ranked){
    if(out.length===n)break;
    if(!out.includes(row))out.push(row);
  }
  return out;
}

// The small pilot batches yield between orders. B1 owns the heavier paired
// screen/verification workers, termination, and complete sample reuse.
export function createCandyBoxSolver({workerFactory,events=globalThis.window}={}){
  const scheduler=createScheduler({workerFactory,events});
  const samples=new Map();
  let stamp,active,disposed=false;
  function cancel(){
    active=null;
    scheduler.cancel();
  }
  function clear(){
    cancel();
    samples.clear();
    stamp=undefined;
    scheduler.clear();
  }
  function storage(e){if(e.key===boxKey||e.key===null)clear();}
  const listeners=[['storage',storage],[boxKey,clear],['pagehide',cancel]];
  for(const [type,fn] of listeners)events?.addEventListener(type,fn);
  function dispose(){
    clear();
    disposed=true;
    scheduler.dispose();
    for(const [type,fn] of listeners)events?.removeEventListener(type,fn);
  }

  async function run(job,input,progress){
    const state=setup(input);
    if(state.status!=='ready')return state;
    const {scope,req,members,limits,pool,limit,swaps,missing}=state;
    const {metric,seeds,quality}=req;
    const condition=orderedTeam(scope,{order:[members[0].key]}).condition;
    const next=JSON.stringify([version,req.revision,scope.stock.members,condition,req.context,seeds.pilot]);
    if(next!==stamp){samples.clear();stamp=next;}
    const profiles=[];
    let last=performance.now();
    async function checkpoint(message){
      if(active!==job)return;
      progress(message);
      if(performance.now()-last>=12){await pause();last=performance.now();}
    }
    for(let i=0;i<members.length;i+=48){
      profiles.push(...profileRows(members.slice(i,i+48),condition));
      await checkpoint({phase:'profile',done:profiles.length,total:members.length});
      if(active!==job)return cancelled;
    }
    const candidates=proposals(scope,profiles,limit);
    if(!candidates.length)return {status:'not-found',reason:'BUDGET_EXHAUSTED',checked:0,pool};
    const work={pilotComputed:0,pilotReused:0,pilotCapped:0,orders:0,swaps:0,edits:0,
      profiled:profiles.length,bySize:{},finalists:0};
    function pilot(plan){
      const batches=[];
      for(let i=0;i<limits.pilot;i+=4){
        const seed=seeds.pilot+i;
        const key=JSON.stringify([plan.order,plan.changes,seed]);
        let batch=samples.get(key);
        if(batch)work.pilotReused+=batch.n;
        else{
          batch=simulateBatch({...condition,team:plan.team,seed,runs:4,toFloor:120});
          if(samples.size>=2048)samples.delete(samples.keys().next().value);
          samples.set(key,batch);
          work.pilotComputed+=batch.n;
        }
        work.pilotCapped+=batch.wins;
        batches.push(batch);
      }
      return summarize(condition,batches);
    }
    const rows=[];
    const seen=new Set();
    function screen(plan,phase,done,total){
      const n=plan.order.length;
      work.bySize[n]=(work.bySize[n]??0)+1;
      work.orders++;
      seen.add(JSON.stringify(plan.order));
      rows.push({plan,pilot:pilot(plan)});
      return checkpoint({phase,done,total});
    }
    for(const plan of candidates){
      await screen(plan,'pilot',rows.length+1,candidates.length);
      if(active!==job)return cancelled;
    }
    // When auto-switch is off, refine the actual order of promising rosters.
    // Round-robin over the best distinct sets; no verification seeds used.
    if(swaps){
      const leaders=shortlist(rows,limits.finalists,metric);
      const extra=[];
      for(let i=0;i<5;i++)for(let j=i+1;j<6;j++)for(const {plan} of leaders){
        if(j>=plan.order.length||extra.length>=swaps)continue;
        const order=plan.order.slice();
        [order[i],order[j]]=[order[j],order[i]];
        const id=JSON.stringify(order);
        if(seen.has(id))continue;
        seen.add(id);
        extra.push(orderedTeam(scope,{order}));
      }
      for(const plan of extra){
        await screen(plan,'swap',++work.swaps,extra.length);
        if(active!==job)return cancelled;
      }
    }
    const full=rows.filter(x=>x.plan.order.length===6);
    work.fullSets=new Set(full.map(x=>JSON.stringify(x.plan.order.slice().sort()))).size;
    work.fullLeads=new Set(full.map(x=>x.plan.order[0])).size;
    const finalists=shortlist(rows,limits.finalists,metric);
    const plans=[];
    const edits=finalists.map(row=>variants(scope,row.plan,limits.edits));
    const totalEdits=edits.reduce((n,list)=>n+list.length,0);
    for(const [index,{plan,pilot:base}] of finalists.entries()){
      let best=base,changes=[];
      for(const edit of edits[index]){
        const adjusted=pilot(edit);
        if(adjusted[metric]>best[metric]){best=adjusted;changes=edit.changes;}
        work.edits++;
        await checkpoint({phase:'edits',done:work.edits,total:totalEdits});
        if(active!==job)return cancelled;
      }
      plans.push({order:plan.order,changes});
    }
    const report=await scheduler.start({...req,candidates:plans},progress).result;
    if(active!==job)return cancelled;
    if(report.status!=='complete')return report;
    work.finalists=report.plans.length;
    const trials=report.plans.reduce((n,p)=>n+(p.baseline.n+p.screen.baseline.n)*(p.adjusted?2:1),0);
    work.finalComputed=report.cached?0:report.computed;
    work.finalReused=trials-work.finalComputed;
    const results=report.plans.map((p,i)=>{
      const result=assess(p,finalists[i].pilot);
      const {team}=orderedTeam(scope,result);
      return {...result,team,opening:openingSlots(team,condition)};
    });
    results.sort((a,b)=>compareIncome(a.rank,b.rank,metric));
    // Only the fixed winner needs the imported control. Do not rank with it.
    if(state.candyOriginal){
      const check=await compareImportedMoves(scheduler,req,scope,results[0],state.candyOriginal,progress);
      if(active!==job)return cancelled;
      if(check?.status==='invalid-original')results[0].invalidOriginal=true;
      else if(check){
        if(check.status!=='complete')return check;
        results[0].original=check.original;
        work.controlComputed=check.computed;
      }
    }
    const best=finalists[0].pilot[metric];
    const reserves=rows.filter(r=>r.pilot.multiTieRuns&&best-r.pilot[metric]<=Math.max(1,best/limits.pilot))
      .sort((a,b)=>compareIncome(a.pilot,b.pilot,metric)).map(r=>r.plan);
    const review=reviewTies(scheduler,{...req,budget:input.budget},results,reserves,progress);
    let impact;
    if(review){
      const checked=await review.result;
      if(active!==job)return cancelled;
      if(checked.status!=='complete')return checked;
      impact=checked.impact;
    }
    const result={status:'complete',mode:'candy',revision:req.revision,quality,metric,target:scope.target,
      ...impact&&{tieImpact:impact},
      seeds,version,autoSwitch:condition.autoSwitch,night:condition.night,pool,work,
      recommendation:results[0],finalists:results};
    if(missing.length){
      const {status,...conditional}=result;
      return {status:'pending',reason:'MISSING_CONTEXT',missing,conditional};
    }
    return result;
  }

  function start(input,progress=()=>{}){
    if(disposed)throw new Error('Solver disposed');
    cancel();
    const job={};
    active=job;
    const result=run(job,input,progress).then(value=>active===job?value:cancelled);
    return {result,cancel:()=>{if(active===job)cancel();}};
  }
  return {start,cancel,clear,dispose};
}
