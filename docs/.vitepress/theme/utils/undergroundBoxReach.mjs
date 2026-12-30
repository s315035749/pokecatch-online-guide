import {reachedFloor} from './undergroundFloorRange.mjs';
import {fromOriginal} from './undergroundBoxDynamic.mjs';
import {nextScreens,screenKey} from './undergroundBranches.mjs';

// Raw observations are last clears, even on first-floor defeats. Transform
// before averaging: clearing the cap and falling there reach the same floor.
export function tripDepth(t){
  let sum=0,n=0;
  function add(floor,count){
    sum+=reachedFloor(floor,t.toFloor)*count;
    n+=count;
  }
  if(t.distribution){
    for(const [i,k] of t.distribution.counts.entries())add(t.distribution.min+i,k);
  }else if(t.terminal){
    for(const [f,k] of Object.entries(t.terminal))add(Number(f),k);
  }
  if(!n&&t.clock?.length){
    for(const observation of t.clock)add(observation%1024,1);
  }else if(!n&&Number.isFinite(t.meanFloor)){
    return {mean:reachedFloor(t.meanFloor,t.toFloor),estimated:true};
  }
  if(!(n>0)||!Number.isFinite(sum)||(t.trials!=null&&n!==t.trials))return null;
  return {mean:sum/n,estimated:false};
}

function graphFor(plan){
  if(plan.branches?.nodes instanceof Map)return plan.branches;
  if(plan.branches){
    // Like the replay reader, don't present an incomplete saved table as a
    // complete policy. fromOriginal looks up every required refresh row.
    try{return fromOriginal(plan);}
    catch(error){if(error instanceof TypeError)return null;throw error;}
  }
  if(plan.conditional||plan.trips?.length!==plan.count||plan.trips.some(t=>t.conditional))return null;
  const root={trips:plan.trips,children:[],offset:0};
  return {root:0,nodes:new Map([[0,root]]),remaining:plan.count};
}

// Legacy tables remember manual draws per card. A partly filled screen
// conditions the next draw on all the slots filled so far.
function rootsAt(graph,cursor,refreshes){
  let roots=[graph.nodes.get(cursor)];
  for(const bays of refreshes){
    const [node]=roots;
    roots=node.children.map(id=>graph.nodes.get(id)).filter(child=>bays.every(k=>!k||child.screen.includes(k)));
  }
  return roots;
}

const gcd=(a,b)=>b?gcd(b,a%b):a;
const mean=values=>values.reduce((s,x)=>s+x,0)/values.length;

// Each group describes the sums of a Cartesian product A+B. Count the
// pairs <= a pivot by binary search. Narrow to observed bounds, so even the
// final comparison picks an actual value without rounding or interpolation.
function* percentile(groups,scale,tenths){
  let low=Infinity,high=-Infinity;
  for(const {a,b} of groups){
    low=Math.min(low,a[0]+b[0]);
    high=Math.max(high,a.at(-1)+b.at(-1));
  }
  let work=0;
  while(low<high){
    const mid=(low+high)/2,pivot=mid===high?low:mid;
    let mass=0,below=-Infinity,above=Infinity;
    for(const {a,b,weight} of groups){
      for(const x of a){
        let l=0,r=b.length;
        while(l<r){
          const i=(l+r)>>1;
          if(x+b[i]<=pivot)l=i+1;
          else r=i;
        }
        mass+=l*weight;
        if(l)below=Math.max(below,x+b[l-1]);
        if(l<b.length)above=Math.min(above,x+b[l]);
        if(++work%2048===0)yield;
      }
    }
    if(mass*10>=scale*tenths)high=below;
    else low=above;
  }
  return low;
}

function* measure(plan,step,state){
  const graph=step?.graph??graphFor(plan);
  if(!graph||state?.done)return null;
  const roots=rootsAt(graph,step?.cursor??graph.root,state?.refreshes??[]);
  if(!roots[0]?.trips.length)return null;
  const start=roots[0].offset,count=graph.remaining-start-roots[0].trips.filter(t=>t.protected).length;
  if(!count)return null;
  // A byWave table explicitly shares the same remaining roster on every
  // arrival at a given wave and screen. Split only these tables. Otherwise
  // two histories on the same screen may use entirely different owners.
  const waves=plan.branches?.byWave?.length;
  const split=waves?Math.ceil((waves+(state?.refreshes.length??0))/2):-1;
  const prefixes=new Map(),groups=[],depths=new Map(),checked=new Set();
  let estimated=false,work=0;
  function* visit(node,offset,wave,sum,denom,bucket){
    if(!node?.trips.length||node.offset!==offset)return false;
    if(++work%128===0)yield;
    if(wave===split){
      // In a compact table the number sent at each wave is fixed. Enumerate
      // the suffix once for this node, not once per incoming path.
      if(prefixes.has(node)){
        prefixes.get(node).a.push(sum);
        return true;
      }
      bucket={a:[sum],rows:new Map()};
      prefixes.set(node,bucket);
      sum=0;
    }
    for(const t of node.trips){
      if(t.protected)continue;
      if(!depths.has(t))depths.set(t,tripDepth(t));
      const d=depths.get(t);
      if(!d)return false;
      sum+=d.mean;
      estimated||=d.estimated;
    }
    const end=offset+node.trips.length,n=node.children.length;
    if(!n){
      if(end!==graph.remaining)return false;
      if(!bucket.rows.has(denom)){
        const row={a:bucket.a,b:[],denom};
        bucket.rows.set(denom,row);
        groups.push(row);
      }
      bucket.rows.get(denom).b.push(sum);
      return true;
    }
    if(end>=graph.remaining)return false;
    // A restored dynamic card can have the right number of edges but a
    // repeated screen. Legacy conversion and replay already verify draws.
    if(!step&&plan.branches?.nodes instanceof Map&&!checked.has(node)){
      const draws=nextScreens(node.screen,node.trips.map(t=>t.theme));
      const expected=new Set(draws.map(screenKey));
      if(n!==draws.length||!node.children.every(id=>{
        const child=graph.nodes.get(id);
        return child&&expected.delete(screenKey(child.screen));
      }))return false;
      checked.add(node);
    }
    for(const id of node.children){
      if(!(yield* visit(graph.nodes.get(id),end,wave+1,sum,denom*n,bucket)))return false;
    }
    return true;
  }
  const first={a:[0],rows:new Map()};
  for(const node of roots){
    if(!(yield* visit(node,start,state?.refreshes.length??0,0,roots.length,first)))return null;
  }
  // At most ten trips. The LCM of the possible branching products fits
  // exactly in a JS integer. A rank at exactly 10% or 90% stays inclusive.
  const scale=groups.reduce((s,g)=>s/gcd(s,g.denom)*g.denom,1);
  let total=0;
  for(const row of groups){
    row.weight=scale/row.denom;
    const {a,b,weight}=row;
    total+=(mean(a)+mean(b))*a.length*b.length*weight;
    row.a=Float64Array.from(a.length<=b.length?a:b).sort();
    row.b=Float64Array.from(a.length<=b.length?b:a).sort();
    yield;
  }
  const low=yield* percentile(groups,scale,1),high=yield* percentile(groups,scale,9);
  return {count,mean:total/scale/count,low:low/count,high:high/count,estimated};
}

// Reports remain immutable. No worker transfer, solver call, or extra
// persisted key. Yield during long traversals and discard interrupted work.
export async function planDepth(plan,{step,state,signal}={}){
  const it=measure(plan,step,state);
  let last=performance.now();
  while(!signal?.aborted){
    const result=it.next();
    if(result.done)return result.value;
    if(performance.now()-last>=6){
      if(globalThis.scheduler?.yield)await globalThis.scheduler.yield();
      else await new Promise(resolve=>setTimeout(resolve,0));
      last=performance.now();
    }
  }
  return null;
}
