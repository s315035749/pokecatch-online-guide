import {evaluate,mixedPlans,tripCandy} from './undergroundGoals.mjs';
import {withFriendBonus,lootModel} from './undergroundBoxLoot.mjs';
import {comparison,difference} from './undergroundBoxBorrow.mjs';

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
const modes=['income','easy'];

// A visit may bundle several finished trips. Keep the dispatches fixed in
// both projections. Picking up a faster team early does not unlock a new wave.
export function collectionsBefore(plan,now,deadline){
  const {trips,goalTotals}=plan;
  const blank=()=>({count:0,candy:0,scores:goalTotals?goalTotals.scores.map(()=>0):[0]});
  const scheduled=blank(),prompt=blank();
  function add(out,row){
    out.count++;
    out.candy+=row.candy;
    row.scores.forEach((v,j)=>{out.scores[j]+=v;});
  }
  let total=0,i=0;
  for(const t of trips){
    if(goalTotals&&!t.terminal)continue;
    const row=goalTotals?goalTotals.byTrip[i++]:{candy:0,scores:[t.eq]};
    if(t.protected&&t.claim<=now)continue;
    total++;
    if(t.claim<deadline)add(scheduled,row);
    if(t.end<deadline)add(prompt,row);
  }
  return {total,scheduled,prompt};
}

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
    const fb=t.fb??0,key=[t.fromFloor,fb,f].join('/');
    if(!cache.has(key)){
      const stats={n:1,counts:{[f]:1}};
      cache.set(key,rewards(withFriendBonus(value(t.fromFloor,stats),fb),t.fromFloor,stats,fb));
    }
    return cache.get(key);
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
    let candy=0,candyError=0;
    const byTrip=[];
    for(const t of priced){
      const n=t.trials,hist=Object.entries(t.terminal).map(([f,k])=>[endpoint(t,f),k]);
      // Marginal histograms have no cross-trip or cross-plan covariance.
      // Sum standard errors instead of assuming independent shared seeds.
      function estimate(get){
        const mean=sum(hist,([x,k])=>get(x)*k)/n;
        const ss=sum(hist,([x,k])=>k*(get(x)-mean)**2);
        return [mean,Math.sqrt(ss/(n*(n-1)))];
      }
      const [mean,se]=estimate(x=>x.candy);
      candy+=mean;candyError+=se;
      byTrip.push({candy:mean,scores:scores.map((_,i)=>{
        const [score,error]=estimate(x=>x.scores[i]);
        errors[i]+=error;
        return score;
      })});
    }
    return {...restored(plan),trips,goalTotals:{gems,scores,candy,candyError,errors,byTrip,excluded:trips.length-priced.length}};
  }
  return {quote,price};
}

const totals=p=>p.goalTotals;
const margin=(a,b,i)=>2*(a.errors[i]+b.errors[i]);
const key=p=>JSON.stringify(p.trips.map(t=>[t.wave,t.theme,t.fromFloor,t.order,t.loan?.id,t.loan?.shiny,t.changes]));
const guest=p=>p.trips.some(t=>t.loan&&!t.protected);
const peak=(rows,score)=>rows.reduce((a,b)=>score(b)>score(a)?b:a);

// Compare each tier against one anchor. Pairwise "close enough" is not
// transitive. Filtering against a moving incumbent can lose the top tier.
function stoneWinners(rows){
  for(const i of totals(rows[0]).scores.keys()){
    const top=totals(peak(rows,p=>totals(p).scores[i]));
    rows=rows.filter(p=>top.scores[i]-totals(p).scores[i]<=margin(top,totals(p),i));
  }
  return rows;
}
export function chooseGoal(goal,plans,easy=false){
  let rows=[...new Map(plans.map(p=>[key(p),p])).values()];
  if(easy){
    const count=Math.max(...rows.map(p=>p.count));
    const visits=Math.min(...rows.filter(p=>p.count===count).map(p=>p.visits));
    rows=rows.filter(p=>p.count===count&&p.visits===visits);
  }
  rows.sort((a,b)=>guest(a)-guest(b)||b.count-a.count||a.visits-b.visits||a.minutes-b.minutes);
  const sugar=p=>totals(p).candy;
  const candy=peak(rows,sugar);
  if(!goal.candy)return {plan:stoneWinners(rows)[0]};
  if(!goal.stones.length)return {plan:candy};
  const mixed=mixedPlans(rows.map((p,id)=>({id,...totals(p)})),(a,b)=>({
    candy:2*(a.candyError+b.candyError),stones:a.errors.map((_,i)=>margin(a,b,i))
  }));
  const choices=Object.fromEntries(mixed.alternatives.map(({focus,id})=>[focus,rows[id]]));
  return {plan:rows[mixed.id],choices,gemMax:mixed.bestStone,candyMax:mixed.bestCandy};
}

// Keep the two owned recommendations independent even when a loan wins
// one objective. Borrowing is optional, including when all rewards are zero.
export async function optimizeGoals(goal,profile,borrow,run,job){
  const model=goalModel(goal,profile),pool=[],passes=[];
  let computed=0,reused=0,last;
  async function search(name,utility){
    const axis={name,index:passes.length+1,count:axes.length+Number(goal.candy)};
    const report=await run({axis,value:model.quote(utility),
      collect:(result,hypothesis)=>{
        for(const mode of modes){
          const plan=model.price(result[mode],name);
          if(hypothesis){
            // A zero-value guest must not win merely by filling another
            // departure. Protected trips belong to every continuation.
            const priced=plan.trips.filter(t=>t.terminal);
            if(!priced.some((t,i)=>{
              const x=plan.goalTotals.byTrip[i];
              return t.loan&&!t.protected&&(x.candy>0||x.scores.some(v=>v>0));
            }))continue;
          }
          pool.push({result,plan});
        }
      }});
    computed+=report.computed??0;reused+=report.reused??0;
    passes.push({name,computed:report.computed,reused:report.reused,status:report.status});
    last=report;
    if(job.cancelled||!['complete','partial','not-found'].includes(report.status))return report;
  }
  const axes=goal.stones.length===5?['equivalent']:[...goal.stones].reverse();
  if(goal.candy){
    const error=await search('candy',x=>x.candy);
    if(error)return error;
  }
  for(const [i,tier] of axes.entries()){
    const error=await search('stone-'+tier,x=>x.scores[i]);
    if(error)return error;
  }
  if(!pool.length)return {...last,computed,reused};
  const choose=(easy=false,own=false)=>chooseGoal(goal,pool.map(x=>x.plan).filter(p=>!own||!guest(p)),easy);
  const first=choose();
  // An additional normalized nomination can expose a compromise lineup
  // absent from either extreme. The final selection uses minimum retention.
  if(first.gemMax>0&&first.candyMax>0&&Object.keys(first.choices).length){
    const error=await search('mixed',x=>x.candy/first.candyMax+x.scores[0]/first.gemMax);
    if(error)return error;
  }
  function pair(own){
    const income=choose(false,own),easy=choose(true,own);
    return {income:income.plan,easy:easy.plan,preferences:{income:income.choices,easy:easy.choices}};
  }
  const selected=pair(false),{income,easy}=selected;
  const source=pool.find(x=>x.plan===income).result;
  const output={...source,...selected,score:'selected-goals',goal,passes,computed,reused,
    conditional:income.conditional||easy.conditional,difference:difference(income,easy)};
  if(borrow){
    const fallback=pool.some(x=>!guest(x.plan))?pair(true):undefined;
    const detail={...last.borrow,fallback};
    for(const mode of modes)detail[mode]=comparison(fallback?.[mode],selected[mode]);
    detail.status=detail.income.used||detail.easy.used?'recommended':
      last.borrow?.status==='budget-exhausted'?'budget-exhausted':'no-improvement';
    output.borrow=detail;
  }
  return output;
}
