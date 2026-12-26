import assert from 'node:assert/strict';
import test from 'node:test';
import {captureClock,captureMetrics} from '../docs/.vitepress/theme/utils/captureClock.mjs';
import {defaultMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {simulate,simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {summarize} from '../docs/.vitepress/theme/utils/boxTeam/statistics.mjs';
import {example,nodeSolver} from './box-elite-example.mjs';
import {pickBox} from '../docs/.vitepress/theme/utils/box.mjs';

const base={tier:0,night:false,runs:100};
const hoopa={...base,mode:'chroma',target:720,seed:96010600,
  team:[72481,435,625,452,553,461].map(id=>({...defaultMember(id),rank:5,shiny:true,shinyBonus:10,taste:'atk'}))};
const mewtwo={...base,mode:'zone',target:150,seed:150050,
  team:[248,94,212,47,442,130].map(id=>({...defaultMember(id),rank:5,shiny:true,shinyBonus:20}))};
const sample={n:100,rate:.5,avgSteps:9,catchRate:.01,directDefeats:0};
const empty={baseRate:null,battleSeconds:null,attempts:null,totalSeconds:null,scope:'unsupported'};
const close=(a,b)=>assert(Math.abs(a-b)<1e-8,`${a} vs ${b}`);

test('Shiny Hoopa: public result and uneven Box batches use all entries and the original retry clock',()=>{
  const q={...hoopa,mode:'elite',encounter:'chroma'};
  const stats=simulate(hoopa);
  const box=summarize(q,[simulateBatch({...q,runs:11}),simulateBatch({...q,runs:89,seed:q.seed+11})]);
  const result=captureMetrics(hoopa,Object.freeze(stats));
  assert.deepEqual(captureMetrics(q,box),result);
  assert.equal(result.scope,'continuous');
  assert.equal(result.baseRate,.01);
  // 0.6.33 / 85caf67db8, paired.mjs: all 100 native seeds matched.
  assert.deepEqual([stats.wins,stats.steps],[81,8966]);
  close(result.battleSeconds,stats.steps*1.12/100);
  close(result.attempts,100/.81);
  close(result.totalSeconds,(stats.steps+100-.81)*1.12/.81);
  assert.equal(result.totalSeconds,captureClock(hoopa,stats,{speed:4}).expectedSeconds);
  assert.deepEqual(simulate(hoopa),stats);
});

test('ordinary Mewtwo counts only repeated boss segments, not four wild encounters or inter-run waits',()=>{
  const r=simulate(mewtwo);
  assert.deepEqual([r.wins,r.steps],[100,4187]);
  const m=captureMetrics(mewtwo,r);
  assert.equal(m.scope,'boss-only');
  assert.equal(m.baseRate,3/255);
  close(m.battleSeconds,46.8944);
  close(m.attempts,82.1449959564908);
  close(m.totalSeconds,82.1449959564908*46.8944);
  assert.equal(captureClock(mewtwo,r,{speed:4}).expectedSeconds,null);
  const kyogre=captureMetrics({...mewtwo,target:382},{...sample,catchRate:3/255});
  assert.equal(kyogre.scope,'continuous');
  close(kyogre.totalSeconds,(164.2899919129816*10-1)*1.12);
});

test('count a step for a missed throw or a wipe, none for direct defeat or the final exit',()=>{
  const direct={...sample,directDefeats:25};
  for(const [mode,target] of [['chroma',72001],['mega',71501],['chroma',71501],['chroma',386]]){
    const m=captureMetrics({mode:'elite',encounter:mode,tier:0,target},direct);
    assert.equal(m.scope,'continuous');
    assert.equal(m.baseRate,.01);
    close(m.attempts,200);
    close(m.totalSeconds,(200*9+149)*1.12);
  }
  const m=captureMetrics(hoopa,{...sample,directDefeats:undefined});
  assert.equal(m.attempts,200);
  assert.equal(m.totalSeconds,null);
});

test('roaming Master Ball changes the expected number of encounters but not the unboosted rate',()=>{
  for(const masterBall of [true,false]){
    const q={...mewtwo,mode:'roam',target:243,masterBall,seed:243050};
    const r=simulate(q);
    const m=captureMetrics(q,r);
    assert.equal(m.baseRate,.04);
    assert.equal(m.scope,'boss-only');
    assert.equal(m.attempts,masterBall?1:25);
    close(m.totalSeconds,m.attempts*m.battleSeconds);
    assert.equal(m.attempts,r.attempts);
  }
  const q={...mewtwo,mode:'worldCatch',target:493,seed:493050};
  const r=simulate(q);
  const world=captureMetrics(q,r);
  assert.equal(world.scope,'boss-only');
  assert.equal(world.attempts,100);
  close(world.totalSeconds,r.steps*1.12);
});

test('missing steps, zero wins and absent throw probability never invent a continuous estimate',()=>{
  const q={...hoopa,seed:1234,team:[defaultMember(10,1)]};
  const r=simulate(q);
  assert.equal(r.wins,0);
  assert.deepEqual(captureMetrics(q,r),{baseRate:.01,battleSeconds:2.24,attempts:null,totalSeconds:null,scope:'boss-only'});
  for(const s of [undefined,{...sample,n:0},{...sample,rate:undefined,avgTurns:20}]){
    assert.deepEqual(captureMetrics(hoopa,s),{...empty,baseRate:.01});
  }
  const legacy=captureMetrics(hoopa,{...sample,avgSteps:undefined,avgTurns:20});
  assert.deepEqual(legacy,{...empty,baseRate:.01,attempts:200});
  const missing=captureMetrics(hoopa,{...sample,catchRate:null});
  assert.deepEqual([missing.attempts,missing.totalSeconds],[null,null]);
  close(missing.battleSeconds,10.08);
});

test('chapter gems and other non-captures never show throws, daily raids have an unmodelled pity counter',()=>{
  const chapter={...mewtwo,mode:'chapterRaid',target:70181,shinyFoe:false};
  const r=simulate(chapter);
  assert.equal(r.catchRate,0);
  assert(captureClock(chapter,r,{speed:4}).battleSeconds>0);
  assert.deepEqual(captureMetrics(chapter,r),empty);
  for(const q of [undefined,{mode:'zone',target:0},{mode:'elite',target:720,tier:5},
    {mode:'zone',target:150,tier:1},{mode:'elite',encounter:'league',target:'kanto',tier:1},
    {mode:'elite',encounter:'chapterRaid',target:70181},{mode:'worldboss',target:493}]){
    assert.deepEqual(captureMetrics(q,sample),empty);
  }
  const raid={...mewtwo,mode:'raid',target:1,team:mewtwo.team.slice(0,2)};
  assert.deepEqual(captureMetrics(raid,simulate(raid)),{...empty,baseRate:.01});
});

test('real Box worker: selected alone provides the win rate, step count and throw rule',async()=>{
  const mons=[72481,435,625,452,553,461].map(id=>({id,level:100,rank:5,shiny:true,taste:{up:{atk:25},h:'spa'}}));
  const box=pickBox({mons,dex:Object.fromEntries(mons.map(m=>[m.id,{shiny:true}]))});
  const solver=nodeSolver();
  try{
    for(const [encounter,id] of [['chroma',720],['zone',150],['roam',243]]){
      const report=await solver.start({...example(),box,target:{encounter,id,tier:0},maxOrders:3,
        context:{simulation:true}}).result;
      assert.equal(report.status,'complete');
      const plan=report.plans[0];
      const m=captureMetrics(plan.condition,plan.selected);
      assert.equal(m.baseRate,plan.catchRate);
      close(m.battleSeconds,plan.selected.avgSteps*1.12);
      assert(plan.selected.wins>0);
      const balls=encounter==='zone'?82.1449959564908:1/plan.catchRate;
      close(m.attempts,balls*plan.selected.n/plan.selected.wins);
      const reset=encounter==='chroma'?m.attempts*(1-plan.selected.directDefeats/plan.selected.n)-1:0;
      close(m.totalSeconds,m.battleSeconds*m.attempts+1.12*reset);
    }
  }finally{await solver.close()}
});
