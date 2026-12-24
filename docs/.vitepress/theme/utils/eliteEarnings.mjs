import dex from '../../data/pokemon-index.json' with {type:'json'};
import {available} from './winModes.mjs';
import {eliteNight,raidBase} from './eliteBoxGate.mjs';

export const tiers=[1,2,3,4,5];
export const ladders=[...available.elite,...available.league].map(({id,region,mega})=>({
  id,region,kind:typeof id==='string'?'league':mega?'mega':'boss'
}));
const forms=[386,38601,38602,38603];
export function deoxysForm(now){
  const monday=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()-(now.getUTCDay()+6)%7);
  return forms[Math.floor(monday/604800000)%4];
}
export function stageRequest({box,revision,linkTo,night,forme},id,tier){
  return {mode:'elite',quality:'quick',revision,box,night:eliteNight(id,night),context:{simulation:true,linkTo},
    target:{id,tier,...typeof id==='string'&&{encounter:'league'},...id===386&&{forme}}};
}
const items={487:['griseous-orb'],720:['prison-bottle'],649:['burn-drive','douse-drive','shock-drive','chill-drive']};
export function reward({id,kind},tier){
  if(kind==='league')return {kind:'choice',frame:tier===5};
  const item=items[id]?.[tier-1];
  if(item)return {kind:'item',item};
  const mega=kind==='mega';
  if(tier===(mega?3:5))return {kind:'frame'};
  const [main,second]=dex[id].types;
  const type=(tier===3||mega&&tier===5)&&second||main;
  return {kind:'gem',gem:type+':'+(mega?4:3)};
}
export function progressFor(box,row){
  const log=box?.eliteProgress;
  const entry=(row.kind==='league'?log?.leagues:log?.zones)?.[row.id];
  const best=log?entry?.best??0:null;
  const rewards=tiers.map(tier=>{
    const prize=reward(row,tier);
    const result={tier,...prize,state:'unknown'};
    if(!log)return result;
    if(row.kind==='league'){
      const picked=entry?.gems[tier-1];
      if(picked===null)return {...result,state:'pending'};
      if(picked)return {...result,state:'claimed',type:picked};
    }else{
      const got=entry?.got[tier-1];
      // The game honours any earlier grant at a frame tier. At other
      // tiers old and current reward kinds must match to count as paid.
      if(got&&(got===prize.kind||prize.kind==='frame'))return {...result,state:'claimed'};
    }
    return {...result,state:tier<=best?'unknown':'unclaimed'};
  });
  return {best,rewards};
}
export function prerequisite(row,box,owned){
  if(!box)return '';
  const access=box.eliteProgress?.access;
  if(row.kind==='mega'){
    if(access&&!access.regions.includes('kalos'))return 'kalos';
    if(!owned.has(raidBase.get(row.id)))return 'missing';
    return box.eliteProgress&&!box.eliteProgress.zones[row.id]?.captured?'capture':'';
  }
  if(access&&!access.underground)return 'under';
  if(row.kind==='league')return access&&!access.regions.includes(row.region)?'region':'';
  if(row.id===386)return (access?.forms??forms.every(id=>owned.has(id)))?'':'forms';
  return owned.has(row.id)?'':'missing';
}
export const stageKey=(id,tier)=>id+'/'+tier;
export const meets=(plan,threshold)=>!!plan?.selected&&plan.selected.wins*100>=plan.selected.n*threshold;
export function summarize(row,results,threshold){
  const start=row.best??0;
  const stages=row.rewards.map(r=>{
    const plan=results[stageKey(row.id,r.tier)];
    return {...r,plan,pass:meets(plan,threshold)};
  });
  let through=start;
  while(stages[through]?.pass)through++;
  const ready=stages.filter(s=>s.tier>start&&s.tier<=through&&s.state==='unclaimed');
  const pending=stages.filter(s=>s.state==='pending');
  const highest=stages.findLast(s=>s.pass)?.tier??0;
  return {...row,stages,through,ready,pending,done:stages.filter(s=>s.plan).length,
    advance:through>start&&!row.gate,highest,next:stages[through]};
}
// Check the immediately playable tier for each ladder first. Always run
// the others as well. Rank scaling and matchups can change at every tier.
export function stageQueue(rows,results){
  const tasks=[];
  for(const offset of [0,1,2,3,4]){
    for(const {id,best} of rows){
      const tier=((best??0)+offset)%5+1;
      if(!results[stageKey(id,tier)])tasks.push({id,tier});
    }
  }
  return tasks;
}
export function bestPlan(report){
  if(report.reason==='NO_LEGAL_TEAM')return {unavailable:true};
  if(report.status!=='complete'||!report.plans?.length)return null;
  const {order,opening,openingSlots,changes,bans,selected}=report.plans[0];
  const tie=report.tieImpact;
  return {order,opening,openingSlots,changes,bans,selected,
    ...tie&&tie.state!=='stable'&&{tie:{state:tie.state,alternative:tie.alternative}}};
}
