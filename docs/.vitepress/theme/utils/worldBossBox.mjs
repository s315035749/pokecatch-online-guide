import {inventory,version} from './boxTeam/request.mjs';
import {shieldDay} from './worldBossShield.mjs';
import {captureSearch,budgets} from './worldBossCapture.mjs';
import targets from '../../data/win-targets.json' with {type:'json'};

const bosses=new Map([[493,{region:'sinnoh',version:'0.6.342',build:'89eb0ac82c',
  app:'9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b'}]]);
const algorithm={shield:'daily-partition-1',capture:'world-catch-1'};
export function worldRequest({box,revision,bossId=493,phase='shield',boost=1,quality='quick'}){
  if(!bosses.has(bossId)||!Object.hasOwn(algorithm,phase))throw RangeError('INVALID_TARGET');
  if(phase==='shield'?![1,1.5,2].includes(boost):!Object.hasOwn(budgets,quality))throw RangeError('INVALID_BUDGET');
  const boss=bosses.get(bossId);
  if(targets.world.id!==bossId||targets.version!==boss.version||targets.build!==boss.build||
     targets.sha256!==boss.app)throw Error('RULE_MISMATCH');
  return {box,revision,bossId,phase,...phase==='shield'?{boost}:{quality}};
}

export function worldKey(q){
  return JSON.stringify([version,algorithm[q.phase],q.revision,q.bossId,q.phase,q.boost??q.quality]);
}

export function solveWorld(input,progress=()=>{}){
  const q=worldRequest(input),{revision,box,bossId,phase}=q;
  const stock=inventory(revision,box),{region}=bosses.get(bossId);
  const result={revision,bossId,phase};
  // Shield uses S.mons. Capture enters a normal zone with the Sinnoh side.
  // Preview before unlocking too. Legacy exports without linkTo use the home side.
  const pool=stock.members.filter(m=>phase==='shield'||m.away===(stock.linkTo===region))
    .map(m=>({...m,ban:[]}));
  if(!pool.length)return {...result,status:'empty'};
  const plan=phase==='shield'?shieldDay(pool,q.boost):
    captureSearch({bossId,quality:q.quality,autoSwitch:stock.autoSwitch},pool,progress);
  return {...result,status:'complete',eligible:pool.length,...plan};
}
