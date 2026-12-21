import {towerRoster} from './winStats.mjs';
import {climbReport} from './winClimbReport.mjs';
import {routeReport} from './winRouteReport.mjs';
import {blocReport} from './winBlocReport.mjs';
import {unit,prepareGroups,climbGroups,fight} from './winCombat.mjs';
import {randomStream,floorLimit} from './winFloors.mjs';
import {timedBattle} from './winTimed.mjs';
import db from '../../data/win-rules.json' with {type:'json'};
import targets from '../../data/win-targets.json' with {type:'json'};
import { battlePlan, modeLimit, validMember, sameBuild } from './winModes.mjs';

export function interval(wins, n) {
  const p = wins / n, z = 1.96, k = z*z/n;
  const d = z * Math.sqrt((p*(1-p) + k/4) / n);
  return [wins===0 ? 0 : Math.max(0, (p+k/2-d)/(1+k)), wins===n ? 1 : Math.min(1, (p+k/2+d)/(1+k))];
}

function createModel(input,variant=0){
  const {team,night}=input;
  if(!sameBuild||db.build!==targets.build||db.version!==targets.version)throw Error('Win rate data version mismatch');
  const tower=input.mode==='tower';
  if(typeof night!=='boolean'||!Array.isArray(team)||!team.length||!team.every(validMember)||
      (!tower&&(team.length>modeLimit(input.mode)||new Set(team.map(m=>m.id)).size!==team.length)))throw new RangeError('Invalid party');
  const model=battlePlan(input,variant);
  model.allies=team.map(m=>unit(m,model.tier,model.zone?1:db.hpBoost));
  if(tower){
    model.tower={...towerRoster(team,input.fromFloor),autoSwitch:input.autoSwitch!==false};
    for(const row of model.tower.eligible){
      if(row.forms)row.forms=row.forms.map(id=>unit({...team[row.index],id},0,db.hpBoost));
    }
  }
  if(model.timed)model.runTimed=timedBattle(model);
  return model;
}

export function prepare(input,variant=0,matchups){
  const model=createModel(input,variant);
  if(model.floors)model.groups=[...model.floors(variant)];
  return Object.assign(model,prepareGroups(model,matchups));
}

// The native record is the last fully cleared floor. Losing the first
// encounter leaves it at start-1. Reaching the cap never adds a phantom floor.
function depthSummary(input,stats,trials){
  const floors=trials.slice().sort();
  const n=floors.length,mid=n/2;
  const mean=input.fromFloor-1+stats.stage/n;
  return {
    mean,reached:mean+(n-stats.wins-stats.levelStops)/n,
    median:(floors[mid-1]+floors[mid])/2,
    low:floors[Math.ceil(n*0.1)-1],high:floors[Math.ceil(n*0.9)-1],
    lowest:floors[0],best:floors.at(-1),limit:floorLimit(input.mode),
    stdDev:Math.sqrt(floors.reduce((sum,floor)=>sum+(floor-mean)**2,0)/n)
  };
}

export function simulate(input,progress=()=>{}){
  const {runs,seed,team}=input;
  if(![100,1000,10000].includes(runs)||!Number.isInteger(seed)||seed<0||seed>2147483647)throw new RangeError('Invalid sample');
  const model=createModel(input);
  const climb=model.floors?climbGroups(model):null;
  Object.assign(model,prepareGroups(model));
  const floors=climb&&input.toFloor===undefined?new Uint16Array(runs):null;
  const stats={levelStops:0,ready:model.tower?team.map(()=>0):undefined,failures:{},guardLosses:{},stage:0,cleared:0,total:0,min:Infinity,max:0,turns:0,timeouts:0,wins:0,
    ...(model.tower?{exits:0,bossExits:0}:{}),damage:team.map(()=>0),alive:team.map(()=>0),stops:model.foes.map(()=>0)};
  // Group trials by route. Keep only one extra route in memory on long climbs.
  const variants=climb?1:model.variants||1;
  const route=model.mode==='chapter'||model.mode==='league'?routeReport(model):null;
  const bloc=model.mode==='bloc'?blocReport(model.steps):null;
  // Route draws and battle rolls are independent. Replay a trial with the same two streams.
  const rolls=j=>randomStream(input.mode==='underground'?(seed+j)^0x80000000:seed+j);
  let done=0;
  for(let i=0;i<variants;i++){
    const current=i?prepare(input,i):model;
    const record=route?.register(current.groups);
    for(let j=i;j<runs;j+=variants){
      const rand=rolls(j);
      const observe=record&&((group,outcome,review)=>record(j,group,outcome,review));
      // Adjacent Park–Miller seeds can select the same opening move for thousands
      // of runs. Sample across its full range. Legacy threshold fixtures replay
      // their exact native seeds for comparisons with archived engine runs.
      const planSeed=bloc&&input.targetStep===undefined?1+Math.floor(rand()*2147483646):seed+j;
      const result=current.timed?current.runTimed(planSeed,rand):fight(current,rand,climb?.(j),observe);
      if(result.win)stats.wins++;
      else if(result.levelStop)stats.levelStops++;
      else{
        const key=result.failure;
        stats.failures[key]=(stats.failures[key]??0)+1;
        const id=result.guardId;
        if(id!==undefined)stats.guardLosses[id]=(stats.guardLosses[id]??0)+1;
        const pos=climb?result.stage:result.stop??0;
        stats.stops[pos]=(stats.stops[pos]??0)+1;
      }
      stats.stage+=result.stage;
      if(model.tower){
        stats.exits+=result.exits;
        stats.bossExits+=result.bossExits;
      }
      if(floors)floors[j]=input.fromFloor-1+result.stage;
      stats.turns+=result.turns;
      stats.cleared+=result.cleared;
      let total=0;
      for(let k=0;k<team.length;k++){
        const damage=result.damage[k];
        stats.damage[k]+=damage;
        total+=damage;
        if(result.ready?.[k])stats.ready[k]++;
        if(result.alive[k]&&(!result.ready||result.ready[k]))stats.alive[k]++;
      }
      bloc?.record(j,result,total);
      stats.total+=total;
      stats.min=Math.min(stats.min,total);stats.max=Math.max(stats.max,total);
      done++;
      if(done%Math.max(1,runs/100)===0)progress({done,wins:stats.wins,timeouts:0,
        ...(floors||bloc?{mean:(floors?input.fromFloor-1:0)+stats.stage/done}:{})});
    }
  }
  const n=done,rate=stats.wins/n,chance=rate*model.catchRate;
  const depth=floors?depthSummary(input,stats,floors):undefined;
  const report=depth
    ?climbReport(input,depth,floors,stats,model.allies,(j,observe)=>fight(model,rolls(j),climb(j),observe))
    :undefined;
  const underground=input.mode==='underground'?report:undefined;
  const scheduled=report&&!underground?report:undefined;
  return {...stats,n,rate,depth,underground,scheduled,route:route?.result(),bloc:bloc?.result(n),
    avgDamage:stats.total/n,avgStage:stats.stage/n,avgCleared:stats.cleared/n,
    catchRate:model.catchRate,catchChance:chance,catchIn100:-Math.expm1(100*Math.log1p(-chance)),
    attempts:chance?1/chance:null,interval:interval(stats.wins,n),avgTurns:stats.turns/n,
    enemies:model.foes.map(m=>m.id)};
}
