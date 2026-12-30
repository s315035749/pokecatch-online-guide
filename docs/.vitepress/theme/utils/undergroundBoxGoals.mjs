import {evaluate,tripCandy} from './undergroundGoals.mjs';
import {withFriendBonus,lootModel} from './undergroundBoxLoot.mjs';
import {projectBranches} from './undergroundBoxProjection.mjs';
import {projectVisits} from './undergroundBoxMidnight.mjs';
import {rewardAxes} from './undergroundBoxSteps.mjs';

export const allStones=Object.freeze([0,1,2,3,4]);
export function normalizeGoal(goal){
  if(goal===undefined)return {stones:allStones,candy:false};
  const {stones,candy}=goal??{};
  if(typeof candy!=='boolean'||!Array.isArray(stones)||(!stones.length&&!candy)||
    !stones.every((x,i)=>allStones.includes(x)&&(!i||stones[i-1]<x)))throw new RangeError('INVALID_GOAL');
  return {stones,candy};
}
export const defaultGoal=g=>g.stones.length===5&&!g.candy;
const sum=(items,get)=>items.reduce((n,t)=>n+get(t),0);

// The roster and wave searches use a single additive utility. Each pass
// nominates whole schedules. Only their verified outcomes enter the final
// multidimensional comparison, never averaged floors or screening scores.
export function goalModel(goal,profile){
  const value=lootModel(profile),cache=new Map();
  function rewards(raw,start,stats,fb){
    const candy=goal.candy?tripCandy({start,counts:stats.counts,n:stats.n,profile}).base*(1+fb):0;
    const gems=goal.stones.length?evaluate(raw,goal.stones):null;
    return {candy,scores:gems?.scores??[]};
  }
  function quote(utility){
    const withBonus=fb=>(start,stats)=>{
      const raw=withFriendBonus(value(start,stats),fb);
      return {...raw,eq:utility(rewards(raw,start,stats,fb))};
    };
    return Object.assign(withBonus(0),{withBonus});
  }
  function endpoint(t,f){
    // The same endpoints are priced on thousands of prefixes. Keep the
    // three dimensions separate so a hit needs no temporary string.
    const fb=t.fb??0,start=t.fromFloor;
    let starts=cache.get(fb);
    if(!starts)cache.set(fb,starts=new Map());
    let floors=starts.get(start);
    if(!floors)starts.set(start,floors=new Map());
    let found=floors.get(f);
    if(!found){
      const stats={n:1,counts:{[f]:1}};
      const raw=withFriendBonus(value(start,stats),fb);
      found={...raw,...rewards(raw,start,stats,fb)};
      floors.set(f,found);
    }
    return found;
  }
  const restored=x=>x&&{...x,eq:x.shards+x.geodeEq};
  function price(plan,axis){
    const trips=plan.trips.map(t=>t.protected?t:{...restored(t),baseline:restored(t.baseline),adjusted:restored(t.adjusted),gainUnit:axis});
    // A pre-goal saved trip has no histogram. Its dispatch stays locked, but
    // the comparison and the displayed objective cover only priced trips.
    const priced=trips.filter(t=>t.terminal);
    const gems=goal.stones.length?evaluate({
      shards:sum(priced,t=>t.shards),geodes:allStones.map(i=>sum(priced,t=>t.geodes[i]))
    },goal.stones):null;
    const scores=gems?.scores??[],errors=scores.map(()=>0);
    let candy=0;
    let guestContributes=false;
    for(const t of priced){
      const n=t.trials,hist=Object.entries(t.terminal).map(([f,k])=>[endpoint(t,f),k]);
      // Marginal histograms have no cross-trip or cross-plan covariance.
      // Sum standard errors instead of assuming independent shared seeds.
      function estimate(get){
        const mean=sum(hist,([x,k])=>get(x)*k)/n;
        const ss=sum(hist,([x,k])=>k*(get(x)-mean)**2);
        return [mean,Math.sqrt(ss/(n*(n-1)))];
      }
      const mean=sum(hist,([x,k])=>x.candy*k)/n;
      candy+=mean;
      if(t.loan&&!t.protected&&mean>0)guestContributes=true;
      scores.forEach((_,i)=>{
        const [score,error]=estimate(x=>x.scores[i]);
        errors[i]+=error;
        if(t.loan&&!t.protected&&score>0)guestContributes=true;
      });
    }
    return {...restored(plan),trips,goalTotals:{scores,candy,errors,guestContributes,excluded:trips.length-priced.length}};
  }
  // Credit only the floors which finish before the deadline. Late samples
  // contribute zero, including the loot correlated with those longer runs.
  function project(plan,now,remaining){
    if(plan.branches)return projectBranches(plan,remaining,endpoint);
    const {n,complete,minutes,trips,scheduled,total}=projectVisits(plan,now,remaining);
    function paid(items){
      let count=0;
      const included=items.map(({t,n:picked,counts})=>{
        count+=picked/n;
        if(!t.terminal){
          // Old templates have no distribution. Their saved clock still
          // blocks the bay, even when the selected goal cannot price them.
          return picked?t:{...t,eq:0};
        }
        if(picked===n)return t;
        const zero=t.fromFloor-1;
        counts[zero]=(counts[zero]??0)+n-picked;
        const raw=withFriendBonus(value(t.fromFloor,{counts,n}),t.fb??0);
        return {...t,...raw,trials:n,terminal:counts};
      });
      const shards=sum(included.filter(t=>t.terminal),t=>t.shards);
      const geodeEq=sum(included.filter(t=>t.terminal),t=>t.geodeEq);
      const totals=price({trips:included,shards,geodeEq},'deadline').goalTotals;
      const eq=shards+geodeEq+sum(included.filter(t=>!t.terminal),t=>t.eq);
      return {...totals,count,shards,geodeEq,eq};
    }
    const day=paid(scheduled);
    return {now,remaining,total,minutes,complete,n,scheduled:day,trips};
  }
  return {quote,price,project,endpoint};
}

const totals=p=>p.today?.scheduled??p.goalTotals;
const margin=(a,b,i)=>2*(a.errors[i]+b.errors[i]);
const key=p=>p.branches??JSON.stringify(p.trips.map(t=>[t.wave,t.theme,t.fromFloor,t.order,t.loan?.id,t.loan?.shiny,t.changes]));
const guest=p=>p.branches?p.expectedLoans>0:p.trips.some(t=>t.loan&&!t.protected);
const peak=(rows,score)=>rows.reduce((a,b)=>score(b)>score(a)?b:a);

// Compare collectible rewards on the same horizon. A noisy lower estimate
// can survive an error band that excludes a better, more precise estimate.
// Exclude such dominated schedules before applying any uncertainty bands.
export function rewardFrontier(goal,plans){
  const vectors=plans.map(p=>{
    const t=totals(p);
    return goal.candy?[...t.scores,t.candy]:t.scores;
  });
  return plans.filter((_,i)=>!vectors.some(v=>v.every((x,j)=>x>=vectors[i][j])&&
    v.some((x,j)=>x>vectors[i][j]+1e-10)));
}

// Compare each tier against one anchor. Pairwise "close enough" is not
// transitive. Filtering against a moving incumbent can lose the top tier.
function stoneWinners(rows){
  for(const i of totals(rows[0]).scores.keys()){
    const top=totals(peak(rows,p=>totals(p).scores[i]));
    rows=rows.filter(p=>top.scores[i]-totals(p).scores[i]<=margin(top,totals(p),i));
  }
  return rows;
}
export function chooseGoal(goal,plans,easy=false,focus='balanced'){
  let rows=[...new Map(plans.map(p=>[key(p),p])).values()];
  if(easy){
    const count=Math.max(...rows.map(p=>p.count));
    const visits=Math.min(...rows.filter(p=>p.count===count).map(p=>p.visits));
    rows=rows.filter(p=>p.count===count&&p.visits===visits);
  }
  rows=rewardFrontier(goal,rows);
  rows.sort((a,b)=>b.count-a.count||guest(a)-guest(b)||a.visits-b.visits||a.minutes-b.minutes);
  const sugar=p=>totals(p).candy;
  if(!goal.candy){
    if(rows[0].branches)return stoneWinners(rows).reduce((a,b)=>
      totals(b).scores[0]>totals(a).scores[0]+1e-10?b:a);
    return stoneWinners(rows)[0];
  }
  if(!goal.stones.length)return peak(rows,sugar);
  // Always account for both rewards. Only the requested ordering wins.
  if(focus==='stones'){
    // Candy only breaks a stone tie. In a broad confidence band do not
    // trade away every stone tier for sugar.
    return peak(stoneWinners(rewardFrontier({...goal,candy:false},rows)),sugar);
  }
  const bestCandy=sugar(peak(rows,sugar));
  if(focus==='candy')return stoneWinners(rows.filter(p=>sugar(p)===bestCandy))[0];
  const stone=p=>totals(p).scores[0];
  const bestStone=stone(peak(rows,stone));
  const retention=p=>Math.min(bestCandy?sugar(p)/bestCandy:1,bestStone?stone(p)/bestStone:1);
  const best=retention(peak(rows,retention));
  return peak(stoneWinners(rows.filter(p=>retention(p)===best)),sugar);
}

export async function optimizeGoals(goal,profile,run,job,{focus,clock,maxTrips}){
  const model=goalModel(goal,profile),pool=[],passes=[];
  const order=rewardAxes(goal,focus);
  const stoneAxes=rewardAxes({...goal,candy:false});
  let computed=0,reused=0,last;
  async function search(name,utility){
    const axis={name};
    const report=await run({axis,value:model.quote(utility),utility,
      collect:(result,hypothesis,choices=[result.income,result.easy])=>{
        for(const choice of choices){
          const plan=model.price(choice,name);
          if(hypothesis&&guest(plan)&&!plan.goalTotals.guestContributes)continue;
          pool.push({result,plan});
        }
      }});
    computed+=report.computed??0;reused+=report.reused??0;
    passes.push({name,computed:report.computed,reused:report.reused,status:report.status});
    last=report;
    if(job.cancelled||!['complete','partial','not-found'].includes(report.status))return report;
  }
  for(const name of order){
    const i=stoneAxes.indexOf(name);
    const utility=name==='candy'?x=>x.candy:x=>x.scores[i];
    const error=await search(name,utility);
    if(error)return error;
  }
  if(!pool.length)return last.income?{status:'not-found',reason:'NO_BORROW_GAIN',computed,reused}:
    {...last,computed,reused};
  function updateClock(){
    if(!clock)return;
    const remaining=clock.left();
    for(const row of pool){
      const plan=row.plan;
      if(plan.today.remaining===remaining)continue;
      const {trips,...today}=model.project(plan,clock.now,remaining);
      row.plan={...plan,today};
    }
  }
  updateClock();
  if(goal.candy&&goal.stones.length&&(focus??'balanced')==='balanced'){
    // Only a balanced search needs the two scales. If every wave is
    // late, use the full slate to normalize this internal nomination.
    const reference=get=>Math.max(...pool.map(x=>get(totals(x.plan))))||
      Math.max(...pool.map(x=>get(x.plan.goalTotals)));
    const candy=reference(x=>x.candy),stone=reference(x=>x.scores[0]);
    if(candy>0&&stone>0){
      const error=await search('mixed',x=>x.candy/candy+x.scores[0]/stone);
      if(error)return error;
      updateClock();
    }
  }
  const plans=pool.map(x=>x.plan);
  const income=chooseGoal(goal,plans,false,focus),easy=chooseGoal(goal,plans,true,focus);
  const source=pool.find(x=>x.plan===income).result;
  // A re-ordered or deadline-limited candidate can have a different
  // length than the primary nomination for the same reward axis.
  const missingTrips=maxTrips-income.count;
  return {...source,income,easy,score:'selected-goals',goal,passes,computed,reused,missingTrips,
    status:missingTrips?'partial':'complete',reason:missingTrips?source.reason??'BUDGET_EXHAUSTED':null,
    conditional:income.conditional||easy.conditional};
}
