import {nextScreens,screenKey} from './undergroundBranches.mjs';
import {prepare,tally} from './undergroundPublicPolicy.mjs';
import {matchesVisits} from './undergroundBranchView.mjs';

// A duration plan never shares a lock with a calendar-day record, even
// when an old plan happened to start at minute zero.
export const durationPlan='elapsed-1440-v1';
const limit=24*60;

// Reprice the observed path in policy order, before sorting cards by bay.
// Each sample accumulates the slowest trip of each wave. Taking the maximum
// of the individual means instead would understate the dispatch duration.
export function routeEstimate(data,plan,view){
  const {branches}=plan;
  const {cols}=prepare(data);
  const meter=tally(data,view.waves,0,true);
  let ordinal=0;
  const path=[];
  for(const {wave,bays} of view.waves){
    const screen=screenKey(bays);
    if(wave)path.push(screen);
    const node=branches.byWave?branches.byWave[wave][screen]:branches.nodes[path.join('/')];
    meter.record(node.trips.map(k=>cols[k]),wave,1,ordinal);
    ordinal+=node.trips.length;
  }
  const {paid,waves,late,shards,geodes,candy}=meter.result();
  const elapsed=[0];
  for(const duration of waves)elapsed.push(elapsed.at(-1)+duration);
  const total=elapsed.at(-1);
  return {paid,full:{shards,geodes,candy},waves,elapsed,late,total,within:Math.round(total*60000)<limit*60000};
}

export function validDurationLog(record,view,route){
  if(!validLog(record,view,{minute:limit}))return false;
  const visits=record.visits??[];
  if(visits.some(Boolean)&&!record.lock)return false;
  return visits.every((entry,i)=>!entry || (entry.start===route.elapsed[i] &&
    (entry.end==null ? route.within : entry.end===route.elapsed[i+1])));
}

// A quote is sampled by a user action, never by the display timer. Keep a
// stable input while comparing options during the same Paris minute.
export function quoteAt(previous,now){
  return previous?.day===now.day && Math.floor(previous.minute)===Math.floor(now.minute)
    ? previous : {day:now.day,minute:now.minute};
}

// Income and easy can share the same schedule ID and opening columns.
// Bind the chosen rhythm and physical bays as well as that ID on dispatch.
export function routeKey(state,bays){
  return JSON.stringify([state.day,state.id,state.easy,bays]);
}
export function validLog(record,view,now){
  const visits=record.visits??[];
  if(view.invalid || !matchesVisits(visits,view))return false;
  if(record.lock!==undefined && (record.lock!==routeKey(record,record.bays)||!visits.some(Boolean)))return false;
  let after=0;
  for(const entry of visits){
    if(!entry)continue; // Earlier waves may have been previewed without a stamp.
    if(entry.start<after)return false;
    after=entry.end??entry.start;
  }
  return after<=now.minute;
}

// Re-read a frozen decision tree. No candidate nomination or choice here.
// Visit just the subtree reachable after the observed refreshes. Column order
// in the policy determines the clock offset, even when bays have been sorted.
export function remainingQuote(data,plan,view,minute){
  if(view.done||!view.trips.length)return null;
  const {branches,waves}=plan;
  const currentOnly=!!branches.byWave;
  const shape=currentOnly?[0]:waves.slice(view.wave);
  const meter=tally(data,shape,minute,true);
  const {cols}=prepare(data);
  const prefix=view.waves.slice(1).map(w=>screenKey(w.bays)).join('/');
  function visit(bays,path,depth,ordinal,probability){
    const node=currentOnly?branches.byWave[view.wave][screenKey(bays)]:branches.nodes[path];
    const picks=node.trips.map(k=>cols[k]);
    meter.record(picks,depth,probability,ordinal);
    if(depth+1===shape.length)return;
    const screens=nextScreens(bays,picks.map(c=>c.theme));
    for(const next of screens){
      const label=screenKey(next);
      visit(next,path?path+'/'+label:label,depth+1,ordinal+picks.length,probability/screens.length);
    }
  }
  visit(view.bays,prefix,0,view.collected,1);
  const {paid,waves:durations}=meter.result();
  return {paid,durations,minute,currentOnly};
}
