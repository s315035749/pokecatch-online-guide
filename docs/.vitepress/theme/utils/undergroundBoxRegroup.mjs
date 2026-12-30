import {allocator} from './undergroundBoxLoans.mjs';
import {chooseGoal,goalModel} from './undergroundBoxGoals.mjs';
import {fromOriginal,price,regroupOptions,samePolicy} from './undergroundBoxDynamic.mjs';
import {comparePolicies} from './undergroundBoxCompare.mjs';
import {projectBranches} from './undergroundBoxProjection.mjs';
import {screenKey} from './undergroundBranches.mjs';
import {yieldPolicy} from './undergroundBoxAssignments.mjs';

// Copy just the selected edges. A screen alone is never a cache key:
// two prefixes may have spent different owners or different guests.
function join(graph,suffixes){
  const root=graph.nodes.get(graph.root),nodes=new Map(),ids=new Map();
  function copy(g,id){
    const node=g.nodes.get(id);
    if(ids.has(node))return ids.get(node);
    const next=ids.size+1;
    ids.set(node,next);
    nodes.set(next,{...node,children:node.children.map(k=>copy(g,k))});
    return next;
  }
  const children=suffixes.map(({branches,from})=>copy(branches,from));
  nodes.set(0,{...root,children});
  return {remaining:graph.remaining,root:0,nodes};
}

// The low-interaction card still uses the original prefix table. Keep
// exactly one reference per (verified trip, wave, bay) in the worker payload.
function asEasy(plan,graph,model,context){
  const nodes={},opening=graph.nodes.get(graph.root).screen,copies=new Map();
  let paths=0;
  function add(id,key,wave){
    const node=graph.nodes.get(id);
    const trips=node.trips.map(t=>{
      let cache=copies.get(t);
      if(!cache)copies.set(t,cache=new Map());
      const slot=node.screen.indexOf(t.theme),index=wave*4+slot;
      if(!cache.has(index))cache.set(index,{...t,slot,wave:plan.prefix.length?plan.prefix.at(-1).wave+1+wave:wave});
      return cache.get(index);
    });
    nodes[key]={trips};
    if(!node.children.length)paths++;
    for(const child of node.children){
      const label=screenKey(graph.nodes.get(child).screen);
      add(child,key?key+'/'+label:label,wave+1);
    }
  }
  add(graph.root,'',0);
  const first=nodes[''].trips,start=plan.now,claim=start+Math.max(...first.map(t=>t.minutes));
  for(const t of first){
    Object.assign(t,{start,end:start+t.minutes,claim});
    t.clearDrafts=(context.stagedTeams??[]).flatMap((team,slot)=>
      slot===t.slot?[]:team.filter(k=>t.order.includes(k)).map(key=>({slot,key})));
  }
  // These fields identified a fixed slate in the old comparison table.
  // A grafted policy can use several different slates on its child screens.
  const {policyIndex,spread,restricted,timed,owned,...shape}=plan;
  const next={...shape,branches:{opening,paths,nodes},trips:[...plan.prefix,...first],axis:'regroup'};
  const today=projectBranches(next,plan.today.remaining,model.endpoint);
  const {eq,shards,geodes,geodeEq}=today.full;
  return {...next,today,minutes:today.minutes,expectedLoans:today.borrowed,returns:today.returns,
    eq,shards,geodes,geodeEq,goalTotals:today.full};
}

export async function regroup(report,env,nominate){
  const {goal,focus,profile,initial,job,input,hypothesis}=env;
  const {dynamic,easy}=report,opening=input.target.themes,remaining=dynamic.today.remaining;
  const model=goalModel(goal,profile),book={ids:new Map(),waves:new Map()};
  const stats=report.coverage.regroup={panels:[],alternatives:0};
  const quote=(branches,from=branches.root,left=remaining)=>({
    ...price(branches,goal,profile,left,from,book,model),branches,from
  });
  const original=quote(fromOriginal(easy));
  const accepted=(prior,rows)=>{
    if(!rows.length)return prior;
    const chosen=chooseGoal(goal,[prior,...rows],false,focus);
    return chosen!==prior&&comparePolicies(goal,focus,model,prior,chosen).improves?chosen:prior;
  };
  const baseline=quote(dynamic.branches);
  let low=original,high=baseline;
  const options=async(first,count)=>{
    const packs=await nominate(first,count);
    if(!packs?.groups?.length||job.cancelled)return [];
    if(!stats.panels.includes(packs.coverage))stats.panels.push(packs.coverage);
    const providers=hypothesis?Array.from({length:count},allocator([...initial.trips,...(first??[])])):[];
    const rows=[];
    for(const row of regroupOptions(packs.groups,{...env,providers},remaining,opening,first)){
      rows.push(row);
      stats.alternatives++;
      await yieldPolicy();
      if(job.cancelled)return [];
    }
    return rows;
  };

  // A second, pair-preserving opening can compete without modifying a
  // single nomination, normalization or assignment in the legacy search.
  if(hypothesis&&easy.count>4&&easy.count===dynamic.count){
    const candidates=await options(null,easy.count);
    if(job.cancelled)return;
    const all=candidates.map(p=>quote(p.graph));
    low=accepted(original,all.filter((_,i)=>candidates[i].easy));
    high=accepted(baseline,all);
  }

  // Once the opening action is fixed, only its *actual* occupants are
  // locked. Rebuild the remaining seats once, before observing a refresh.
  // The suffix policy can depend on the observed screen, never on its draw.
  const slates=new Map();
  async function refine(prior,full){
    const graph=prior.branches,first=graph.nodes.get(graph.root);
    const count=graph.remaining-first.trips.length;
    if(initial.trips.length||count<=4)return prior;
    const id=JSON.stringify(first.trips.map(t=>[t.theme,t.order]));
    if(!slates.has(id))slates.set(id,await options(first.trips,count));
    if(job.cancelled)return prior;
    const extra=slates.get(id).filter(p=>!full||p.easy).map(p=>p.graph);
    if(!extra.length)return prior;
    const wave=quote({root:0,nodes:new Map([[0,{...first,children:[]}]]),remaining:first.trips.length});
    const left=remaining-wave.minutes;
    if(left<=0)return prior;
    let changes=0;
    const selected=[];
    for(const [i,k] of first.children.entries()){
      const old=quote(graph,k,left);
      const other=extra.map(g=>quote(g,g.nodes.get(g.root).children[i],left));
      const best=accepted(old,other);
      if(best!==old)changes++;
      selected.push(best);
      if(i%8===7){
        await yieldPolicy();
        if(job.cancelled)return prior;
      }
    }
    if(!changes)return prior;
    const improved=quote(join(graph,selected));
    const winner=accepted(prior,[improved]);
    if(winner===improved)stats[full?'easy':'income']=changes;
    return winner;
  }
  low=await refine(low,true);
  if(job.cancelled)return;
  if(dynamic.mode==='easy')high=low;
  else {
    high=await refine(high,false);
    if(job.cancelled)return;
    high=accepted(high,[low]);
  }
  if(low!==original)report.easy=asEasy(easy,low.branches,model,input.context);
  if(high!==baseline&&!samePolicy(high.branches,baseline.branches)){
    const {from,...selected}=high,graph=selected.branches;
    const trips=graph.nodes.get(graph.root).trips.map(t=>({...t,slot:opening.indexOf(t.theme)}));
    report.dynamic={...dynamic,...selected,trips,label:'regroup',compared:dynamic.compared+stats.alternatives};
  }
  if(report.dynamic!==dynamic||report.easy!==easy)
    report.dynamic.sameAsEasy=samePolicy(report.dynamic.branches,low.branches);
}
