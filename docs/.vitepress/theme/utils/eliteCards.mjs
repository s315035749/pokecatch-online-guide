import {stageId,simulation,qualified} from './eliteCore.mjs';
import {sameBuild} from './winModes.mjs';
import targets from '../../data/win-targets.json' with {type:'json'};
import {trainingList} from './eliteTraining.mjs';

export function replayAvailable(data,gameVersion,build){
  // A measured seed is not a calibrated replay seed. Never inherit the base table's permission.
  if(build.training || (build.measured && build.measured!==data.game && build.measured!==data.simulator?.version))return false;
  if(!data.strict&&data.game===gameVersion)return true;
  const sim=data.simulator;
  return data.game==='0.6.341' && data.build==='2211e63b0a' && sameBuild &&
    sim?.version===gameVersion && gameVersion===targets.version &&
    sim.build===targets.build && sim.sha256===targets.sha256 &&
    Number.isInteger(build.replaySeed) && build.replaySeed>0;
}

// Each group contains actual measured builds of one unordered set of formes.
export function cardsFor(data,target,profile,replay) {
  const stage=stageId(target);
  const hasRepeat=Object.hasOwn(data.plans.small,stage+'/repeat');
  const key=stage+(hasRepeat&&replay?'/repeat':'');
  const lists=data.plans[profile]?.[key] ?? data.plans.small[key] ?? [];
  const eligible=id=>qualified(target,data.teams[id]);
  // One team keeps its original list. A second path can reuse a measured endpoint.
  const paths=data.friendPaths?.[profile]??data.friendPaths?.small??{};
  const build=id=>({...data.teams[id],id,requirements:data.requirements?.[id],request:simulation(data,target,id)});
  const friends=new Map();
  const history=new Map();
  const groups=[];
  for(const ids of lists) {
    const layer=data.teams[ids[0]].layer;
    const primary=ids.filter(eligible).map(build);
    const other=(paths[ids[0]]??[]).filter(eligible).map(build);
    const updated=profile==='small'&&data.training?.groups[ids[0]];
    if(updated && updated.stage===key && updated.builds.length && updated.builds.every(b=>qualified(target,b))){
      const current=updated.builds.map((b,i)=>({
        ...b,id:i===0?ids[0]:ids[0]+'-'+i,layer,training:true,measured:data.training.version,
        request:{team:b.team.map(index=>data.members[index])}
      }));
      history.set(ids[0],trainingList(primary,other).map(b=>({...b,id:'old-'+b.id})));
      groups.push(current);
      continue;
    }
    if(primary.length && other.length) friends.set(primary[0].id,other);
    if(primary.length || other.length) groups.push(primary.length?primary:other);
  }
  if(data.layered&&!data.strict){
    // Stable source order breaks ties, including builds with no new pool ranking.
    groups.sort(([a],[b])=>a.layer-b.layer || (a.priority??Infinity)-(b.priority??Infinity));
  }
  return {hasRepeat,groups,friends,history};
}

// Compare distinct rosters. The chosen build travels with the shortcut.
export function alternatives({groups,friends}){
  if(groups.length<2)return [];
  const first=groups[0][0];
  let best=first,index=0;
  for(const [i,group] of groups.entries()){
    for(const b of [...group,...friends.get(group[0].id)??[]]){
      if(!!b.training!==!!first.training)continue;
      if(b.wins*best.n>best.wins*b.n){
        best=b;
        index=i;
      }
    }
  }
  return index?[{index:0,build:first},{index,build:best}]:[];
}

// A historical comparison is enabled only by the local preview server.
export function reviewedTable(table,gameVersion,snapshot) {
  if(table?.schema==='elite-cards-v4'){
    const {builds,...meta}=table;
    const teams=builds.map(([team,n,wins,turns,night,seed,layer,current,approach])=>({
      team,n,wins,turns,night:!!night,layer,measured:current?meta.simulator.version:meta.game,
      ...seed&&approach===1&&{zoneApproach:true},
      ...seed&&{replaySeed:seed}
    }));
    table={...meta,schema:'elite-cards-v2',layered:true,strict:true,teams};
  }
  if(table?.schema==='elite-cards-v3'){
    const {builds,...meta}=table;
    const teams=builds.map(([team,n,wins,turns,night,seed,layer,priority])=>({
      team,n,wins,turns,night:!!night,layer,priority,...seed&&{replaySeed:seed}
    }));
    table={...meta,schema:'elite-cards-v2',layered:true,teams};
  }
  if(table?.schema!=='elite-cards-v2') return;
  if(table.history) {
    if(!table.localPreview || table.game!=='0.6.332' || table.build!=='e2057e16bb') return;
    const blocked=new Set([71501,71502,73801,73811,73821,73831,73841,77191].map(id=>'chroma/'+id+'/0'));
    if(Object.values(table.plans).some(plan=>Object.keys(plan).some(key=>blocked.has(key)&&plan[key].length))) return;
  } else {
    if(table.build!=='2211e63b0a' || table.game!=='0.6.341') return;
    // 0.6.351 changed loan lookup. Show the reviewed 0.6.35 measurements
    // with their original labels, leaving replayAvailable tied to the model.
    const chromaUpdate=gameVersion==='0.6.354' && snapshot?.gameVersion===gameVersion &&
      snapshot.build==='94ea9c5723' && snapshot.sha256==='a1d85fb417e219a91033558c1585adf8fa86c87c79a43aa329e50549142d033f';
    const historyOnly=(chromaUpdate || ['0.6.351','0.6.353'].includes(gameVersion)) && table.strict &&
      table.training?.version==='0.6.35' && table.training.build==='4683d5b759' &&
      table.training.sha256==='443c0fff1a1908f1772dc05aaa6326f829a222e74a880a937e21078b7fc48682';
    if(table.game!==gameVersion && !table.localPreview && table.simulator?.version!==gameVersion && !historyOnly) return;
  }
  return table;
}
