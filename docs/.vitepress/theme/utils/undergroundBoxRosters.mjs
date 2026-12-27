// A template can be supplied again by another eligible individual. Only
// actual individuals occupy a slot in the conflict set. Refreshed real
// listings may have more distinct offers than remaining daily credits.
export const resources=row=>row.resources??row.order;
export const quotaFull=(row,selected)=>row.quota&&selected.filter(t=>
  t.quota?.owner===row.quota.owner).length>=row.quota.limit;

// Select complete, disjoint rosters. A high individual score can be a poor
// trade if that team consumes members needed by several other caves.
export function bestRoster(rows,count,caps,budget,accept){
  const frequency=new Map();
  for(const row of rows)for(const key of resources(row))
    frequency.set(key,(frequency.get(key)??0)+1);
  // Every row belongs to one group sharing a member. At most one row per
  // group can be used, so the best scores in distinct groups bound the rest.
  const choices=rows.filter(t=>caps[t.theme]).sort((a,b)=>b.eq-a.eq||a.minutes-b.minutes)
    .map(row=>({row,group:resources(row).reduce((a,b)=>frequency.get(a)>frequency.get(b)?a:b)}));
  const selected=[],used={},groups=new Set();
  let expanded=0,pruned=0,score=-Infinity,best;
  function search(pool,left,total){
    expanded++;
    if(!left){
      if(total<=score)return;
      const result=accept(selected);
      if(result){score=total;best=result;}
      return;
    }
    let bound=total;
    groups.clear();
    for(const {row,group} of pool){
      if(groups.has(group))continue;
      groups.add(group);
      bound+=row.eq;
      if(groups.size===left)break;
    }
    if(groups.size<left||bound<=score){pruned++;return;}
    for(let i=0;i<=pool.length-left&&expanded<budget;i++){
      const {row}=pool[i],k=row.theme;
      if(total+row.eq*left<=score)break;
      if(quotaFull(row,selected))continue;
      selected.push(row);
      used[k]=(used[k]??0)+1;
      const next=[];
      if(left>1)for(let j=i+1;j<pool.length;j++){
        const candidate=pool[j].row;
        if(candidate.theme===k&&used[k]===caps[k])continue;
        if(!resources(candidate).some(id=>resources(row).includes(id)))next.push(pool[j]);
      }
      search(next,left-1,total+row.eq);
      used[k]--;
      selected.pop();
    }
  }
  search(choices,count,0);
  return {best,expanded,pruned,limited:expanded>=budget};
}

// Only compare rows with interchangeable occupancy. A shorter, lower-paying
// row can reduce a wave's collection time enough to unlock another departure.
// Keep the exact floor and order; no interpolation between alternatives.
function fronts(rows,keys){
  const groups=new Map();
  for(const row of rows){
    const key=JSON.stringify([row.theme,[...keys(row)].sort(),row.quota?.owner,row.quota?.limit]);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(row);
  }
  return [...groups.values()].map(group=>{
    let time=Infinity;
    return group.sort((a,b)=>b.eq-a.eq||a.minutes-b.minutes).filter(row=>{
      if(row.minutes>=time)return false;
      time=row.minutes;
      return true;
    });
  });
}

// Anonymous guest templates share a capacity profile when they use the
// same owners. Real guest UIDs and remaining lender credits are resources.
export const waveFrontier=rows=>fronts(rows,resources).flat();

export function shortlistRosters(rows,profiles,count,budget,diversify){
  const groups=fronts(rows,t=>t.order);
  const pool=groups.map(g=>g[0]),anchors=new Set();
  let expanded=0,pruned=0,limited=false;
  function pick(caps,allowed){
    const found=bestRoster(pool,count,caps,budget,team=>allowed(team)&&team.slice());
    for(const row of found.best??[])anchors.add(row);
    expanded+=found.expanded;pruned+=found.pruned;limited||=found.limited;
  }
  pick(profiles.caps,team=>profiles.visits(team));
  pick(profiles.quickCaps,team=>profiles.visits(team)===profiles.minimum);
  if(diversify){
    // Retain substitutes from a balanced packing even when that particular
    // packing cannot be dispatched as-is. Only verified rows get scheduled.
    const cap=Math.ceil(count/profiles.slots);
    pick(Object.fromEntries(Object.keys(profiles.caps).map(k=>[k,Math.min(cap,profiles.caps[k])])),()=>true);
  }
  const finalists=groups.filter(g=>anchors.has(g[0])).flat();
  return {anchors:[...anchors],finalists,expanded,pruned,limited};
}
