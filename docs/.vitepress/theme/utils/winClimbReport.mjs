import targets from '../../data/win-targets.json' with {type:'json'};
import {factoryRewards,towerFloor} from './winFloors.mjs';

const rewards=factoryRewards();

// The weekly best and the last paid milestone are independent in Tower.cleared.
// Box does not store either. Forecasts assume earlier floors have been paid.
export function towerBP(last,{fromFloor=1,date,best=fromFloor-1,paid=best}={}){
  const {bossEvery,bp,bossBp}=targets.tower;
  const steps=f=>Math.floor(f/bossEvery);
  const base=Math.max(fromFloor-1,best);
  let earned=Math.max(0,last-base)*bp+Math.max(0,steps(last)-steps(base))*bossBp;
  if(last>=fromFloor&&(!date||date>='2026-11-09')){
    for(let i=steps(paid)+1;i<=steps(last);i++)earned+=i*(i*bossEvery>=110?20:15);
  }
  return earned;
}

function scheduledSummary(input,depth,floors,count,{failures,bossExits}){
  const {tower,candy}=targets;
  const factory=input.mode==='candy';
  const threshold=Math.max(depth.median,input.fromFloor);
  const rareStep=factory&&rewards.find(([floor,rare])=>floor>=threshold&&rare);
  const milestone=factory?rareStep?.[0]??depth.limit:Math.ceil(threshold/tower.bossEvery)*tower.bossEvery;
  const losses=Object.entries(failures).map(([key,n])=>[Number(key.slice(1)),n]);
  let special=0;
  for(const [stop,n] of losses){
    if(factory?(stop+1)%candy.reward===0:stop%tower.bossEvery===0)special+=n;
  }
  // Level-locked runs did not enter the next battle.
  const stops=losses.sort(([a,x],[b,y])=>y-x||a-b).slice(0,3).map(([floor,n])=>({
    floor,n,entered:count(x=>x>=floor)+n,
    theme:factory?undefined:towerFloor(floor,input.date).theme
  }));
  const info={milestone,special,stops};
  if(factory){
    let rare=0,xl=0,big=0;
    for(const [floor,sb,small,large] of rewards){
      if(floor<input.fromFloor)continue;
      if(floor>depth.best)break;
      const claims=count(x=>x>=floor);
      rare+=sb*claims;xl+=small*claims;big+=large*claims;
    }
    return {...info,rareStep:!!rareStep,rare:rare/floors.length,xl:xl/floors.length,big:big/floors.length};
  }
  const previous=input.fromFloor-1;
  const crossed=floors.reduce((sum,x)=>sum+Math.floor(x/tower.bossEvery)-Math.floor(previous/tower.bossEvery),0);
  const bp=floors.reduce((sum,x)=>sum+towerBP(x,input),0)/floors.length;
  return {...info,bosses:(crossed-bossExits)/floors.length,bp};
}

function battleSummary(input,group,result,review,fullHp,fightsSinceHeal){
  const {floor,guard,team}=group;
  const {entryHp,missedActions,active,slots,misses,allyCrits,foeCrits,enemies}=review;
  const common={floor,turns:result.turns,partyHp:entryHp/(review.fullHp??fullHp),fightsSinceHeal,missedActions};
  if(input.mode==='underground'){
    return {...common,id:team[0].id,guard,foeHp:result.loss.hp/result.loss.mon.max};
  }
  const remaining=enemies.filter(m=>m.hp>0);
  return {...common,active,slots,misses,allyCrits,foeCrits,statuses:review.statuses,
    stalled:review.finish?.cause==='stall'||review.finish?.cause==='limit',
    remaining:remaining.length,teamSize:team.length,
    theme:input.mode==='tower'?towerFloor(floor,input.date).theme:undefined};
}

// Keep the batch in trial order. Replay only the first run at each extreme,
// so ties are deterministic and no full combat logs cross the worker boundary.
export function climbReport(input,depth,floors,stats,allies,replay){
  const {guardLosses}=stats;
  const count=matches=>floors.reduce((sum,floor)=>sum+Number(matches(floor)),0);
  const fullHp=allies.reduce((n,a)=>n+a.max,0);
  const underground=input.mode==='underground';
  const guards=Object.entries(guardLosses).map(([id,n])=>({id:Number(id),n})).sort((a,b)=>b.n-a.n);
  const step=targets.underground.guard;
  const info=underground?{
    milestone:Math.min(depth.limit,Math.ceil(Math.max(input.fromFloor,depth.median)/step)*step),
    guards,guardDefeats:guards.reduce((sum,g)=>sum+g.n,0)
  }:scheduledSummary(input,depth,floors,count,stats);

  function example(cleared,compare){
    const trial=floors.indexOf(cleared);
    let end,crossing,guardWins=0,topGuardWins=0;
    let fightsSinceHeal=0;
    const result=replay(trial,(group,outcome,review)=>{
      const {floor,guard,team}=group;
      if(group.heal)fightsSinceHeal=0;
      if(guard&&!outcome.loss&&!outcome.exited){
        guardWins++;
        if(team[0].id===guards[0]?.id)topGuardWins++;
      }
      if(outcome.loss)end=battleSummary(input,group,outcome,review,fullHp,fightsSinceHeal);
      if(compare&&floor===compare.floor){
        if(underground){
          crossing??={floor,battles:0,turns:0};
          crossing.battles++;
          crossing.turns+=outcome.turns;
          if(guard)crossing.guard=team[0].id;
        }else crossing=battleSummary(input,group,outcome,review,fullHp,fightsSinceHeal);
      }
      fightsSinceHeal++;
    });
    if(input.fromFloor-1+result.stage!==cleared)throw Error('Climb replay mismatch');
    const run={trial:trial+1,cleared,ties:count(x=>x===cleared),end,crossing};
    if(underground)return {...run,guardWins,topGuardWins};
    if(input.mode==='candy'){
      const earned=rewards.filter(([f])=>f>=input.fromFloor&&f<=cleared);
      return {...run,claims:earned.length,rare:earned.reduce((sum,[,sb])=>sum+sb,0)};
    }
    const {bossEvery}=targets.tower;
    const bosses=Math.floor(cleared/bossEvery)-Math.floor((input.fromFloor-1)/bossEvery)-result.bossExits;
    return {...run,levelStop:result.levelStop,bosses,exits:result.exits,bp:towerBP(cleared,input)};
  }
  const lowest=example(depth.lowest);
  return {
    ...info,typical:count(x=>x>=depth.low&&x<=depth.high),passed:count(x=>x>=info.milestone),
    lowest,highest:depth.lowest===depth.best?null:example(depth.best,lowest.end)
  };
}
