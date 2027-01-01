import {boxKey,pickBox} from './box.mjs';
import {simulateBatch} from './winRate.mjs';
import {requestContext,orderedTeam,capacity,version} from './boxTeam/request.mjs';
import {budgets,summarize} from './boxTeam/statistics.mjs';
import {createScheduler} from './boxTeam/scheduler.mjs';
import {profile,candidates} from './blocBoxCandidates.mjs';
import {blocCalendar,lootTable,rewards,byReward,confirmEdit,improved} from './blocBoxRewards.mjs';

export {blocCalendar};
export const strategy=version+'/bloc-4-forms';
export const searchBudget={
  quick:{orders:36,promote:0,runoff:0,samples:10,finalists:2},
  standard:{orders:108,promote:18,runoff:8,samples:100,finalists:3},
  deep:{orders:336,promote:32,runoff:12,samples:500,finalists:4}
};
const defaults={scout:41001,screen:13001,verify:23001};
const cancelled={status:'cancelled'};
const pause=()=>globalThis.scheduler?.yield?.()??new Promise(resolve=>setTimeout(resolve,0));
const cost=changes=>changes.reduce((s,c)=>s+c.disable.length+c.restore.length,0);
const rank=(a,b)=>byReward(a.estimate,b.estimate)||cost(a.changes)-cost(b.changes)||
  b.estimate.avgDamage-a.estimate.avgDamage;

function validRanges(seeds){
  const spans=Object.keys(defaults).map(k=>[seeds[k],k==='scout'?searchBudget.deep.samples:budgets.deep[k]])
    .sort((a,b)=>a[0]-b[0]);
  return spans.every(([s,n],i)=>Number.isInteger(s)&&s>0&&s<=2147483647-9999&&
    (!spans[i+1]||s+n<=spans[i+1][0]));
}

function readyScope(input){
  if(!input.box)return {status:'error',reason:'NO_BOX'};
  // Protect compact exports without a format tag from being re-projected
  // as raw saves (B1 would silently lose away/source and taste fields).
  if(input.box.format===undefined&&input.box.mons?.some?.(m=>m?.source))
    return {status:'error',reason:'INVALID_BOX'};
  let scope;
  try{
    if(input.box.format===undefined)input.box=pickBox(input.box);
    scope=requestContext(input);
  }
  catch(e){
    if(e.message==='RULE_MISMATCH')return {status:'error',reason:e.message};
    if(e instanceof RangeError||e instanceof SyntaxError||e instanceof TypeError)
      return {status:'error',reason:'INVALID_BOX'};
    throw e;
  }
  if(!scope.stock)return scope;
  if(scope.target.date!==undefined){
    const calendar=blocCalendar(scope.target.date);
    if(calendar.id!==scope.target.id||calendar.flavor!==scope.target.flavor)
      return {status:'invalid',reason:'CALENDAR_MISMATCH',calendar};
  }
  if(scope.status==='pending')return {status:'pending',reason:'MISSING_CONTEXT',missing:scope.missing};
  return scope;
}

function countBy(rows,field){
  const counts={};
  for(const row of rows)counts[row[field]]=(counts[row[field]]??0)+1;
  return counts;
}

// Single-threaded, short scout blocks yield to cancellation. The B1 worker
// performs the second screen and independent verification for finalists only.
async function scout(scope,rows,params,controller){
  const {cache,progress,stopped}=controller,{seeds,quality,budget}=params;
  const table=lootTable(scope.target);
  const stats={orders:rows.length,bySource:countBy(rows,'kind'),bySize:{},reused:0,computed:0,
    distinctMembers:new Set(rows.flatMap(r=>r.order)).size,editedTeams:0,promoted:0,carried:0};
  for(const r of rows)stats.bySize[r.order.length]=(stats.bySize[r.order.length]??0)+1;
  let deadline=performance.now()+12;
  async function evaluate(row,blocks,previous=0){
    const variants=[[]];
    if(row.changes.length)variants.push(row.changes.slice(0,1));
    if(row.changes.length>1)variants.push(row.changes);
    let best,baseline;
    for(const changes of variants){
      const team=orderedTeam(scope,{order:row.order,changes});
      if(team.status!=='ready')throw new Error('Invalid generated team: '+team.reason);
      const q={...team.condition,team:team.team};
      const prefix=JSON.stringify([row.order,changes]),batches=[];
      for(let i=0;i<blocks;i++){
        const seed=seeds.scout+i*10,key=prefix+'/'+seed;
        let batch=cache.get(key);
        if(batch){
          if(i<previous)stats.carried+=10;
          else stats.reused+=10;
        }
        else{
          batch=simulateBatch({...q,seed,runs:10});
          stats.computed+=10;
          if(cache.size>=4096)cache.delete(cache.keys().next().value);
          cache.set(key,batch);
        }
        batches.push(batch);
        if(performance.now()>=deadline){
          await pause();
          if(stopped())return;
          deadline=performance.now()+12;
        }
      }
      const estimate=rewards(table,summarize(q,batches));
      if(!changes.length)baseline=estimate;
      else if(!['blocks','rainbow'].some(k=>improved(baseline,estimate,k)))continue;
      const pick={order:row.order,kind:row.kind,changes,estimate,baseline};
      if(!best||rank(pick,best)<0)best=pick;
    }
    return best;
  }

  const first=[],byOrder=new Map();
  for(const row of rows){
    if(row.changes.length)stats.editedTeams++;
    const pick=await evaluate(row,1);
    if(stopped())return;
    first.push(pick);
    byOrder.set(pick.order,row);
    progress({phase:'scout',done:first.length,total:rows.length,reused:stats.reused});
    if(stopped())return;
  }
  let ranked=first.sort(rank),previous=1;
  for(const [phase,limit,n] of [['promoted',budget.promote,budgets[quality].screen],
    ['runoff',budget.runoff,budget.samples]]){
    if(!limit)break;
    const next=[];
    for(const r of ranked.slice(0,limit)){
      next.push(await evaluate(byOrder.get(r.order),n/10,previous));
      if(stopped())return;
      progress({phase,done:next.length,total:Math.min(ranked.length,limit),reused:stats.reused});
      if(stopped())return;
    }
    stats[phase]=next.length;
    ranked=next.sort(rank);
    previous=n/10;
  }
  const finalists=ranked.slice(0,budget.finalists);
  // Keep an unedited fallback if an optimistic edit later fails its gate.
  const plain=ranked.map(r=>({...r,changes:[],estimate:r.baseline})).sort(rank)[0];
  if(!finalists.some(r=>r.order===plain.order))finalists[finalists.length-1]=plain;
  return {finalists,stats};
}

function checkedPlan(scope,table,plan,pick){
  const baseline=rewards(table,plan.baseline);
  const adjusted=plan.adjusted&&rewards(table,plan.adjusted);
  const screen={baseline:rewards(table,plan.screen.baseline),
    adjusted:plan.adjusted&&rewards(table,plan.screen.adjusted)};
  const edit=adjusted?confirmEdit(screen,baseline,adjusted):null;
  const changes=edit?.accepted?plan.proposed:[];
  const {team}=orderedTeam(scope,{order:plan.order,changes});
  return {order:plan.order,team,kind:pick.kind,proposed:plan.proposed,changes,edit,
    screen,baseline,adjusted,selected:changes.length?adjusted:baseline,
    estimate:changes.length?pick.estimate:pick.baseline};
}

// One instance per active Box view. Do not feed an existing team, a public
// recommendation, or a saved expected result into the candidate generator.
export function createBlocSolver({workerFactory,events=globalThis.window}={}){
  const scheduler=createScheduler({workerFactory,events:null}),cache=new Map();
  let active,disposed=false,snapshot,serial=0;
  function cancel(){
    active=null;
    scheduler.cancel();
  }
  function clear(){
    cancel();
    snapshot=undefined;
    cache.clear();
    scheduler.clear();
  }
  function storage(e){if(e.key===boxKey||e.key===null)clear();}
  const bindings=[['pagehide',cancel],['storage',storage],[boxKey,clear]];
  for(const [k,fn] of bindings)events?.addEventListener(k,fn);
  function dispose(){
    disposed=true;
    clear();
    scheduler.dispose();
    for(const [k,fn] of bindings)events?.removeEventListener(k,fn);
  }
  async function run(raw,job,progress){
    const stopped=()=>job!==active;
    const {box,revision=0,context={},night=false,target,quality='quick'}=raw;
    const input={mode:'bloc',box,revision,context,night,target};
    const scope=readyScope(input);
    if(scope.status!=='ready'){
      if(!box)clear();
      return scope;
    }
    const pool=capacity(scope);
    pool.excluded=countBy(scope.eligibility.filter(m=>m.reason),'reason');
    if(!pool.possible)return {status:'impossible',reason:'NO_LEGAL_TEAM',pool};
    const seeds={...defaults,...raw.seeds};
    if(!Object.hasOwn(searchBudget,quality)||!validRanges(seeds))
      return {status:'error',reason:'INVALID_BUDGET'};
    const budget=searchBudget[quality],limit=raw.limit??budget.orders;
    if(!Number.isInteger(limit)||limit<0||limit>budget.orders)return {status:'error',reason:'INVALID_BUDGET'};
    if(!limit)return {status:'not-found',reason:'BUDGET_EXHAUSTED',pool,checked:0};
    const {stock}=scope;
    const key=JSON.stringify([strategy,revision,stock.members,stock.autoSwitch,scope.eligibility,scope.target,night]);
    if(snapshot!==key){snapshot=key;cache.clear();}
    // Freeze the validated input across async steps, without retaining a raw save.
    input.box={format:'pc-box-1',mons:stock.members,autoSwitch:stock.autoSwitch,
      // The finalist scheduler parses this snapshot again. Keep held helpers outside the roster.
      ...stock.heldSupports&&{heldSupports:stock.heldSupports},shinyDex:[...stock.shinyDex]};
    input.target=scope.target;
    input.context=context.simulation===true?{simulation:true}:{unlocked:true};
    const t0=performance.now(),profiles=[];
    for(const m of stock.members){
      if(scope.byKey.get(m.key))continue;
      profiles.push(profile(m,scope.target));
      if(profiles.length%256===0){
        await pause();
        if(stopped())return cancelled;
      }
    }
    const rows=candidates(profiles,limit);
    if(!rows.length)return {status:'not-found',reason:'BUDGET_EXHAUSTED',pool,checked:0};
    const t1=performance.now();
    const screened=await scout(scope,rows,{seeds,quality,budget},{cache,progress,stopped});
    if(stopped())return cancelled;
    const {finalists,stats}=screened,t2=performance.now();
    let verifyStart=t2;
    const verified=await scheduler.start({...input,seeds,quality,
      candidates:finalists.map(({order,changes})=>({order,changes}))},
      ({phase,done,total,reused})=>{
        if(phase==='screen')verifyStart=performance.now();
        progress({phase,done,total,reused});
      }).result;
    if(stopped())return cancelled;
    if(verified.status!=='complete')return verified;
    if(verified.rejected.length)throw new Error('Finalist rejected: '+verified.rejected[0].reason);
    const table=lootTable(scope.target);
    // Revert failed edits. Rank by the scout estimates of the retained
    // configurations, never by the independent verification draws.
    const plans=verified.plans.map((plan,i)=>checkedPlan(scope,table,plan,finalists[i])).sort(rank);
    const sides=plans.reduce((s,p)=>s+(p.adjusted?2:1),0);
    const {screen,verify}=budgets[quality],samples=sides*(screen+verify);
    return {status:'complete',strategy,revision,quality,target:scope.target,seeds,pool,autoSwitch:stock.autoSwitch,
      plans,recommended:plans[0],scout:stats,final:{orders:plans.length,sides,screen:sides*screen,verify:sides*verify,
        computed:verified.cached?0:verified.computed,reused:verified.cached?samples:verified.reused,cached:verified.cached},
      ms:{generate:t1-t0,scout:t2-t1,screen:verifyStart-t2,verify:performance.now()-verifyStart}};
  }
  function start(request,progress=()=>{}){
    if(disposed)throw new Error('Solver disposed');
    cancel();
    const job=active=++serial;
    const result=Promise.resolve().then(()=>job===active?run(request,job,progress):cancelled)
      .finally(()=>{if(job===active)active=null;});
    return {jobId:job,result,cancel:()=>{if(job===active)cancel();}};
  }
  return {start,cancel,clear,dispose};
}
