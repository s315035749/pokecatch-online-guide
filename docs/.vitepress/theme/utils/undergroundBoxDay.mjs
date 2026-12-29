import {randomStream} from './winFloors.mjs';
import {available} from './winModes.mjs';
import {validateDay} from './boxTeam/request.mjs';
import {prefixScope,overQuota} from './undergroundBoxLoans.mjs';
import {bestRoster,resources,quotaFull} from './undergroundBoxRosters.mjs';

export const themes=available.underground.map(x=>x.id);
const sum=(xs,f)=>xs.reduce((s,x)=>s+f(x),0);
const visits=s=>s.wave+Number(s.bays.some(b=>b.job!=null));
// Return an exclusion set to the pool in reverse priority order, as in
// Underground.theme / send. The seed is a scenario, never a save RNG.
export function drawTheme(seed,...groups){
  const roll=randomStream(seed)();
  for(let count=groups.length;count>=0;count--){
    const excluded=new Set(groups.slice(0,count).flat());
    const pool=themes.filter(key=>!excluded.has(key));
    if(pool.length)return pool[Math.floor(roll*pool.length)];
  }
}
const keyFor=(seed,slot,i)=>seed+7919*slot+104729*i;
function reveal(bays,slot,seed){
  const b=bays[slot],other=bays.filter((_,i)=>i!==slot);
  if(!b.theme||bays.some((x,i)=>i!==slot&&x.theme===b.theme&&(x.job!=null||i<slot))){
    b.theme=drawTheme(keyFor(seed,slot,b.n),other.map(x=>x.theme),other.map(x=>x.next));
    b.conditional=true;
  }
}
function launch(state,slot,row,seed){
  const bays=state.bays.slice(),b=bays[slot],other=bays.filter((_,i)=>i!==slot);
  const excludes=[[b.theme],other.map(x=>x.theme),other.map(x=>x.next)];
  const hypothesis=b.forecast[b.n];
  const next=hypothesis&&!excludes.flat().includes(hypothesis)?hypothesis:
    drawTheme(keyFor(seed,slot,b.n+1),...excludes);
  const trip={...row,slot,wave:state.wave,start:state.now,end:state.now+row.minutes,
    conditional:b.conditional,projectedNext:next};
  bays[slot]={...b,job:state.trips.length,next,n:b.n+1};
  const used=new Set(state.used);
  for(const key of resources(row))used.add(key);
  return {...state,trips:[...state.trips,trip],bays,used,eq:state.eq+row.eq};
}
function collect(state,time,seed){
  const trips=state.trips.slice(),bays=state.bays.map(b=>({...b}));
  for(const b of bays){
    if(b.job==null||trips[b.job].end>time)continue;
    trips[b.job]={...trips[b.job],claim:time};
    b.job=null;b.theme=b.next;b.next=null;b.conditional=true;
  }
  for(const [i,b] of bays.entries())if(b.job==null)reveal(bays,i,seed);
  return {...state,bays,trips,wave:state.wave+1,now:time};
}

export function checkDay(scope,trips){
  if(trips.length>scope.target.maxTrips)return 'TRIP_COUNT';
  const checked=validateDay(scope,trips);
  if(checked.status!=='ready'&&checked.status!=='partial')return checked.reason;
  if(overQuota(scope,trips))return 'LOAN_QUOTA';
  const busy=new Map();
  let lastWave=-1,lastStart=0;
  for(const t of trips){
    if(![t.start,t.end,t.claim].every(Number.isFinite)||t.start<(busy.get(t.slot)??0)||
      t.end<t.start||t.claim<t.end)return 'SLOT_TIME';
    if(t.start<lastStart||t.wave<lastWave||(t.wave===lastWave&&t.start!==lastStart))return 'WAVE_TIME';
    lastStart=t.start;lastWave=t.wave;
    busy.set(t.slot,t.claim);
  }
  return null;
}

// Resume only from a prefix of this solver's own template, not under.used.
// Keep trips that are still out until their next collection.
export function initialState(scope,visible,seed,resume){
  const trips=resume?.trips??[],now=resume?.now??0;
  if(resume&&(resume.revision!==scope.stock.revision||!Array.isArray(trips)||
    !Number.isFinite(now)||now<0||trips.some(t=>t.start>now||!Number.isFinite(t.eq))||
    checkDay(prefixScope(scope,trips),trips)))throw new RangeError('INVALID_PREFIX');
  const bays=Array.from({length:scope.target.slots},(_,i)=>({
    n:0,forecast:visible.filter((_,j)=>j>=scope.target.slots&&j%scope.target.slots===i),theme:visible[i],conditional:!visible[i],job:null,next:null
  }));
  for(const [j,t] of trips.entries()){
    const b=bays[t.slot];b.n++;
    if(t.claim>now){
      b.job=j;b.theme=t.theme;b.next=t.projectedNext;
    }
  }
  const known=bays.filter(b=>b.theme).map(b=>b.theme);
  if(new Set(known).size!==known.length)throw new RangeError('CONFLICTING_THEMES');
  bays.forEach((b,i)=>{if(b.job==null)reveal(bays,i,seed);});
  const returns=new Set(trips.filter(t=>t.claim<=now).map(t=>t.claim));
  // A late partial pickup may be past another bay's estimated end.
  // Preserve the unconfirmed bay until at least its next visit.
  const reserved=trips.map(t=>({...t,protected:true,
    end:t.claim>now&&t.end<=now?Math.min(t.claim,now+1):t.end}));
  return {now,bays,trips:reserved,eq:sum(trips,t=>t.eq),
    wave:trips.length?Math.max(returns.size,...trips.map(t=>t.wave+1)):0,
    used:new Set(trips.flatMap(t=>t.order))};
}
function finish(state){
  const end=Math.max(state.now,...state.trips.map(t=>t.end));
  const trips=state.trips.map(t=>t.claim<=state.now?t:{...t,claim:end});
  const returns=[...new Set(trips.map(t=>t.claim))].sort((a,b)=>a-b);
  return {trips,count:trips.length,returns,visits:returns.length,minutes:end,eq:state.eq,
    shards:sum(trips,t=>t.shards),geodeEq:sum(trips,t=>t.geodeEq),
    geodes:Array.from({length:5},(_,i)=>sum(trips,t=>t.geodes[i])),
    changes:sum(trips,t=>t.changes?.length??0),conditional:trips.some(t=>t.conditional)};
}
export function comparePlans(a,b,easy){
  return b.count-a.count||(easy?a.visits-b.visits:0)||(b.due??b.eq)-(a.due??a.eq)||b.eq-a.eq||
    a.visits-b.visits||a.minutes-b.minutes||a.changes-b.changes;
}

// Same fixed-wave rule as scripts/verify-ug-waves.py. A theme is usable
// only if it is visible after *every* possible refresh of the previous wave.
const all=(1<<themes.length)-1;
const bit=theme=>1<<themes.indexOf(theme);
const mask=keys=>keys.reduce((m,k)=>m|bit(k),0);
const size=Array.from({length:all+1},(_,m)=>m.toString(2).split('1').length-1);
function guaranteedAfter(known,sent,slots,universe){
  // The first (cave count - slots) distinct rolls exhaust all absent themes.
  // Until then only idle caves are guaranteed to remain visible.
  return size[sent]>=size[universe]-slots ? universe^sent : known&~sent;
}

// Twelve four-bit counters fit in an exact Number, not a JS bitwise word.
// The table describes feasible demand without choosing any Pokemon.
const counts=Array.from({length:all+1},(_,m)=>themes.reduce((v,k,i)=>v+((m&bit(k))?16**i:0),0));
export function waveContext(initial,caves=themes){
  const universe=mask(caves);
  const slots=initial.bays.length,opening=initial.bays.map(b=>b.theme);
  const first={...initial,known:mask(opening)};
  // A saved opening must not leak its hypothetical projectedNext.
  const active=first.trips.filter(t=>t.claim>first.now);
  first.visible=!active.length;
  if(active.length){
    first.known=guaranteedAfter(first.known,mask(active.map(t=>t.theme)),slots,universe);
    first.now=Math.max(...active.map(t=>t.end));
    first.trips=first.trips.map(t=>t.claim>initial.now?{...t,claim:first.now}:t);
  }
  const memo=new Map(),empty=new Map([[0,0]]);
  function layouts(known,left){
    if(!left)return empty;
    const id=left*(all+1)+known;
    if(memo.has(id))return memo.get(id);
    const result=new Map();
    for(let sent=known;sent;sent=(sent-1)&known){
      if(size[sent]>left)continue;
      const next=guaranteedAfter(known,sent,slots,universe);
      for(const [tail,visits] of layouts(next,left-size[sent])){
        const code=counts[sent]+tail;
        if((result.get(code)??Infinity)>visits+1)result.set(code,visits+1);
      }
    }
    memo.set(id,result);
    return result;
  }
  function profiles(n){
    const table=layouts(first.known,n),minimum=Math.min(...table.values());
    const caps={},quickCaps={};
    for(const [i,k] of themes.entries()){
      caps[k]=quickCaps[k]=0;
      for(const [code,v] of table){
        const count=Math.floor(code/16**i)%16;
        caps[k]=Math.max(caps[k],count);
        if(v===minimum)quickCaps[k]=Math.max(quickCaps[k],count);
      }
    }
    const visits=team=>table.get(sum(team,t=>counts[bit(t.theme)]));
    return {caps,quickCaps,visits,minimum,slots};
  }
  return {first,opening,slots,profiles,layouts,universe};
}

// Revisit a verified roster without changing any team. Move an entire
// later wave forward only if each subsequent cave is still guaranteed.
export function earlierWaves(ctx,plan){
  const {first,opening,slots}=ctx;
  const groups=[...Map.groupBy(plan.trips.filter(t=>!t.protected),t=>t.wave).values()];
  const proposals=[];
  for(let i=1;i<groups.length;i++)for(let j=0;j<i;j++){
    const order=groups.slice();
    order.splice(j,0,...order.splice(i,1));
    let known=first.known,now=first.now,wave=first.wave;
    const trips=first.trips.slice();
    for(const batch of order){
      const sent=mask(batch.map(t=>t.theme));
      if(sent&~known)break;
      const claim=now+Math.max(...batch.map(t=>t.minutes));
      const visible=wave===first.wave&&first.visible;
      for(const [slot,t] of batch.entries())trips.push({...t,wave,start:now,
        slot:visible?opening.indexOf(t.theme):slot,end:now+t.minutes,claim});
      known=guaranteedAfter(known,sent,slots,ctx.universe);
      now=claim;wave++;
    }
    if(trips.length===plan.count)proposals.push(finish({trips,now,eq:plan.eq}));
  }
  return proposals;
}

// With the roster frozen, enumerate simultaneous waves over at most 10
// trips. Minimize visits first, then time. The slowest team sets collection.
function arrange(ctx,roster,window,visits,maxVisits){
  const {first,slots,layouts,opening}=ctx;
  // Even with arbitrary refreshes, each wave can cover at most 'slots'
  // trips and each additional visit takes at least the shortest duration.
  // Reject impossible time budgets before building the subset table.
  const times=roster.map(t=>t.minutes).sort((a,b)=>b-a);
  let lower=0;
  for(let i=0;i<visits;i++)lower+=times[Math.min(i*slots,times.length-1)];
  if(first.now+lower>window+1e-8)return;
  const n=roster.length,full=(1<<n)-1,flags=roster.map(t=>bit(t.theme));
  const demand=new Float64Array(full+1),length=new Uint8Array(full+1);
  const byCave=new Uint16Array(full+1),duration=new Float64Array(full+1);
  for(let m=1;m<=full;m++){
    const prev=m&(m-1),i=31-Math.clz32(m^prev);
    demand[m]=demand[prev]+counts[flags[i]];
    length[m]=length[prev]+1;
    byCave[m]=byCave[prev]|flags[i];
    duration[m]=Math.max(duration[prev],roster[i].minutes);
  }
  const memo=new Map();
  function fastest(left,known,steps){
    if(!left)return {time:0,head:0};
    if((layouts(known,length[left]).get(demand[left])??Infinity)>steps)return null;
    const id=(steps*(all+1)+known)*(full+1)+left;
    if(memo.has(id))return memo.get(id);
    let best=null;
    for(let m=left;m;m=(m-1)&left){
      const sent=byCave[m];
      if(sent&~known||size[sent]!==length[m])continue;
      const next=fastest(left^m,guaranteedAfter(known,sent,slots,ctx.universe),steps-1);
      if(next&&(!best||duration[m]+next.time<best.time))
        best={head:m,next,time:duration[m]+next.time};
    }
    memo.set(id,best);
    return best;
  }
  for(let steps=visits;steps<=maxVisits;steps++){
    if(first.now+lower+(steps-visits)*times.at(-1)>window+1e-8)break;
    const result=fastest(full,first.known,steps);
    if(!result||first.now+result.time>window)continue;
    const trips=first.trips.slice();
    let now=first.now,wave=first.wave;
    for(let p=result;p.head;p=p.next){
      const claim=now+duration[p.head];
      const batch=roster.filter((_,i)=>p.head&(1<<i));
      const visible=wave===first.wave&&first.visible;
      if(visible)batch.sort((a,b)=>opening.indexOf(a.theme)-opening.indexOf(b.theme));
      batch.forEach((t,i)=>trips.push({...t,wave,slot:visible?opening.indexOf(t.theme):i,
        start:now,end:now+t.minutes,claim,conditional:false}));
      now=claim;wave++;
    }
    return finish({now,trips,eq:first.eq+sum(roster,t=>t.eq)});
  }
}

// An income-first traversal can exhaust its node budget on slow teams.
// For a partial day, try one more packing with equal time per return.
// This is only a source of candidates; never impose that split on the
// main search, which can trade a slow wave against a faster one.
export function balancedRoster(waves,rows,{limit,window,width}){
  const {first}=waves,count=limit-first.trips.length;
  const {quickCaps,visits,minimum}=waves.profiles(count);
  const allowed=(window-first.now)/minimum;
  const pool=rows.filter(t=>t.minutes<=allowed&&!resources(t).some(k=>first.used.has(k)));
  if(pool.length<count)return;
  // Even with unlimited templates each departure needs distinct owners.
  const sizes=pool.map(t=>resources(t).length);
  const available=new Set(pool.flatMap(resources)).size;
  const maxSize=available-Math.min(...sizes)*(count-1);
  return bestRoster(pool.filter((t,i)=>sizes[i]<=maxSize),count,quickCaps,width*200,
    team=>visits(team)===minimum&&team.slice()).best;
}

export function planWaves(initial,rows,{limit,window,width,easy=false,waves=waveContext(initial)}){
  const {first}=waves;
  const pool=[...rows.values()].flat().filter(t=>t.minutes+first.now<=window&&
    !resources(t).some(k=>first.used.has(k)));
  let expanded=0,pruned=0,limited=false;
  for(let count=Math.min(limit-first.trips.length,pool.length);count>0;count--){
    const {caps,quickCaps,minimum,visits}=waves.profiles(count);
    if(!Number.isFinite(minimum))continue;
    for(let target=easy?minimum:count;target<=count;target++){
      const found=bestRoster(pool,count,target===minimum?quickCaps:caps,width*200,team=>{
        const v=visits(team);
        if(!v||v>target)return;
        return arrange(waves,team,window,v,target);
      });
      expanded+=found.expanded;pruned+=found.pruned;limited||=found.limited;
      if(found.best)return {...found.best,expanded,pruned,limited};
    }
  }
  return {...finish(first),expanded,pruned,limited};
}

// Enumerate dispatch/collection decisions, not just independent trips.
// The exact mode is restricted by the caller to tiny diagnostic pools.
export function planDay(initial,rows,{limit,window,seed,width=64,easy=false,greedy=false}){
  let frontier=[initial],best=finish(initial),expanded=0,pruned=0;
  for(let n=initial.trips.length;n<limit&&frontier.length;n++){
    const next=new Map();
    for(const source of frontier){
      const active=source.bays.filter(b=>b.job!=null).map(b=>source.trips[b.job].end);
      const states=[source];
      for(const at of new Set(active.map(t=>Math.max(t,source.now)))){
        if(at>source.now||active.some(t=>t<=source.now))states.push(collect(source,at,seed));
      }
      for(const state of states){
        for(const [i,b] of state.bays.entries()){
          if(b.job!=null)continue;
          for(const row of rows.get(b.theme)??[]){
            if(state.now+row.minutes>window||resources(row).some(k=>state.used.has(k))||quotaFull(row,state.trips))continue;
            const child=launch(state,i,row,seed);
            expanded++;
            // Different past orders are interchangeable only with identical
            // remaining inventory, clocks, current and pending cave themes.
            const id=[...child.used].sort().join(',')+'|'+[child.now,child.wave,...child.bays.map(x=>
              [x.theme,x.next,x.n,x.job==null?'':child.trips[x.job].end].join('/'))].join('|');
            if(!next.has(id)||next.get(id).eq<child.eq)next.set(id,child);
          }
          if(greedy)break;
        }
        if(greedy&&next.size)break;
      }
    }
    const rank=(a,b)=>(easy?visits(a)-visits(b):0)||b.eq-a.eq||visits(a)-visits(b)||a.now-b.now;
    const all=[...next.values()].sort(rank);
    if(!all.length)break;
    frontier=all.slice(0,width);
    if(!greedy&&all.length>width){
      // Retain an extendable packing and a fast schedule even when early
      // high-value rows would consume every useful substitute.
      const pack=all.find(s=>s.trips.every(t=>t.protected||t.packed));
      const fast=all.reduce((a,b)=>a.now+a.trips.at(-1).end<=b.now+b.trips.at(-1).end?a:b);
      for(const s of [pack,fast])if(s&&!frontier.includes(s))frontier.push(s);
    }
    pruned+=all.length-frontier.length;
    for(const state of frontier){
      const plan=finish(state);
      if(comparePlans(plan,best,easy)<0)best=plan;
    }
  }
  return {...best,expanded,pruned};
}
