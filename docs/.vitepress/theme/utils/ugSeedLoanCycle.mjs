import {formRoster} from './ugSeedArceus.mjs';
import {available} from './winModes.mjs';
import {rateLoan} from './undergroundBoxCandidates.mjs';
import {normalizeGoal} from './undergroundBoxGoals.mjs';
import {guestTemplates,withGuest} from './ugSeedPlanner.mjs';
import {stateRows,initialTeams,credited,aggregate,select,materialize} from './ugSeedSearch.mjs';
import {readWave} from './ugSeedUi.mjs';

const dayMs=86400000;
// Fixed independently of the display count. One bounded pass per borrowed
// position, never the Cartesian product of menus or a new wave search.
const shortlistSize=16;
const eligible=t=>t.loan && t.borrowTier!=null && /^assumed_\d+$/.test(t.loan.owner);
const guestSlot=group=>group.team.findIndex(m=>m.source==='loan');
const requireChoice=ok=>{if(!ok)throw new RangeError('INVALID_LOAN_CHOICE');};

function nominees(input,group,ratings,reserved){
  const {theme,loan}=group.trip,position=guestSlot(group);
  const sorted=ratings.slice().sort((a,b)=>b.scores[theme]-a.scores[theme]||a.m.id-b.m.id);
  const ids=new Set([loan.id]),choices=[];
  for(const {m} of sorted){
    if(ids.has(m.id))continue;
    const choice=withGuest(input,group,m,position);
    if(!choice||reserved.has(choice.team[position].key))continue;
    ids.add(m.id);
    choices.push(choice);
    if(choices.length===shortlistSize)break;
  }
  return choices;
}

// Bind dispatch identity only. Never consume the old travel, reward, or
// plate fields of a clicked card. The preceding choices may have changed.
const identity=t=>JSON.stringify([t.slot,t.theme,t.fromFloor,t.order,t.bans,
  t.borrowTier,t.loan,t.loanShinyBonus,t.seedResult?.n]);

function resolveChoices(input,groups,selected){
  requireChoice(Array.isArray(selected)&&selected.length===groups.length&&selected.every(Boolean));
  const changed=selected.filter((t,i)=>t.loan?.id!==groups[i].trip.loan?.id);
  const offers=changed.length?guestTemplates(input,m=>changed.some(t=>
    t.loan?.id===m.id&&t.loan.shiny===m.shiny)):[];
  return groups.map((group,i)=>{
    const {trip}=group,choice=selected[i];
    requireChoice(!choice.protected&&(choice.dispatchOrder??i)===i);
    if(identity(choice)===identity(trip))return trip;
    requireChoice(eligible(trip)&&choice.loan&&trip.loan.id!==choice.loan.id);
    const member=offers.find(m=>m.id===choice.loan.id&&m.shiny===choice.loan.shiny);
    const next=member&&withGuest(input,group,member,guestSlot(group));
    requireChoice(next&&identity(next.trip)===identity(choice));
    return next.trip;
  });
}

export async function seedLoanCycle(input,{predict,onProgress,cancelled}){
  const {box,revision,seed,shown,used,sent,plates,priorLoans=[],elapsedMs=0,
    borrowTier,friendship,night=false,focus='stones',loanCycle:{base,count,selected}}=input;
  const stats={predictCalls:0,overTime:0};
  const check=()=>{
    if(cancelled?.())throw new DOMException('Aborted','AbortError');
  };
  check();
  requireChoice(Array.isArray(base)&&base.length>0&&base.length<=4);
  const menus=base.map(()=>[]);
  if(selected===undefined){
    requireChoice([0,1,3,5,10].includes(count));
    if(!count||borrowTier==null||!base.some(eligible))return {menus,stats};
  }else requireChoice(borrowTier!=null&&base.some(eligible));
  const rows=stateRows(seed,shown,used,plates,sent,base.length);
  requireChoice(Number.isSafeInteger(elapsedMs)&&elapsedMs>=0&&base.every((t,i)=>
    (t.dispatchOrder??i)===i&&t.seedResult?.n===rows[i].n&&(!t.loan||t.borrowTier===borrowTier)));
  const state={sent,shown,used,plates,guests:priorLoans,elapsed:elapsedMs,pending:[]};
  const teams=trips=>initialTeams(box,revision,trips,shown,used,friendship,priorLoans);
  const groups=teams(base);
  const roster=formRoster(box);
  readWave(input,state,{trips:base});
  const goal=normalizeGoal(input.goal??{stones:[3,4],candy:true});
  async function quote(group,held){
    check();
    const {index,team,trip:{slot,theme,fromFloor,loan}}=group;
    const row=rows[index],points=loan?friendship:0;
    stats.predictCalls++;
    const raw=await predict({row,theme,fromFloor,team,...roster(team),plates:[...held],night,friendship:points});
    check();
    return {group,slot,theme,result:credited(raw,row.n,points,held)};
  }

  const held=[...plates],start=elapsedMs/60000;
  if(selected!==undefined){
    // Rebind the selected loans from the eligible pool. Check the whole
    // physical assignment before spending any calls on the fixed sequence.
    const ordered=teams(resolveChoices(input,groups,selected)),legs=[];
    for(const group of ordered){
      const leg=await quote(group,held);
      held.push(...leg.result.plates);
      legs.push(leg);
      onProgress?.({done:legs.length,total:ordered.length});
    }
    check();
    const plan=aggregate(legs,goal);
    if(elapsedMs+plan.ms>=dayMs)throw new RangeError('DAY_LIMIT');
    const trips=materialize(plan,start);
    readWave(input,state,{trips});
    return {trips,stats};
  }

  const active=base.filter(eligible);
  const caves=available.underground.filter(c=>active.some(t=>t.theme===c.id));
  const ratings=guestTemplates(input).map(m=>rateLoan(m,caves));
  const reserved=new Set(priorLoans.map(m=>'loan:'+revision+':'+m.owner+':'+m.key));
  for(const trip of active)reserved.add(trip.order.find(k=>k.startsWith('loan:')));
  const choices=groups.map(group=>eligible(group.trip)?nominees(input,group,ratings,reserved):[]);
  const total=choices.reduce((n,list)=>n+list.length,0);
  onProgress?.({done:0,total});
  for(const [i,options] of choices.entries()){
    // Each menu sees the original prefix only. Every combination is repriced
    // on selection, even when the user cycles back to the primary team.
    const plans=[];
    for(const group of options){
      const leg=await quote(group,held);
      if(elapsedMs+leg.result.ms<dayMs)plans.push(aggregate([leg],goal));
      else stats.overTime++;
      onProgress?.({done:stats.predictCalls,total});
    }
    const otherMs=Math.max(0,...base.filter((_,j)=>j!==i).map(t=>t.seedResult.ms));
    while(plans.length&&menus[i].length<count){
      const next=select(plans,goal,focus);
      plans.splice(plans.indexOf(next),1);
      const [trip]=materialize({...next,ms:Math.max(otherMs,next.ms)},start);
      menus[i].push({...trip,dispatchOrder:i});
    }
    held.push(...base[i].seedResult.plates);
  }
  check();
  return {menus,stats};
}
