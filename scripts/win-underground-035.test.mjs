import assert from 'node:assert/strict';
import test from 'node:test';
import {available,defaultMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {caveNames,caveNamesEn,caveTypes} from '../docs/.vitepress/theme/utils/undergroundThemes.mjs';
import {undergroundClock,undergroundWallMs,undergroundStepCost,undergroundMultiplier} from '../docs/.vitepress/theme/utils/winFloors.mjs';
import {simulate,simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {undergroundMatchups} from '../docs/.vitepress/theme/utils/winCombat.mjs';

const team=[248,376,445].map(id=>({...defaultMember(id),rank:5}));
const q={mode:'underground',target:'lush',fromFloor:150,team,seed:40111001,night:false,perSeed:true,underTiming:true,runs:1};

test('all twelve Underground themes have usable encounters and localized labels in native order',()=>{
  const keys=['flooded','volcanic','crystal','dark','ancient','galleries','lush','industrial','frozen','ossuary','hideout','meteor'];
  assert.deepEqual(available.underground.map(t=>t.id),keys);
  for(const table of [caveTypes,caveNames,caveNamesEn])assert.deepEqual(Object.keys(table),keys);
  assert.deepEqual(Object.values(caveTypes).slice(6),[
    ['grass','bug','fairy'],['electric','steel','poison'],['ice','water','flying'],
    ['ghost','ground','rock'],['fighting','dark','normal'],['dragon','fire','psychic']
  ]);
  for(const {id,wild,guard} of available.underground){
    assert.ok(wild.length&&guard.length&&caveNames[id]&&caveNamesEn[id]);
    const trial={...q,target:id,runs:2};
    assert.deepEqual(simulateBatch(trial,undefined,undergroundMatchups()),simulateBatch(trial));
  }
});
test('wall rate changes on F250, using the preceding rounded health count',()=>{
  const starts=[1,25,50,75,100,150];
  assert.deepEqual(starts.map(f=>undergroundWallMs(3,f,249)),[30000,28000,25000,22000,18000,10000]);
  for(const start of starts)for(const f of [250,251])
    assert.deepEqual([0,1,2,3].map(n=>undergroundWallMs(n,start,f)),[9000,9000,6000,5000]);
  assert.equal(undergroundStepCost(150,2,250),.83+6000/2800);
  assert.equal(undergroundMultiplier(150),1.2*1.3);
  const t={stage:251,clearSteps:Array.from({length:102},(_,i)=>(i+1)*4),underSteps:418,aliveAfter:Array(102).fill(3)};
  t.aliveAfter[99]=1;
  const clock=undergroundClock(150,t);
  assert.equal(clock.wallMs,100*10000+9000+5000);
  assert.equal(clock.ms,(Math.round(418+102*.83+clock.wallMs/2800)+1)*2800);
  assert.throws(()=>undergroundClock(150,{...t,aliveAfter:[]}),/Incomplete/);
});
test('0.6.35 Overgrown F150 guard defeat preserves the native floor stamps and final tick',()=>{
  const b=simulateBatch(q),t=b.trials[0],c=undergroundClock(150,t);
  assert.deepEqual([t.stage,t.underSteps,c.end,c.ms],[209,591,856,2399600]);
  assert.deepEqual(c.at.slice(149,153),[33,42,51,61]);
  assert.deepEqual(c.at.slice(-4),[755,769,781,802]);
  assert.equal(b.totalDurationMs,c.ms);
  assert.equal(simulateBatch({...q,underTiming:false}).totalDurationMs,undefined);
});
test('no digging on defeat at entry, chapterEnd excluded at the cap, diagnostics allow fewer fighters',()=>{
  const zero=undergroundClock(150,{stage:149,underSteps:3,aliveAfter:[],clearSteps:[]});
  assert.deepEqual([zero.wallMs,zero.end,zero.ms],[0,3,11200]);
  const full=undergroundClock(1000,{stage:1000,underSteps:11,aliveAfter:[2],clearSteps:[10]});
  assert.equal(full.end,Math.round(10+.83+5000/2800));
  for(const n of [1,2]){
    const partial={...q,team:team.slice(0,n)};
    assert.throws(()=>simulateBatch(partial),/Invalid party/);
    assert.ok(simulate({...partial,runs:100}).avgDurationMs>0);
    assert.equal(undergroundClock(150,{stage:150,underSteps:8,aliveAfter:[1],clearSteps:[5]},n).wallMs,n===1?18000:12000);
  }
});
