import {boxKey,parseBox} from './box.mjs';
import {version,requestContext,borrowKey} from './boxTeam/request.mjs';
import {loanContext,prefixScope,dispatchPool,dispatchDetails,dispatchTeam,loanOf,guestValue} from './undergroundBoxLoans.mjs';
import {createUndergroundSamples} from './undergroundBoxSamples.mjs';
import {budgets,ranges} from './boxTeam/statistics.mjs';
import {themes,initialState,planDay,planWaves,waveContext,checkDay,comparePlans} from './undergroundBoxDay.mjs';
import {shortlistRosters} from './undergroundBoxRosters.mjs';
import {lootModel,lootVersion} from './undergroundBoxLoot.mjs';
import {candidateRows,loanSwaps,reserveSwaps,moveTrials,searchLimits} from './undergroundBoxCandidates.mjs';
import {tierBonus,compareBorrow,defaultLoanPool,difference} from './undergroundBoxBorrow.mjs';

const rules=version+'/under-7/'+lootVersion;
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const identity=t=>JSON.stringify([t.theme,t.fromFloor,t.order]);
const candidate=({theme,fromFloor,order,changes=[]})=>({theme,fromFloor,order,changes});
const fail=(status,reason,more)=>({status,reason,...more});
const cancelled=()=>fail('cancelled','CANCELLED');
const record=(m,k,x,capacity)=>{
  if(m.size>=capacity)m.delete(m.keys().next().value);
  m.set(k,x);
};
function validBudget(q,seeds,window,gain){
  return Object.hasOwn(budgets,q)&&[seeds?.screen,seeds?.verify].every(n=>
    Number.isInteger(n)&&n>0&&n<=2147483647-9999)&&
    (seeds.screen+100<=seeds.verify||seeds.verify+10000<=seeds.screen)&&
    Number.isFinite(window)&&window>0&&window<=1440&&Number.isFinite(gain)&&gain>=0;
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
    trials:chosen.n,exits:chosen.exits,meanFloor:chosen.mean};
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

export function createUndergroundSolver({workerFactory,events=globalThis.window,loanPool=defaultLoanPool}={}){
  const samples=createUndergroundSamples(workerFactory);
  let active,snapshot,disposed=false,serial=0;
  const reports=new Map();
  function cancel(){
    if(active){active.cancelled=true;active=null;}
    samples.release();
  }
  function clear(){
    cancel();samples.clear();reports.clear();snapshot=undefined;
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
    if(disposed)throw Error('Solver disposed');
    cancel();
    const job=active={id:++serial,cancelled:false};
    const result=run(structuredClone(input),progress,job).then(r=>job.cancelled?cancelled():r)
      .finally(()=>{if(active===job){active=null;samples.release();}});
    return {jobId:job.id,result,cancel:()=>{if(active===job)cancel();}};
  }
  async function run(input,progress,job){
    const tier=input.context?.borrowTier;
    if(tier!==undefined){
      if(!Number.isInteger(tier)||tier<0||tier>=tierBonus.length||input.loans!==undefined||input.context.useLoans===false)
        return fail('invalid','INVALID_CONTEXT');
      delete input.context.borrowTier;
    }
    const {revision=0,quality='quick',seeds={screen:13001,verify:23001},minGain=0,
      windowMinutes=1440,themeSeed=7027,profile={},resume=input.context?.undergroundResume}=input;
    if(!input.box){samples.clear();reports.clear();snapshot=undefined;return fail('error','NO_BOX');}
    const cap=input.budget?.maxCandidates;
    if(!validBudget(quality,seeds,windowMinutes,minGain)||!Number.isSafeInteger(themeSeed)||
      (cap!==undefined&&(!Number.isSafeInteger(cap)||cap<0)))
      return fail('invalid','INVALID_BUDGET');
    if(!profile||Object.entries(profile).some(([k,v])=>!['plate','geo4','fossil','stone','stone2','evo','sinnoh'].includes(k)||
      typeof v!=='boolean'))return fail('invalid','INVALID_PROFILE');
    let box,scope,initial,day;
    try{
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
    }catch(error){
      if(error instanceof RangeError)return fail('invalid',error.message==='Invalid Box file'?'INVALID_BOX':error.message);
      throw error;
    }
    if(initial.now>windowMinutes||initial.trips.some(t=>t.end>windowMinutes))return fail('invalid','INVALID_WINDOW');
    const stamp=JSON.stringify([rules,revision,box,scope.loans,day]);
    if(stamp!==snapshot){samples.clear();reports.clear();snapshot=stamp;}
    const baseKey=JSON.stringify([quality,seeds,themeSeed,input.target,input.context,input.night,profile,minGain,windowMinutes,resume,cap]);
    const cached=key=>{
      const saved=structuredClone(reports.get(key));
      return {...saved,cached:true,computed:0,reused:saved.computed+saved.reused};
    };
    const solveOne=(scope,hypothesis)=>schedule({input,progress,job,scope,initial,day,box,revision,quality,seeds,
      minGain,windowMinutes,themeSeed,profile,cap,hypothesis});
    if(tier===undefined&&reports.has(baseKey))return cached(baseKey);
    const templates=tier===undefined?null:loanPool();
    if(job.cancelled)return cancelled();
    const tierKey=templates&&JSON.stringify([borrowKey,rules,tier,baseKey,templates]);
    if(tierKey&&reports.has(tierKey))return cached(tierKey);
    const base=reports.has(baseKey)?cached(baseKey):await solveOne(scope);
    if(job.cancelled)return cancelled();
    if(base.income&&!base.cached)record(reports,baseKey,structuredClone(base),8);
    if(tier===undefined||(!base.income&&!['impossible','not-found'].includes(base.status)))return base;
    const result=await compareBorrow({scope,initial,context:input.context,templates,tier,quality,baseline:base,
      solve:solveOne,progress,job});
    if(job.cancelled)return cancelled();
    if(result.income)record(reports,tierKey,structuredClone(result),8);
    return result;
  }
  async function schedule({input,progress,job,scope,initial,day,box,revision,quality,seeds,
    minGain,windowMinutes,themeSeed,profile,cap,hypothesis}){
    const {available,borrowing,pool,limits}=dispatchPool(scope,initial,day,!!hypothesis);
    if(!pool.possible)return fail('impossible','NO_LEGAL_TEAM',{pool,borrowing});
    if(cap===0)return fail('not-found','BUDGET_EXHAUSTED',{pool,checked:0});
    const left=pool.tripUpperBound-initial.trips.length;
    const active=initial.bays.filter(b=>b.job!=null).length;
    const fixed=initial.bays.length>=3&&initial.bays.every(b=>!b.conditional)&&
      (!active||initial.trips.every(t=>t.wave===0&&t.claim>initial.now));
    if(initial.bays.length>=3&&!fixed)return fail('pending','WAIT_FOR_WAVE_OR_CAVES');
    const waves=fixed?waveContext(initial):null;
    const options={limit:pool.tripUpperBound,width:searchLimits[quality].width,window:windowMinutes,seed:themeSeed,fixed,waves};
    const value=lootModel(profile);
    const topics=left===1&&initial.bays.length===1&&initial.bays[0].job==null?[initial.bays[0].theme]:themes;
    const draft=left>0?candidateRows(available,left,scope.target.starts,topics,quality,!!hypothesis&&left>1):{rows:[],coverage:{}};
    if(draft.provedEmpty&&!initial.trips.length)return fail('impossible','NO_LEGAL_TEAM',{pool,coverage:draft.coverage});
    let computed=0,reused=0,lastYield=performance.now();
    const parts=ranges(quality,'screen',seeds),verify=ranges(quality,'verify',seeds);
    // Schedule in formation order. Complete a phase before ranking it so
    // equal scores and conditional move decisions never depend on arrival.
    async function scan(entries,blocks){
      const inputs=entries.map(({team})=>({...team.condition,team:team.team,autoSwitch:true}));
      const report=await samples.scan(revision,inputs,blocks,p=>{
        if(performance.now()-lastYield<24&&p.done<p.total)return;
        lastYield=performance.now();
        progress({phase:'shortlist',computed:computed+p.computed,reused:reused+p.reused,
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
    const eligible=[];
    for(const row of draft.rows){
      if(eligible.length===cap)break;
      const team=dispatchTeam(scope,row);
      if(team.status!=='ready')continue;
      const guest=loanOf(scope,row);
      if(hypothesis&&guest)row.resources=row.order.filter(k=>k!==guest.key);
      if(guest&&limits.has(guest.key))row.quota=limits.get(guest.key);
      eligible.push({row,team});
    }
    const failure=await scan(eligible,parts);
    if(failure)return failure;
    const rows=eligible.map(entry=>({...entry.row,...score(entry),changes:[]}));
    progress({phase:'plan',rows:rows.length,computed,reused,jobId:job.id});
    await tick();
    if(job.cancelled)return cancelled();
    const shortlist=waves&&left>0?shortlistRosters(rows.filter(t=>t.minutes+waves.first.now<=windowMinutes),
      waves.profiles(left),left,options.width*200,quality==='deep'):null;
    // Incomplete inventories or restricted budgets may have no full packing.
    const preliminary=shortlist?.finalists.length?null:solve(initial,rows,options);
    let finalists=preliminary?selectedRows(preliminary):shortlist.finalists;
    const candidates=[];
    // A capped roster search can miss a feasible day even with a complete
    // disjoint packing in the screen. Verify that packing as a fallback too.
    if(waves&&preliminary&&preliminary.income.count<options.limit&&draft.coverage.packed>=left){
      const backup=solve(initial,rows.filter(t=>t.packed),options);
      if(backup.income.count>preliminary.income.count)finalists=selectedRows(backup);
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
    const verified=[],owned=[],ownRows=[];
    for(const [i,t] of candidates.entries()){
      const loan=loanOf(scope,t);
      if(!loan){owned.push(t);ownRows.push(finalists[i]);continue;}
      // Preserve the guest's paired baseline and adjusted panels in order.
      const pair={proposed:t.changes,screen:{}};
      const sides=[{kind:'baseline',team:dispatchTeam(scope,{...t,changes:[]})}];
      if(t.changes.length)sides.push({kind:'adjusted',team:dispatchTeam(scope,t)});
      for(const phase of ['screen','verify']){
        const error=await scan(sides,phase==='screen'?parts:verify);
        if(error)return error;
        for(const {kind,stats} of sides)(phase==='screen'?pair.screen:pair)[kind]=stats;
      }
      verified.push(checkedRow(finalists[i],pair,guestValue(value,loan,hypothesis),minGain));
    }
    if(owned.length){
      // Eligibility and paired move edits are checked even on a full cache hit.
      const teams=owned.map(t=>dispatchTeam(scope,t));
      if(teams.some(t=>t.status!=='ready'))throw Error('FINALIST_REJECTED');
      const report=await samples.finalists(revision,teams,{screen:parts,verify},
        p=>progress({...p,jobId:job.id}));
      if(job.cancelled||report.status==='cancelled')return cancelled();
      if(report.status!=='complete')return fail(report.status,report.reason);
      computed+=report.computed??0;
      reused+=report.reused??0;
      verified.push(...report.plans.map((plan,i)=>checkedRow(ownRows[i],plan,value,minGain)));
    }
    if(verified.length){
      // Keep the original as an alternative when a better-yielding edit
      // would occupy the slot longer and could crowd out another trip.
      for(const t of verified.slice())if(t.changes.length&&t.minutes>t.baseline.minutes){
        verified.push({...t,...t.baseline,changes:[],acceptedGain:0,meanFloor:t.baseMean,exits:t.baseExits});
      }
    }
    const plans=solve(initial,verified,options);
    const refinement={};
    if(hypothesis?.baseline&&cap===undefined){
      const error=await refineLoans(hypothesis.baseline);
      if(error)return error;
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
      const best=new Map();
      async function screen(rows){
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
          const {eq,minutes}=score(entry);
          if(minutes+initial.now>windowMinutes||eq<=(best.get(entry.trip)?.eq??entry.trip.eq))continue;
          best.set(entry.trip,{...entry,eq});
        }
      }
      refinement.swapScreened=0;
      const vacant=targets.filter(t=>!loanOf(scope,t));
      const failure=await screen(vacant.flatMap(trip=>loanSwaps(scope,trip).map(row=>({trip,row}))));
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
      if(!chosen.length)return;
      const error=await scan(chosen,verify);
      if(error)return error;
      const extra=chosen.map(({row,stats})=>checkedRow(row,{baseline:stats,proposed:[]},
        guestValue(value,loanOf(scope,row),hypothesis),minGain));
      // A substitute may run longer or free an owner for a different trip.
      // Repack both objectives and keep prior answers if the search is capped.
      const choices=new Map([...vacant,...verified,...extra].map(t=>[identity(t)+JSON.stringify(t.changes),t]));
      const improved=solve(initial,[...choices.values()],options);
      for(const mode of ['income','easy']){
        if(comparePlans(improved[mode],plans[mode],mode==='easy')<0)plans[mode]=improved[mode];
      }
    }
    const details={...input.context,now:initial.now};
    const a=dispatchDetails(scope,plans.income,details,hypothesis),b=dispatchDetails(scope,plans.easy,details,hypothesis);
    const income=comparePlans(a,b,false)<=0?a:b,easy=comparePlans(a,b,true)<=0?a:b;
    const recorded=prefixScope(scope,initial.trips);
    for(const plan of [income,easy]){
      const issue=checkDay(hypothesis?prefixScope(scope,plan.trips):recorded,plan.trips);
      if(issue)throw Error(issue);
    }
    if(!income.count)return fail('not-found','BUDGET_EXHAUSTED',{pool,coverage:draft.coverage,computed,reused});
    const full=income.count===scope.target.maxTrips;
    const reason=full?null:income.count<pool.tripUpperBound?'BUDGET_EXHAUSTED':'INSUFFICIENT_STOCK';
    const output={status:full?'complete':'partial',reason,pool,revision,quality,seeds,themeSeed,
      windowMinutes,profile,rules,borrowing,autoSwitch:{imported:box.autoSwitch,effective:true},
      conditional:income.conditional||easy.conditional,lootVerified:false,settlementVerified:true,timeEstimated:true,
      forecast:fixed?'fixed-waves':'conditional-template',score:'shards-plus-geode-equivalent',
      coverage:{...draft.coverage,screened:rows.length,edits,finalists:finalists.length,...refinement,
        screenPerTeam:budgets[quality].screen,verifyPerTeam:budgets[quality].verify,
        width:options.width,expanded:screening.expanded,pruned:screening.pruned,
        limited:!!(screening.limited||income.limited||easy.limited)},
      missingTrips:scope.target.maxTrips-income.count,computed,reused,cached:false,income,easy,
      difference:difference(income,easy)};
    return output;
  }
  return {start,cancel,clear,dispose};
}
