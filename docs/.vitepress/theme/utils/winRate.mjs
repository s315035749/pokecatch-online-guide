import {towerRoster,withFormCount} from './winStats.mjs';
import {partyIssue,boxModes,effectiveSwitch} from './boxTeam/party.mjs';
import {climbReport} from './winClimbReport.mjs';
import {routeReport} from './winRouteReport.mjs';
import {blocReport} from './winBlocReport.mjs';
import * as standardCombat from './winCombat.mjs';
const {prepareGroups,climbGroups,fight}=standardCombat;
import {randomStream,floorLimit,undergroundClock} from './winFloors.mjs';
import {timedBattle} from './winTimed.mjs';
import db from '../../data/win-rules.json' with {type:'json'};
import targets from '../../data/win-targets.json' with {type:'json'};
import { battlePlan, modeLimit, validMember, sameBuild, bossOnly } from './winModes.mjs';

export function interval(wins, n) {
  const p = wins / n, z = 1.96, k = z*z/n;
  const d = z * Math.sqrt((p*(1-p) + k/4) / n);
  return [wins===0 ? 0 : Math.max(0, (p+k/2-d)/(1+k)), wins===n ? 1 : Math.min(1, (p+k/2+d)/(1+k))];
}

function createModel(input,variant=0,{unit}=standardCombat){
  const {team,night}=input;
  if(!sameBuild||db.build!==targets.build||db.version!==targets.version)throw Error('Win rate data version mismatch');
  if(bossOnly&&input.zoneApproach)throw new RangeError('Unverified zone approach');
  const tower=input.mode==='tower';
  // Keep the standalone simulator's existing partial-party diagnostics.
  // A real Underground dispatch from a Box must contain exactly three.
  if(typeof night!=='boolean'||!Array.isArray(team)||!team.length||!team.every(validMember))throw new RangeError('Invalid party');
  if(!['underground','elite'].includes(input.mode)&&team.some(m=>m.source==='loan'))throw new RangeError('Invalid party');
  if(!tower){
    const limit=modeLimit(input.mode);
    const incomplete=input.mode==='underground'&&team.length!==limit&&team.some(m=>m.source!==undefined||m.key!==undefined);
    // Ordinary encounters use beingOf, even for a chapter's Mega opponent.
    // League, legendary Mega, shiny captures and Elite keep the Elite limits.
    const conflict=boxModes.includes(input.mode)?partyIssue(input.mode,team,input.encounter):new Set(team.map(m=>m.id)).size!==team.length;
    if(incomplete||team.length>limit||conflict)throw new RangeError('Invalid party');
  }
  // The raid picker limit applies only to the player's own mons. A local
  // boss replay may include the actual helpers, separately and in game order.
  const helpers=input.mode==='raid'?input.raidAllies:undefined;
  if(helpers!==undefined&&(!Array.isArray(helpers)||helpers.length>targets.raid.lent||!helpers.every(validMember)))
    throw new RangeError('Invalid raid helpers');
  const model=battlePlan(input.mode==='underground'
    ?{...input,autoSwitch:effectiveSwitch(input.mode,input.autoSwitch)}:input,variant);
  const roster=tower?withFormCount(team):team;
  model.allies=roster.map(m=>unit(m,model.tier,model.zone?1:db.hpBoost));
  if(helpers)for(const m of helpers)model.allies.push(unit({...m,shinyBonus:db.shinyFoe*100},0,db.hpBoost));
  if(tower){
    model.tower={...towerRoster(roster,input.fromFloor),autoSwitch:input.autoSwitch!==false};
    for(const row of model.tower.eligible){
      if(row.forms)row.forms=row.forms.map(id=>unit({...roster[row.index],id},0,db.hpBoost));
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

function runTrial(current,seed,j,climb,observe,runFight=fight){
  const rand=randomStream(current.mode==='underground'?(seed+j)^0x80000000:seed+j);
  // Spread timed plans over the full Park–Miller range. Archived threshold
  // fixtures use their exact seeds. Floor draws have a separate stream.
  const planSeed=current.mode==='bloc'&&current.condition.targetStep===undefined
    ?1+Math.floor(rand()*2147483646):seed+j;
  return current.timed?current.runTimed(planSeed,rand):runFight(current,rand,climb?.(j),observe);
}

function recordSteps(stats,result){
  if(result.steps===undefined)return;
  // The capture clock and the damage report cover the boss encounter only.
  stats.steps=(stats.steps??0)+result.steps-(result.approachSteps??0);
  stats.directDefeats=(stats.directDefeats??0)+Number(result.directDefeat);
}

export function partyTotals(size){
  return {damage:Array(size).fill(0),alive:Array(size).fill(0),min:Infinity,max:0,stage:0,cleared:0};
}

// fight returns the original input slots after the entire encounter. In a
// League run, damage spans every leg but a heal can undo earlier knockouts.
function recordParty(stats,result){
  stats.stage+=result.stage;
  stats.cleared+=result.cleared;
  let total=0;
  for(let k=0;k<stats.damage.length;k++){
    const damage=result.damage[k];
    stats.damage[k]+=damage;
    total+=damage;
    if(result.ready?.[k])stats.ready[k]++;
    if(result.alive[k]&&(!result.ready||result.ready[k]))stats.alive[k]++;
  }
  stats.min=Math.min(stats.min,total);
  stats.max=Math.max(stats.max,total);
  return total;
}

export function averageFainted(alive,n){
  return alive.reduce((sum,count)=>sum+(n-count),0)/n;
}

export function captureRates(rate,catchRate){
  const chance=rate*catchRate;
  return {catchRate,catchChance:chance,catchIn100:-Math.expm1(100*Math.log1p(-chance)),
    attempts:chance?1/chance:null};
}

// Return integer sufficient statistics, not an average of batch percentiles.
// Models and trial streams are always new. A worker can retain the static
// matchup table for the same Underground formation across adjacent blocks.
export function simulateBatch(input,onProgress,formation,combat=standardCombat){
  const {mode,runs,seed}=input;
  if(input.underTiming&&(mode!=='underground'||input.perSeed!==true||!db.battle))throw new RangeError('Underground timing requires per-seed dispatch rules');
  if(mode==='underground'&&input.team?.length!==modeLimit(mode))throw new RangeError('Invalid party');
  if(!boxModes.includes(mode)||!Number.isInteger(runs)||runs<1||runs>100||
    !Number.isInteger(seed)||seed<1||seed+runs-1>2147483647)throw new RangeError('Invalid sample');
  const model=createModel(input,0,combat);
  const climb=model.floors?combat.climbGroups(model,formation):null;
  combat.prepareGroups(model);
  const batch={seed,n:runs,wins:0,exits:0,damage:0,turns:0,counts:{}};
  // Opt in for paired evaluation. Keep normal batches and the legacy
  // tie-rule outcome vector unchanged. Seeds are absolute, not block IDs.
  if(input.perSeed===true)batch.trials=[];
  if(input.underTiming)batch.totalDurationMs=0;
  // Speed-tie replays only need outcomes. Rank actual teams on complete
  // victories, separately from all-attempt turns and capture timing.
  let observe;
  if(mode==='elite'&&!input.tieRule){
    batch.party=partyTotals(input.team.length);
    batch.winTurns=0;
    // Capture and chapter raids already return steps. For ranked fights
    // and League runs, sum only the legs played, including a losing leg.
    if(model.mode==='elite'||model.mode==='league'){
      batch.battleSteps=0;
      observe=(_,leg)=>{batch.battleSteps+=leg.steps;};
    }
  }
  if(mode==='elite'&&model.catchRate)batch.catchRate=model.catchRate;
  // Bloc is timed and Underground always fields one per side. Neither
  // can encounter a three-way speed tie. Only paired replays need traces.
  if(mode==='elite'||mode==='candy'){
    model.turnTrial={native:input.tieRule==='native'||(!!db.battle&&!input.tieRule),binary:input.tieRule==='binary',multi:false};
    if(input.tieRule)batch.outcomes=[];
  }
  for(let j=0;j<runs;j++){
    const result=runTrial(model,seed,j,climb,observe,combat.fight);
    const value=climb?input.fromFloor-1+result.stage:result.stage;
    const multiTie=!!model.turnTrial?.multi;
    if(multiTie){
      batch.multiTieRuns=(batch.multiTieRuns??0)+1;
      model.turnTrial.multi=false;
    }
    if(batch.outcomes)batch.outcomes.push(mode==='elite'?Number(result.win):value);
    batch.counts[value]=(batch.counts[value]??0)+1;
    batch.wins+=Number(result.win);
    batch.exits+=result.exits??0;
    batch.turns+=result.turns;
    recordSteps(batch,result);
    let damage=0;
    if(batch.party){
      damage=recordParty(batch.party,result);
      if(result.win)batch.winTurns+=result.turns;
    }else for(const d of result.damage)damage+=d;
    batch.damage+=damage;
    if(batch.trials)batch.trials.push({seed:seed+j,win:result.win,stage:value,damage,turns:result.turns,
      exits:result.exits??0,multiTie,...result.steps!==undefined&&{steps:result.steps},
      // chapterEnd takes a final step after the last guard. The recorded
      // timestamp for the full clear belongs to the guard victory itself.
      ...input.underTiming&&{underSteps:result.underSteps+Number(value===floorLimit('underground')),
        aliveAfter:result.aliveAfter,clearSteps:result.clearSteps,lastClearSteps:result.lastClearSteps}});
    if(input.underTiming)batch.totalDurationMs+=undergroundClock(input.fromFloor,batch.trials.at(-1)).ms;
    // Keep trial indices and RNG streams intact even on long climbs. The
    // final trial is credited by the complete batch message only.
    if(onProgress&&j+1<runs&&(j+1)%5===0)onProgress(j+1);
  }
  return batch;
}

// One Box, one UTC week. Unlike simulateBatch this reuses the fixed tower floors
// across single-slot edits. fight starts each trial with a new full-HP side.
export function towerTrials({team,date,autoSwitch},onTrial){
  const input={mode:'tower',target:'normal',fromFloor:1,date,team,autoSwitch,night:false};
  const base=createModel(input),climb=climbGroups(base);
  return (seed,runs,slot=-1,trained)=>{
    let model=base;
    if(slot!==-1){
      model=createModel({...input,team:team.with(slot,trained)});
      // Tower matchups are cached by unit identity. Only this slot changed.
      model.allies=base.allies.with(slot,model.allies[slot]);
    }
    // A blocked start has no floor sample. A real loss on F1 still yields 0.
    if(!model.tower.eligible.length)return null;
    const floors=[];
    for(let i=0;i<runs;i++){
      const result=runTrial(model,seed,i,climb);
      floors.push(result.stage);
      onTrial?.(seed+i,slot,result);
    }
    return floors;
  };
}

export function simulate(input,progress=()=>{}){
  const {runs,seed,team}=input;
  if(!([100,1000,10000].includes(runs)||(input.mode==='elite'&&runs===200))||!Number.isInteger(seed)||seed<0||seed>2147483647)throw new RangeError('Invalid sample');
  const model=createModel(input);
  const climb=model.floors?climbGroups(model):null;
  Object.assign(model,prepareGroups(model));
  const floors=climb&&input.toFloor===undefined?new Uint16Array(runs):null;
  const timedUnderground=floors&&input.mode==='underground'&&input.underTiming;
  let totalDurationMs=0;
  const stats={levelStops:0,ready:model.tower?team.map(()=>0):undefined,failures:{},guardLosses:{},total:0,turns:0,timeouts:0,wins:0,
    ...(model.tower?{exits:0,bossExits:0}:{}),...partyTotals(model.allies.length),stops:model.foes.map(()=>0)};
  // Group trials by route. Keep only one extra route in memory on long climbs.
  const variants=climb?1:model.variants||1;
  const route=model.mode==='chapter'||model.mode==='league'?routeReport(model):null;
  const bloc=model.mode==='bloc'?blocReport(model.steps):null;
  // Route draws and battle rolls are independent. Replay a trial with the same two streams.
  let done=0,exits=0,winTurns=0,beforeBoss=0;
  for(let i=0;i<variants;i++){
    const current=i?prepare(input,i):model;
    const record=route?.register(current.groups);
    for(let j=i;j<runs;j+=variants){
      const observe=record&&((group,outcome,review)=>record(j,group,outcome,review));
      const result=runTrial(current,seed,j,climb,observe);
      if(result.beforeBoss){
        beforeBoss++;
        done++;
        if(done%Math.max(1,runs/100)===0)progress({done,wins:stats.wins,timeouts:0});
        continue;
      }
      exits+=result.exits??0;
      if(result.win){
        stats.wins++;
        winTurns+=result.turns;
      }else if(result.levelStop)stats.levelStops++;
      else{
        const key=result.failure;
        stats.failures[key]=(stats.failures[key]??0)+1;
        const id=result.guardId;
        if(id!==undefined)stats.guardLosses[id]=(stats.guardLosses[id]??0)+1;
        const pos=climb?result.stage:result.stop??0;
        stats.stops[pos]=(stats.stops[pos]??0)+1;
      }
      if(model.tower){
        stats.exits+=result.exits;
        stats.bossExits+=result.bossExits;
      }
      if(floors)floors[j]=input.fromFloor-1+result.stage;
      if(timedUnderground)totalDurationMs+=undergroundClock(input.fromFloor,{...result,stage:floors[j]},team.length).ms;
      stats.turns+=result.turns;
      recordSteps(stats,result);
      const total=recordParty(stats,result);
      bloc?.record(j,result,total);
      stats.total+=total;
      done++;
      if(done%Math.max(1,runs/100)===0)progress({done,wins:stats.wins,timeouts:0,
        ...(floors||bloc?{mean:(floors?input.fromFloor-1:0)+stats.stage/done}:{})});
    }
  }
  const n=done-beforeBoss;
  if(!n)return {n:0,beforeBoss,wins:0,winTurns:0,avgWinTurns:null};
  if(input.zoneApproach)stats.beforeBoss=beforeBoss;
  const rate=stats.wins/n;
  const challenge=['elite','zone','roam','mega','chroma','chapterRaid','league'].includes(model.mode);
  const depth=floors?depthSummary(input,stats,floors):undefined;
  const report=depth
    ?climbReport(input,depth,floors,stats,model.allies,(j,observe)=>runTrial(model,seed,j,climb,observe))
    :undefined;
  const underground=input.mode==='underground'?report:undefined;
  const scheduled=report&&!underground?report:undefined;
  return {...stats,n,rate,exits,depth,underground,scheduled,route:route?.result(),bloc:bloc?.result(n),
    ...timedUnderground&&{totalDurationMs,avgDurationMs:totalDurationMs/n},
    ...(stats.steps!==undefined&&{avgSteps:stats.steps/n}),
    avgDamage:stats.total/n,avgStage:stats.stage/n,avgCleared:stats.cleared/n,
    ...(challenge&&{avgFainted:averageFainted(stats.alive,n),winTurns,avgWinTurns:stats.wins?winTurns/stats.wins:null}),
    ...captureRates(rate,model.catchRate),interval:interval(stats.wins,n),avgTurns:stats.turns/n,
    enemies:model.foes.map(m=>m.id)};
}
