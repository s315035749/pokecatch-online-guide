import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {fight} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {factoryRewards,randomStream} from '../docs/.vitepress/theme/utils/winFloors.mjs';
import {prepare,simulate} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {towerBP,climbReport} from '../docs/.vitepress/theme/utils/winClimbReport.mjs';
import data from '../docs/.vitepress/data/win-targets.json' with {type:'json'};

const solo={...defaultMember(64602),rank:5};
const floodedTeam=[[598,4,8],[64601,1,0],[103,5,12]].map(([id,rank,shinyBonus])=>({
  ...defaultMember(id),rank,shiny:!!shinyBonus,shinyBonus
}));
const climb={mode:'underground',target:'flooded',date:'2026-12-21',seed:1260000,runs:100,night:false,team:[solo],fromFloor:1};

test('Tower cancels a pending action when a switched ally returns in the same round',()=>{
  // Chrome 159 and the game VM agree in both playback orders. In round 3,
  // Parasect on F55 and Spiritomb on F56 leave before acting, then re-enter.
  const team=[248,94,212,47,442,130,445,149].map(id=>defaultMember(id));
  const q={mode:'tower',target:'normal',date:'2026-12-21',night:false,fromFloor:51,autoSwitch:true,team};
  for(const [seed,last,bp] of [[951022,54,20],[951027,56,30]]){
    const result=fight(prepare({...q,seed}),randomStream(seed));
    const floor=q.fromFloor-1+result.stage;
    assert.deepEqual([floor,towerBP(floor,q),result.exits],[last,bp,0],String(seed));
  }
});

test('Factory rewards use actual clears, including reward-only floors and changes in candy size',()=>{
  const rewards=factoryRewards();
  const q={...climb,mode:'candy',target:'fire',seed:2026};
  const r=simulate(q),report=r.scheduled;
  const last=Object.entries(r.failures).flatMap(([key,n])=>Array(n).fill(Number(key.slice(1))-1));
  assert.equal(last.length,r.n);
  assert.ok(last.every(x=>(x+1)%5!==0));
  assert.equal(report.special,last.filter(x=>x%5===3).length);
  assert.deepEqual(rewards.filter(([floor])=>[5,10,25,30,40,50].includes(floor)),
    [[5,0,8,0],[10,5,9,0],[25,0,13,0],[30,5,0,4],[40,0,0,4],[50,5,0,5]]);
  const mean=f=>last.reduce((sum,x)=>sum+f(x),0)/r.n;
  assert.equal(report.rare,mean(x=>5*([10,20,30].filter(n=>n<=x).length+Math.max(0,Math.floor((x-30)/20)))));
  assert.equal(report.xl,mean(x=>[0,8,17,27,38,51][Math.min(5,Math.floor(x/5))]));
  assert.equal(report.big,mean(x=>rewards.reduce((s,[f,,,n])=>s+(f<=x?n:0),0)));
  assert.equal(report.passed,last.filter(x=>x>=report.milestone).length);
  assert.ok(rewards.some(([f,sb])=>f===report.milestone&&sb));
  assert.equal(report.highest.claims,Math.floor(r.depth.best/5));
  assert.equal(simulate({...q,toFloor:10}).scheduled,undefined);
});

test('Tower reports use weekly boss floors, first-clear BP and actual entrants for each loss rate',()=>{
  const q={...climb,mode:'tower',target:'normal',seed:2026};
  const r=simulate(q),report=r.scheduled;
  const last=Object.entries(r.failures).flatMap(([key,n])=>Array(n).fill(Number(key.slice(1))-1));
  assert.equal(report.milestone%10,0);
  assert.equal(report.special,last.filter(x=>(x+1)%10===0).length);
  const points=last.reduce((sum,x)=>sum+towerBP(x),0);
  assert.ok(Math.abs(report.bp-points/r.n)<1e-8);
  const {highest,lowest}=report;
  assert.equal(highest.crossing.floor,lowest.end.floor);
  assert.deepEqual(highest.crossing.theme,lowest.end.theme);
  assert.equal(highest.crossing.remaining,0);
  assert.ok(lowest.end.remaining>0);
  assert.equal(highest.bp,towerBP(highest.cleared));
  for(const stop of report.stops){
    assert.equal(stop.n,r.failures['#'+stop.floor]);
    assert.equal(stop.entered,last.filter(f=>f>=stop.floor-1).length);
    assert.equal(stop.theme.length,2);
  }
  const weak=simulate({...q,team:[defaultMember(1,1)]});
  assert.equal(weak.scheduled.highest,null);
  assert.equal(weak.scheduled.bp,0);
  assert.equal(weak.levelStops,100);
  assert.equal(weak.depth.reached,0);
  assert.deepEqual(weak.scheduled.stops,[]);
  assert.equal(weak.scheduled.lowest.levelStop,1);
  assert.equal(weak.avgTurns,0);
});

test('Tower pays each new floor and each ten-floor milestone only once per UTC week',()=>{
  assert.deepEqual([10,100,110,193,205].map(x=>towerBP(x)),[85,1525,1815,4870,5350]);
  assert.equal(towerBP(10,{date:'2026-11-08'}),70);
  assert.equal(towerBP(10,{best:10}),0);
  assert.equal(towerBP(11,{best:10}),5);
  assert.equal(towerBP(10,{best:10,paid:9}),15);
  assert.equal(towerBP(205,{best:193}),480);
  assert.equal(towerBP(193,{fromFloor:190}),420);
});

test('A lost Tower stalemate pays no BP and preserves the stall in the replay',()=>{
  const input={...climb,mode:'tower',fromFloor:10};
  const depth={median:9,best:9,lowest:9,low:9,high:9};
  const run={stage:0,exits:0,bossExits:0};
  const report=climbReport(input,depth,[9],{...run,failures:{'#10':1},guardLosses:{}},[],(_,observe)=>{
    observe({floor:10,team:[{}]},{loss:{},turns:9},{fullHp:1,entryHp:1,enemies:[{hp:1}],finish:{cause:'stall'}});
    return run;
  });
  assert.deepEqual([report.bp,report.bosses,report.passed],[0,0,0]);
  assert.deepEqual([report.lowest.bp,report.lowest.end.floor,report.lowest.end.stalled],[0,10,true]);
});

test('Last cleared floor excludes the failed encounter even when starting above 1',()=>{
  assert.deepEqual(data.underground.starts,[1,25,50,75,100,150]);
  const r=simulate({...climb,fromFloor:150,team:[defaultMember(1,1)]});
  assert.equal(r.avgStage,0);
  assert.deepEqual(r.failures,{'#150':100});
  assert.deepEqual(r.depth,{mean:149,reached:150,low:149,high:149,median:149,lowest:149,best:149,stdDev:0,limit:1000});
  assert.deepEqual(r.guardLosses,{}); // Wild defeat before the guard on the same floor.
  const first=simulate({...climb,team:[defaultMember(1,1)]});
  assert.equal(first.depth.lowest,0);
  assert.equal(first.depth.reached,1);
  assert.equal(first.underground.highest,null);
  assert.equal(first.underground.lowest.ties,100);
  assert.equal(first.underground.lowest.trial,1);
  assert.equal(first.underground.lowest.end.floor,1);
  assert.equal(r.underground.milestone,150);
  assert.equal(r.underground.lowest.end.guard,false);
  assert.equal(r.underground.passed,0);
});

test('A full climb draws independent underground routes and matches the equivalent full range',()=>{
  const progress=[];
  const r=simulate(climb,p=>progress.push(p));
  assert.ok(r.depth.mean>50);
  assert.equal(r.depth.mean,r.avgStage);
  assert.equal(progress.at(-1).mean,r.depth.mean);
  const last=Object.entries(r.failures).flatMap(([k,n])=>Array(n).fill(Number(k.slice(1))-1)).sort((a,b)=>a-b);
  assert.equal(last.length,100);
  assert.equal(r.depth.lowest,last[0]);
  const variance=last.reduce((s,x)=>s+x*x,0)/r.n-r.depth.mean**2;
  assert.ok(Math.abs(r.depth.stdDev-Math.sqrt(variance))<1e-9);
  assert.equal(last.reduce((a,b)=>a+b)/100,r.depth.mean);
  assert.equal(r.depth.reached,r.depth.mean+1);
  assert.deepEqual([r.depth.low,r.depth.median,r.depth.high,r.depth.best],[last[9],(last[49]+last[50])/2,last[89],last[99]]);
  const ranged=simulate({...climb,toFloor:1000});
  assert.equal(ranged.depth,undefined);
  assert.equal(ranged.underground,undefined);
  const report=r.underground;
  assert.equal(report.milestone%data.underground.guard,0);
  assert.equal(report.passed,last.filter(floor=>floor>=report.milestone).length);
  assert.equal(report.typical,last.filter(floor=>floor>=r.depth.low&&floor<=r.depth.high).length);
  assert.equal(report.lowest.ties,r.failures['#'+(r.depth.lowest+1)]);
  assert.equal(report.highest.crossing.floor,report.lowest.end.floor);
  assert.equal(report.highest.end.floor,r.depth.best+1);
  assert.equal(report.guardDefeats,Object.values(r.guardLosses).reduce((a,b)=>a+b,0));
  assert.deepEqual(ranged.failures,r.failures);
  assert.deepEqual(ranged.damage,r.damage);
  assert.notDeepEqual(simulate({...climb,target:'crystal'}).failures,r.failures);
});

test('Only losses during guard fights count toward the underground guard breakdown',()=>{
  const team=floodedTeam;
  const r=simulate({...climb,team,seed:2026});
  const onGuardFloors=Object.entries(r.failures).reduce((n,[floor,count])=>
    n+(Number(floor.slice(1))%data.underground.guard===0?count:0),0);
  const guards=Object.entries(r.guardLosses);
  const pool=data.underground.themes.find(x=>x.key===climb.target).guard;
  assert.ok(guards.every(([id])=>pool.includes(Number(id))));
  const losses=guards.reduce((n,[,count])=>n+count,0);
  assert.ok(losses>0&&losses<onGuardFloors);
});

test('Underground replays distinguish lost actions at full HP from entering worn down',()=>{
  const team=floodedTeam;
  const a=simulate({...climb,team,seed:2942}).underground;
  assert.equal(a.lowest.trial,1);
  assert.equal(a.lowest.cleared,99);
  const {end}=a.lowest;
  assert.deepEqual([end.id,end.guard,end.partyHp,end.turns,end.fightsSinceHeal],[460,true,1,23,0]);
  assert.deepEqual(end.missedActions,{freeze:11});
  assert.equal(a.highest.crossing.floor,100);
  assert.ok(a.highest.crossing.guard);
  const b=simulate({...climb,team,seed:3925}).underground.highest;
  assert.equal(b.cleared,291);
  assert.equal(b.end.guard,false);
  assert.equal(b.guardWins,29);
  assert.equal(b.end.fightsSinceHeal,3);
  assert.ok(b.end.partyHp>0&&b.end.partyHp<0.04);
});

test('Burn can end a run on a knockout when a trainer still has reserves',()=>{
  // The VM seed starts floor 2 burned at 640 HP. The browser game enters
  // a double battle without burn on that seed and clears both floors.
  const q={...climb,mode:'candy',target:'fire',toFloor:2,seed:1270077};
  const model=prepare(q);
  const clear=fight(model,randomStream(q.seed),model.groups,(group,result,review)=>{
    if(group.floor===2)assert.deepEqual([review.entryHp,review.statuses,review.slots],[1946,[],2]);
  });
  assert.equal(clear.stage,2);

  // Browser replay: 666, 418, 170 HP, then burn on the third knockout.
  const r=fight(model,randomStream(1270240),model.groups,(group,result,review)=>{
    if(group.floor===2){
      assert.deepEqual([review.entryHp,review.statuses,review.slots],[666,['burn'],1]);
      assert.deepEqual(review.finish,{cause:'burn',victim:64602});
    }
  });
  assert.equal(r.failure,'#2');
  assert.equal(r.stage,1);
  assert.equal(r.cleared,9);
});

test('Candy rewards do not add a phantom battle or a floor above the cutoff',()=>{
  const r=simulate({...climb,mode:'candy',target:'fire',fromFloor:1000});
  assert.equal(r.wins,100);
  assert.equal(r.avgTurns,0);
  assert.equal(r.depth.reached,1000);
  assert.equal(r.depth.mean,1000);
  assert.equal(r.depth.lowest,1000);
  assert.equal(r.underground,undefined);
  assert.equal(r.depth.stdDev,0);
});

test('The tower and factory retain their scheduled opponents between trials',()=>{
  for(const [mode,target] of [['tower','normal'],['candy','fire']]){
    const q={...climb,mode,target};
    const r=simulate(q);
    const partial=simulate({...q,toFloor:20});
    const sum=Object.entries(r.failures).reduce((n,[k,count])=>n+count*Math.min(20,Number(k.slice(1))-1),0);
    assert.equal(partial.avgStage,(sum+r.wins*20)/r.n);
    assert.deepEqual(simulate(q),r);
  }
});
