import rules from '../../data/win-rules.json' with {type:'json'};
import targets from '../../data/win-targets.json' with {type:'json'};
import {available} from './winModes.mjs';
import {isGenesectDrive} from './challengeForms.mjs';

// CONFIG and LegendZones, audited in research/capture-clock and rechecked with 0.6.32.
// A normal zone with areas repeats four wild nodes before each boss. Elite
// captures (including chroma) skip those nodes even in the same location.
const auditedBuild=(rules.build==='34d9d7d808'&&rules.version==='0.6.292')||
  (rules.build==='3414d6b575'&&rules.version==='0.6.31')||
  (rules.build==='3d4b31f6fd'&&rules.version==='0.6.311')||
  (rules.build==='9e78ef7b17'&&rules.version==='0.6.313')||
  (rules.build==='d26d21e3d6'&&rules.version==='0.6.32'&&
    rules.sha256==='a209244c0ee7265284ae49e44d7bfd1a301a923fc2432ec23890ff89291ccbf5');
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
export function captureClock(condition,stats,{speed=1}={}){
  const {target,tier}=condition;
  const mode=condition.mode==='elite'?condition.encounter:condition.mode;
  const empty={battleSeconds:null,battleElapsedSeconds:null,expectedSeconds:null,expectedElapsedSeconds:null};
  if(!auditedBuild||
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
  const q=rate*catchRate;
  const ball={...out,catchChance:q};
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
      retryBoundsSeconds:[seconds((avgSteps+rate-q)/q),seconds((avgSteps+1-q)/q)]};
  }
  const loops=Math.max(0,1-q-(directDefeats??0)/n)/q;
  const expectedSteps=avgSteps/q+loops;
  return {...ball,status:'continuous',expectedRuns:1/q,expectedThrows:1/catchRate,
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
export function captureMetrics(condition,stats){
  const empty={baseRate:null,battleSeconds:null,attempts:null,totalSeconds:null,scope:'unsupported'};
  if(!condition||!auditedBuild)return empty;
  const mode=condition.mode==='elite'?condition.encounter:condition.mode;
  // Daily raids have a pity counter, and no verified step count in this model.
  if(condition.mode==='raid'&&available.raid.some(row=>row.id===condition.target)){
    return {...empty,baseRate:targets.raid.catch};
  }
  const clock=captureClock(condition,stats,{speed:4});
  if(clock.status==='unsupported'||mode==='chapterRaid')return empty;
  const baseRate=baseRates[mode];
  const {battleSeconds,catchChance}=clock;
  if(battleSeconds==null){
    // A legacy simulation can still have a measured win rate without steps.
    const {n,rate,catchRate}=stats??{};
    const attempts=n>0&&rate>0&&rate<=1&&catchRate>0&&catchRate<=1?1/(rate*catchRate):null;
    return {...empty,baseRate,attempts};
  }
  if(clock.status==='continuous'){
    return {baseRate,battleSeconds,attempts:clock.expectedRuns,totalSeconds:clock.expectedSeconds,scope:'continuous'};
  }
  const attempts=catchChance>0?1/catchChance:null;
  const bossOnly=['approach','roaming','world-window'].includes(clock.status);
  return {baseRate,battleSeconds,attempts,totalSeconds:bossOnly?battleSeconds*attempts:null,scope:'boss-only'};
}
