import {screenKey} from './undergroundBranches.mjs';
import {branchGraph} from './undergroundBoxBranches.mjs';
import {marginal} from './undergroundBoxMidnight.mjs';

// A screen after four sends has exactly one parent in the prefix table.
// Smaller bays merge histories with identical reservations. Their arrival
// times are stratified over incoming edges in proportion to the path count.
function arrivals(state,previous,n,shift){
  const {parents,ways}=state;
  if(!parents.length)return new Float64Array(n);
  if(parents.length===1)return previous[parents[0]].times;
  const times=new Float64Array(n);
  let edge=0,source=previous[parents[edge]],until=source.ways;
  for(let j=0;j<n;j++){
    const at=(j+shift)%n;
    while((j+.5)*ways>=until*n){
      source=previous[parents[++edge]];
      until+=source.ways;
    }
    times[at]=source.times[at];
  }
  return times;
}

// For a new day every wave must finish within the longest sampled trip.
// Use a strict upper bound, including the clock's millisecond rounding.
// Near midnight and for resumed visits keep the joint arrival/payment loop.
export function fullWindow(groups,waves){
  let longest=0;
  for(const seats of groups)for(const seat of seats)for(const {row} of seat){
    if(!row.clock)return Infinity;
    for(const obs of row.clock)longest=Math.max(longest,Math.floor(obs/1024));
  }
  return (longest*waves+1)/60000;
}

export function projectBranches(plan,remaining,endpoint,graph,allPaid=false){
  const {nodes,byWave}=plan.branches;
  const rows=(state,wave)=>(byWave?byWave[wave][screenKey(state.screen)]:nodes[state.key]).trips;
  graph??=branchGraph(plan.branches.opening,plan.count,rows,!!byWave);
  const first=nodes[''].trips[0];
  const n=first.protected?plan.panelSize:first.trials;
  const now=plan.now??0,deadlineMs=Math.round(remaining*60000);
  let estimated=false,excluded=0;
  let offset=0,columnId=0;
  const stats=new Map(),samples=new Map(),durations=new Map();
  let previous=[],minutes=0,complete=0,borrowed=0;
  const returns=[];
  for(const [wave,layer] of graph.layers.entries()){
    const last=wave===graph.layers.length-1;
    const paths=layer.reduce((sum,state)=>sum+state.ways,0);
    const next=[];
    for(const [i,state] of layer.entries()){
      const trips=rows(state,wave);
      const weight=state.ways/paths;
      const columns=trips.map((t,j)=>{
        const k=offset+j;
        const key=t.clock??t.terminal??t;
        if(!t.clock)estimated=true;
        if(!t.terminal)excluded+=weight;
        if(!samples.has(key))samples.set(key,[]);
        const list=samples.get(key);
        if(!list[k]){
          const sample=t.terminal?marginal(t,n,k):{lengths:new Float64Array(n).fill(t.end-t.start),floors:new Uint16Array(n)};
          if(t.protected)for(let j=0;j<n;j++)
            sample.lengths[j]=Math.max(Math.min(now+1,t.end),t.start+sample.lengths[j])-now;
          list[k]={...sample,id:columnId++};
        }
        const sample=list[k];
        if(!stats.has(key))stats.set(key,{trip:t,count:0,paid:allPaid?null:new Float64Array(1001)});
        const row=stats.get(key);
        row.count+=weight;
        if(t.loan)borrowed+=weight;
        return {...sample,paid:row.paid};
      });
      if(allPaid){
        // A repeated ordered set of columns has the same wave duration.
        // Keep the original max per observation and summation order.
        const key=columns.map(c=>c.id).join('/');
        let duration=durations.get(key);
        if(duration===undefined){
          duration=0;
          for(let j=0;j<n;j++){
            let delta=0;
            for(let k=0;k<columns.length;k++)delta=Math.max(delta,columns[k].lengths[j]);
            duration+=delta;
          }
          durations.set(key,duration);
        }
        minutes+=duration/n*weight;
        if(last)complete+=n*weight;
        continue;
      }
      const start=arrivals(state,previous,n,(i*7919+wave*2437)%n);
      const times=last?null:new Float64Array(n);
      let duration=0,finished=0;
      for(let j=0;j<n;j++){
        let delta=0;
        for(let k=0;k<columns.length;k++)delta=Math.max(delta,columns[k].lengths[j]);
        const end=start[j]+delta;
        duration+=delta;
        if(times)times[j]=end;
        if(Math.round(end*60000)>=deadlineMs)continue;
        finished++;
        for(let k=0;k<columns.length;k++){
          const col=columns[k];
          col.paid[col.floors[j]]+=weight;
        }
      }
      minutes+=duration/n*weight;
      if(last)complete+=finished*weight;
      else next.push({ways:state.ways,times});
    }
    returns.push(minutes);
    offset+=layer[0].sent.length;
    previous=next;
  }
  function total(full){
    const scores=[],errors=[];
    let count=0,eq=0,shards=0,geodeEq=0,candy=0;
    const geodes=[0,0,0,0,0];
    for(const {trip:t,count:frequency,paid} of stats.values()){
      const mean=[],second=[];
      if(!t.terminal){count+=full?frequency:paid[0]/n;continue;}
      for(const [f,k] of Object.entries(t.terminal)){
        const p=full?k*frequency/t.trials:paid[f]/n;
        const reward=endpoint(t,+f);
        count+=p;eq+=reward.eq*p;candy+=reward.candy*p;
        shards+=reward.shards*p;geodeEq+=reward.geodeEq*p;
        for(let j=0;j<5;j++)geodes[j]+=p*reward.geodes[j];
        reward.scores.forEach((value,i)=>{
          mean[i]=(mean[i]??0)+value*p;
          second[i]=(second[i]??0)+value*value*p;
        });
      }
      mean.forEach((x,i)=>{
        scores[i]=(scores[i]??0)+x;
        // The same trial panel can serve many paths. Never multiply n
        // by the number of screens or treat the reused rows as independent.
        const variance=Math.max(0,frequency*second[i]-x*x);
        errors[i]=(errors[i]??0)+Math.sqrt(variance/(n-1));
      });
    }
    return {count,eq,shards,geodeEq,geodes,scores,errors,candy,excluded};
  }
  const full=total(true);
  const scheduled=allPaid||complete>=n-1e-7?full:total(false);
  return {now,remaining,minutes,returns,n,complete,scheduled,full,borrowed,total:plan.count,estimated,
    timing:byWave&&graph.layers.length>2?'stratified-history':'prefix'};
}
