// Display only. Keep the selector's exact tiers, option order and initial build intact.
export function winBand({wins,n}) {
  const score=100*wins;
  return score>=80*n ? 3 : score>=50*n ? 2 : score>=20*n ? 1 : 0;
}

const rate=(a,b)=>a.wins*b.n-b.wins*a.n;
const starting=row=>row.request.team.every(m=>m.shinyBonus===(m.eliteGuest?8:6));
const priced=row=>row.cost?.length===7 && row.cost.every(Number.isFinite);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

function prefer(row,other) {
  const start=starting(row);
  if(start!==starting(other))return start;
  // An unknown price never beats a known one on cost. Keep input order if both are unknown.
  if(!priced(row))return false;
  if(!priced(other))return true;
  for(const [i,value] of row.cost.entries()){
    if(value!==other.cost[i])return value<other.cost[i];
  }
  return rate(row,other)>0;
}

// Within one roster path, the six slots, version and loan role are fixed.
// A lead can change with training. Use the recorded lead of each actual result.
export function canRaise(a,b) {
  if(rate(a,b)>=0 || !priced(a) || !priced(b) || a.lead==null || b.lead==null ||
    a.measured!==b.measured || a.night!==b.night || !!a.planningOnly!==!!b.planningOnly ||
    !same(a.requirements,b.requirements))return false;
  let raised=false;
  for(const [i,m] of a.request.team.entries()){
    const n=b.request.team[i];
    if(m.id!==n.id || m.shiny!==n.shiny || !!m.eliteGuest!==!!n.eliteGuest ||
      m.level!==100 || n.level!==100 || !same(m.ban,n.ban))return false;
    if(m.eliteGuest){
      if(!same(m,n))return false;
      continue;
    }
    // The roster is fixed, so every owned region is checked in its original slots.
    if(m.rank>n.rank || m.shinyBonus>n.shinyBonus)return false;
    if(m.rank<n.rank || m.shinyBonus<n.shinyBonus)raised=true;
    if((m.taste&&!m.up) || (n.taste&&!n.up))return false;
    if(m.up && (!n.up || m.h!==n.h || m.feeds>n.feeds ||
      Object.keys(m.up).some(k=>!(k in n.up) || m.up[k]>n.up[k])))return false;
    if(Object.keys(n.up??{}).some(k=>(m.up?.[k]??0)<n.up[k]))raised=true;
  }
  return raised;
}

// Prefer longer chains, then more same-rate choices, then the further endpoint.
// Tiers arrive in exact ascending order (descending below the initial build).
function better(a,b) {
  return a.points.length-b.points.length || a.ties-b.ties;
}

function extend(anchor,ordered,reverse=false) {
  const paths=[{points:[anchor],ties:0}];
  for(const point of ordered){
    let best;
    for(const path of paths){
      const last=path.points.at(-1).build;
      if(!(reverse?canRaise(point.build,last):canRaise(last,point.build)))continue;
      if(!best || better(path,best)>=0)best=path;
    }
    if(best)paths.push({points:[...best.points,point],ties:best.ties+Number(point.tier.options.length>1)});
  }
  return paths.reduce((a,b)=>better(b,a)>=0?b:a).points.slice(1);
}

function spread(chain,anchor) {
  if(chain.length<=5)return chain;
  const keep=new Set([chain[0],anchor,chain.at(-1)]);
  // Fill the widest remaining gaps. Distances are compared before rounding.
  while(keep.size<5){
    let best,gap=-1;
    for(const p of chain){
      if(keep.has(p))continue;
      const distance=Math.min(...Array.from(keep,q=>Math.abs(rate(p.tier,q.tier))/(p.tier.n*q.tier.n)));
      if(distance>gap){best=p;gap=distance}
    }
    keep.add(best);
  }
  return chain.filter(p=>keep.has(p));
}

export function winBands({tiers,initial}) {
  const bands=[[],[],[],[]];
  for(const tier of tiers){
    for(const build of tier.options)bands[winBand(tier)].push({tier,build});
  }
  return bands.flatMap((points,index)=>{
    if(!points.length)return [];
    const pinned=points.find(p=>p.build===initial.options[0]);
    const anchor=pinned??points.reduce((a,b)=>prefer(b.build,a.build)?b:a);
    const higher=extend(anchor,points.filter(p=>rate(p.tier,anchor.tier)>0));
    const lower=pinned?extend(anchor,points.filter(p=>rate(p.tier,anchor.tier)<0).reverse(),true):[];
    const chain=[...higher.reverse(),anchor,...lower];
    return [{index,anchor,points:spread(chain,anchor)}];
  });
}
