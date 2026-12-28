import {boxKey} from './box.mjs';
import {simulateBatch} from './winRate.mjs';
import {orderedTeam,version} from './boxTeam/request.mjs';
import {budgets} from './boxTeam/statistics.mjs';
import {createScheduler} from './boxTeam/scheduler.mjs';
import {reviewTies} from './boxTeam/tieImpact.mjs';
import {eliteScope} from './eliteBoxGate.mjs';
import {createEliteMoveTrial} from './eliteMoveTrial.mjs';
import {limits,candidates,guestOrders,variations,battleDetails} from './eliteBoxCandidates.mjs';

const defaultSeeds={screen:13001,verify:23001};
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
// Both phases compare the same outcomes. Damage can include overkill, so
// only use it as a progress signal when neither team has a victory.
function compareResults(a,b){
  const rate=b.wins*a.n-a.wins*b.n;
  if(rate)return rate;
  if(!a.wins)return (b.avgDamage??b.damage/b.n)-(a.avgDamage??a.damage/a.n);
  return (a.avgWinTurns??a.winTurns/a.wins)-(b.avgWinTurns??b.winTurns/b.wins);
}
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
export function assess(plan){
  const {baseline,adjusted}=plan;
  const apply=plan.changes.length>0&&adjusted.interval[0]>baseline.interval[1];
  const selected=apply?adjusted:baseline;
  return {...plan,selected,changes:apply?plan.changes:[],gain:apply?plan.measuredGain:0,
    decision:apply?'improved':adjusted?'retain':'original',counts:counts(selected)};
}

export function rankElite(plans){
  const assessed=plans.map(assess);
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
function lineups(rows,n){
  const chosen=new Map();
  for(const row of rows.toSorted(pilotRank)){
    const key=row.profiles.map(p=>p.m.id).sort((a,b)=>a-b).join(',');
    if(!chosen.has(key))chosen.set(key,row);
    if(chosen.size===n)break;
  }
  return [...chosen.values()];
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
    const experiment=!input.context?.eliteGuest&&input.eliteMoveTrial===true&&
      [undefined,'zone','chroma'].includes(input.target?.encounter);
    if(experiment&&Array.isArray(input.box?.mons)){
      for(const member of input.box.mons)if(member?.ban)member.ban=[]; // start() cloned the request
    }
    const checked=eliteScope(input);
    if(checked.status!=='ready')return checked;
    const {gate,scope,request,pool}=checked;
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
    for(const row of candidates(scope,pool,roster==='guest'?0:orderLimit,profiles)){
      if(row){
        const sample=screen(row.order,[]);
        rows.push({...row,changes:[],sample,original:sample});
        pilot.orders++;
      }
      if(!await checkpoint())return cancelled;
    }
    // Keep the original pilot, edit and verification quotas for the owned
    // baseline. Borrowing adds a bounded second search on identical streams.
    if(scope.loans?.length&&roster!=='own'){
      for(const row of guestOrders(scope,profiles,orderLimit)){
        const sample=screen(row.order,[]);
        guests.push({...row,changes:[],sample,original:sample});
        pilot.orders++;
        if(!await checkpoint())return cancelled;
      }
    }
    if(!rows.length&&!guests.length)return {status:'not-found',reason:'BUDGET_EXHAUSTED',gate,pilot};
    const tested=roster==='guest'?guests:rows;
    const shortlist=n=>roster?lineups(tested,n):[rows,guests].flatMap(group=>diverse(group,n,scope.stock.autoSwitch));
    for(const row of experiment?[]:shortlist(spec.editTeams)){
      const original=row.sample;
      for(const change of variations(scope,row,spec.edits)){
        const sample=screen(row.order,[change]);
        pilot.edits++;
        if(sample.wins>original.wins&&compareResults(sample,row.sample)<0){
          row.sample=sample;row.changes=[change];
        }
        if(!await checkpoint())return cancelled;
      }
    }
    // Keep the same ten distinct nominees. When the user wants fewer teams,
    // compare them on the short screen before spending the verification budget.
    let nominees=shortlist(roster?10:spec.finalists);
    if(roster&&nominees.length>teamCount){
      const compare=[];
      for(const row of nominees){
        const sample=screen(row.order,row.changes,seeds.screen,budgets[quality].screen);
        const original=row.changes.length?screen(row.order,[],seeds.screen,budgets[quality].screen):sample;
        compare.push({...row,sample:sample.wins>original.wins?sample:original});
        if(!await checkpoint())return cancelled;
      }
      nominees=compare.sort(pilotRank).slice(0,teamCount);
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
    job.final=scheduler.start({...request,quality,seeds,candidates:finalists,metric:'rate',minGain:0},progress);
    const report=await job.final.result;
    if(active!==job)return cancelled;
    if(report.status!=='complete')return {...report,gate,pilot,coverage};
    const card=p=>scope.loanByKey?.get(p.order.find(k=>scope.loanByKey.has(k)));
    const plans=rankElite(report.plans).map(p=>{
      const details=battleDetails(scope,p);
      // The simulator stops at victory. A conditional rate is known, but
      // no ball trials or catches were observed in these encounters.
      const counts=details.catchRate?{...p.counts,noBall:null,throws:null,caught:null}:p.counts;
      const bans=moveTrial&&p.order.map(key=>p.changes.find(c=>c.key===key)?.disable??[]);
      const loan=card(p);
      return {...p,...details,counts,...bans&&{bans},...loan&&{loan}};
    });
    // A tie, including two zero-win results, never spends a friend slot.
    const own=plans.find(p=>!p.loan),borrowed=plans.find(p=>p.loan);
    if(own&&borrowed&&borrowed.selected.rate<=own.selected.rate&&plans[0]!==own){
      plans.splice(plans.indexOf(own),1);
      plans.unshift(own);
    }
    rows.push(...guests);
    const pilotBest=Math.max(...rows.map(r=>r.original.wins));
    const reserves=rows.filter(r=>r.original.multiTieRuns&&r.original.wins>=pilotBest-1)
      .map(r=>({order:r.order,sample:r.original,changes:[]})).sort(pilotRank);
    const observed=new Set(rows.filter(r=>r.original.multiTieRuns||r.sample.multiTieRuns).map(r=>r.order.join(',')));
    for(const row of moveTrial?.teams??[])if(row.multiTie)observed.add(row.order.join(','));
    const review=reviewTies(scheduler,{...request,seeds,quality,metric:'rate',budget:input.budget},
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
    return {status:'complete',quality,gate,pilot,coverage,verification,plans,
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
