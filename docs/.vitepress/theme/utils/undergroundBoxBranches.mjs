import {nextScreens,screenKey} from './undergroundBranches.mjs';

// Refresh only the bays that actually dispatched. All histories arriving at the same
// wave and screen use the same resource reservation in the compact table.
export function branchGraph(opening,count,dispatch,compact=opening.length<4){
  const first={key:'',screen:opening,ways:1,parents:[]};
  const layers=[[first]];
  let paths=1;
  let left=count;
  for(let wave=0;left>0;wave++){
    const layer=layers[wave];
    for(const [i,state] of layer.entries())state.sent=dispatch?
      dispatch(state,wave,i).map(t=>t.theme):state.screen.slice(0,left);
    left-=layer[0].sent.length;
    if(!left)break;
    const next=new Map();
    for(const [i,parent] of layers.at(-1).entries()){
      for(const screen of nextScreens(parent.screen,parent.sent)){
        const label=screenKey(screen);
        const key=!compact&&parent.key?parent.key+'/'+label:label;
        if(!next.has(key))next.set(key,{key,screen,ways:0,parents:[]});
        const state=next.get(key);
        state.ways+=parent.ways;
        state.parents.push(i);
      }
    }
    layers.push([...next.values()]);
    paths*=nextScreens(layer[0].screen,layer[0].sent).length;
  }
  return {opening,layers,paths,count,compact};
}

// Keep shared trip objects in the structured-clone graph (worker + IndexedDB).
// Only the first wave belongs to plan.trips. No synthetic next cave is queued.
export function branchTable(graph,decisions){
  const {opening,layers,paths}=graph;
  const nodes={},branches={opening,paths,nodes};
  if(graph.compact)branches.byWave=[];
  for(const [wave,layer] of layers.entries()){
    const lookup=branches.byWave?{}:nodes;
    if(branches.byWave)branches.byWave.push(lookup);
    for(const [i,state] of layer.entries()){
      const node={trips:decisions[wave][i]};
      if(!wave)nodes['']=node;
      lookup[branches.byWave?screenKey(state.screen):state.key]=node;
    }
  }
  return branches;
}

// screens contains only observed refreshes in the player's current bay order.
// Never look up a later wave until the entire preceding prefix is known.
export function branchTrips(plan,screens=[]){
  const {opening,nodes,byWave}=plan.branches;
  const trips=[];
  let key='',now=plan.now??0,previous,sent;
  const base=plan.prefix?.length?plan.prefix.at(-1).wave+1:0;
  for(const [wave,screen] of [opening,...screens].entries()){
    const label=screenKey(screen);
    if(wave){
      if(screen.length!==opening.length||screen.some((k,i)=>sent.includes(previous[i])?
          previous.includes(k):previous[i]!==k))
        throw new RangeError('INVALID_REFRESH');
      key=key?key+'/'+label:label;
    }
    const node=byWave?byWave[wave]?.[label]:nodes[key];
    if(!node)throw new RangeError('INVALID_REFRESH');
    const claim=Math.max(...node.trips.map(t=>t.protected?t.claim:now+t.minutes));
    for(const t of node.trips){
      trips.push(t.protected?t:{...t,slot:screen.indexOf(t.theme),wave:base+wave,start:now,end:now+t.minutes,claim});
    }
    now=claim;
    previous=screen;
    sent=node.trips.map(t=>t.theme);
  }
  return trips;
}
