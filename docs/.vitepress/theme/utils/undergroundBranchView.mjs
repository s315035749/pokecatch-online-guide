import {nextScreens, screenKey, themeKeys} from './undergroundBranches.mjs';

const sameOpening = (a,b) => Array.isArray(a) && a.length===b.length &&
  new Set(a).size===b.length && a.every(k=>b.includes(k));

// A bay which did not dispatch keeps its cave. Choices are the union of the
// legal replacements, not the subset for which a solver happened to find a team.
function refreshFor(bays,trips) {
  const sent=trips.map(t=>t.theme);
  const legal=nextScreens(bays,sent);
  return {
    blank:bays.map(k=>sent.includes(k)?'':k),
    options:[...new Set(legal.flat())].filter(k=>!bays.includes(k))
  };
}

export const initialBranch = () => ({refreshes:[],done:false});

// Store an actual dispatch against the observed prefix. A changed schedule
// must never reinterpret the same bays as a different team or guest.
export const dispatchKey=wave=>wave.trips.map(t=>[t.slot,t.sourceKey,t.loan?.uid??null]);
export function matchesVisits(visits,view){
  if(!Array.isArray(visits)||visits.length>view.waves.length)return false;
  return visits.every((entry,i)=>{
    if(!entry)return true; // Previewed without recording an actual dispatch.
    const collected=i<view.wave||view.done;
    return Number.isFinite(entry.start)&&entry.start>=0&&entry.start<1440&&
      (collected?Number.isFinite(entry.end)&&entry.end>=entry.start&&entry.end<1440:entry.end==null)&&
      JSON.stringify(entry.keys)===JSON.stringify(dispatchKey(view.waves[i]));
  });
}

// Equal yields are possible across different requests, especially when an
// allowed guest is not used. Include the inputs that constrain the route.
export function boxRouteIdentity({report,midnight,target,night,borrowTier},id) {
  const {revision,rules,seeds,quality,focus,goal}=report;
  const {sizes,eq,today,branches}=report[id];
  return JSON.stringify([midnight,revision,rules,seeds,quality,focus,goal,target.themes,
    target.starts,night,borrowTier,sizes,eq,today?.remaining,branches.paths]);
}

// Keep only the player's observations. No expansion of a byWave table into
// complete paths and no solver calls are needed, even at one or two bays.
export function branchView(branches,opening,count,state,read=t=>t) {
  const {refreshes,done}=state;
  const path=[],waves=[],all=[];
  let bays=opening, refresh;
  const invalid={invalid:true,trips:[],waves,all};
  if(!sameOpening(branches.opening,opening)||!Array.isArray(refreshes)||!opening.every(k=>themeKeys.includes(k)))return invalid;
  for(let wave=0;wave<=refreshes.length;wave++){
    if(wave){
      const screen=refreshes[wave-1];
      if(!Array.isArray(screen)||screen.length!==opening.length||
        screen.some((k,i)=>refresh.blank[i]?k!==refresh.blank[i]:k!==''&&(!refresh.options.includes(k)||screen.indexOf(k)!==i)))return invalid;
      bays=screen;
      if(bays.includes('')){
        if(done||wave!==refreshes.length)return invalid;
        return {wave,refresh,bays,trips:[],all,waves,collected:all.length};
      }
      path.push(screenKey(bays));
    }
    const node=branches.nodes?.[path.join('/')] ?? branches.byWave?.[wave]?.[screenKey(bays)];
    const collected=all.length;
    if(!node?.trips?.length||collected+node.trips.length>count)return {...invalid,wave,refresh,bays};
    // Public columns bind an independent guest to the dispatch ordinal.
    // Preserve the planner's ordinal before arranging cards by physical bay.
    const trips=node.trips.map((source,i)=>{
      const trip=read(source,collected+i);
      if(!trip || !bays.includes(trip.theme))return null;
      return {...trip,slot:bays.indexOf(trip.theme),wave,sourceKey:typeof source==='object'?undefined:source};
    });
    if(trips.some(t=>!t)||new Set(trips.map(t=>t.slot)).size!==trips.length)return {...invalid,wave,refresh,bays};
    trips.sort((a,b)=>a.slot-b.slot);
    const start=waves.at(-1)?.claim??0;
    const claim=start+Math.max(...trips.map(t=>t.minutes));
    for(const trip of trips)Object.assign(trip,{start,end:start+trip.minutes,claim});
    waves.push({wave,bays,trips,start,claim});
    all.push(...trips);
    const last=all.length===count;
    if(wave===refreshes.length){
      if(done&&!last)return invalid;
      return {wave,refresh,bays,trips,all,waves,collected:done?count:collected,last,done,
        next:last?null:refreshFor(bays,trips).blank};
    }
    if(last)return invalid;
    refresh=refreshFor(bays,trips);
  }
}

export function advanceBranch(view,state) {
  return view.last ? {...state,done:true} : {refreshes:[...state.refreshes,view.next],done:false};
}
export function previousBranch(state) {
  return {refreshes:state.done?state.refreshes:state.refreshes.slice(0,-1),done:false};
}
export function editBranch(view,state,index,key) {
  const bays=view.bays.slice();
  bays[index]=key;
  return {refreshes:[...state.refreshes.slice(0,-1),bays],done:false};
}
