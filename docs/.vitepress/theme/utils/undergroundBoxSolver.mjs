import {boxKey,parseBox} from './box.mjs';
import {solveBranches} from './undergroundBoxPolicy.mjs';
import {price as priceDynamic} from './undergroundBoxDynamic.mjs';
import {version,requestContext,borrowKey,reportAlgorithm} from './boxTeam/request.mjs';
import {normalizeGoal,defaultGoal,optimizeGoals,goalModel} from './undergroundBoxGoals.mjs';
import {startSteps,advanceSteps,endSteps} from './undergroundBoxSteps.mjs';
import {deadlineWeight} from './undergroundBoxMidnight.mjs';
import {loanContext,prefixScope,dispatchPool,dispatchDetails,dispatchTeam,loanOf,guestValue} from './undergroundBoxLoans.mjs';
import {createUndergroundSamples} from './undergroundBoxSamples.mjs';
import {budgets,ranges} from './boxTeam/statistics.mjs';
import {themes,initialState,planDay,planWaves,waveContext,balancedRoster,checkDay,comparePlans,earlierWaves} from './undergroundBoxDay.mjs';
import {bestRoster,resources,shortlistRosters,waveFrontier} from './undergroundBoxRosters.mjs';
import {competingPairs,recheckPair} from './undergroundBoxUncertainty.mjs';
import {lootModel,lootVersion} from './undergroundBoxLoot.mjs';
import {candidateRows,loanSwaps,reserveSwaps,moveTrials,searchLimits,partnerRanks,partnerRows,pairDraft} from './undergroundBoxCandidates.mjs';
import {tierBonus,withGuests,defaultLoanPool,loanUsage} from './undergroundBoxBorrow.mjs';

// Preserve the exact 10/30/100 seed prefixes used by all grades and
// challenges. Adjacent seeds within a prefix need only one worker message.
function screenRanges(grade,seeds){
  let seed=seeds.screen;
  const parts=[];
  for(const end of [budgets.quick.screen,budgets.standard.screen,budgets.deep.screen]){
    parts.push({seed,runs:seeds.screen+end-seed});
    seed=seeds.screen+end;
    if(end===budgets[grade].screen)break;
  }
  return parts;
}

const rules=version+'/'+reportAlgorithm('underground')+'/'+lootVersion;
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const identity=t=>JSON.stringify([t.theme,t.fromFloor,t.order]);
const candidate=({theme,fromFloor,order,changes=[]})=>({theme,fromFloor,order,changes});
const fail=(status,reason,more)=>({status,reason,...more});
const cancelled=()=>fail('cancelled','CANCELLED');
const record=(m,k,x,capacity)=>{
  while(m.size>=capacity)m.delete(m.keys().next().value);
  m.set(k,x);
};
function validBudget(q,seeds,window,gain){
  return Object.hasOwn(budgets,q)&&[seeds?.screen,seeds?.verify].every(n=>
    Number.isInteger(n)&&n>0&&n<=2147483647-9999)&&
    (seeds.screen+100<=seeds.verify||seeds.verify+10000<=seeds.screen)&&
    Number.isFinite(window)&&window>0&&window<=1500&&Number.isFinite(gain)&&gain>=0;
}

// Expected value integrates over all cleared-floor outcomes. A change must
// pass both panels and exceed a conservative two-standard-error margin.
// Pairing shares seeds; B1 histograms do not include the paired covariance.
function standardError(value,start,stats){
  let s=0;
  const mean=value(start,stats).eq;
  for(const [f,n] of Object.entries(stats.counts)){
    const eq=value(start,{counts:{[f]:1},n:1}).eq;
    s+=n*(eq-mean)**2;
  }
  return Math.sqrt(s/(stats.n*(stats.n-1)));
}
export function checkedRow(row,p,value,minGain){
  const start=row.fromFloor,base=value(start,p.baseline);
  const adjusted=p.adjusted?value(start,p.adjusted):null;
  const gain=adjusted?adjusted.eq-base.eq:0;
  const margin=adjusted?2*(standardError(value,start,p.baseline)+standardError(value,start,p.adjusted)):0;
  const screenGain=adjusted?value(start,p.screen.adjusted).eq-value(start,p.screen.baseline).eq:0;
  const use=gain>Math.max(margin,minGain)&&screenGain>0;
  const chosen=use?p.adjusted:p.baseline;
  return {...candidate(row),...row.resources&&{resources:row.resources},...row.quota&&{quota:row.quota},
    packed:row.packed,...(use?adjusted:base),changes:use?p.proposed:[],
    measuredGain:gain,acceptedGain:use?gain:0,proposed:p.proposed,margin,screenGain,
    baseline:base,adjusted,baseMean:p.baseline.mean,baseExits:p.baseline.exits,
    trials:chosen.n,terminal:chosen.counts,baseTerminal:p.baseline.counts,exits:chosen.exits,meanFloor:chosen.mean};
}
function group(rows){
  const map=new Map();
  for(const row of rows){
    if(!map.has(row.theme))map.set(row.theme,[]);
    map.get(row.theme).push(row);
  }
  return map;
}
function solve(initial,rows,options){
  const map=group(rows);
  const plan=options.fixed?planWaves:planDay;
  const a=plan(initial,map,options);
  const b=plan(initial,map,{...options,easy:true});
  return {income:comparePlans(a,b,false)<=0?a:b,easy:comparePlans(a,b,true)<=0?a:b};
}
const selectedRows=plans=>[...new Map([plans.income,plans.easy].flatMap(plan=>plan.trips)
  .filter(t=>!t.protected).map(t=>[identity(t),t])).values()];

// loanSwaps handles owned trios. For an occupied guest slot only change
// the template, preserving both owners, their positions and the cave.
function guestChoices(scope,trip){
  const guest=loanOf(scope,trip);
  const resources=trip.order.filter(k=>k!==guest.key);
  return [...new Set([guest,...scope.loans])].map(m=>({
    theme:trip.theme,fromFloor:trip.fromFloor,resources,
    order:trip.order.map(k=>k===guest.key?m.key:k)
  }));
}

function otherStarts(starts,from,quality){
  const levels=[...new Set(starts)].filter(f=>f!==from).sort((a,b)=>a-b);
  // Cover the far end of the unlocked range first, including low starts
  // for a team that already leaves from the highest floor.
  return levels.sort((a,b)=>Math.abs(b-from)-Math.abs(a-from)).slice(0,searchLimits[quality].starts);
}

// The two stone tiers decide every dispatch. Only the finished cards are
// priced again, using the original clocks, friendship and collection window.
function showCandy(report,goal){
  if(!report.income)return report;
  const model=goalModel(goal,report.profile);
  for(const plan of new Set([report.income,report.easy])){
    const today=model.project(plan,plan.now??0,plan.today.remaining);
    plan.today={...plan.today,full:{...plan.today.full,candy:today.full.candy},
      scheduled:{...plan.today.scheduled,candy:today.scheduled.candy}};
    plan.goalTotals={...plan.goalTotals,candy:today.full.candy};
  }
  const d=report.dynamic;
  if(d){
    const {today,goalTotals}=priceDynamic(d.branches,goal,report.profile,d.today.remaining);
    Object.assign(d,{today,goalTotals});
  }
  return {...report,goal,focus:'stones'};
}

export function createUndergroundSolver({workerFactory,events=globalThis.window,loanPool=defaultLoanPool}={}){
  const samples=createUndergroundSamples(workerFactory,{admitted:true});
  let active,snapshot,previous,panels,disposed=false,serial=0;
  const reports=new Map();
  function cancel(){
    if(active){active.cancelled=true;active=null;}
    samples.release();
  }
  function clear(){
    cancel();samples.clear();reports.clear();snapshot=previous=panels=undefined;
  }
  const storage=e=>{if(e.key===boxKey||e.key===null)clear();};
  events?.addEventListener('storage',storage);
  events?.addEventListener(boxKey,clear);
  events?.addEventListener('pagehide',cancel);
  function dispose(){
    disposed=true;clear();samples.dispose();
    events?.removeEventListener('storage',storage);
    events?.removeEventListener(boxKey,clear);
    events?.removeEventListener('pagehide',cancel);
  }
  function start(input,progress=()=>{}){
    return launch(input,progress,false);
  }
  // Only warm combat observations for a confirmed dispatch. Never save a
  // report or select future bays until the next real screen is supplied.
  function prepare(input,progress=()=>{}){
    return launch(input,progress,true);
  }
  function launch(input,progress,preparing){
    if(disposed)throw Error('Solver disposed');
    cancel();
    const job=active={id:++serial,cancelled:false,preparing};
    const request=structuredClone(input);
    const goal=request.goal===undefined?request.context?.goal:request.goal;
    const displayCandy=request.undergroundFocus==='stones'&&goal?.candy===true&&
      Array.isArray(goal.stones)&&goal.stones.length===2&&goal.stones[0]===3&&goal.stones[1]===4;
    if(displayCandy){
      // Canonicalize before screening, loan nominations and the worker cache.
      const source=request.goal===undefined?request.context:request;
      source.goal={stones:goal.stones,candy:false};
      delete request.undergroundFocus;
    }
    const result=run(request,progress,job).then(r=>job.cancelled?cancelled():displayCandy?showCandy(r,goal):r)
      .finally(()=>{if(active===job){active=null;samples.release();}});
    return {jobId:job.id,result,cancel:()=>{if(active===job)cancel();}};
  }
  async function run(input,notify,job){
    const tier=input.context?.borrowTier;
    if(tier!==undefined){
      if(!Number.isInteger(tier)||tier<0||tier>=tierBonus.length||input.loans!==undefined||input.context.useLoans===false)
        return fail('invalid','INVALID_CONTEXT');
      delete input.context.borrowTier;
    }
    const expires=input.context?.undergroundExpires;
    const dynamic=input.dynamic;
    if(job.preparing&&(!dynamic?.pending||!input.resume?.trips?.length))return fail('invalid','MISSING_DISPATCH');
    if(dynamic?.pending&&!job.preparing)return fail('pending','WAIT_FOR_WAVE_OR_CAVES');
    const leftToday=()=>Math.max(0,(expires-Date.now())/60000);
    if(expires!==undefined&&(!Number.isSafeInteger(expires)||leftToday()>1500))
      return fail('invalid','INVALID_WINDOW');
    const {revision=0,quality='quick',seeds={screen:13001,verify:23001},minGain=0,
      themeSeed=7027,profile={},resume=input.context?.undergroundResume}=input;
    // Keep the full-day template as a candidate even near midnight.
    // A fall-back Sunday has up to 25 real hours before the next reset.
    const windowMinutes=input.windowMinutes??(expires!==undefined&&
      (resume?.now??0)+leftToday()>1440?1500:1440);
    if(!input.box){samples.clear();reports.clear();snapshot=previous=panels=undefined;return fail('error','NO_BOX');}
    const cap=input.budget?.maxCandidates;
    if(!validBudget(quality,seeds,windowMinutes,minGain)||!Number.isSafeInteger(themeSeed)||
      (cap!==undefined&&(!Number.isSafeInteger(cap)||cap<0)))
      return fail('invalid','INVALID_BUDGET');
    if(!profile||Object.entries(profile).some(([k,v])=>!['plate','geo4','fossil','stone','stone2','evo','sinnoh'].includes(k)||
      typeof v!=='boolean'))return fail('invalid','INVALID_PROFILE');
    let box,scope,initial,day,goal;
    try{
      goal=normalizeGoal(input.goal===undefined?input.context?.goal:input.goal);
      if(input.context)delete input.context.goal;
      if(input.box.format===undefined&&input.box.mons?.some(m=>m.source!==undefined))
        return fail('invalid','INVALID_BOX');
      box=parseBox(JSON.stringify(input.box));
      // The native expedition sandbox omits the setting. Do not edit the import.
      scope=requestContext({...input,revision,box:{...box,autoSwitch:true},mode:'underground'});
      if(scope.status!=='ready')return fail(scope.status,scope.reason??'MISSING_CONTEXT',{missing:scope.missing});
      const visible=scope.target.themes;
      scope={...scope,target:{...scope.target,themes}};
      day=loanContext(scope,input.context);
      initial=initialState(scope,visible,themeSeed,resume);
      if(dynamic){
        const budget=dynamic.compareVisits;
        if(!['income','easy'].includes(dynamic.mode)||input.loans!==undefined||
          budget!==undefined&&(!Number.isInteger(budget)||budget<1||budget>scope.target.maxTrips)||
          scope.target.slots!==4||visible.length!==4||!Array.isArray(dynamic.busy??[]))
          return fail('invalid','INVALID_DYNAMIC_REQUEST');
        if(initial.trips.some(t=>t.claim>initial.now))return fail('pending','WAIT_FOR_WAVE_OR_CAVES');
        for(const key of dynamic.busy??[]){
          if(!scope.stock.byKey.has(key))return fail('invalid','UNKNOWN_BUSY');
          initial.used.add(key);
        }
      }
    }catch(error){
      if(error instanceof RangeError)return fail('invalid',error.message==='Invalid Box file'?'INVALID_BOX':error.message);
      throw error;
    }
    if(initial.now>windowMinutes||initial.trips.some(t=>t.end>windowMinutes))return fail('invalid','INVALID_WINDOW');
    const focus=goal.candy&&goal.stones.length?(input.undergroundFocus??'balanced'):'balanced';
    if(!['balanced','candy','stones'].includes(focus))return fail('invalid','INVALID_GOAL');
    const stamp=JSON.stringify([rules,revision,box,scope.loans,day]);
    if(stamp!==snapshot){samples.clear();reports.clear();snapshot=stamp;previous=panels=undefined;}
    // The calendar date belongs in the persisted request. Within that day
    // a fresh explicit start must compare against the actual remaining time.
    const clock=expires===undefined?(dynamic?{now:initial.now,left:()=>windowMinutes-initial.now}:null):
      {now:initial.now,left:leftToday,model:goalModel(goal,profile)};
    const settings=[quality,seeds,themeSeed,input.target,input.context,input.night,profile,minGain,windowMinutes,resume,cap,goal];
    const baseKey=JSON.stringify([...settings,focus,dynamic]);
    if(clock&&!clock.left())return fail('invalid','DAY_EXPIRED');
    const cached=key=>{
      const saved=structuredClone(reports.get(key).report);
      return {...saved,cached:true,computed:0,reused:saved.computed+saved.reused};
    };
    const frozen=expires===undefined&&!job.preparing;
    if(frozen&&tier===undefined&&reports.has(baseKey))return cached(baseKey);
    const templates=tier===undefined?null:loanPool();
    if(job.cancelled)return cancelled();
    const tierKey=templates&&JSON.stringify([borrowKey,rules,tier,baseKey,templates]);
    if(frozen&&tierKey&&reports.has(tierKey))return cached(tierKey);
    // Box keys are local to this exact import. Never carry a position
    // across imports, even if the species and colour happen to match.
    const signature=JSON.stringify([themeSeed,input.target,input.context,input.night,profile,minGain,
      windowMinutes,resume,cap,goal,focus,tier,templates]);
    const prior=previous?.signature===signature?previous.rows:null;
    const saved=new Map();
    // A worker can still have a final report after the smaller page cache
    // has evicted it. Keep its actual completed/skipped phases with the hit.
    let ledger=startSteps({goal,undergroundFocus:focus,context:{borrowTier:tier}});
    function emit(event){
      ledger=advanceSteps(ledger,event);
      notify(event);
    }
    let hypothesis,loanSearch;
    if(tier!==undefined&&initial.trips.length<scope.target.maxTrips){
      emit({phase:'borrow',jobId:job.id});
      if(job.cancelled)return cancelled();
      const pool=withGuests(scope,initial,input.context,templates,quality);
      if(pool.status!=='ready')return pool;
      scope=pool.pool;
      loanSearch=pool.search;
      if(loanSearch.shortlisted)hypothesis={tier,bonus:tierBonus[tier]};
    }
    const priority=focus==='candy'||!goal.stones.length?'candy':
      goal.stones.length===5?'stone-equivalent':'stone-'+goal.stones.at(-1);
    function search(policy){
      const progress=policy?event=>emit({...event,axis:policy.axis}):emit;
      return schedule({input,progress,job,scope,initial,day,box,revision,quality,seeds,
        minGain,windowMinutes,themeSeed,profile,cap,hypothesis,policy,prior,saved,priority,clock});
    }
    for(const key of dynamic?.busy??[])scope.byKey.set(key,'BUSY');
    const branchMode=themes.length===12&&(!initial.trips.length||
      dispatchPool(scope,initial,day,!!hypothesis).pool.tripUpperBound>initial.trips.length);
    if(dynamic&&!branchMode)return fail('partial','NO_LEGAL_TEAM');
    if(branchMode&&input.target.themes.length!==initial.bays.length)return fail('pending','WAIT_FOR_WAVE_OR_CAVES');
    // Keep one set of verified formations separate from finished plans.
    // A changed remaining window can nominate a different timely start.
    const panelKey=branchMode&&(dynamic||goal.candy&&goal.stones.length)?JSON.stringify([...settings,tier,templates,
      dynamic?(dynamic.busy??[]):null,dynamic?.regroup===true]):null;
    let completed;
    const result=branchMode?await solveBranches({input,scope,initial,day,quality,hypothesis,goal,profile,seeds,
      panels:!job.preparing&&panels?.key===panelKey?panels.data:null,
      retain:data=>{completed=data;},
      revision,focus,minGain,clock,windowMinutes,samples,emit,job,parts:screenRanges(quality,seeds),
      checkedRow,cap,rules,themeSeed}):defaultGoal(goal)?await search():
      await optimizeGoals(goal,profile,search,job,{focus,clock,maxTrips:scope.target.maxTrips});
    if(!job.cancelled&&result.income)emit({phase:'finalize',jobId:job.id});
    if(job.cancelled)return cancelled();
    if(clock&&!clock.left())return fail('invalid','DAY_EXPIRED');
    if(result.income){
      if(panelKey)panels={key:panelKey,data:completed};
      if(loanSearch){
        const opening=result.dynamic?.mode==='income'?
          {...result.dynamic,trips:[...initial.trips,...result.dynamic.trips]}:result.income;
        result.borrow=loanUsage(tier,loanSearch,opening,result.easy);
      }
      // Retain the two final itineraries and their floor distributions.
      // Margins and whole-day price breakdowns are ranking inputs only.
      for(const plan of new Set([result.income,result.easy])){
        if(plan.branches)continue;
        if(plan.goalTotals){
          const {scores,candy,excluded}=plan.goalTotals;
          plan.goalTotals=plan.today?{excluded}:{scores,candy,excluded};
        }
        if(plan.today){
          const {remaining,scheduled:{scores,candy,eq}}=plan.today;
          plan.today={remaining,scheduled:{scores,candy,eq}};
        }
      }
      result.focus=focus;
      if(saved.size)previous={signature,rows:saved};
      result.undergroundSteps=endSteps(ledger,'done');
      // Real deadlines keep the battle cache, never a finished plan priced
      // before a potentially long search. A frozen simulation can hit both.
      if(frozen)record(reports,tierKey??baseKey,{report:structuredClone(result)},dynamic?2:8);
    }
    return result;
  }
  async function schedule({input,progress:notify,job,scope,initial,day,box,revision,quality,seeds,
    minGain,windowMinutes,themeSeed,profile,cap,hypothesis,policy,prior,saved,priority,clock}){
    let stage=0;
    const progress=event=>notify({...event,stage});
    const {available,borrowing,pool,limits}=dispatchPool(scope,initial,day,!!hypothesis);
    if(!pool.possible)return fail('impossible','NO_LEGAL_TEAM',{pool,borrowing});
    if(cap===0)return fail('not-found','BUDGET_EXHAUSTED',{pool,checked:0});
    const left=pool.tripUpperBound-initial.trips.length;
    if(left>0)progress({phase:'profile',jobId:job.id});
    const active=initial.bays.filter(b=>b.job!=null).length;
    const fixed=initial.bays.length>=3&&initial.bays.every(b=>!b.conditional)&&
      (!active||initial.trips.every(t=>t.wave===0&&t.claim>initial.now));
    if(initial.bays.length>=3&&!fixed)return fail('pending','WAIT_FOR_WAVE_OR_CAVES');
    const waves=fixed?waveContext(initial):null;
    const options={limit:pool.tripUpperBound,width:searchLimits[quality].width,window:windowMinutes,seed:themeSeed,fixed,waves};
    const value=policy?.value??lootModel(profile);
    const topics=left===1&&initial.bays.length===1&&initial.bays[0].job==null?[initial.bays[0].theme]:themes;
    // A single slate must still admit zero loans. Pairing guests first
    // can consume every owner before their strongest trio is generated.
    const owners=hypothesis?available.filter(m=>m.source!=='loan'):[];
    const ownLimit=Math.min(left,Math.floor(owners.length/3));
    const draft=left>0?candidateRows(available,left,scope.target.starts,topics,quality,!!hypothesis&&left>1):{rows:[],coverage:{}};
    const own=ownLimit?candidateRows(owners,ownLimit,scope.target.starts,topics,quality):null;
    if(own){
      const unique=new Map(draft.rows.map(t=>[identity(t),t]));
      for(const t of own.rows)if(!unique.has(identity(t)))unique.set(identity(t),t);
      draft.rows=[...unique.values()];
      draft.provedEmpty&&=own.provedEmpty;
    }
    if(draft.provedEmpty&&!initial.trips.length)return fail('impossible','NO_LEGAL_TEAM',{pool,coverage:draft.coverage});
    let computed=0,reused=0,lastYield=performance.now();
    const parts=screenRanges(quality,seeds),verify=ranges(quality,'verify',seeds);
    // Schedule in formation order. Complete a phase before ranking it so
    // equal scores and conditional move decisions never depend on arrival.
    async function scan(entries,blocks){
      const inputs=entries.map(({team})=>({...team.condition,team:team.team,autoSwitch:true}));
      const report=await samples.scan(revision,inputs,blocks,p=>{
        if(performance.now()-lastYield<24&&p.done<p.total)return;
        lastYield=performance.now();
        progress({phase:'shortlist',done:p.done,total:p.total,computed:computed+p.computed,reused:reused+p.reused,
          peak:p.peak,active:p.active,limit:p.limit,jobId:job.id});
      });
      if(job.cancelled||report.status==='cancelled')return cancelled();
      if(report.status!=='complete')return fail(report.status,report.reason);
      computed+=report.computed;reused+=report.reused;
      entries.forEach((entry,i)=>{entry.stats=report.stats[i];});
    }
    function score({row,stats}){
      return guestValue(value,loanOf(scope,row),hypothesis)(row.fromFloor,stats);
    }
    function admit(rows){
      const batch=[];
      for(const row of rows){
        if(batch.length===cap)break;
        const team=dispatchTeam(scope,row);
        if(team.status!=='ready')continue;
        const guest=loanOf(scope,row);
        if(hypothesis&&guest)row.resources=row.order.filter(k=>k!==guest.key);
        if(guest&&limits.has(guest.key))row.quota=limits.get(guest.key);
        batch.push({row,team});
      }
      return batch;
    }
    const eligible=admit(draft.rows);
    const failure=await scan(eligible,parts);
    if(failure)return failure;
    const rows=eligible.map(entry=>({...entry.row,...score(entry),changes:[],
      ...clock&&{terminal:entry.stats.counts,trials:entry.stats.n}}));
    if(left>0)progress({phase:'plan',rows:rows.length,computed,reused,jobId:job.id});
    await tick();
    if(job.cancelled)return cancelled();
    // The bounded wave search can miss a complete disjoint packing.
    // Keep the packed rows of *this* draft when the shortlist is empty.
    function nominateDraft(pool,count,limits,packed){
      const shortlist=waves&&count>0?shortlistRosters(pool.filter(t=>t.minutes+waves.first.now<=windowMinutes),
        waves.profiles(count),count,limits.width*200,quality==='deep'):null;
      if(shortlist?.finalists.length)return {shortlist,picks:shortlist.anchors};
      const preliminary=solve(initial,pool,limits);
      let picks=selectedRows(preliminary);
      if(waves&&preliminary.income.count<limits.limit&&packed>=count){
        const backup=solve(initial,pool.filter(t=>t.packed),limits);
        if(backup.income.count>preliminary.income.count)picks=selectedRows(backup);
      }
      return {shortlist,preliminary,picks};
    }
    const {shortlist,preliminary,picks}=nominateDraft(rows,left,options,draft.coverage.packed);
    let finalists=picks;
    const candidates=[];
    // Protect disjoint owned nominations from guest crowding. They share
    // the same edits, verification batches, day clock and final selection.
    const jointFinalists=finalists.length;
    let ownedShortlist,ownRows,ownedKeys;
    const ownOptions={...options,limit:initial.trips.length+ownLimit};
    if(own){
      // Keep the order of the no-loan draft. Filtering the combined list
      // changes its tie order and can consume the node budget before a
      // feasible owned packing is reached. Reuse the same screened rows.
      const scored=new Map(rows.map(t=>[identity(t),t]));
      ownRows=own.rows.flatMap(t=>{
        const row=scored.get(identity(t));
        return row?[{...row,packed:t.packed}]:[];
      });
      const nomination=nominateDraft(ownRows,ownLimit,ownOptions,own.coverage.packed);
      ownedShortlist=nomination.shortlist;
      const nominees=nomination.picks;
      ownedKeys=new Map(nominees.map((t,i)=>[identity(t),i]));
      finalists=[...new Map([...finalists,...nominees].map(t=>[identity(t),t])).values()];
    }
    const screening=preliminary?.income??shortlist;
    if(!finalists.length&&!initial.trips.length)
      return fail('not-found','BUDGET_EXHAUSTED',{pool,coverage:draft.coverage,computed,reused});
    const trials=[];
    const variants=finalists.map(row=>{
      const original=candidate(row),options=[];
      for(const change of moveTrials(dispatchTeam(scope,original).baseline,searchLimits[quality].edits)){
        const edited={...original,changes:[change]},team=dispatchTeam(scope,edited);
        if(team.status!=='ready')continue;
        const entry={row:edited,team};
        trials.push(entry);options.push(entry);
      }
      return {original,options};
    });
    const edits=trials.length;
    stage=1;
    if(finalists.length)progress({phase:'edits',jobId:job.id});
    const trialFailure=await scan(trials,parts);
    if(trialFailure)return trialFailure;
    for(const [i,{original,options}] of variants.entries()){
      let best=finalists[i].eq,chosen=original;
      for(const entry of options){
        const val=score(entry);
        if(val.eq>best+minGain){best=val.eq;chosen=entry.row;}
      }
      candidates.push(chosen);
    }
    let verified=[];
    if(candidates.length){
      // Guest sides have no dependency on each other's verification. Keep
      // the original stable guest-first tie order, but share a single queue
      // so each slot can keep its formation warm across adjacent blocks.
      const finalistsBySide=candidates.map((t,i)=>({
        team:dispatchTeam(scope,t),row:finalists[i],loan:loanOf(scope,t)
      })).sort((a,b)=>Number(!!b.loan)-Number(!!a.loan));
      // Eligibility and paired move edits are checked even on a full cache hit.
      const teams=finalistsBySide.map(x=>x.team);
      if(teams.some(t=>t.status!=='ready'))throw Error('FINALIST_REJECTED');
      const report=await samples.finalists(revision,teams,{screen:parts,verify},
        p=>progress({...p,jobId:job.id}));
      if(job.cancelled||report.status==='cancelled')return cancelled();
      if(report.status!=='complete')return fail(report.status,report.reason);
      computed+=report.computed??0;
      reused+=report.reused??0;
      verified=report.plans.map((plan,i)=>{
        const {row,loan}=finalistsBySide[i];
        return checkedRow(row,plan,guestValue(value,loan,hypothesis),minGain);
      });
    }
    if(verified.length){
      // Keep the original as an alternative when a better-yielding edit
      // would occupy the slot longer and could crowd out another trip.
      for(const t of verified.slice())if(t.changes.length&&t.minutes>t.baseline.minutes){
        verified.push({...t,...t.baseline,changes:[],acceptedGain:0,terminal:t.baseTerminal,meanFloor:t.baseMean,exits:t.baseExits});
      }
    }
    stage=2;
    progress({phase:'plan',rows:verified.length,computed,reused,jobId:job.id});
    const plans=solve(initial,verified,options);
    const reserves=clock?new Set(verified):null;
    const refinement={};
    const alternatives=new Map();
    const offer=row=>alternatives.set(identity(row),row);
    if(shortlist)shortlist.finalists.forEach(offer);
    if(waves&&plans.income.count<options.limit)rows.forEach(offer);
    ownedShortlist?.finalists.forEach(offer);
    // Keep one zero-loan packing in contention when a bounded joint
    // search chooses guests. No independent search, report or cache.
    let zero,ownVerified;
    if(ownedKeys?.size){
      ownVerified=verified.filter(t=>ownedKeys.has(identity(t)))
        .sort((a,b)=>ownedKeys.get(identity(a))-ownedKeys.get(identity(b)));
      zero=ownVerified.length===verified.length?{...plans}:solve(initial,ownVerified,ownOptions);
    }
    if(hypothesis&&left>1&&cap===undefined){
      const error=await refineLoans(zero??plans);
      if(error)return error;
    }
    function improve(rows){
      if(clock)for(const t of rows)reserves.add(t);
      const updated=solve(initial,rows,options);
      for(const mode of ['income','easy']){
        if(comparePlans(updated[mode],plans[mode],mode==='easy')<0)plans[mode]=updated[mode];
      }
    }
    // A screen score can nominate a whole-day alternative, never enter
    // the returned day. At most two plans' worth of new rows get verified.
    async function checkFrontier(){
      for(const t of verified)alternatives.delete(identity(t));
      if(!alternatives.size)return;
      const pool=waveFrontier([...verified,...alternatives.values()]);
      const proposed=solve(initial,pool,options);
      refinement.frontierLimited=proposed.income.limited||proposed.easy.limited||false;
      refinement.frontierVerified=0;
      async function retest(selection){
        const extra=[];
        for(const t of selection){
          const key=identity(t),row=alternatives.get(key);
          if(!row)continue;
          alternatives.delete(key);
          extra.push({row,team:dispatchTeam(scope,row)});
        }
        if(!extra.length)return;
        refinement.frontierVerified+=extra.length;
        const error=await scan(extra,verify);
        if(error)return error;
        const checked=extra.map(({row,stats})=>checkedRow(row,{baseline:stats,proposed:[]},
          guestValue(value,loanOf(scope,row),hypothesis),minGain));
        verified.push(...checked);
        improve(verified);
      }
      const error=await retest(selectedRows(proposed));
      if(error)return error;
      if(waves&&plans.income.count<options.limit&&alternatives.size&&refinement.frontierVerified<=left){
        const reserve=balancedRoster(waves,waveFrontier([...verified,...alternatives.values()]),options);
        if(reserve)return retest(reserve);
      }
    }
    const frontierError=await checkFrontier();
    if(frontierError)return frontierError;
    // A higher grade can displace an entire good packing before verification.
    // Recreate lower-grade nominations from the same request, not from a
    // previously displayed day (which may have different guests or locks).
    if(fixed&&left>1&&!initial.trips.length&&cap===undefined&&(hypothesis||!scope.loans?.length)){
      const failure=await challenge();
      if(failure)return failure;
      if(quality==='quick'&&hypothesis&&!policy&&shortlist?.limited&&shortlist.anchors.length===left){
        const error=await challengeOwners();
        if(error)return error;
      }
    }
    // A capped search may find only the fewest-visit roster. Give each set
    // of owned members one nomination across caves and guest templates.
    // This extra slate cannot displace a plan until its trips are verified.
    async function challengeOwners(){
      const byOwners=new Map();
      for(const row of rows){
        if(row.minutes+initial.now>windowMinutes)continue;
        const key=JSON.stringify([...resources(row)].sort());
        const prior=byOwners.get(key);
        if(!prior||row.eq>prior.eq||row.eq===prior.eq&&row.minutes<prior.minutes)byOwners.set(key,row);
      }
      const {caps,visits}=waves.profiles(left);
      const {best}=bestRoster([...byOwners.values()],left,caps,options.width*200,team=>visits(team)&&team.slice());
      if(!best)return;
      const keep=selectedRows(plans);
      const known=new Set(keep.map(identity));
      const extra=admit(best.filter(t=>!known.has(identity(t))));
      if(!extra.length)return;
      refinement.ownerChallengers=extra.length;
      const failure=await scan(extra,verify);
      if(failure)return failure;
      const fresh=extra.map(({row,stats})=>checkedRow(row,{baseline:stats,proposed:[]},
        guestValue(value,loanOf(scope,row),hypothesis),minGain));
      improve([...keep,...fresh]);
    }
    async function challenge(){
      const profiles=waves.profiles(left);
      const optionsFor=grade=>({...options,width:searchLimits[grade].width});
      const joint=!!hypothesis;
      const nominations=new Map();
      const key=e=>identity(e.row);
      const panel=(entries,grade)=>scan(entries,screenRanges(grade,seeds));
      const rated=e=>({...e.row,...score(e),changes:[]});
      const within=t=>t.minutes+initial.now<=windowMinutes;
      const entriesFor=grade=>quality===grade?eligible.slice():
        admit(candidateRows(available,left,scope.target.starts,topics,grade,joint).rows);
      function nominate(rows,grade){
        const roster=shortlistRosters(rows.filter(within),profiles,left,optionsFor(grade).width*200,false);
        for(const t of roster.anchors)nominations.set(identity(t),t);
        return roster.anchors;
      }
      const quick=entriesFor('quick');
      if(quality!=='quick'){
        const error=await panel(quick,'quick');
        if(error)return error;
      }
      const first=nominate(quick.map(rated),'quick');
      // Widen the formation choices at the lowest start, leaving move edits,
      // other starts and borrowing decisions to the normal search.
      if(!joint&&available.length>9){
        const known=new Set(quick.map(key));
        const lowest=Math.min(...scope.target.starts);
        const extra=entriesFor('standard').filter(e=>e.row.fromFloor===lowest&&!known.has(key(e)));
        if(extra.length){
          const error=await panel(extra,'quick');
          if(error)return error;
          quick.push(...extra);
        }
      }
      // Give challengers a one-standard-error allowance to nominate an
      // alternate whole day. The allowance never enters the second panel.
      const contenders=new Map(quick.map(e=>[key(e),e]));
      const leaders=new Set(first.map(identity));
      const expanded=quick.map(rated);
      const errorOf=t=>standardError(guestValue(value,loanOf(scope,t),hypothesis),
        t.fromFloor,contenders.get(identity(t)).stats);
      const pairs=joint?competingPairs(expanded.filter(within),first,errorOf):[];
      nominate(expanded,'standard');
      nominate(expanded.map(t=>{
        if(leaders.has(identity(t)))return t;
        return {...t,eq:t.eq+errorOf(t)};
      }),'standard');
      // Also test the strongest other floor or order for the same individuals.
      const group=t=>JSON.stringify([t.theme,[...t.order].sort()]);
      const sets=new Set([...nominations.values()].map(group));
      const runner=new Map();
      for(const t of expanded){
        if(!sets.has(group(t))||nominations.has(identity(t)))continue;
        if(t.eq>(runner.get(group(t))?.eq??-Infinity))runner.set(group(t),t);
      }
      const selected=[...nominations.values(),...runner.values()].map(t=>contenders.get(identity(t)));
      if(!selected.length)return;
      const pairRows=new Set(pairs.flatMap(p=>[...p.left,...p.right]).map(t=>contenders.get(identity(t))));
      for(const e of selected)pairRows.delete(e);
      const error=await panel([...selected,...pairRows],'standard');
      if(error)return error;
      refinement.contested=selected.length;
      const second=solve(initial,selected.map(rated),optionsFor('standard'));
      const promote=new Map(selectedRows(second).map(t=>[identity(t),t]));
      if(pairs.length){
        refinement.contestedPairs=pairRows.size;
        const refreshed=t=>rated(contenders.get(identity(t)));
        for(const pair of pairs){
          for(const t of recheckPair(pair,refreshed,errorOf))promote.set(identity(t),t);
        }
      }
      if(quality!=='quick'){
        for(const row of first)promote.set(identity(row),row);
        if(quality==='deep'){
          const standard=entriesFor('standard'),failure=await panel(standard,'standard');
          if(failure)return failure;
          for(const row of nominate(standard.map(rated),'standard'))promote.set(identity(row),row);
        }
      }
      const retained=verified.filter(t=>promote.has(identity(t)));
      for(const t of retained)promote.delete(identity(t));
      let extra=[...promote.values()].map(row=>({row,team:dispatchTeam(scope,row)}));
      // A screen winner alone shouldn't trigger 1,000 or 10,000 trials.
      // Compete for whole days on the preceding grade's verification
      // prefix. The surviving teams reuse every block at the final grade.
      // When the roster search exhausted its budget, a lower-grade packing
      // can itself miss the old winner. Keep the full nominations then.
      if(quality!=='quick'&&extra.length&&!screening.limited&&!refinement.frontierLimited){
        const lower=quality==='deep'?'standard':'quick';
        const failure=await scan(extra,ranges(lower,'verify',seeds));
        if(failure)return failure;
        const nominees=extra.map(rated),advance=new Set();
        const compete=rows=>{
          const proposed=solve(initial,[...rows,...nominees],optionsFor(lower));
          for(const mode of ['income','easy']){
            if(proposed[mode].limited){
              for(const e of extra)advance.add(key(e));
              return;
            }
            if(comparePlans(proposed[mode],plans[mode],mode==='easy')<0){
              for(const t of proposed[mode].trips)advance.add(identity(t));
            }
          }
        };
        compete(verified);
        if(retained.length<verified.length)compete(retained);
        refinement.prefixVerified=extra.length;
        extra=extra.filter(e=>advance.has(key(e)));
      }
      refinement.challengeVerified=extra.length;
      if(!extra.length){
        if(retained.length<verified.length)improve(retained);
        return;
      }
      const failure=await scan(extra,verify);
      if(failure)return failure;
      const fresh=extra.map(({row,stats})=>checkedRow(row,{baseline:stats,proposed:[]},
        guestValue(value,loanOf(scope,row),hypothesis),minGain));
      // Compare the smaller slate on its own as well. A capped disjoint
      // search over a larger set can otherwise miss the promoted packing.
      improve([...retained,...fresh]);
      improve([...verified,...fresh]);
    }
    // The global draft pairs owners greedily. Revisit the winning schedules
    // before allocating physical loans, including a winning owned fallback.
    async function refineLoans(baseline){
      const incumbents={};
      for(const mode of ['income','easy']){
        const base=baseline[mode],plan=plans[mode];
        const better=base&&(plan.eq<=base.eq||comparePlans(base,plan,mode==='easy')<=0);
        incumbents[mode]=better?base:plan;
      }
      const targets=selectedRows(incumbents);
      const best=new Map(),perPair=new Map();
      async function screen(rows,direct=false){
        const swaps=[];
        for(const {trip,row} of rows){
          const team=dispatchTeam(scope,row);
          if(team.status==='ready')swaps.push({row,team,trip});
        }
        refinement.swapScreened+=swaps.length;
        if(!swaps.length)return;
        const failure=await scan(swaps,parts);
        if(failure)return failure;
        for(const entry of swaps){
          const value=score(entry),{eq,minutes}=value;
          offer({...entry.row,...value,changes:[]});
          // Each pair releases a different owner. Even a loss on this
          // starting floor can be worth rechecking at another start.
          if(direct){
            const key=JSON.stringify([identity(entry.trip),entry.row.resources]);
            if(!perPair.has(key)||eq>perPair.get(key).eq)perPair.set(key,{...entry,eq});
          }
          if(minutes+initial.now>windowMinutes||eq<=(best.get(entry.trip)?.eq??entry.trip.eq))continue;
          best.set(entry.trip,{...entry,eq});
        }
      }
      refinement.swapScreened=0;
      const vacant=targets.filter(t=>!loanOf(scope,t));
      const failure=await screen(vacant.flatMap(trip=>loanSwaps(scope,trip).map(row=>({trip,row}))),true);
      if(failure)return failure;
      // Keep the loan-only option in case two departures want the same
      // reserve. No team can use a borrowed copy as an owned substitute.
      const direct=[...best.values()];
      const reserves=new Map();
      for(const plan of new Set(Object.values(incumbents))){
        const used=new Set(plan.trips.flatMap(t=>t.order));
        const idle=available.filter(m=>m.source!=='loan'&&!used.has(m.key));
        const keys=new Set(plan.trips.map(identity));
        for(const trip of targets){
          if(!keys.has(identity(trip)))continue;
          const team=best.get(trip)?.row??trip;
          if(!loanOf(scope,team))continue;
          for(const row of reserveSwaps(scope,team,idle,quality))reserves.set(identity(row),{trip,row});
        }
      }
      const benchError=await screen(reserves.values());
      if(benchError)return benchError;
      const chosen=[...new Set([...direct,...best.values()])];
      refinement.swapVerified=chosen.length;
      // The selected guest may be slower than a different guest, and the
      // best start for one template need not suit its replacement.
      const variants=new Map();
      function vary(trip,row){
        for(const fromFloor of [row.fromFloor,...otherStarts(scope.target.starts,row.fromFloor,quality)]){
          const option={...row,fromFloor};
          if(!alternatives.has(identity(option)))variants.set(identity(option),{trip,row:option});
        }
      }
      for(const trip of selectedRows(plans))if(loanOf(scope,trip)){
        for(const row of guestChoices(scope,trip))vary(trip,row);
      }
      for(const {trip,row} of perPair.values())vary(trip,row);
      for(const {trip,row} of chosen)vary(trip,row);
      const variantError=await screen(variants.values());
      if(variantError)return variantError;
      if(chosen.length){
        const error=await scan(chosen,verify);
        if(error)return error;
      }
      const extra=chosen.map(({row,stats})=>checkedRow(row,{baseline:stats,proposed:[]},
        guestValue(value,loanOf(scope,row),hypothesis),minGain));
      // A substitute may run longer or free an owner for a different trip.
      // Repack both objectives and keep prior answers if the search is capped.
      const choices=new Map([...vacant,...verified,...extra].map(t=>[identity(t)+JSON.stringify(t.changes),t]));
      verified=[...choices.values()];
      if(chosen.length)improve(verified);
    }
    // A disjoint day can require changes to several pairs at once. Let it
    // compete on its own before any incumbent occupies a resource.
    async function challengePairs(ranks){
      const entries=admit(pairDraft(ranks,topics,Math.max(...scope.target.starts),left));
      if(!entries.length)return;
      const failure=await scan(entries,screenRanges('quick',seeds));
      if(failure)return failure;
      const scored=entries.map(e=>({...e.row,...score(e),entry:e})).filter(t=>t.minutes<=windowMinutes)
        .sort((a,b)=>b.eq-a.eq||a.minutes-b.minutes);
      // Keep a runner-up with a different partner per owner. A short
      // screen can flip the leading pair even on a genuine upgrade.
      const shortlist=new Set();
      for(const list of group(scored).values()){
        const partners=new Map(),used=new Set();
        for(const t of list){
          const pair=resources(t);
          for(const [i,key] of pair.entries()){
            if(!partners.has(key))partners.set(key,new Set());
            const seen=partners.get(key);
            if(seen.size>=2||seen.has(pair[1-i]))continue;
            seen.add(pair[1-i]);
            shortlist.add(t.entry);
          }
          if(pair.some(k=>used.has(k)))continue;
          pair.forEach(k=>used.add(k));
          shortlist.add(t.entry);
        }
      }
      const promoted=[...shortlist];
      if(!promoted.length)return;
      const error=await scan(promoted,parts);
      if(error)return error;
      const profiles=waves.profiles(left);
      const rated=promoted.map(e=>({...e.row,...score(e),entry:e})).filter(t=>t.minutes<=windowMinutes);
      const {best,limited}=bestRoster(rated,left,profiles.caps,options.width*200,
        team=>profiles.visits(team)&&team.slice());
      Object.assign(refinement,{pairDraft:entries.length,pairScreened:promoted.length,pairLimited:limited});
      if(!best)return;
      const finalists=best.map(t=>t.entry);
      const stop=await scan(finalists,verify);
      if(stop)return stop;
      refinement.pairVerified=finalists.length;
      const fresh=finalists.map(({row,stats})=>checkedRow(row,{baseline:stats,proposed:[]},
        guestValue(value,loanOf(scope,row),hypothesis),minGain));
      const keep=selectedRows(plans);
      improve(fresh);
      improve([...keep,...fresh]);
      // Some viable loan choices were tested in the ordinary draft but
      // lost their entire day. Reopen just those identical owner pairs.
      const pair=t=>JSON.stringify([t.theme,t.fromFloor,[...resources(t)].sort()]);
      const pairs=new Set(fresh.map(pair));
      const alternatives=verified.filter(t=>pairs.has(pair(t)));
      if(alternatives.length)improve([...fresh,...alternatives]);
    }
    // Neither a change of taste nor a different owned shortlist should
    // prevent a useful reserve or loan from reaching the second panel.
    async function challengePartners(){
      const owners=available.filter(m=>m.source!=='loan');
      if(!owners.some(m=>m.h||Object.keys(m.up).length))return;
      const guests=hypothesis?[...scope.loanByKey.values()].filter(m=>!scope.byKey.get(m.key)):[];
      const ranks=partnerRanks(owners,guests);
      if(hypothesis&&quality==='deep'&&owners.length>=2*left){
        const failure=await challengePairs(ranks);
        if(failure)return failure;
      }
      const keep=selectedRows(plans);
      const byId=new Map();
      for(const plan of [plans.income,plans.easy]){
        for(const {trip,row} of partnerRows(scope,plan,ranks,quality)){
          const k=identity(row);
          const prior=byId.get(k);
          if(!prior||trip.eq<prior.trip.eq)byId.set(k,{trip,row});
        }
      }
      const entries=admit([...byId.values()].map(e=>e.row));
      if(!entries.length)return;
      refinement.partnerScreened=entries.length;
      const error=await scan(entries,parts);
      if(error)return error;
      const ranked=entries.map(e=>{
        const trip=byId.get(identity(e.row)).trip;
        return {e,trip,gain:score(e).eq-trip.eq};
      }).filter(r=>r.gain>0).sort((a,b)=>b.gain-a.gain);
      const selected=[],reserved=new Set(),claimed=new Set();
      for(const {e,trip} of ranked){
        const added=resources(e.row).filter(k=>!trip.order.includes(k));
        if(reserved.has(identity(trip))||added.some(k=>claimed.has(k)))continue;
        reserved.add(identity(trip));
        added.forEach(k=>claimed.add(k));
        selected.push(e);
        if(selected.length==={quick:2,standard:4,deep:7}[quality])break;
      }
      refinement.partnerVerified=selected.length;
      if(!selected.length)return;
      const failure=await scan(selected,verify);
      if(failure)return failure;
      const fresh=selected.map(({row,stats})=>checkedRow(row,{baseline:stats,proposed:[]},
        guestValue(value,loanOf(scope,row),hypothesis),minGain));
      improve([...keep,...fresh]);
      if(!hypothesis||quality!=='deep')return;
      // A replacement can release a strong owner for a different trip.
      // Reconsider the existing screen against the *new* occupancy once.
      const next=selectedRows(plans);
      const trials=new Map(),tested=new Set(selected);
      for(const plan of [plans.income,plans.easy]){
        const busy=new Set(plan.trips.flatMap(resources));
        for(const {e} of ranked){
          if(tested.has(e))continue;
          const pair=resources(e.row);
          const trip=plan.trips.find(t=>t.theme===e.row.theme&&t.fromFloor===e.row.fromFloor&&
            pair.some(k=>t.order.includes(k))&&pair.every(k=>!busy.has(k)||t.order.includes(k)));
          if(!trip)continue;
          const gain=score(e).eq-trip.eq;
          if(gain>0&&gain>(trials.get(e)??0))trials.set(e,gain);
        }
      }
      const extra=[...trials].sort((a,b)=>b[1]-a[1]).slice(0,2).map(([e])=>e);
      if(!extra.length)return;
      const stop=await scan(extra,verify);
      if(stop)return stop;
      refinement.partnerFollowup=extra.length;
      improve([...next,...extra.map(({row,stats})=>checkedRow(row,{baseline:stats,proposed:[]},
        guestValue(value,loanOf(scope,row),hypothesis),minGain))]);
    }
    // Re-admit prior lineups, never their results. Use the current panels
    // for baseline and move edits, then price, pack and allocate again.
    async function recheckPrevious(lineups){
      const pool=new Map();
      for(const rows of lineups)for(const row of rows)pool.set(JSON.stringify(row),row);
      const entries=admit([...pool.values()].map(candidate));
      if(entries.length!==pool.size)return;
      const report=await samples.finalists(revision,entries.map(e=>e.team),{screen:parts,verify},
        p=>progress({...p,jobId:job.id}));
      if(job.cancelled||report.status==='cancelled')return cancelled();
      if(report.status!=='complete')return fail(report.status,report.reason);
      computed+=report.computed;
      reused+=report.reused;
      refinement.previousVerified=entries.length;
      const tested=new Map(entries.map(({row},i)=>[JSON.stringify(candidate(row)),checkedRow(row,report.plans[i],
        guestValue(value,loanOf(scope,row),hypothesis),minGain)]));
      for(const rows of lineups)improve(rows.map(r=>tested.get(JSON.stringify(r))));
    }
    if(fixed&&left>1&&!initial.trips.length&&cap===undefined&&(hypothesis||!scope.loans?.length)){
      const key=(policy?.axis.name??'default')+(hypothesis?'/joint':'/own');
      if(prior?.has(key)){
        const error=await recheckPrevious(prior.get(key));
        if(error)return error;
      }
      if(!policy||policy.axis.name===priority){
        const error=await challengePartners();
        if(error)return error;
      }
      const full=[plans.income,plans.easy].filter(p=>p.count===scope.target.maxTrips);
      if(full.length)saved.set(key,structuredClone(full.map(p=>p.trips.map(candidate))));
    }
    const details={...input.context,now:initial.now};
    const slate=zero?.income.count?[zero.income,zero.easy,plans.income,plans.easy]:[plans.income,plans.easy];
    const key=p=>JSON.stringify(p.trips.map(t=>[identity(t),t.wave,t.changes]));
    const dispatch=plan=>dispatchDetails(scope,plan,details,hypothesis);
    // Keep both original nominations. A shorter starting floor or a
    // different lineup can win today despite a lower complete-trip payout.
    if(clock&&left>0){
      const remaining=clock.left();
      const risks=slate.filter(p=>{
        const d=clock.model.project(dispatch(p),initial.now,remaining);
        return d.complete<d.n;
      });
      if(risks.length){
        const time=remaining/Math.max(1,Math.min(...risks.map(p=>p.visits-initial.wave)));
        const timed=(pool,allowance,limits=options)=>{
          const weighted=pool.map(t=>({...t,eq:t.eq*deadlineWeight(t,allowance)}));
          return solve(initial,weighted,limits);
        };
        const available=new Map();
        for(const row of [...reserves,...selectedRows(plans)])available.set(identity(row),row);
        // A long guest can delay the whole wave. Protect an on-time owned
        // nomination as well, sharing the same bounded verification queue.
        const deadlines=[{pool:rows,time,limits:options,base:plans}];
        const atRisk=zero&&Object.values(zero).filter(p=>risks.includes(p));
        if(atRisk?.length)deadlines.push({pool:ownRows,limits:ownOptions,base:zero,anchors:ownVerified,
          time:remaining/Math.max(1,Math.min(...atRisk.map(p=>p.visits-initial.wave)))});
        const needed=new Map();
        for(const d of deadlines){
          const proposal=timed(d.pool,d.time,d.limits);
          // A row already checked for the joint slate is free to reuse,
          // but must also be eligible for the owned time-window packing.
          const additions=selectedRows(proposal).filter(row=>d.anchors?
            !ownedKeys.has(identity(row)):!available.has(identity(row)))
            .sort((a,b)=>b.eq-a.eq).slice(0,initial.bays.length);
          d.keys=additions.map(identity);
          for(const row of additions)if(!available.has(identity(row)))needed.set(identity(row),row);
        }
        const extra=admit([...needed.values()].map(candidate));
        refinement.deadlineVerified=extra.length;
        if(extra.length){
          const error=await scan(extra,verify);
          if(error)return error;
          for(const {row,stats} of extra){
            const checked=checkedRow(row,{baseline:stats,proposed:[]},guestValue(value,loanOf(scope,row),hypothesis),minGain);
            reserves.add(checked);
            available.set(identity(row),checked);
          }
        }
        for(const d of deadlines){
          const candidates=d.anchors?[...d.anchors,...d.keys.map(k=>available.get(k)).filter(Boolean)]:
            [...reserves,...selectedRows(plans)];
          const lookup=new Map(candidates.map(t=>[JSON.stringify(candidate(t)),t]));
          for(const allowance of new Set([d.time,remaining])){
            for(const p of Object.values(timed([...lookup.values()],allowance,d.limits))){
              if(p.count<d.base.income.count)continue;
              const trips=p.trips.map(t=>t.protected?t:{...t,eq:lookup.get(JSON.stringify(candidate(t))).eq});
              slate.push({...p,trips,eq:trips.reduce((s,t)=>s+t.eq,0)});
            }
          }
        }
        if(fixed)for(const plan of risks)slate.push(...earlierWaves(waves,plan));
      }
    }
    const choices=[...new Map(slate.map(p=>[key(p),p])).values()].map(dispatch);
    const remaining=clock?.left();
    function evaluate(plan){
      if(!clock)return plan;
      const {trips,...today}=clock.model.project(plan,initial.now,remaining);
      const waves=[...Map.groupBy(trips,t=>t.claim)].map(([claim,group])=>{
        const end=Math.max(...group.map(t=>t.end));
        return {claim,end,bottlenecks:group.filter(t=>t.end===end).map(t=>t.theme)};
      });
      return {...plan,today,trips,waves,returns:waves.map(w=>w.claim),minutes:today.minutes,
        due:policy?policy.utility(today.scheduled):today.scheduled.eq};
    }
    const timed=choices.map(evaluate);
    function winner(easy){
      // A guest must improve the payable amount, even if it would fill
      // another slot. Mixed rewards are compared in their own units later.
      const score=p=>p.due??p.eq;
      const owned=hypothesis&&!policy?timed.filter(p=>!p.trips.some(t=>t.loan&&!t.protected)):[];
      const pick=rows=>rows.reduce((a,b)=>comparePlans(a,b,easy)<=0?a:b);
      if(!owned.length)return pick(timed);
      const floor=pick(owned);
      return pick([floor,...timed.filter(p=>score(p)>score(floor)+1e-8)]);
    }
    const income=winner(false),easy=winner(true);
    const recorded=prefixScope(scope,initial.trips);
    for(const plan of timed){
      const issue=checkDay(hypothesis?prefixScope(scope,plan.trips):recorded,plan.trips);
      if(issue)throw Error(issue);
    }
    if(!income.count)return fail('not-found','BUDGET_EXHAUSTED',{pool,coverage:draft.coverage,computed,reused});
    if(!policy&&hypothesis&&income.eq<=0&&income.trips.some(t=>t.loan&&!t.protected))
      return fail('not-found','NO_BORROW_GAIN',{computed,reused});
    const full=income.count===scope.target.maxTrips;
    const reason=full?null:income.count<pool.tripUpperBound?'BUDGET_EXHAUSTED':'INSUFFICIENT_STOCK';
    const output={status:full?'complete':'partial',reason,pool,revision,quality,seeds,themeSeed,
      windowMinutes,profile,rules,borrowing,autoSwitch:{imported:box.autoSwitch,effective:true},
      conditional:income.conditional||easy.conditional,lootVerified:false,settlementVerified:true,timeEstimated:true,
      forecast:fixed?'fixed-waves':'conditional-template',score:'shards-plus-geode-equivalent',
      coverage:{...draft.coverage,screened:rows.length,edits,finalists:finalists.length,...refinement,
        ...hypothesis&&{jointFinalists,ownedAdded:finalists.length-jointFinalists},
        screenPerTeam:budgets[quality].screen,verifyPerTeam:budgets[quality].verify,
        width:options.width,expanded:screening.expanded,pruned:screening.pruned,
        limited:!!(screening.limited||refinement.frontierLimited||refinement.pairLimited||income.limited||easy.limited)},
      missingTrips:scope.target.maxTrips-income.count,computed,reused,cached:false,income,easy};
    policy?.collect(output,hypothesis);
    if(policy)for(const alternative of timed){
      if(alternative!==income&&alternative!==easy)
        policy.collect(output,hypothesis,[alternative]);
    }
    return output;
  }
  return {start,prepare,cancel,clear,dispose};
}
