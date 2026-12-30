// Pure selection over one signed stage and one ordered team. No simulated or interpolated rows.
export const goals = [2, 10, 25, 50, 75, 90, 95];
export const cards = [8, 10, 12, 14, 16, 18, 20, null];

export function matchesStudy(study, stage, group, build, version) {
  return version === '0.6.351' && study.version === version && study.build === 'ab134b0fa7' &&
    study.source === '83b5142ebe628dda45643384734d977a80ad3fc483b3b27e8297f84d0e17b07f' &&
    study.audit === '12847be32a070c8d730fa1f6f8662134470fa2fde411d47cdef91dc27f82c35f' &&
    stage === study.stage && group === study.group &&
    build.training && build.measured === study.anchorVersion && build.night === study.night &&
    build.request.team.length === study.roster.length && build.request.team.every((m,i) =>
      m.id === study.roster[i].id && m.shiny && !m.ban.length && !!m.eliteGuest === (i===0));
}

export function candidates(study) {
  return study.configs.map(([card,wins,n,turns,lower,cost,lead,training],index) =>
    ({index,card,wins,n,turns,lower,cost,lead,training}));
}

function compare(a,b) {
  for(let i=0;i<a.cost.length;i++) {
    const delta=a.cost[i]-b.cost[i];
    if(delta) return delta;
  }
  return b.wins*a.n-a.wins*b.n || a.turns*b.wins-b.turns*a.wins || a.index-b.index;
}

export function choose(rows, target, card) {
  const pct=Number(target);
  if(String(target).trim()==='' || !(pct>=0 && pct<=100)) return {status:'invalid'};
  const tested=rows.filter(r=>r.card===card && r.n>0);
  if(!tested.length) return {status:'untested'};
  const passing=tested.filter(r=>100*r.wins>=pct*r.n).sort(compare);
  const info={count:tested.length,passing:passing.length};
  if(!passing.length) {
    const best=tested.reduce((a,b)=>b.wins*a.n>a.wins*b.n?b:a);
    return {...info,status:'below',best};
  }
  const first=passing[0],lower95=passing.find(r=>r.lower>=pct);
  const styles=[{kind:'budget',row:first}];
  const used=r=>styles.some(s=>s.row===r);
  if(lower95 && lower95!==first) styles.push({kind:'lower',row:lower95});
  else {
    const stronger=passing.reduce((a,b)=>b.wins*a.n>a.wins*b.n?b:a);
    if(stronger!==first) styles.push({kind:'higher',row:stronger});
  }
  // Minimum gem count, ties resolved by the original cost order. Do not duplicate an option.
  const fewer=passing.reduce((a,b)=>b.cost[4]<a.cost[4]?b:a);
  if(fewer.cost[4]<first.cost[4] && !used(fewer)) styles.push({kind:'gems',row:fewer});
  return {...info,status:'pass',styles,lower95};
}

// Rechecks never compete with the original point estimates. A card change, a moved
// lead or even a one-block feeding change invalidates the association.
export function recheck(study,row,target) {
  if(row.slot!=null && row.slot!==0) return;
  return study.notes.find(n=>n.goal===Number(target) && n.card===row.card && n.lead===row.lead &&
    JSON.stringify(n.training)===JSON.stringify(row.training));
}

export function details(study,row) {
  const regions=new Map(),gems=new Map(),meals=[];
  const team=row.training.map(([rank,level,shinyBonus,f],i)=>{
    const {id,region,like,hate,tier,types}=study.roster[i],eliteGuest=row.card!==null && i===(row.slot??0);
    const recipe=f===-1?null:study.food[like+'/'+f];
    if(!eliteGuest){
      regions.set(region,Math.max(regions.get(region)??6,shinyBonus));
      if(rank){
        const k=types.join('/');
        if(!gems.has(k))gems.set(k,{types,tier,count:0});
        gems.get(k).count+=rank*(rank+1)/2;
      }
      if(recipe) {
        const steps=[];
        for(const stat of recipe[1]){
          if(steps.at(-1)?.stat===stat)steps.at(-1).count++;
          else steps.push({stat,count:1});
        }
        meals.push({id,like,hate,steps});
      }
    }
    return {id,rank,level,shiny:true,shinyBonus,eliteGuest,ban:[],
      ...recipe?{up:recipe[0],h:hate,feeds:recipe[1].length}:{}};
  });
  const dex=Array.from(regions,([region,pct])=>{
    const total=study.totals[region],start=Math.ceil(total*6/20),need=Math.ceil(total*pct/20);
    return {region,pct,start,need,add:need-start};
  });
  return {team,dex,gems:[...gems.values()],meals};
}
