import {evaluateGoal} from './undergroundGoals.mjs'

// F40 + F44 fit only. Reproduce with ug-clock-rank-f50/calibrate.mjs.
// A row gives response per normalized clock deviation, in units of relative
// cleared-floor spread. Columns are shards, five geodes and rare candy.
const response={
  1:  [1.29,.64,1.03,1.33,1.62,2.19,1.21],
  25: [1.22,.73,.97,1.23,1.48,1.96,1.14],
  50: [1.16,.82,.95,1.12,1.35,1.77,1.06],
  75: [1.10,.90,.97,1.07,1.23,1.60,1.03],
  100:[1.04,.99,.99,1.02,1.13,1.50,.99],
  150:[.98,.98,.98,.98,.98,1.20,.98],
}
const sum=a=>a.reduce((s,v)=>s+v,0)
const mean=a=>sum(a)/a.length
const scores=(goal,v)=>{
  const {gems,candy}=evaluateGoal(goal,{shards:v[0],geodes:v.slice(1,6),candy:v[6]})
  return goal.candy?[...gems.scores,candy]:gems.scores
}

// Smooth the empirical cutoff over half a training SD. This is a risk
// comparison only. The dispatch clock and reported payouts remain exact at
// the midnight boundary. No future outcomes or reporting ticks enter here.
function responseCurve(c,cut,n){
  const t=c.train,mu=mean(t),sd=Math.sqrt(sum(t.map(x=>(x-mu)**2))/(t.length-1))
  const pass=t.map(x=>sd?Math.max(0,Math.min(1,.5+(cut-x)/sd)):Number(x<cut))
  const z=t.map(x=>sd?(x-mu)/sd:0),p=mean(pass)
  const slope=response[c.trip.fromFloor].map(b=>b*c.trip.error*Math.sqrt(n))
  const cov=mean(pass.map((a,i)=>a*z[i]))
  const conditional=c.fit.map((v,j)=>v*Math.max(0,Math.min(p,p+slope[j]*cov)))
  return {pass,p,conditional,value:(i,j)=>c.fit[j]*Math.max(0,1+slope[j]*z[i])}
}

// The whole wave is lost when *any* trip is late. Integrate over the other
// trips' marginal clocks, with the current trip's own time/loot covariance.
function forecast(row,cols,cut,n,goal){
  const wave=row.firstKeys.map(k=>responseCurve(cols[k],cut,n))
  const p=wave.reduce((v,c)=>v*c.p,1),v=Array(7).fill(0)
  for(const [i,c] of wave.entries()){
    const others=wave.reduce((m,r,k)=>i===k?m:m*r.p,1)
    for(let j=0;j<v.length;j++)v[j]+=c.conditional[j]*others
  }
  return {p,scores:scores(goal,v),wave}
}

function draw(wave,i,shift,field){
  let collect=1,value=0
  for(const c of wave){
    collect*=c.pass[i];value+=c.value(i,field)
    i=(i+shift)%c.pass.length
  }
  return collect*value
}

// Matched differences within a rotation. All rotations re-use the same n
// observations, so take their envelope, never a pooled SE over n squared.
function paired(a,b,field,count){
  const n=a.wave[0].pass.length
  let min=Infinity,max=-Infinity,se=0
  for(let s=0;s<n;s++){
    let total=0,squares=0
    for(let i=0;i<n;i++){
      const d=draw(b.wave,i,s,field)-draw(a.wave,i,s,field)
      total+=d;squares+=d*d
    }
    min=Math.min(min,total/n);max=Math.max(max,total/n)
    se=Math.max(se,Math.sqrt(Math.max(0,squares-total*total/n)/(n*(n-1))))
  }
  // Allow for searching multiple nominations. A screening tolerance, not a
  // post-selection confidence interval. Independent checks use new seeds.
  const band=se*Math.sqrt(2*Math.log(2*count/.05))
  return {n,min,max,se,band}
}

// Only review intact finalists when no later collection was observed in
// training. A different suffix might otherwise decide the day's winner.
export function reviewOpening(first,backups,cols,data,minute,goal,side,count){
  if(first.laterPaid||!first.paid.geodes[4])return {row:first}
  const alternatives=[...new Set(backups)].filter(r=>r!==first&&!r.laterPaid&&r.paid.geodes[4]&&r.firstKeys.join()!==first.firstKeys.join())
  if(!alternatives.length)return {row:first}
  const cut=Math.ceil(Math.round((1440-minute)*60000)/data.stepMs)-.5
  const project=r=>forecast(r,cols,cut,data.training,goal)
  const a=project(first),sugar=side===2,index=sugar?a.scores.length-1:0
  const original=r=>sugar?r.paid.candy:r.paid.geodes[4]
  let row=first,best=a
  const comparisons=[]
  for(const other of alternatives){
    const b=project(other),test=paired(a,b,sugar?6:5,count)
    const rawLead=original(first)-original(other)
    const safer=b.p>a.p&&test.min>0&&rawLead<=test.band&&b.scores.every((v,i)=>v>=a.scores[i])
    if(safer&&b.scores[index]>best.scores[index]){row=other;best=b}
    comparisons.push({source:other.source,p:b.p,scores:b.scores,rawLead,safer,...test})
  }
  const uncertain=comparisons.some(t=>t.min<=t.band&&t.max>=-t.band)
  return {row,review:{status:uncertain?'unresolved':'separated',decision:row===first?'original':'safer',
    original:first.source,p:a.p,scores:a.scores,comparisons}}
}
