import {factoryRewards} from './winFloors.mjs';
import {interval} from './winRate.mjs';

const nodes=factoryRewards();
export const resources=['rare','big','xl'];

// B1 has already summed the payouts, once per reached node per trial.
// Only project the same integer histogram into threshold and receipt views.
export function receipts(summary){
  const {counts,n,highest}=summary;
  const floors=Object.entries(counts).map(([k,count])=>[Number(k),count]);
  const through=f=>floors.reduce((s,[k,count])=>s+(k>=f?count:0),0);
  const reach={},claims=[],outcomes=[];
  const amount={rare:0,xl:0,big:0};
  let last=0,remaining=n;
  for(const [floor,rare,xl,big] of nodes){
    if(floor>highest)break;
    const paid=through(floor);
    if(paid<remaining)outcomes.push({last,count:remaining-paid,...amount});
    claims.push({floor,paid,rare,xl,big});
    amount.rare+=rare;amount.xl+=xl;amount.big+=big;
    last=floor;
    remaining=paid;
  }
  outcomes.push({last,count:remaining,...amount});
  for(const f of new Set([48,49,50,...claims.map(c=>c.floor)])){
    const count=through(f);
    reach[f]={count,rate:count/n,interval:interval(count,n)};
  }
  return {...summary,reach,claims,outcomes};
}

export function compareIncome(a,b,metric){
  for(const k of [metric,...resources.filter(k=>k!==metric)]){
    if(a[k]!==b[k])return b[k]-a[k];
  }
  return b.mean-a.mean;
}

function uncertainty(result,k){
  const ss=result.outcomes.reduce((s,x)=>s+x.count*(x[k]-result[k])**2,0);
  return Math.sqrt(ss/(result.n*(result.n-1)));
}

export function assess(plan,pilot){
  const {metric,screen}=plan;
  const baseline=receipts(plan.baseline);
  const adjusted=plan.adjusted&&receipts(plan.adjusted);
  const delta={},margin={};
  let apply=plan.changes.length>0;
  if(adjusted){
    // B1 retains marginals, not paired covariance. Use the sum of standard
    // errors as a conservative noise guard. Do not claim a paired CI.
    for(const k of resources){
      delta[k]=adjusted[k]-baseline[k];
      margin[k]=1.96*(uncertainty(baseline,k)+uncertainty(adjusted,k));
      if(delta[k]<-margin[k])apply=false;
    }
    if(delta[metric]<=margin[metric])apply=false;
  }
  const changes=apply?plan.changes:[];
  const selected=apply?adjusted:baseline;
  // Fix the order using screening alone. Verification never reranks teams.
  const rank=screen.adjusted&&screen.adjusted[metric]>screen.baseline[metric]
    ?screen.adjusted:screen.baseline;
  return {order:plan.order,condition:plan.condition,metric,pilot,screen,rank,baseline,adjusted,
    proposed:plan.proposed,changes,delta,margin,selected,gain:apply?delta[metric]:0};
}
