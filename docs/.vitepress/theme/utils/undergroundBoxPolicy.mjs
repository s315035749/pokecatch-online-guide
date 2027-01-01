import {branchPacks,moveTrials,searchLimits} from './undergroundBoxCandidates.mjs';
import {branchGraph,branchTable} from './undergroundBoxBranches.mjs';
import {bayAssignments,yieldPolicy} from './undergroundBoxAssignments.mjs';
import {optimize} from './undergroundBoxDynamic.mjs';
import {regroup} from './undergroundBoxRegroup.mjs';
import {quickBudget} from './undergroundBoxSamples.mjs';
import {fullWindow,projectBranches,projectionBook} from './undergroundBoxProjection.mjs';
import {chooseGoal,goalModel} from './undergroundBoxGoals.mjs';
import {rewardAxes} from './undergroundBoxSteps.mjs';
import {deadlineWeight} from './undergroundBoxMidnight.mjs';
import {allocator,dispatchPool,dispatchTeam,dispatchDetails,guestValue,loanOf} from './undergroundBoxLoans.mjs';
import {lootModel,friendBonus} from './undergroundBoxLoot.mjs';
import {budgets,ranges} from './boxTeam/statistics.mjs';

const identity=t=>JSON.stringify([t.order,t.theme,t.fromFloor]);
const sum=(a,f)=>a.reduce((n,x)=>n+f(x),0);
const stop={status:'cancelled',reason:'CANCELLED'};

export function waveSizes(slots,count){
  const first=[];
  for(let i=0;i<count;i+=slots)first.push(Math.min(slots,count-i));
  const options=[first];
  if(slots===1)return options;
  // For a full four-bay day, all three-visit splits and a longer opening split.
  // 4+4+2 is the low-interaction baseline.
  if(slots===4&&count===10)return [first,[2,4,4],[3,4,3],[4,2,4],[4,3,3],[3,3,4],[1,4,4,1]];
  if(first.at(-1)<slots&&first.length>1)options.push([...first].reverse());
  if(first.length>1&&first[0]>1&&(slots<4||first.length<3))options.push([1,first[0]-1,...first.slice(1)]);
  return options;
}

function policy(initial,opening,roles,layout,active,compareOnly=false){
  const together=active.length&&active.length+roles.length<=opening.length&&active.every(t=>t.start===initial.now);
  const sizes=together?[active.length+roles.length]:active.length?[active.length,...layout]:layout;
  const base=active[0]?.wave??initial.wave;
  const decisions=[],unused=[],compact=opening.length<4||sizes.length>3;
  const placed=new Map();
  const fixed=[roles];
  const count=roles.length+active.length;
  const graph=branchGraph(opening,count,(state,wave,i)=>{
    if(!wave&&active.length&&!together){
      decisions[0]=[active];
      if(compact)fixed[1]=roles;
      else unused[0]=[roles];
      return active;
    }
    // For a compact table each wave spends the same owner reservations on
    // all screens. Three-visit four-bay policies can vary by prefix.
    const left=wave===0?roles:compact?fixed[wave]:unused[wave-1][state.parents[0]];
    const take=together?roles.length:sizes[wave];
    const eligible=compact&&wave?left.slice(0,take):left;
    const visible=together?state.screen.filter(k=>!active.some(t=>t.theme===k)):state.screen;
    const {picks,used}=bayAssignments(eligible,visible,-1,eligible.length>take,take);
    if(wave+1<sizes.length&&(!compact||i===0)){
      const remaining=left.filter(r=>!(used&(1<<r.index)));
      if(compact)fixed[wave+1]=remaining;
      else (unused[wave]??=[])[i]=remaining;
    }
    const rows=picks.map(trip=>{
      const slot=state.screen.indexOf(trip.theme);
      let copies=placed.get(trip);
      if(!copies)placed.set(trip,copies=new Map());
      const id=wave*4+slot;
      if(!copies.has(id))copies.set(id,{...trip,wave:base+wave,slot});
      return copies.get(id);
    });
    if(together)rows.unshift(...active);
    (decisions[wave]??=[])[i]=rows;
    return rows;
  },compact);
  // Rank layouts directly from their layer-ordered decisions. Only the
  // selected plans need a path-indexed table for the user and the cache.
  const branches=compareOnly?{paths:graph.paths}:branchTable(graph,decisions);
  if(compareOnly)graph.decisions=decisions;
  const trips=decisions[0][0];
  const prefix=initial.trips.filter(t=>t.claim<=initial.now);
  if(!active.length||together){
    const start=initial.now,claim=Math.max(...trips.map(t=>t.protected?t.claim:start+t.minutes));
    for(const t of trips)if(!t.protected)Object.assign(t,{start,end:start+t.minutes,claim});
  }
  return {graph,plan:{trips:[...prefix,...trips],branches,count,dayCount:count+prefix.length,
    prefix,visits:sizes.length,sizes,layout,conditional:false}};
}

function scoreAxis(name,goal,scale){
  if(name==='candy')return x=>x.candy;
  if(name==='mixed')return x=>x.candy/scale.candy+x.scores[0]/scale.stone;
  const i=name==='stone-equivalent'?0:[...goal.stones].reverse().indexOf(+name.slice(6));
  return x=>x.scores[i];
}

// Screening only chooses which order/start and optional move edit will
// receive an independent combat panel. No screen counts enter the policy.
export async function solveBranches(env){
  const {input,scope,initial,day,quality,hypothesis,goal,profile,seeds,revision,focus,
    minGain,clock,windowMinutes,samples,emit,job,parts,checkedRow,cap,rules,themeSeed}=env;
  const {available,pool,borrowing,limits}=dispatchPool(scope,initial,day,!!hypothesis);
  if(!pool.possible)return {status:'impossible',reason:'NO_LEGAL_TEAM',pool,borrowing};
  const opening=initial.bays.map(b=>b.theme);
  const model=goalModel(goal,profile),base=lootModel(profile);
  // Spend one screening budget on the selected set of rewards. The user's
  // ordering only ranks whole strategies, never gates access to a formation.
  const axes=rewardAxes(goal),selected=rewardAxes(goal,focus);
  const active=initial.trips.filter(t=>t.claim>initial.now);
  if(cap===0)return {status:'not-found',reason:'BUDGET_EXHAUSTED',checked:0,pool};
  if(opening.length>=3&&active.length&&active.length!==initial.trips.length)return {status:'pending',reason:'WAIT_FOR_WAVE_OR_CAVES'};
  const free=pool.tripUpperBound-initial.trips.length;
  if(job.preparing&&free<=opening.length)return {status:'skipped',reason:'NEED_REFRESH'};
  // The primary search already covers every refresh on both cards. Only
  // a requested replan needs the unrestricted supplementary nominations.
  const canRegroup=input.dynamic&&cap===undefined&&input.context.undergroundExpires===undefined&&free>4;
  const full=initial.trips.length>0||input.dynamic?.regroup===true;
  const limited=canRegroup&&!full&&quality==='quick';
  const left=clock?clock.left():windowMinutes-initial.now;
  const reuse=env.panels&&left>env.panels.minWindow&&left<=env.panels.maxWindow;
  const budget=limited?quickBudget(reuse?env.panels.basis:undefined):null;
  const providers=hypothesis?Array.from({length:free},allocator(initial.trips)):[];
  let computed=0,reused=0,peak=0,stage=0,axis={name:selected[0]};
  let lastUpdate=-Infinity;
  function progress(p){
    if(p.peak)peak=Math.max(peak,p.peak);
    if(p.total&&p.done<p.total){
      const now=performance.now();
      if(now-lastUpdate<50)return;
      lastUpdate=now;
    }
    emit({...p,computed:computed+(p.computed??0),reused:reused+(p.reused??0),axis,stage,jobId:job.id});
  }
  function status(report){
    if(job.cancelled||report.status==='cancelled')return stop;
    if(report.status!=='complete')return {status:report.status,reason:report.reason};
    computed+=report.computed;reused+=report.reused;
  }
  const exhausted={status:'not-found',reason:'BUDGET_EXHAUSTED',pool};
  async function nominatePanels(extra,dispatched=[],count=free){
    const admit=extra?budget?.admit:budget?.record;
    // Refreshed offers from one source share credits with copies already sent.
    const left=new Map();
    const locked=new Set(dispatched.flatMap(t=>t.order));
    const usable=available.filter(m=>{
      if(locked.has(m.key))return false;
      if(!limits.has(m.key))return true;
      const {owner,limit}=limits.get(m.key),n=left.get(owner)??0;
      left.set(owner,n+1);
      return n<limit;
    });
    const allTopics=active.length||dispatched.length?[]:opening;
    const offers=hypothesis?[...scope.loanByKey.values()].filter(m=>!scope.byKey.get(m.key)):[];
    // One to three bays use the fixed refresh policy. Still compare a
    // strength slate without enabling four-bay dynamic replanning.
    const expand=scope.target.slots<4?'displaced':!!input.dynamic;
    const packs=branchPacks(usable,count,allTopics,scope.target.starts,quality,!!hypothesis,offers,expand,extra);
    if(extra&&!packs.length)return null;
    // Larger groups use all twelve themes. A one-wave group would depend
    // on the unknown next screen, so defer that request to collection.
    if(job.preparing&&packs.some(seats=>seats.length<=opening.length))return {status:'skipped',reason:'NEED_REFRESH'};
    if(!packs.length&&usable.length<=5&&!initial.trips.length)
      return {status:'impossible',reason:'NO_LEGAL_TEAM',pool,borrowing};
    const drafts=new Map();
    for(const seats of packs)for(const rows of seats)for(const t of rows){
      if(drafts.size===cap)break;
      const id=identity(t);
      if(!drafts.has(id)){
        const team=dispatchTeam(scope,t);
        if(team.status==='ready')drafts.set(id,{t,team});
      }
    }
    if(!drafts.size)return {...exhausted,checked:0};
    const bonus=t=>{
      const loan=loanOf(scope,t);
      return loan?hypothesis?.bonus??friendBonus(loan.points):0;
    };
    async function scan(rows){
      const inputs=rows.map(({team})=>({...team.condition,boxClock:true,team:team.team}));
      const result=await samples.scan(revision,inputs,parts,p=>progress({...p,phase:'shortlist'}),admit);
      const error=status(result);
      if(error)return error;
      rows.forEach(({t},i)=>{
        const stats=result.stats[i];
        const v=guestValue(base,loanOf(scope,t),hypothesis)(t.fromFloor,stats);
        const trial={...t,...v,trials:stats.n,terminal:stats.counts,fb:bonus(t)};
        rows[i].totals=model.price({trips:[trial]},'pilot').goalTotals;
        rows[i].minutes=stats.minutes??v.minutes;
      });
    }
    const previousRuns=computed+reused;
    stage=0;
    progress({phase:'profile'});
    const failure=await scan([...drafts.values()]);
    if(failure)return failure;
    const groups=[],finalists=new Set();
    let spreadSeats=0;
    const pilotWindow=clock?clock.left():windowMinutes-initial.now;
    // The shortlist depends on which starts can return within one wave.
    // Reuse it only until the first such comparison changes. Always price
    // the selected layouts against the new, exact collection deadline.
    let minWindow=-Infinity,maxWindow=Infinity;
    for(const seats of packs){
      const packed=[];
      const spread=seats[0][0].spread;
      const waves=Math.ceil(seats.length/opening.length)+Number(!!active.length);
      for(const rows of seats){
        const candidates=[...new Set(rows.map(t=>drafts.get(identity(t))).filter(Boolean))].map(e=>
          spread&&!e.t.spread?{...e,t:{...e.t,spread:true},axes:new Set()}:e);
        if(scope.target.starts.length>1)for(const e of candidates){
          const threshold=e.minutes*waves;
          if(threshold<pilotWindow)minWindow=Math.max(minWindow,threshold);
          else maxWindow=Math.min(maxWindow,threshold);
        }
        const themes=Map.groupBy(candidates,x=>x.t.theme);
        const seat=[];
        for(const options of themes.values()){
          // One shared set of pilots. Keep an owned alternative within each
          // reservation, even when a guest wins every full-payout comparison.
          for(let bucket of Map.groupBy(options,x=>!!loanOf(scope,x.t)).values()){
            // One additional pilot winner per theme and ownership class.
            // Strengthen the stone floor for all preferences. A candy-only
            // goal still uses candy. Only the final chooser uses the focus.
            if(spread){
              const timely=bucket.filter(e=>e.minutes*waves<pilotWindow);
              const picks=(timely.length?timely:bucket).map(e=>({entry:e,trips:[e.t],goalTotals:e.totals,
                count:1,visits:1,minutes:e.minutes}));
              bucket=[chooseGoal(goal,picks,false,'stones').entry];
            }
            for(const name of axes){
              const value=scoreAxis(name,goal);
              const chosen=bucket.reduce((a,b)=>value(b.totals)>value(a.totals)||
                value(b.totals)===value(a.totals)&&b.minutes<a.minutes?b:a);
              function nominate(row){
                if(!seat.includes(row)){
                  row.axes??=new Set();
                  seat.push(row);finalists.add(row);
                }
                row.axes.add(name);
              }
              nominate(chosen);
              // Preserve a different guest for the same small owner
              // group. An early lead can disappear on independent seeds.
              if(pool.available<=6&&loanOf(scope,chosen.t)&&bucket.length>1){
                const guest=loanOf(scope,chosen.t).key;
                const other=bucket.filter(b=>loanOf(scope,b.t).key!==guest);
                if(other.length)nominate(other.reduce((a,b)=>value(b.totals)>value(a.totals)?b:a));
              }
              // A longer, richer start may miss the last collection entirely.
              if(chosen.minutes*waves>=pilotWindow&&scope.target.starts.length>1){
                const timely=bucket.filter(b=>b.minutes*waves<pilotWindow);
                const earlier=timely.length?timely.reduce((a,b)=>value(b.totals)>value(a.totals)?b:a):
                  bucket.reduce((a,b)=>b.minutes<a.minutes?b:a);
                nominate(earlier);
              }
            }
          }
        }
        if(themes.size===(seats.length<=allTopics.length?opening.length:scope.target.themes.length))packed.push(seat);
      }
      if(packed.length&&(!spread||packed.length===seats.length)){
        groups.push(packed);
        if(spread)spreadSeats=packed.length;
      }
    }
    if(!groups.length)return {...exhausted,computed,reused};
    stage=1;
    progress({phase:'edits'});
    const edits=[];
    for(const entry of finalists){
      entry.variants=[];
      for(const change of moveTrials(entry.team.baseline,entry.t.spread?1:searchLimits[quality].edits)){
        const t={...entry.t,changes:[change]},team=dispatchTeam(scope,t);
        if(team.status!=='ready')continue;
        const variant={t,team};
        entry.variants.push(variant);edits.push(variant);
      }
    }
    if(edits.length){
      const error=await scan(edits);
      if(error)return error;
    }
    // A move edit can help one reward but hurt another. Test a distinct
    // proposal once, sharing baseline panels and the original seed order.
    const entries=[],teams=[];
    for(const entry of finalists){
      const proposals=new Map();
      entry.picks=[];
      for(const name of entry.axes){
        const value=scoreAxis(name,goal);
        const pick=entry.variants.reduce((a,b)=>value(b.totals)>value(a.totals)+minGain?b:a,entry);
        if(!proposals.has(pick)){
          proposals.set(pick,teams.length);
          teams.push({...pick.team,condition:{...pick.team.condition,boxClock:true}});
        }
        entries.push({entry,name,index:proposals.get(pick)});
      }
    }
    const verify=ranges(quality,'verify',seeds);
    const report=await samples.finalists(revision,teams,{screen:parts,verify},progress,admit);
    const error=status(report);
    if(error)return error;
    for(const {entry,name,index:i} of entries){
      const t=entry.t,p=report.plans[i],loan=loanOf(scope,t);
      const value=guestValue(model.quote(scoreAxis(name,goal)),loan,hypothesis);
      const row=checkedRow(t,p,value,minGain);
      const stats=row.changes.length?p.adjusted:p.baseline;
      const prior=entry.picks.find(x=>x.stats===stats);
      if(prior){prior.axes.push(name);continue;}
      const raw=guestValue(base,loan,hypothesis)(t.fromFloor,stats);
      const {baseTerminal,resources,quota,...details}=row;
      const trip={...details,...raw,minutes:stats.minutes??raw.minutes,
        ...stats.clock&&{clock:Float64Array.from(stats.clock)},
        gainUnit:name,conditional:false,fb:bonus(t),bans:(row.changes.length?teams[i].team:teams[i].baseline).map(m=>m.ban)};
      entry.picks.push({row:trip,stats,axes:[name],guest:!!loan,actual:model.price({trips:[trip]},name).goalTotals});
    }
    for(const e of finalists)for(const pick of e.picks)delete pick.stats;
    const screened=drafts.size,guestFinalists=[...finalists].filter(e=>loanOf(scope,e.t)).length;
    return {groups:groups.map(g=>g.map(seat=>seat.flatMap(e=>e.picks))),minWindow,maxWindow,
      coverage:{screened,edits:edits.length,finalists:finalists.size,proposals:teams.length,guestFinalists,spreadSeats},runs:computed+reused-previousRuns};
  }
  const panels=reuse?env.panels:await nominatePanels();
  if(panels.status)return panels;
  if(job.preparing)return {status:'prepared',computed,reused,themes:scope.target.themes.length};
  if(reuse)reused=panels.runs;
  const {groups,coverage}=panels;
  const remaining=clock?clock.left():windowMinutes-initial.now;
  // The same nominations and all-paid window imply identical layouts,
  // assignments and mixed scales. Store prices only, never 77 branch trees.
  const bound=panels.bound??(active.length?Infinity:fullWindow(groups,
    Math.max(...groups.flatMap(seats=>waveSizes(opening.length,seats.length).map(s=>s.length)))));
  const allPaid=remaining>=bound;
  const prices=allPaid&&panels.prices;
  const book=projectionBook();
  stage=2;
  const plans=[],comparisons=[],deferred=new Map();
  const passes=selected.map((name,i)=>({name,computed:i?0:computed,reused:i?0:reused,policies:0,status:'complete'}));
  const mixed=goal.candy&&goal.stones.length;
  const seen=new Set();
  let scales;
  for(const name of mixed?[...axes,'mixed']:axes){
    if(name==='mixed'){
      const reference=rows=>{
        const best=f=>Math.max(...rows.map(p=>f(p.today.scheduled)))||Math.max(...rows.map(p=>f(p.goalTotals)));
        return {stone:best(x=>x.scores[0]),candy:best(x=>x.candy)};
      };
      // Preserve the original normalization even if a new slate moves a
      // maximum. Mixed policies from the previous search stay in contention.
      const original=coverage.spreadSeats&&groups.length>1?plans.filter(p=>!p.spread):plans;
      const free=reference(original),owned=original.filter(p=>!p.expectedLoans);
      scales=[free,owned.length?reference(owned):free];
      if(!free.stone||!free.candy)continue;
    }
    if(name==='mixed'&&focus==='balanced')passes.push({name,computed:0,reused:0,policies:0,status:'complete'});
    const pass=passes.find(x=>x.name===name)??passes.at(name==='candy'?0:-1);
    axis={name:pass.name};
    progress({phase:'plan',rows:coverage.finalists});
    const start=plans.length;
    for(const seats of groups){
      const spread=coverage.spreadSeats>0&&seats===groups.at(-1);
      const layouts=waveSizes(opening.length,seats.length);
      const allowance=remaining/(layouts[0].length+Number(!!active.length));
      const choices=[false];
      if(seats.every(seat=>seat.some(e=>!e.guest))&&seats.some(seat=>seat.some(e=>e.guest)))choices.push(true);
      for(const owned of choices){
        const allowed=seats.map(seat=>seat.filter(e=>!owned||!e.guest));
        const ownOnly=allowed.every(seat=>seat.every(e=>!e.guest));
        const scale=scales?.[Number(ownOnly)];
        if(scale&&(!scale.stone||!scale.candy))continue;
        const value=scoreAxis(name,goal,scale);
        const late=allowed.some(seat=>seat.some(e=>e.row.minutes>=allowance));
        // Keep the original single-objective nominations as a floor when
        // adding another reward changes a greedy assignment. A matching
        // role matrix reuses the whole policy including its projection.
        for(const restricted of mixed&&name!=='mixed'?[false,true]:[false]){
          for(const timed of late?[false,true]:[false]){
            const roles=allowed.map((seat,index)=>{
              const best=new Map();
              for(const e of seat){
                if(restricted&&!e.axes.some(a=>(a==='candy')===(name==='candy')))continue;
                const t=e.row;
                const score=value(e.actual)*(timed?deadlineWeight(t,allowance):1);
                const prev=best.get(t.theme);
                if(prev&&(prev.score>score||prev.score===score&&prev.trip.minutes<=t.minutes))continue;
                // Each trip reservation has an independent physical provider.
                const single={trips:[t],shards:t.shards,eq:t.eq};
                const provider=hypothesis&&{...hypothesis,provider:providers[index]};
                const trip=dispatchDetails(scope,single,input.context,provider).trips[0];
                best.set(t.theme,{trip,score});
              }
              return {index,best,mean:sum([...best.values()],x=>x.score)/best.size};
            });
            const signature=JSON.stringify(roles.map(r=>[...r.best.values()].map(({trip:t,score})=>
              [t.theme,t.order,t.fromFloor,t.loan?.id,t.loan?.shiny,t.bans,score])));
            if(seen.has(signature))continue;
            seen.add(signature);
            // A long unused pilot or a fourth visit in a different layout
            // need not force every three-visit plan through the midnight loop.
            // Keep the global bound for reuse across layouts and objectives.
            const waveBound=input.dynamic&&!allPaid?fullWindow([roles.map(role=>
              Array.from(role.best.values(),({trip})=>({row:trip})))],1):Infinity;
            for(const sizes of layouts){
              if(!prices||plans.length%16===0)await yieldPolicy();
              if(job.cancelled)return stop;
              const prior=prices?.[plans.length];
              const {graph,plan}=prior?{graph:prior,plan:{...prior.shape,layout:sizes,sizes,branches:{}}}:
                policy(initial,opening,roles,sizes,active,!!input.dynamic);
              plan.now=initial.now;
              plan.panelSize=budgets[quality].verify;
              const today=prior?{...structuredClone(prior.today),remaining}:
                projectBranches(plan,remaining,model.endpoint,graph,allPaid||remaining>=waveBound*sizes.length,book);
              // Rebuild winners and the original floor from the very
              // same verified roles, as on a cached price hit.
              if(prior||input.dynamic)deferred.set(plan,roles);
              const {eq,shards,geodes,geodeEq}=today.full;
              Object.assign(plan,{eq,shards,geodes,geodeEq,expectedLoans:today.borrowed,minutes:today.minutes,returns:today.returns,
                today,goalTotals:today.full,axis:name,timed,owned,restricted,...spread&&{spread},policyIndex:plans.length});
              plans.push(plan);
              comparisons.push({axis:name,sizes:plan.sizes,paths:graph.paths,owned,timed,restricted,expectedLoans:today.borrowed,
                minutes:today.minutes,full:today.full,scheduled:today.scheduled});
              progress({phase:'plan',rows:plans.length});
            }
          }
        }
      }
    }
    pass.policies+=plans.length-start;
  }
  // The fewest visits dispatches every available bay first. It also
  // competes with partial openings in the objective-first comparison.
  if(!clock&&!plans.some(p=>p.today.scheduled.count>0))return {...exhausted,computed,reused};
  const candidates=plans.filter(p=>!hypothesis||!p.expectedLoans||p.goalTotals.candy>0||p.goalTotals.scores.some(v=>v>0));
  if(!candidates.length)return {status:'not-found',reason:'NO_BORROW_GAIN',computed,reused};
  const {income,easy}=selectBranchPlans(goal,candidates,opening.length,focus);
  const original=coverage.spreadSeats?candidates.filter(p=>!p.spread):[];
  const fallback=original.length?Object.values(selectBranchPlans(goal,original,opening.length,focus)):[];
  const winners=new Set([income,easy]);
  for(const plan of new Set([...winners,...fallback])){
    if(deferred.has(plan))Object.assign(plan,policy(initial,opening,deferred.get(plan),plan.layout,active).plan);
    if(!active.length)for(const t of plan.branches.nodes[''].trips){
      t.clearDrafts=(input.context?.stagedTeams??[]).flatMap((team,slot)=>
        slot===t.slot?[]:team.filter(k=>t.order.includes(k)).map(key=>({slot,key})));
    }
  }
  const summaries=allPaid&&mixed&&!prices?plans.map(({count,dayCount,visits,today,branches})=>
    ({shape:{count,dayCount,visits},paths:branches.paths,today:structuredClone(today)})):panels.prices;
  const held={...panels,bound,prices:summaries};
  if(budget)held.basis=budget.basis;
  const missingTrips=scope.target.maxTrips-income.dayCount;
  const report={status:missingTrips?'partial':'complete',reason:missingTrips?
    income.dayCount<pool.tripUpperBound||!pool.shortfall?'BUDGET_EXHAUSTED':'INSUFFICIENT_STOCK':null,
    pool,borrowing,revision,quality,seeds,themeSeed,profile,rules,windowMinutes,goal,focus,passes,
    autoSwitch:{imported:input.box.autoSwitch,effective:true},lootVerified:false,settlementVerified:true,
    timeEstimated:income.today.estimated||easy.today.estimated,forecast:'refresh-branches',conditional:false,score:'selected-goals',
    coverage:{...coverage,peak,panelsReused:!!reuse,
      packs:groups.map(g=>g.length),
      screenPerTeam:budgets[quality].screen,verifyPerTeam:budgets[quality].verify,
      limited:true,comparisons},missingTrips,computed,reused,cached:false,income,easy};
  if(input.dynamic){
    if(job.cancelled)return stop;
    report.dynamic=await optimize(report,{input,scope,job,groups,providers,hypothesis,goal,focus,profile,clockId:book.id,
      fallback:[...new Set(fallback)].filter(p=>!winners.has(p))},
      clock.left);
    if(job.cancelled)return stop;
    if(canRegroup&&report.dynamic.count>4&&!full&&!limited){
      report.coverage.regroup={mode:'deferred',alternatives:0,panels:[]};
    }else if(canRegroup&&report.dynamic.count>4){
      const prior=held.extra??new Map(),saved=new Map();
      let error;
      await regroup(report,env,async(first,count)=>{
        if(error)return;
        const key=JSON.stringify([count,first?.flatMap(t=>t.order).sort()]);
        // The same physical commitments can be assigned to different
        // caves by the two cards. Share panels only, not the decisions.
        if(saved.has(key))return saved.get(key);
        // Reapply the same admission order on a change of objective.
        // Combat blocks can still be reused across all three priorities.
        let rows=full&&prior.get(key);
        if(rows)reused+=rows.runs;
        else rows=await nominatePanels(first?'remainder':'pairs',first??[],count);
        if(rows?.status==='deferred')return;
        if(rows?.status){error=rows;return;}
        if(rows)saved.set(key,rows);
        return rows;
      });
      if(job.cancelled)return stop;
      if(error)return error;
      if(full)held.extra=saved;
      Object.assign(report.coverage.regroup,budget?.summary()??{mode:'full'});
      Object.assign(report,{computed,reused});
      Object.assign(report.passes[0],{computed,reused});
      report.coverage.peak=peak;
    }
  }
  env.retain(held);
  return report;
}

// Keep the full owned slate even if borrowing enables extra departures.
// Do not re-normalize each guest against a different two-plan reference.
export function selectBranchPlans(goal,candidates,slots,focus){
  function eligible(rows){
    const longest=Math.max(...rows.map(p=>p.dayCount));
    const owned=Math.max(0,...rows.filter(p=>!p.expectedLoans).map(p=>p.dayCount));
    return rows.filter(p=>p.dayCount===longest||!p.expectedLoans&&p.dayCount===owned);
  }
  const fullWaves=candidates.filter(p=>p.layout.slice(0,-1).every(n=>n===slots));
  const easy=chooseGoal(goal,eligible(fullWaves),false,focus);
  const pool=eligible(candidates);
  if(!pool.includes(easy))pool.push(easy);
  return {income:chooseGoal(goal,pool,false,focus),easy};
}
