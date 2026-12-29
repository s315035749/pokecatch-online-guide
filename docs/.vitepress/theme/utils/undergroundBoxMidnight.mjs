import {estimateMinutes} from './undergroundBoxLoot.mjs';

// Marginal floor histograms carry no pairing information. Rank a different
// radical inverse sequence for each dispatch. Each column then consumes
// every observed floor exactly once, without lining up all the long tails.
const primes=[2,3,5,7,11,13,17,19,23,29];
const columns=new Map();
function ranks(n,k){
  const base=primes[k],key=n+'/'+base;
  if(columns.has(key))return columns.get(key);
  const x=new Float64Array(n);
  for(let i=0;i<n;i++){
    let v=i+1;
    for(let f=1/base;v;f/=base){
      x[i]+=f*(v%base);
      v=Math.floor(v/base);
    }
  }
  const order=Uint16Array.from(x,(_,i)=>i).sort((a,b)=>x[a]-x[b]);
  // Only keep the current three grades, never player data.
  if([100,1000,10000].includes(n))columns.set(key,order);
  return order;
}

export function marginal(t,n,i){
  const slots=ranks(n,i),floors=new Uint16Array(n),lengths=new Float64Array(n);
  if(t.clock){
    for(let j=0;j<n;j++){
      const obs=t.clock[Math.floor(j*t.clock.length/n)],at=slots[j];
      floors[at]=obs%1024;
      lengths[at]=Math.floor(obs/1024)/60000;
    }
    return {floors,lengths};
  }
  let count=0,j=0;
  for(const [f,k] of Object.entries(t.terminal)){
    count+=k;
    const until=Math.round(n*count/t.trials),minutes=estimateMinutes(t.fromFloor,+f);
    while(j<until){
      const at=slots[j++];
      floors[at]=+f;
      lengths[at]=minutes;
    }
  }
  return {floors,lengths};
}

// All times below are offsets from the original dispatch, including a
// resumed visit. The real Paris window starts at the current visit.
export function projectVisits(plan,now,remaining){
  const open=plan.trips.filter(t=>!t.protected||t.claim>now);
  const n=Math.max(1,...open.map(t=>t.trials||0));
  const deadline=now+remaining;
  const groups=Map.groupBy(open,t=>t.claim);
  const visits=[...groups.keys()].sort((a,b)=>a-b);
  const clocks=new Map(),times=new Map(),scheduled=[];
  let complete=0,minutes=now,previous;
  const estimates=new Map();
  open.forEach((t,i)=>{
    if(t.terminal&&t.trials)estimates.set(t,marginal(t,n,i));
  });
  for(const claim of visits){
    const trips=groups.get(claim);
    const release=new Float64Array(n).fill(now);
    for(const t of trips){
      const start=clocks.get(t.start);
      const samples=estimates.get(t);
      let startSum=0,endSum=0;
      for(let j=0;j<n;j++){
        const begin=start?start[j]:t.start;
        const sampled=samples?begin+samples.lengths[j]:t.end;
        const end=t.protected?Math.max(sampled,Math.min(now+1,t.end)):sampled;
        startSum+=begin;endSum+=end;
        release[j]=Math.max(release[j],end,previous?previous[j]:0);
      }
      times.set(t,{start:start?startSum/n:t.start,end:endSum/n});
    }
    minutes=release.reduce((s,v)=>s+v,0)/n;
    clocks.set(claim,release);
    previous=release;
    for(const t of trips){
      const samples=estimates.get(t),time=times.get(t);
      time.claim=minutes;
      const batch={};
      let picked=0;
      for(let j=0;j<n;j++){
        const f=samples?.floors[j];
        if(release[j]<deadline){
          picked++;
          if(samples)batch[f]=(batch[f]??0)+1;
        }
      }
      scheduled.push({t,counts:batch,n:picked});
    }
  }
  if(previous)for(const v of previous)complete+=Number(v<deadline);
  const trips=plan.trips.map(t=>{
    if(!times.has(t))return t;
    const {start,end,claim}=times.get(t);
    return {...t,start:t.protected?t.start:start,end:Math.max(end,start),claim:Math.max(claim,end)};
  });
  return {scheduled,n,complete,minutes,trips,total:open.length};
}

// A time-limited nomination only. Compare its verified plan again with
// the unmodified full-payout nominations before returning anything.
export function deadlineWeight(t,allowance){
  if(t.clock)return t.clock.reduce((n,v)=>n+Number(Math.floor(v/1024)<allowance*60000),0)/t.clock.length;
  if(!t.terminal)return Number(t.minutes<allowance);
  let onTime=0;
  for(const [f,k] of Object.entries(t.terminal))
    if(estimateMinutes(t.fromFloor,+f)<allowance)onTime+=k;
  return onTime/t.trials;
}
