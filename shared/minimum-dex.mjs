// One measured regional requirement for each team's fixed per-member rank and taste.
// Sort the member tuples, never the battle lineup. A different order cannot bring
// back a higher bonus. Never splice minima from separate battles.
export function trainingKey(squad,v) {
  const ids=v.orderIds??squad.ids;
  return JSON.stringify(ids.map((id,i)=>{
    const b=v.monBuilds[i];return [id,b.r,b.t,b.fixed??null];
  }).sort((a,b)=>a[0]-b[0] || a[1]-b[1] || a[2]-b[2] || JSON.stringify(a[3]).localeCompare(JSON.stringify(b[3]))));
}
export function dexOrder(req,sizes) {
  const tiers=Object.entries(req??{});
  let max=0,sum=0,need=0;
  for(const [region,pct] of tiers) {
    if(!Number.isInteger(pct)||pct<10||pct>100||pct%10!==0||!Number.isInteger(sizes[region])||sizes[region]<=0)throw Error('Bad region or shiny dex tier: '+region);
    max=Math.max(max,pct);sum+=pct;need+=Math.ceil(sizes[region]*pct/100);
  }
  return [max,sum,need];
}
export function compareDex(a,b) {
  return a[0]-b[0] || a[1]-b[1] || a[2]-b[2];
}
export function compareMeasured(a,b,sizes) {
  return compareDex(dexOrder(a.shinyDexReqs,sizes),dexOrder(b.shinyDexReqs,sizes)) ||
    a.costScore-b.costScore || (b.dexCheck?.wins??0)-(a.dexCheck?.wins??0) || b.winRate-a.winRate ||
    a.avgSteps-b.avgSteps || a.variantIdx-b.variantIdx;
}
export function onlyMinimum(sq,rows,sizes) {
  const groups=new Map();
  for(const v of rows){
    const key=trainingKey(sq,v);
    const list=groups.get(key)??[];
    list.push(v);groups.set(key,list);
  }
  const selected=new Set();
  for(const group of groups.values()) {
    const plain=group.filter(v=>!v.monBuilds.some(b=>b.s));
    if(plain.length){for(const v of plain)selected.add(v);continue;}
    selected.add(group.reduce((a,b)=>compareMeasured(a,b,sizes)<=0?a:b));
  }
  return rows.filter(v=>selected.has(v));
}
