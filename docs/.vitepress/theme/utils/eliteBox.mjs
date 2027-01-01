import {boxKey} from './box.mjs';
import {pityCounter} from './captureClock.mjs';
import {simulateBatch} from './winRate.mjs';
import * as combat from './winCombat.mjs';
import rules from '../../data/win-rules.json' with {type:'json'};
import {orderedTeam,version} from './boxTeam/request.mjs';
import {budgets} from './boxTeam/statistics.mjs';
import {createScheduler} from './boxTeam/scheduler.mjs';
import {reviewTies} from './boxTeam/tieImpact.mjs';
import {eliteScope} from './eliteBoxGate.mjs';
import {createEliteMoveTrial} from './eliteMoveTrial.mjs';
import {limits,candidates,guestOrders,variations,battleDetails,completeCore} from './eliteBoxCandidates.mjs';
import {bossOnlyZone,eliteGoals,captureAccess,objectiveOrder,objectiveSeconds,faster,retainSizes} from './eliteBoxGoal.mjs';

const defaultSeeds={screen:13001,verify:23001};
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
// Both phases compare the same outcomes. Damage can include overkill, so
// only use it as a progress signal when neither team has a victory.
const compareResults=(a,b)=>objectiveOrder('rate',null,a,b);
function breakTie(a,b){
  const edits=a.changes.length-b.changes.length;
  if(edits)return edits;
  const left=JSON.stringify([a.order,a.changes]),right=JSON.stringify([b.order,b.changes]);
  return left<right?-1:left>right?1:0;
}
export const pilotRank=(x,y)=>compareResults(x.sample,y.sample)||breakTie(x,y);
const counts=r=>({blocked:0,entered:r.n,exits:r.exits,losses:r.n-r.exits-r.wins,
  wins:r.wins,noBall:r.wins,throws:0,caught:0});

// B1 batches expose marginal counts only. Use a conservative separation rule,
// without assuming independence between the two sides of a paired run.
export function assess(plan,goal='rate'){
  const {baseline,adjusted}=plan;
  let measuredGain=plan.measuredGain;
  let apply;
  if(goal==='rate')apply=plan.changes.length>0&&adjusted.interval[0]>baseline.interval[1];
  else{
    const before=objectiveSeconds(goal,plan.condition,baseline);
    const after=adjusted&&objectiveSeconds(goal,plan.condition,adjusted);
    measuredGain=before!=null&&after!=null?before-after:null;
    apply=!!adjusted&&faster(goal,plan.condition,plan.screen.adjusted,plan.screen.baseline)&&
      faster(goal,plan.condition,adjusted,baseline);
  }
  const selected=apply?adjusted:baseline;
  return {...plan,metric:goal,selected,changes:apply?plan.proposed??plan.changes:[],measuredGain,gain:apply?measuredGain:0,
    decision:apply?'improved':adjusted?'retain':'original',counts:counts(selected)};
}

export function rankElite(plans,goal='rate'){
  const assessed=plans.map(p=>assess(p,goal));
  if(goal!=='rate')return assessed.sort((a,b)=>
    objectiveOrder(goal,a.condition,a.selected,b.selected)||breakTie(a,b));
  const peak=assessed.toSorted((a,b)=>b.selected.rate-a.selected.rate)[0].selected;
  const near=p=>peak.rate-p.selected.rate<=.0100000001&&p.selected.interval[1]>=peak.interval[0]&&
    (peak.wins===0||p.selected.wins>0);
  // Keep the overlap flag for reporting. It must not promote a lower win rate.
  return assessed.map(p=>({...p,nearBest:near(p)})).sort((a,b)=>
    compareResults(a.selected,b.selected)||breakTie(a,b));
}

function diverse(rows,n,autoSwitch){
  const sets=new Set(),first=[],rest=[];
  for(const row of rows.toSorted(pilotRank)){
    // Fixed replacement keeps the chosen lead and substitutes. Do not
    // crowd out strong permutations with weaker, shorter parties.
    const id=autoSwitch?row.order.toSorted().join(','):row.order.join(',');
    (sets.has(id)?rest:first).push(row);
    sets.add(id);
  }
  return [...first,...rest].slice(0,n);
}

// The interactive leaderboard counts changes in form, not a different copy,
// move setting or permutation of the same party. Keep its strongest pilot.
function lineups(rows,n,compare=pilotRank,balanced=false){
  const chosen=new Map();
  for(const row of rows.toSorted(compare)){
    const key=row.profiles.map(p=>p.m.id).sort((a,b)=>a-b).join(',');
    if(!chosen.has(key))chosen.set(key,row);
    if(!balanced&&chosen.size===n)break;
  }
  const unique=[...chosen.values()];
  return balanced?retainSizes(unique,n,compare):unique;
}

export function createEliteSolver({workerFactory,events=globalThis.window}={}){
  const scheduler=createScheduler({workerFactory,events});
  let active,serial=0,stamp,disposed=false,trial;
  const samples=new Map();
  function cancel(id=active?.id){
    if(active&&id===active.id){
      active.final?.cancel();
      active=null;
    }
  }
  function clear(){
    cancel();scheduler.clear();trial?.clear();samples.clear();stamp=undefined;
  }
  const storage=e=>{if(e.key===boxKey||e.key===null)clear()};
  const leave=()=>cancel();
  events?.addEventListener('storage',storage);
  events?.addEventListener(boxKey,clear);
  events?.addEventListener('pagehide',leave);
  function dispose(){
    disposed=true;clear();scheduler.dispose();trial?.dispose();
    events?.removeEventListener('storage',storage);
    events?.removeEventListener(boxKey,clear);
    events?.removeEventListener('pagehide',leave);
  }

  async function search(job,input,progress){
    const {quality='quick',seeds=defaultSeeds}=input;
    // Keep the single-result, bulk earnings scan on its previous budget.
    const roster=input.context?.eliteRoster;
    const requested=input.context?.eliteGoal;
    const goal=requested??'rate';
    // Both audited snapshots use the living front line, including for short teams.
    if(requested){
      const gain=Reflect.get(combat,'rageGain');
      if(!rules.battle?.activeRage||!rules.battle.jointSwitch||typeof gain!=='function'||gain(rules,6,2)!==3)
        return {status:'invalid',reason:'RULE_MISMATCH'};
    }
    if(requested!==undefined&&(!roster||!eliteGoals.includes(requested)))return {status:'invalid',reason:'INVALID_CONTEXT'};
    if(goal==='capture'&&(input.context.eliteCanThrow!==true||captureAccess(input.target,input.box)))
      return {status:'locked',reason:'CAPTURE_UNAVAILABLE'};
    const misses=input.context?.eliteMisses;
    if(misses!==undefined&&(goal!=='capture'||!pityCounter(input.target.encounter,input.target.id)||
      !Number.isSafeInteger(misses)||misses<0))return {status:'invalid',reason:'INVALID_CONTEXT'};
    const teamCount=roster?(input.context.eliteTeamCount??10):undefined;
    const spec=roster?limits.deep:limits[quality];
    const {maxOrders=spec?.orders}=input;
    const pilotSeed=seeds?.pilot??3001;
    if(!Object.hasOwn(limits,quality)||!seeds||
      !Number.isInteger(pilotSeed)||pilotSeed<1||pilotSeed>2147483638||
      !Number.isSafeInteger(maxOrders)||maxOrders<0||
      ![seeds.screen,seeds.verify].every(s=>Number.isInteger(s)&&s>0&&s<=2147483647-9999)||
      !(seeds.screen+100<=seeds.verify||seeds.verify+10000<=seeds.screen)||
      [100,10000].some((size,i)=>{
        const first=i?seeds.verify:seeds.screen;
        return first<pilotSeed+10&&first+size>pilotSeed;
      }))return {status:'invalid',reason:'INVALID_BUDGET'};
    // Opt in only for the single-boss encounters covered by the trial.
    const experiment=!requested&&!input.context?.eliteGuest&&input.eliteMoveTrial===true&&
      [undefined,'zone','chroma'].includes(input.target?.encounter);
    if(experiment&&Array.isArray(input.box?.mons)){
      for(const member of input.box.mons)if(member?.ban)member.ban=[]; // start() cloned the request
    }
    const checked=eliteScope(input);
    if(checked.status!=='ready')return checked;
    const {gate,scope,request,pool}=checked;
    const condition={mode:'elite',target:scope.target.id,encounter:scope.target.encounter,
      tier:scope.target.tier,misses};
    const compare=(x,y)=>objectiveOrder(goal,condition,x.sample,y.sample)||breakTie(x,y);
    const improved=(a,b)=>goal==='rate'?a.wins>b.wins:faster(goal,condition,a,b);
    if(roster==='guest'&&!scope.loans?.length)return {status:'impossible',reason:'NO_ELITE_GUEST',gate};
    const orderLimit=Math.min(maxOrders,spec.orders);
    if(!orderLimit)return {status:'not-found',reason:'BUDGET_EXHAUSTED',gate,checked:0};
    const snapshot=JSON.stringify([version,request.revision,scope.stock.members,scope.stock.autoSwitch,
      gate.linkTo,scope.target,scope.night,request.context,pilotSeed]);
    if(snapshot!==stamp){samples.clear();trial?.clear();stamp=snapshot}
    const pilot={first:pilotSeed,runs:10,computed:0,reused:0,orders:0,edits:0};
    const start=performance.now();
    let last=start;
    const rows=[],cancelled={status:'cancelled'};
    function screen(order,changes,seed=pilotSeed,runs=pilot.runs){
      const row=orderedTeam(scope,{order,changes});
      if(row.status!=='ready')throw Error('Unexpected elite candidate: '+row.reason);
      const key=JSON.stringify([order,changes,seed,runs]);
      let sample=samples.get(key);
      if(sample)pilot.reused+=sample.n;
      else{
        sample=simulateBatch({...row.condition,team:row.team,seed,runs});
        pilot.computed+=sample.n;
        samples.set(key,sample);
      }
      return sample;
    }
    async function checkpoint(){
      if(performance.now()-last>=10){
        progress({phase:'pilot',...pilot});
        await pause();
        last=performance.now();
      }
      return active===job;
    }
    const profiles=new Map(),guests=[];
    for(const row of candidates(scope,pool,roster==='guest'?0:orderLimit,profiles,requested)){
      if(row){
        const sample=screen(row.order,[]);
        rows.push({...row,changes:[],sample,original:sample});
        pilot.orders++;
      }
      if(!await checkpoint())return cancelled;
    }
    // An explicit guest request spends its budget solely on one-guest parties.
    if(scope.loans?.length&&roster!=='own'){
      for(const row of guestOrders(scope,profiles,orderLimit,requested)){
        const sample=screen(row.order,[]);
        guests.push({...row,changes:[],sample,original:sample});
        pilot.orders++;
        if(!await checkpoint())return cancelled;
      }
    }
    if(!rows.length&&!guests.length)return {status:'not-found',reason:'BUDGET_EXHAUSTED',gate,pilot};
    const tested=roster==='guest'?guests:rows;
    const shortlist=n=>roster?lineups(tested,n,compare,!!requested):[rows,guests].flatMap(group=>diverse(group,n,scope.stock.autoSwitch));
    for(const row of experiment?[]:shortlist(spec.editTeams)){
      const original=row.sample;
      for(const change of variations(scope,row,spec.edits,goal)){
        const sample=screen(row.order,[change]);
        pilot.edits++;
        if(improved(sample,original)&&compare({sample,order:row.order,changes:[change]},row)<0){
          row.sample=sample;row.changes=[change];
        }
        if(!await checkpoint())return cancelled;
      }
    }
    // Screen ten distinct nominees before spending the verification budget.
    let nominees=shortlist(roster?10:spec.finalists);
    if(roster&&(requested||nominees.length>teamCount)){
      const screenedRows=[];
      for(const row of nominees){
        const sample=screen(row.order,row.changes,seeds.screen,budgets[quality].screen);
        const original=row.changes.length?screen(row.order,[],seeds.screen,budgets[quality].screen):sample;
        const use=improved(sample,original);
        screenedRows.push({...row,sample:use?sample:original,changes:requested&&!use?[]:row.changes});
        if(!await checkpoint())return cancelled;
      }
      // Return count and independent verification count are different.
      nominees=requested?retainSizes(screenedRows,Math.max(teamCount,new Set(screenedRows.map(r=>r.order.length)).size),compare):
        screenedRows.sort(pilotRank).slice(0,teamCount);
    }
    // Freeze the best short core on the screen, never on verification.
    // Keep the independently optimized six. At most one extra verification
    // is needed, and identical orders with the same changes are reused.
    if(requested&&nominees.some(r=>r.order.length===6)){
      const short=nominees.filter(r=>r.order.length<6).sort(compare)[0];
      const control=short&&completeCore(scope,short,profiles,goal);
      if(control&&!nominees.some(r=>r.order.join(',')===control.order.join(',')&&
        JSON.stringify(r.changes)===JSON.stringify(control.changes)))nominees.push(control);
    }
    const finalists=nominees.map(({order,changes})=>({order,changes}));
    const screened=performance.now();
    const coverage={inventory:scope.stock.members.length,eligible:pool.length,
      compositions:new Set(tested.map(r=>r.order.toSorted().join(','))).size,
      sizes:[...new Set(tested.map(r=>r.order.length))].sort(),finalists:finalists.length,
      testedMembers:new Set(tested.flatMap(r=>r.order)).size,orderLimit,
      orderLimitReached:tested.length===orderLimit,...scope.loans&&{guestOrders:guests.length,
        guestCards:new Set(guests.flatMap(r=>r.order.filter(k=>scope.loanByKey.has(k)))).size}};
    progress({phase:'pilot',...pilot});
    if(active!==job)return cancelled;
    let moveTrial;
    if(experiment){
      trial??=createEliteMoveTrial(workerFactory);
      job.final=trial;
      const result=await trial.run({scope,revision:request.revision,quality,seeds,finalists},progress,()=>active===job);
      if(active!==job)return cancelled;
      if(result.status!=='complete')return result;
      moveTrial={...result.report,ms:performance.now()-screened};
      // Leave independent verification, opening order and tie review on
      // the same path as the incumbent. Rejected edits never reach the team.
      for(const [i,row] of moveTrial.teams.entries())finalists[i]={order:row.order,bans:row.bans};
    }
    // The shared batcher always returns both sides of both phases. For a
    // timed search assess() ignores its rate decision and prices the raw pair.
    job.final=scheduler.start({...request,quality,seeds,candidates:finalists,minGain:0},progress);
    const report=await job.final.result;
    if(active!==job)return cancelled;
    if(report.status!=='complete')return {...report,gate,pilot,coverage};
    const card=p=>scope.loanByKey?.get(p.order.find(k=>scope.loanByKey.has(k)));
    // Misses price the next throw, never an input to a battle or replay.
    const priced=misses===undefined?report.plans:report.plans.map(p=>({...p,condition:{...p.condition,misses}}));
    const ranked=rankElite(priced,goal);
    if(requested)coverage.verifiedSizes=[...new Set(ranked.map(p=>p.order.length))].sort();
    // If a refill repeats the independently selected composition in a
    // different order, show only the better verified plan for those members.
    const unique=new Set();
    const plans=(requested?ranked.filter(p=>{
      const key=p.order.map(k=>(scope.stock.byKey.get(k)??scope.loanByKey.get(k)).id)
        .sort((a,b)=>a-b).join(',');
      if(unique.has(key))return false;
      unique.add(key);
      return true;
    }).slice(0,teamCount):ranked).map(p=>{
      const details=battleDetails(scope,p);
      // The simulator stops at victory. A conditional rate is known, but
      // no ball trials or catches were observed in these encounters.
      const counts=details.catchRate?{...p.counts,noBall:null,throws:null,caught:null}:p.counts;
      const bans=moveTrial&&p.order.map(key=>p.changes.find(c=>c.key===key)?.disable??[]);
      const loan=card(p);
      return {...p,...details,counts,...bans&&{bans},...loan&&{loan},
        ...requested&&{goal,seconds:objectiveSeconds(goal,p.condition,p.selected)}};
    });
    // A tie, including two zero-win results, never spends a friend slot.
    const own=plans.find(p=>!p.loan),borrowed=plans.find(p=>p.loan);
    if(own&&borrowed&&borrowed.selected.rate<=own.selected.rate&&plans[0]!==own){
      plans.splice(plans.indexOf(own),1);
      plans.unshift(own);
    }
    rows.push(...guests);
    const pilotBest=goal==='rate'?Math.max(...rows.map(r=>r.original.wins)):null;
    const reserves=rows.filter(r=>goal==='rate'&&r.original.multiTieRuns&&r.original.wins>=pilotBest-1)
      .map(r=>({order:r.order,sample:r.original,changes:[]})).sort(pilotRank);
    const observed=new Set(rows.filter(r=>r.original.multiTieRuns||r.sample.multiTieRuns).map(r=>r.order.join(',')));
    for(const row of moveTrial?.teams??[])if(row.multiTie)observed.add(row.order.join(','));
    const review=goal==='rate'&&reviewTies(scheduler,{...request,seeds,quality,metric:'rate',budget:input.budget},
      plans,reserves,progress,observed);
    let impact;
    if(review){
      job.final=review;
      const checked=await review.result;
      if(active!==job)return cancelled;
      if(checked.status!=='complete')return checked;
      impact=checked.impact;
      if(impact.alternative&&card(impact.alternative))impact.alternative.loan=card(impact.alternative);
    }
    const total=report.computed+report.reused;
    const verification={cached:report.cached,computed:report.cached?0:report.computed,
      reused:report.cached?total:report.reused};
    return {status:'complete',quality,gate,pilot,coverage,verification,plans,...requested&&{goal,
      model:{version:rules.version,build:rules.build,sha256:rules.sha256,bossOnly:bossOnlyZone(scope.target)}},
      ...scope.loans&&{guest:{reason:scope.guestReason,used:!!plans[0].loan}},
      ...moveTrial&&{moveTrial},
      ...impact&&{tieImpact:impact},
      outcome:plans[0].selected.wins?'observed-wins':'zero-wins',
      elapsedMs:{pilot:screened-start,final:performance.now()-screened}};
  }

  function start(request,progress=()=>{}){
    if(disposed)throw Error('Solver disposed');
    cancel();
    if(!request.box)clear();
    const job=active={id:++serial};
    const input=structuredClone(request);
    const result=search(job,input,p=>progress({...p,jobId:job.id})).then(value=>
      ({...active===job?value:{status:'cancelled'},jobId:job.id,revision:input.revision??0}))
      .finally(()=>{if(active===job)active=null});
    return {jobId:job.id,result,cancel:()=>cancel(job.id)};
  }
  return {start,cancel,clear,dispose};
}
