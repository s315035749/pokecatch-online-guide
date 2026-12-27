import {assumedFriends,sourceDemand} from './undergroundBoxLoans.mjs';
import {capacity,requestContext} from './boxTeam/request.mjs';
import {shortlistLoans} from './undergroundBoxCandidates.mjs';
import {comparePlans} from './undergroundBoxDay.mjs';
import {loanPool} from './undergroundLoanPool.mjs';

export const tierBonus=Object.freeze([0,.03,.06,.10,.15]);
export {loanPool as defaultLoanPool};
const metrics=['eq','shards','geodeEq','count','visits','minutes'];
const summary=(plan,base)=>Object.fromEntries(metrics.map(k=>[k,plan[k]-(base?base[k]:0)]));
const modes=['income','easy'];
export function comparison(base,plan){
  return {baseline:base?summary(base):null,delta:base&&plan?summary(plan,base):null,...sourceDemand(plan?.trips??[])};
}
export function difference(income,easy){
  return {eq:income.eq-easy.eq,shards:income.shards-easy.shards,
    visits:income.visits-easy.visits,minutes:income.minutes-easy.minutes};
}

// These keys identify combat templates, never an actual daily reservation.
// A selected copy receives its own source and key after scheduling.
function offer(m){
  return {...m,owner:'pool_'+m.id,key:m.shiny?'shiny':'normal',
    points:0,regionOk:true,usedToday:false,away:false};
}
export async function compareBorrow({scope,initial,context,templates,tier,quality,baseline,seedPlans=baseline,solve,progress,job}){
  const bonus=tierBonus[tier],hypothesis={tier,bonus};
  const candidates=[],best={income:baseline.income,easy:baseline.easy};
  const trace={pool:templates.length,ranked:0,candidates};
  let source=baseline,computed=baseline.computed??0,reused=baseline.reused??0;
  let exhausted=baseline.reason==='BUDGET_EXHAUSTED';
  if((baseline.income||baseline.status==='impossible')&&initial.trips.length<scope.target.maxTrips){
    const all=requestContext({mode:'underground',context,night:scope.night,target:scope.target,
      loans:templates.map(offer)},scope.stock);
    if(all.status!=='ready')return all;
    const available=m=>!all.byKey.get(m.key)&&(m.source==='loan'||!initial.used.has(m.key));
    const owners=all.stock.members.filter(available),guests=(all.loans??[]).filter(available);
    const plans=seedPlans.income?[seedPlans.income,seedPlans.easy]:[];
    const topics=owners.length<5&&initial.bays.every(b=>b.job==null&&!b.conditional)
      ?initial.bays.map(b=>b.theme):scope.target.themes;
    const limit=Math.min(Math.floor(owners.length/2),scope.target.maxTrips-initial.trips.length);
    const {ranked,picks}=capacity(all).possible?shortlistLoans(owners,guests,plans,topics,quality,limit>1):{ranked:0,picks:[]};
    trace.ranked=ranked;
    // One possible departure keeps the original per-form comparison. For a
    // longer day, screen templates together and pack their teams jointly.
    const groups=limit>1&&picks.length?[picks]:picks.map(p=>[p]);
    trace.templates=picks.map(({m,topic})=>({id:m.id,shiny:m.shiny,topic}));
    for(const group of groups){
      if(job.cancelled)return {status:'cancelled'};
      progress({phase:'borrow',done:candidates.length,total:groups.length,jobId:job.id,computed,reused});
      if(job.cancelled)return {status:'cancelled'};
      const loans=group.map(p=>p.m);
      // Only the shortlist participates in the initial packing. Keep the
      // full lookup for a same-form replacement on a selected owned team.
      const pool={...all,loans};
      const result=await solve(pool,limit>1?{...hypothesis,baseline:seedPlans}:hypothesis);
      if(job.cancelled||!['complete','partial','impossible','not-found'].includes(result.status))return result;
      computed+=result.computed??0;reused+=result.reused??0;
      exhausted||=result.reason==='BUDGET_EXHAUSTED';
      const row={...(limit===1?trace.templates[candidates.length]:{templates:group.length}),
        status:result.status,computed:result.computed,reused:result.reused};
      candidates.push(row);
      for(const mode of modes){
        const plan=result[mode];
        if(!plan?.trips.some(t=>t.loan&&!t.protected))continue;
        row[mode]=summary({...plan,eq:plan.shards+plan.geodeEq});
        // A better search path without a guest earns no borrowing credit.
        // Require a positive all-day gain, then apply the original objective.
        if(baseline[mode]&&plan.eq<=baseline[mode].eq+1e-8)continue;
        if(!best[mode]||comparePlans(plan,best[mode],mode==='easy')<0){
          best[mode]=plan;
          if(mode==='income')source=result;
        }
      }
    }
    if(groups.length)progress({phase:'borrow',done:groups.length,total:groups.length,jobId:job.id,computed,reused});
  }
  const {income,easy}=best;
  const borrow={tier,bonus,assumedFriends,income:comparison(baseline.income,income),easy:comparison(baseline.easy,easy),
    baselineStatus:baseline.status,search:trace};
  if(!income){
    const failure=exhausted?{...baseline,status:'not-found',reason:'BUDGET_EXHAUSTED'}:baseline;
    return {...failure,computed,reused,borrow:{...borrow,status:failure.status}};
  }
  if(!baseline.income&&income.eq<=0)
    return {status:'not-found',reason:'NO_BORROW_GAIN',computed,reused,
      borrow:{...borrow,status:'no-improvement',income:comparison(),easy:comparison()}};
  borrow.status=borrow.income.used||borrow.easy.used?'recommended':exhausted?'budget-exhausted':'no-improvement';
  if(baseline.income)borrow.fallback={income:baseline.income,easy:baseline.easy};
  return {...source,borrow,computed,reused,cached:false,income,easy,conditional:income.conditional||easy.conditional,
    difference:difference(income,easy)};
}
