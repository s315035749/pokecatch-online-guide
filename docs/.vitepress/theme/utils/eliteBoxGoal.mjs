import {captureClock} from './captureClock.mjs';
import {expectedWinSeconds} from './eliteBoxRanking.mjs';
import {eliteSource} from './eliteBoxStages.mjs';

export const eliteGoals=['rate','time','capture'];
// Encounter metadata defines the four preceding fights. A particular
// chapter's wild pool (or a missing row) cannot change that requirement.
export const bossOnlyZone=target=>target?.encounter==='zone'&&target.tier===0&&
  eliteSource.approach.includes(target.id??target.target);
export const captureStage=target=>target?.tier===0&&['chroma','mega','zone','roam'].includes(target.encounter);

// A capture clock is conditional on being able to throw. A compact Box
// cannot tell us the live rotation, ball inventory or failed-throw counter.
export function captureAccess(target,box){
  if(!captureStage(target))return 'no-throw';
  const id=target.forme??target.id;
  if(target.encounter==='mega'&&box?.eliteProgress?.zones?.[id]?.captured)return 'caught';
  // Shiny Dex registration is not the per-encounter cx/cxf catch flag.
  if(target.encounter==='zone'&&(box?.dexDisplay?.caught?.includes(id)||box?.mons?.some(m=>m.id===id)))return 'caught';
  if(target.encounter==='roam')return 'roaming';
  if(bossOnlyZone(target))return 'approach';
  return '';
}

export function objectiveSeconds(goal,condition,stats){
  if(goal==='rate')return null;
  const win=expectedWinSeconds(stats);
  if(win==null)return null;
  if(goal==='time')return win;
  if(goal!=='capture'||bossOnlyZone(condition))return null;
  const {n,wins,steps,avgSteps,directDefeats}=stats;
  if(directDefeats!=null&&(!Number.isInteger(directDefeats)||directDefeats<0||directDefeats>n-wins))return null;
  const clock=captureClock(condition,{...stats,rate:wins/n,avgSteps:steps==null?avgSteps:steps/n},
    {speed:4,misses:condition.misses??0});
  return clock.status==='continuous'&&Number.isFinite(clock.expectedSeconds)?clock.expectedSeconds:null;
}

// Negative means a is better. A missing time never beats a measured time.
// Damage is only a search hint for zero-win pilots, not a time estimate.
export function objectiveOrder(goal,condition,a,b){
  if(goal!=='rate'){
    const x=objectiveSeconds(goal,condition,a),y=objectiveSeconds(goal,condition,b);
    if(x!==y)return (x??Infinity)-(y??Infinity);
    if(x==null&&(a.wins||b.wins))return 0;
  }
  const rate=b.wins*a.n-a.wins*b.n;
  if(rate)return rate;
  if(!a.wins)return (b.avgDamage??b.damage/b.n)-(a.avgDamage??a.damage/a.n);
  return (a.avgWinTurns??a.winTurns/a.wins)-(b.avgWinTurns??b.winTurns/b.wins);
}

// Only compare elapsed times within a phase. A change must also win the
// independent verification; win-rate intervals are not intervals for time.
export function faster(goal,condition,a,b){
  const x=objectiveSeconds(goal,condition,a),y=objectiveSeconds(goal,condition,b);
  return x!=null&&(b.wins===0||y!=null&&x<y);
}

// Reserve one place for every feasible size, then fill by objective.
// No party is created, padded or shortened during selection.
export function retainSizes(rows,limit,compare){
  const best=new Map(),sorted=rows.toSorted(compare);
  for(const row of sorted)if(!best.has(row.order.length))best.set(row.order.length,row);
  const picked=new Set(best.values());
  return [...picked,...sorted.filter(r=>!picked.has(r))].slice(0,limit);
}
