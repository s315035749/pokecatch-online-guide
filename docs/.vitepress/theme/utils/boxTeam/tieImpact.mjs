import {factoryRewards} from '../winFloors.mjs';

const samples={quick:100,standard:500,deep:2000};
const rewards=factoryRewards();
const column={rare:1,xl:2,big:3};

// Reserve a disjoint stream, including when callers override a search seed.
// Keep the prefix independent of quality so upgrades can reuse complete blocks.
export function pairedBlocks(quality,seeds,limit=samples[quality]){
  let first=8100001;
  while([3001,...Object.values(seeds)].some(s=>s<first+samples.deep&&first<s+10000))first+=20000;
  const n=Math.min(samples[quality],limit);
  if(!Number.isSafeInteger(n)||n<100)return [];
  return Array.from({length:Math.floor(n/100)},(_,i)=>({seed:first+i*100,runs:100}));
}

const mean=xs=>xs.reduce((sum,x)=>sum+x,0)/xs.length;
const minus=(a,b)=>a.map((x,i)=>x-b[i]);
function difference(values){
  const n=values.length,delta=mean(values);
  const se=Math.sqrt(values.reduce((ss,x)=>ss+(x-delta)**2,0)/(n*(n-1)));
  const margin=1.96*se;
  return {delta,margin,low:delta-margin,high:delta+margin};
}
function observations(batches,metric){
  const xs=batches.flatMap(b=>b.outcomes);
  if(metric==='rate')return xs;
  // Compare actual factory payouts at the requested reward thresholds.
  const totals=new Map();
  return xs.map(floor=>{
    if(!totals.has(floor))totals.set(floor,rewards.reduce((s,r)=>s+(r[0]<=floor?r[column[metric]]:0),0));
    return totals.get(floor);
  });
}

// The existing solver fixes the recommendation. These held-out trials never
// select an edit or promote a pilot-only team into the primary position.
export function compareTies(entries,paired,metric){
  const scores=paired.map(row=>{
    const linear=observations(row.linear,metric),binary=observations(row.binary,metric);
    const changes=minus(linear,binary);
    return {linear,binary,summary:{linear:mean(linear),binary:mean(binary),
      changed:changes.filter(x=>x!==0).length,effect:difference(changes),
      encounters:row.linear.reduce((n,b)=>n+(b.multiTieRuns??0),0)}};
  });
  const [top]=scores;
  const plans=entries.map((entry,i)=>{
    const {order,changes,source}=entry;
    const plan={order,changes,source,...scores[i].summary};
    if(!i)return plan;
    const a=minus(top.linear,scores[i].linear),b=minus(top.binary,scores[i].binary);
    const linear=difference(a),binary=difference(b),effect=difference(minus(a,b));
    const reversed=linear.delta*binary.delta<0;
    const separated=linear.low>0&&binary.low>0;
    const state=reversed?'reversal':separated?'stable':'uncertain';
    return {...plan,state,comparison:{linear,binary,effect,
      supported:reversed&&(linear.low>0&&binary.high<0||binary.low>0&&linear.high<0)}};
  });
  // Surface a reversal first, otherwise the strongest close alternative.
  const rivals=plans.slice(1).sort((a,b)=>Number(b.state==='reversal')-Number(a.state==='reversal')||
    Math.min(a.comparison.linear.low,a.comparison.binary.low)-Math.min(b.comparison.linear.low,b.comparison.binary.low));
  const alternative=rivals[0];
  const state=plans.some(p=>p.encounters)&&alternative?alternative.state:'uncertain';
  return {state,metric,reference:plans[0],alternative,plans};
}

export function reviewTies(scheduler,request,plans,reserves,progress,observed){
  const {quality,seeds,metric}=request;
  const entries=plans.map(p=>({order:p.order,changes:p.changes,source:'finalist',
    triggered:!!(observed?.has(p.order.join(','))||p.pilot?.multiTieRuns||p.selected.multiTieRuns||p.baseline.multiTieRuns||
      p.screen.baseline.multiTieRuns||p.screen.adjusted?.multiTieRuns)}));
  // Search and verification are already bounded. Add at most two competitive
  // pilot orders with observed ties, keeping the imported moves for both.
  for(const row of reserves){
    if(entries.length>=plans.length+2)break;
    if(!entries.some(x=>x.order.join(',')===row.order.join(',')))
      entries.push({order:row.order,changes:[],source:'reserve',triggered:true});
  }
  if(!entries.some(x=>x.triggered))return;
  const scope={finalists:plans.length,reserves:entries.length-plans.length,
    triggered:entries.filter(x=>x.triggered).length};
  for(const plan of plans)if(plan.changes.length)
    entries.push({order:plan.order,changes:[],source:'original'});
  const blocks=pairedBlocks(quality,seeds,request.budget?.tieSamples);
  if(!blocks.length)return {cancel:()=>{},result:Promise.resolve({status:'complete',impact:{
    state:'unverified',metric,scope,n:0,computed:0,reused:0,equivalent:0}})};
  const job=scheduler.paired({...request,candidates:entries},blocks,progress);
  return {cancel:job.cancel,result:job.result.then(report=>{
    if(report.status!=='complete')return report;
    if(report.rejected.length)throw Error('Invalid tie comparison team');
    const {computed,reused,equivalent}=report;
    const impact=compareTies(entries,report.paired,metric);
    return {status:'complete',impact:{...impact,scope,first:blocks[0].seed,n:blocks.length*100,computed,reused,equivalent}};
  })};
}
