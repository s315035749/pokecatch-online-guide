import rules from '../../data/win-rules.json' with {type:'json'};
import targets from '../../data/win-targets.json' with {type:'json'};
import {available} from './winModes.mjs';
import {isGenesectDrive} from './challengeForms.mjs';

// Both the rule digest and the target table must refer to the audited release.
export function auditedBuild({version,build,sha256},table){
  if(table.version!==version||table.build!==build)return false;
  return (build==='8d943327fc'&&version==='0.6.41'&&table.sha256===sha256&&
      sha256==='b24eef46296f786b553799317c35bab96ca95d9cb3f69efde312d363ecf2bde9')||
    (build==='facbf5cb7b'&&version==='0.6.401'&&table.sha256===sha256&&
      sha256==='95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336')||
    (build==='4e68b45bee'&&version==='0.6.40'&&table.sha256===sha256&&
      sha256==='279cf4daccc126b521cc522d9eab0b46a28fc6f61db3fe986e8ccc383f02138b')||
    (build==='34d9d7d808'&&version==='0.6.292')||
    (build==='3414d6b575'&&version==='0.6.31')||
    (build==='3d4b31f6fd'&&version==='0.6.311')||
    (build==='9e78ef7b17'&&version==='0.6.313')||
    (build==='d26d21e3d6'&&version==='0.6.32'&&
      sha256==='a209244c0ee7265284ae49e44d7bfd1a301a923fc2432ec23890ff89291ccbf5')||
    (build==='85caf67db8'&&version==='0.6.33'&&
      sha256==='b88fc5fa8a885616082db9fe458ee8b8216ec60a9ee9bbd3775764d9929c3dad')||
    (build==='2211e63b0a'&&version==='0.6.341'&&table.sha256===sha256&&
      sha256==='69ed3ef6022f3442df2b899b8e1384fe3d2a2f35f79162f29a229f4ecad91bb2')||
    (build==='89eb0ac82c'&&version==='0.6.342'&&table.sha256===sha256&&
      sha256==='9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b')||
    (build==='e2057e16bb'&&version==='0.6.332'&&
      ['6c8ff59690b3d37b59ad5ceb15d233ccaf3992e8e46c1346df2325d122954367',
       'c66a5bfb2905558a9461b7262ca97c0689b6693031aa5c8d346c11de140b5734'].includes(sha256));
}
const supported=auditedBuild(rules,targets);

const hasMegaPity=['0.6.40','0.6.401','0.6.41'].includes(rules.version);
const hasLegendPity=hasMegaPity||['0.6.33','0.6.332','0.6.341','0.6.342'].includes(rules.version);

// The three stores are disjoint. In particular a shiny Mega does not inherit
// the misses from the preceding non-shiny catch, even for the same species.
export function pityCounter(mode,id){
  if(!supported)return null;
  if(mode==='zone'&&hasLegendPity&&available.zone.some(z=>z.id===id))return 'legTries';
  if(!hasMegaPity||!available.mega.some(z=>z.id===id))return null;
  return mode==='mega'?'mc':mode==='chroma'?'cx':null;
}

// LEGEND_PITY uses failed throws on the actual form, never battles.
// MegaRaid.odds caps at 1. Normal static catches cap at .6 without boosts.
// E[k] = 1 + (1 - p[k]) E[k+1], with a geometric tail at the cap.
export function throwBudget(counter,p,misses){
  if(!counter)return {expectedThrows:1/p,nextRate:p};
  if(!Number.isSafeInteger(misses)||misses<0)throw new RangeError('Invalid failed throw count');
  const cap=counter==='legTries'?0.6:1,step=.001,from=250;
  let mean=1/cap;
  for(let k=from+Math.ceil((cap-p)/step)-2;k>=misses;k--){
    mean=1+(1-p-Math.max(0,k-from+1)*step)*mean;
  }
  return {expectedThrows:mean,nextRate:Math.min(cap,p+Math.max(0,misses-from+1)*step)};
}

// A normal area has four wild nodes before the boss. Elite captures skip them.
const approach=new Set([145,144,146,150,250,249,251,377,378,379,385,480,482,483,484,485,492,49201,384]);
const gates=new Map([
  [483,'day'],[484,'night'],[643,'day'],[644,'night'],[648,'day'],[64801,'night'],
  [716,'day'],[717,'night'],[488,'full'],[491,'new'],[492,'night'],[49201,'day'],
  [386,'rotation']
]);

/**
 * Input: the normalized battle condition and its simulate() or Box selected
 * statistics. rate is victories / entries, catchRate is conditional on victory.
 * Output: online step budgets at the initial off-panel pace, never wall ETA.
 * Counts battleStart and the settlement tick. The Elapsed fields instead
 * start at the instant the first tick fires and end at settlement.
 */
export function captureClock(condition,stats,{speed=1,misses=0}={}){
  const {target,tier}=condition;
  const mode=condition.mode==='elite'?condition.encounter:condition.mode;
  const empty={battleSeconds:null,battleElapsedSeconds:null,expectedSeconds:null,expectedElapsedSeconds:null};
  if(!supported||
    !['zone','mega','chroma','roam','chapterRaid','worldCatch'].includes(mode)||
    (mode==='zone'&&tier>0)||
    !(available[mode].some(z=>z.id===target)||mode==='chroma'&&isGenesectDrive(target))){
    return {...empty,status:'unsupported'};
  }
  if(speed!==1&&speed!==4)throw new RangeError('Unknown speed setting');
  const {n,avgSteps,rate,catchRate,directDefeats}=stats??{};
  if(!(n>0&&Number.isFinite(avgSteps)&&avgSteps>=1&&Number.isFinite(rate)&&rate>=0&&rate<=1)){
    return {...empty,status:'no-data'};
  }
  // The label 4 maps to SPEED_PACE[4] = 2.5. Adventure animations can
  // subsequently change the scheduler's running average, even off-panel.
  const stepMs=2800/(speed===4?2.5:1);
  const gate=available.mega.some(z=>z.id===target)?'mega':gates.get(target)??null;
  const seconds=steps=>steps*stepMs/1000;
  const out={...empty,speed,stepMs,n,avgSteps,gate,
    battleSeconds:seconds(avgSteps),battleElapsedSeconds:seconds(avgSteps-1)};
  if(mode==='chapterRaid')return {...out,status:'no-throw'};
  if(!(catchRate>0&&catchRate<=1))return {...out,status:'no-probability'};
  const {expectedThrows,nextRate}=throwBudget(pityCounter(mode,target),catchRate,misses);
  const ball={...out,catchChance:rate*nextRate,expectedThrows,expectedRuns:rate?expectedThrows/rate:null};
  if(!rate)return {...ball,status:'zero-wins'};
  if(mode==='roam')return {...ball,status:'roaming'};
  if(mode==='worldCatch')return {...ball,status:'world-window'};
  if(mode==='zone'&&approach.has(target))return {...ball,status:'approach'};
  // Static wipe and missed ball each cost one zoneLoop. A ranked stall
  // returning defeat restarts directly. Old averages may omit that split.
  if(mode!=='zone'&&rate<1&&directDefeats==null){
    // All losses reset immediately vs all losses consume a loop. This is
    // a bound on missing retry costs, not an interval for the win rate.
    return {...ball,status:'unknown-retries',
      retryBoundsSeconds:[seconds((avgSteps+rate)*ball.expectedRuns-1),seconds((avgSteps+1)*ball.expectedRuns-1)]};
  }
  const loops=Math.max(0,ball.expectedRuns*(1-(directDefeats??0)/n)-1);
  const expectedSteps=avgSteps*ball.expectedRuns+loops;
  return {...ball,status:'continuous',
    expectedLoops:loops,expectedSteps,expectedSeconds:seconds(expectedSteps),
    expectedElapsedSeconds:seconds(expectedSteps-1)};
}

// The first figure always uses the unboosted ball. Attempts and time instead
// follow the simulated throw (notably the optional roaming Master Ball).
const baseRates={zone:targets.normalCatch,chroma:targets.catchRate,mega:targets.catchRate,
  roam:targets.roamCatch,worldCatch:targets.world.catch};

/** Four metrics for simulate() or plan.selected. Times are active 4x step
 * budgets. Only continuous estimates include observed retry transitions.
 * Boss-only totals assume repeated entries in the same state, excluding the
 * approach, resets between encounters, availability gaps and search time.
 */
export function captureMetrics(condition,stats,{misses=0}={}){
  const empty={baseRate:null,battleSeconds:null,attempts:null,totalSeconds:null,scope:'unsupported'};
  if(!condition||!supported)return empty;
  const mode=condition.mode==='elite'?condition.encounter:condition.mode;
  // Daily raids have a pity counter, and no verified step count in this model.
  if(condition.mode==='raid'&&available.raid.some(row=>row.id===condition.target)){
    return {...empty,baseRate:targets.raid.catch};
  }
  const clock=captureClock(condition,stats,{speed:4,misses});
  if(clock.status==='unsupported'||mode==='chapterRaid')return empty;
  const baseRate=baseRates[mode];
  const {battleSeconds}=clock;
  if(battleSeconds==null){
    // A legacy simulation can still have a measured win rate without steps.
    const {n,rate,catchRate}=stats??{};
    const attempts=n>0&&rate>0&&rate<=1&&catchRate>0&&catchRate<=1?
      throwBudget(pityCounter(mode,condition.target),catchRate,misses).expectedThrows/rate:null;
    return {...empty,baseRate,attempts};
  }
  if(clock.status==='continuous'){
    return {baseRate,battleSeconds,attempts:clock.expectedRuns,totalSeconds:clock.expectedSeconds,scope:'continuous'};
  }
  const attempts=clock.expectedRuns??null;
  const bossOnly=['approach','roaming','world-window'].includes(clock.status);
  return {baseRate,battleSeconds,attempts,totalSeconds:bossOnly?battleSeconds*attempts:null,scope:'boss-only'};
}
