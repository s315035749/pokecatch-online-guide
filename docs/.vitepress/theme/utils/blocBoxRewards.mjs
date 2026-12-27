import data from '../../data/win-targets.json' with {type:'json'};
import {parkMiller} from './winFloors.mjs';

// Native BlocBoss.TASTE_KEYS, also the weekend distribution order.
export const flavors=['atk','def','spa','spd','spe'];
const ranks=['I','II','III','IV','V','VI','VII','VIII','IX','X'];
// Weekend level and half-rank steps also advance the reward index.
export function blocStageLabel({lv,r},t){
  if(!r)return 'Lv.'+lv;
  const rank=ranks[Math.floor(r)-1]+(r%1?'+':'');
  return t(rank+' 阶','Rank '+rank);
}
export const blocSteps=flavor=>flavor==='all'?data.bloc.weekend:data.bloc.steps;
function hash(text){
  let h=2166136261;
  for(const c of text)h=Math.imul(h^c.charCodeAt(0),16777619);
  return h>>>0;
}

// date is a Paris civil day. The offline calendar has no live DayFile override.
export function blocCalendar(date){
  if(typeof date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(date)||
      !Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)
    throw new RangeError('Invalid bloc date');
  const roll=parkMiller(hash('bloc|'+date)),ids=data.bloc.bosses;
  const id=ids[Math.floor(roll()*ids.length)];
  const weekday=new Date(date).getUTCDay();
  return {date,id,flavor:weekday===0||weekday===6?'all':flavors[Math.floor(roll()*5)]};
}

// Use the next matching rotation, including today, so the selected boss
// and the reward table always describe the same encounter.
export function nextBlocDay(date,id){
  const start=Date.parse(date);
  for(let i=0;i<=366;i++){
    const day=blocCalendar(new Date(start+i*86400000).toISOString().slice(0,10));
    if(day.id===id)return day;
  }
  return null;
}

export function lootTable({flavor,date}){
  const mixed=flavor==='all',steps=blocSteps(flavor);
  const colors=Object.fromEntries(flavors.map(f=>[f,0]));
  // Manual mixed runs have no date-based starting color. Average all five offsets.
  const average=mixed&&date===undefined;
  let rainbow=0,blocks=0,cursor=mixed&&!average?hash('blocall|'+date)%5:0;
  return steps.map(({g,rb},stage)=>{
    blocks+=g;
    if(average)for(const f of flavors)colors[f]=blocks/flavors.length;
    else for(let i=0;i<g;i++)colors[mixed?flavors[cursor++%5]:flavor]++;
    rainbow+=rb;
    return {stage,colors:{...colors},rainbow,blocks};
  });
}

// Counts are terminal stages, including stage zero and the last (capped) boss.
export function rewards(table,{counts,n,avgDamage,avgTurns,first,last}){
  const rows=table.map(r=>({...r,hits:counts[r.stage]??0}));
  const mean=f=>rows.reduce((sum,r)=>sum+r.hits*f(r),0)/n;
  const blocks=mean(r=>r.blocks),rainbow=mean(r=>r.rainbow);
  const se=(key,x)=>n>1?Math.sqrt(mean(r=>(r[key]-x)**2)/(n-1)):null;
  let left=n;
  const reach=rows.map(row=>{
    const probability=left/n;
    left-=row.hits;
    return probability;
  });
  return {n,first,last,counts,blocks,rainbow,reach,avgDamage,avgTurns,
    colors:Object.fromEntries(flavors.map(f=>[f,mean(r=>r.colors[f])])),
    se:{blocks:se('blocks',blocks),rainbow:se('rainbow',rainbow)}};
}

// Prioritize scarce rainbow, then ordinary yield. Break ties on the chance
// of reaching higher rewards. Never compress different colors into a price.
export function byReward(a,b){
  const diff=b.rainbow-a.rainbow||b.blocks-a.blocks;
  if(diff)return diff;
  for(let i=a.reach.length-1;i>0;i--)if(b.reach[i]!==a.reach[i])return b.reach[i]-a.reach[i];
  return 0;
}

export function gain(before,after){
  return {rainbow:after.rainbow-before.rainbow,blocks:after.blocks-before.blocks,
    colors:Object.fromEntries(flavors.map(f=>[f,after.colors[f]-before.colors[f]])),
    reach:after.reach.map((x,i)=>x-before.reach[i]),damage:after.avgDamage-before.avgDamage};
}

export function improved(before,after,key){
  return after[key]>before[key]&&after.rainbow>=before.rainbow&&
    flavors.every(f=>after.colors[f]>=before.colors[f]);
}

// Paired batches share seeds. B1 keeps marginal histograms only. Use the
// conservative sum of standard errors as a noise guard, not a paired CI.
export function confirmEdit(screen,baseline,adjusted){
  const diff=gain(baseline,adjusted);
  const key=['rainbow','blocks'].find(k=>improved(screen.baseline,screen.adjusted,k)&&
    improved(baseline,adjusted,k)&&diff[k]>1.96*(baseline.se[k]+adjusted.se[k]));
  return {accepted:!!key,metric:key??null,diff};
}
