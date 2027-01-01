import {inventory,version} from './boxTeam/request.mjs';
import {raidPower,shieldDay} from './worldBossShield.mjs';
import {raidBuild,worldEligible} from './worldBossRules.mjs';
import {captureSearch,budgets} from './worldBossCapture.mjs';
import targets from '../../data/win-targets.json' with {type:'json'};

const legacy='0.6.342/89eb0ac82c/9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b';
const current=raidBuild+'/95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336';
const algorithm={shield:'daily-partition-2/'+raidBuild,capture:'legacy-catch-2/no-arceus'};
export function worldRequest({box,revision,bossId=493,phase='shield',boost=1,quality='quick'}){
  if(bossId!==493||!Object.hasOwn(algorithm,phase))throw RangeError('INVALID_TARGET');
  if(phase==='shield'?![1,1.5,2].includes(boost):!Object.hasOwn(budgets,quality))throw RangeError('INVALID_BUDGET');
  const stamp=[targets.version,targets.build,targets.sha256].join('/');
  if(targets.world.id!==bossId||(stamp!==legacy&&!(phase==='shield'&&stamp===current)))throw Error('RULE_MISMATCH');
  return {box,revision,bossId,phase,...phase==='shield'?{boost}:{quality}};
}

export function worldKey(q){
  return JSON.stringify([version,algorithm[q.phase],q.revision,q.bossId,q.phase,q.boost??q.quality]);
}

export function solveWorld(input,progress=()=>{}){
  const q=worldRequest(input),{revision,box,bossId,phase}=q;
  const stock=inventory(revision,box);
  const result={revision,bossId,phase};
  // Shield uses S.mons. Capture enters a normal zone with the Sinnoh side.
  // Preview before unlocking too. Legacy exports without linkTo use the home side.
  const pool=stock.members.filter(m=>worldEligible(m,phase,stock.linkTo))
    .map(m=>({...m,ban:[]}));
  if(!pool.length)return {...result,status:'empty'};
  const plan=phase==='shield'?shieldDay(pool,q.boost,raidPower):
    captureSearch({bossId,quality:q.quality,autoSwitch:stock.autoSwitch},pool,progress);
  return {...result,status:'complete',eligible:pool.length,...plan};
}
