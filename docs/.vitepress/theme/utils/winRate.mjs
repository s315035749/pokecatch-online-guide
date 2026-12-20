import {unit,prepareGroups,fight} from './winCombat.mjs';
import {randomStream} from './winFloors.mjs';
import {timedBattle} from './winTimed.mjs';
import db from '../../data/win-rules.json' with {type:'json'};
import targets from '../../data/win-targets.json' with {type:'json'};
import { battlePlan, modeLimit, validMember, sameBuild } from './winModes.mjs';

export function interval(wins, n) {
  const p = wins / n, z = 1.96, k = z*z/n;
  const d = z * Math.sqrt((p*(1-p) + k/4) / n);
  return [wins===0 ? 0 : Math.max(0, (p+k/2-d)/(1+k)), wins===n ? 1 : Math.min(1, (p+k/2+d)/(1+k))];
}

export function prepare(input,variant=0,matchups){
  const {team,night}=input;
  if(!sameBuild||db.build!==targets.build||db.version!==targets.version)throw Error('Win rate data version mismatch');
  if(typeof night!=='boolean'||!Array.isArray(team)||!team.length||team.length>modeLimit(input.mode)||
      !team.every(validMember)||new Set(team.map(m=>m.id)).size!==team.length)throw new RangeError('Invalid party');
  const model=battlePlan(input,variant);
  model.allies=team.map(m=>unit(m,model.tier,model.zone?1:db.hpBoost));
  if(model.timed)model.runTimed=timedBattle(model);
  return Object.assign(model,prepareGroups(model,matchups));
}

export function simulate(input,progress=()=>{}){
  const {runs,seed,team}=input;
  if(![100,1000,10000].includes(runs)||!Number.isInteger(seed)||seed<0||seed>2147483647)throw new RangeError('Invalid sample');
  // Underground routes change on every trial. Only matchup calculations are shared.
  const matchups=input.mode==='underground'?new Map():undefined;
  const model=prepare(input,0,matchups);
  const stats={failures:{},stage:0,cleared:0,total:0,min:Infinity,max:0,turns:0,timeouts:0,wins:0,
    damage:team.map(()=>0),alive:team.map(()=>0),stops:model.foes.map(()=>0)};
  // Group trials by route. Keep only one extra route in memory on long climbs.
  const variants=model.variants||1;
  let done=0;
  for(let i=0;i<variants;i++){
    const current=i?prepare(input,i,matchups):model;
    for(let j=i;j<runs;j+=variants){
      // Keep combat independent of the underground route generated from seed+j.
      const rand=randomStream(input.mode==='underground'?(seed+j)^0x80000000:seed+j);
      const result=current.timed?current.runTimed(seed+j,rand):fight(current,rand);
      if(result.win)stats.wins++;
      else{
        const key=result.failure;
        stats.failures[key]=(stats.failures[key]??0)+1;
        const pos=result.stop??0;
        stats.stops[pos]=(stats.stops[pos]??0)+1;
      }
      stats.stage+=result.stage;
      stats.turns+=result.turns;
      stats.cleared+=result.cleared;
      let total=0;
      for(let k=0;k<team.length;k++){
        const damage=result.damage[k];
        stats.damage[k]+=damage;
        total+=damage;
        if(result.alive[k])stats.alive[k]++;
      }
      stats.total+=total;
      stats.min=Math.min(stats.min,total);stats.max=Math.max(stats.max,total);
      done++;
      if(done%Math.max(10,runs/100)===0)progress({done,wins:stats.wins,timeouts:0});
    }
  }
  const n=done,rate=stats.wins/n,chance=rate*model.catchRate;
  return {...stats,n,rate,avgDamage:stats.total/n,avgStage:stats.stage/n,avgCleared:stats.cleared/n,
    catchRate:model.catchRate,catchChance:chance,catchIn100:-Math.expm1(100*Math.log1p(-chance)),
    attempts:chance?1/chance:null,interval:interval(stats.wins,n),avgTurns:stats.turns/n,
    enemies:model.foes.map(m=>m.id)};
}
