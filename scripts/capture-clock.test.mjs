import assert from 'node:assert/strict';
import test from 'node:test';
import {captureClock} from '../docs/.vitepress/theme/utils/captureClock.mjs';
import {defaultMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {simulate,simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {summarize} from '../docs/.vitepress/theme/utils/boxTeam/statistics.mjs';
import {example,nodeSolver} from './box-elite-example.mjs';

const shiny={mode:'chroma',target:150,tier:0,night:false};
const box={mode:'elite',encounter:'chroma',target:150,tier:0,night:false};
const sample={n:100,rate:.5,avgSteps:9,catchRate:.01,directDefeats:0};
const close=(a,b)=>assert(Math.abs(a-b)<1e-8,a+' vs '+b);

test('count the opening and terminal ticks, one loop after misses or wipes, none after direct resets',()=>{
  const t=captureClock(shiny,sample);
  assert.equal(t.status,'continuous');
  assert.equal(t.catchChance,.005);
  assert.equal(t.expectedRuns,200);
  assert.equal(t.expectedThrows,100);
  close(t.expectedLoops,199);
  close(t.expectedSteps,1999);
  close(t.expectedSeconds,5597.2);
  close(t.battleSeconds,25.2);
  close(t.expectedElapsedSeconds,5594.4);
  close(t.battleElapsedSeconds,22.4);
  const fast=captureClock(box,{...sample,directDefeats:25},{speed:4});
  assert.equal(fast.stepMs,1120);
  close(fast.expectedSteps,1949);
  close(fast.expectedSeconds,1949*1.12);
  close(fast.battleSeconds,10.08);
  assert.throws(()=>captureClock(box,sample,{speed:2}),RangeError);
});

test('do not turn rounds, archived incomplete averages, or zero observed wins into an ETA',()=>{
  for(const missing of [undefined,{...sample,n:0},{...sample,avgSteps:undefined,avgTurns:15}]){
    const t=captureClock(shiny,missing);
    assert.equal(t.status,'no-data');
    assert.equal(t.battleSeconds,null);
    assert.equal(t.expectedSeconds,null);
  }
  for(const [stats,status] of [[{rate:0},'zero-wins'],[{directDefeats:undefined},'unknown-retries'],
    [{catchRate:undefined},'no-probability']]){
    const t=captureClock(shiny,{...sample,...stats});
    assert.equal(t.status,status);
    assert.equal(t.expectedSeconds,null);
    assert.equal(t.battleSeconds,25.2);
    if(status==='unknown-retries'){
      close(t.retryBoundsSeconds[0],1899*2.8);
      close(t.retryBoundsSeconds[1],1999*2.8);
    }
  }
  for(const q of [{mode:'raid',target:1},{mode:'elite',target:150,tier:1},
    {mode:'zone',target:150,tier:2},{mode:'chroma',target:0}]){
    assert.equal(captureClock(q,sample).status,'unsupported');
  }
});

test('separate gated and encounter-only estimates from direct, repeatable static encounters',()=>{
  for(const [mode,target,status] of [['zone',150,'approach'],['roam',243,'roaming'],
    ['chapterRaid',70181,'no-throw'],['worldCatch',493,'world-window']]){
    const t=captureClock({mode,target},sample);
    assert.equal(t.status,status);
    assert.equal(t.battleSeconds,25.2);
    assert.equal(t.expectedSeconds,null);
  }
  const direct=captureClock({mode:'zone',target:382},{...sample,catchRate:3/255});
  close(direct.expectedThrows,82.1449959564908);
  close(direct.expectedRuns,164.2899919129816);
  for(const [mode,target,gate] of [['chroma',150,null],['mega',71501,'mega'],['chroma',71501,'mega'],
    ['chroma',483,'day'],['zone',491,'new'],['zone',386,'rotation']]){
    const t=captureClock({mode,target},sample);
    assert.equal(t.status,'continuous');
    assert.equal(t.gate,gate);
  }
});

// 0.6.292 / 34d9d7d808 native Adventure.step totals, not derived from turns.
test('Mewtwo: 100 native trials match public simulation and unequally sized Box batches',()=>{
  const team=[435,452,55501,477,73541,589].map(id=>({...defaultMember(id),rank:5,
    taste:id===55501?'spa':'atk',penalty:id===55501?'atk':'spa'}));
  const seed=12776448;
  const stats=simulate({...shiny,team,seed,runs:100});
  assert.deepEqual([stats.wins,stats.steps,stats.directDefeats,stats.avgSteps],[79,14540,0,145.4]);
  const a=simulateBatch({...box,team,seed,runs:9});
  const b=simulateBatch({...box,team,seed:seed+9,runs:91});
  const merged=summarize(box,[a,b]);
  assert.deepEqual(captureClock(box,merged),captureClock(shiny,stats));
  close(captureClock(box,merged).expectedSeconds,51885.8075949367);
  const {steps,...legacy}=a;
  assert.equal(captureClock(box,summarize(box,[legacy,b])).status,'no-data');
});

// 0.6.33 build 85caf67db8. Replayed in research/elite-clock-0633/paired.mjs.
test('native boss-only entry and terminal steps across encounters, independent of a capture roll',()=>{
  const team=[248,94,212,47,442,130].map(id=>({...defaultMember(id),rank:5,shiny:true,shinyBonus:20}));
  for(const [encounter,target,seed,steps,wins] of [
    ['zone',150,96010000,485,12],['zone',382,96010100,864,12],['chroma',150,96010200,2207,0],
    ['mega',71501,96010300,951,1],['chapterRaid',70181,96010400,816,12],['roam',243,96010500,529,12]
  ]){
    const q={...box,encounter,target,team,runs:12,seed,...encounter==='chapterRaid'&&{shinyFoe:false}};
    const b=simulateBatch(q);
    assert.deepEqual([b.steps,b.wins],[steps,wins],encounter);
  }
  const raid=simulate({mode:'raid',target:1,team:team.slice(0,2),night:false,seed:656000,runs:100});
  assert.equal(raid.avgSteps,undefined);
});

test('real worker carries timing to the selected plan',async()=>{
  const solver=nodeSolver();
  try{
    for(const [encounter,id] of [['chroma',150],['zone',382],['chapterRaid',70181]]){
      const target={encounter,id,tier:0,...encounter==='chapterRaid'&&{shinyFoe:false}};
      const report=await solver.start({...example(),target,maxOrders:3,
        context:{simulation:true}}).result;
      assert.equal(report.status,'complete',encounter);
      const {condition,selected}=report.plans[0];
      assert.equal(selected.n,100);
      assert(selected.avgSteps>1);
      const t=captureClock(condition,selected);
      close(t.battleSeconds,selected.avgSteps*2.8);
      if(encounter==='chapterRaid')assert.equal(t.status,'no-throw');
      else assert.equal(selected.catchRate,report.plans[0].catchRate);
    }
  }finally{await solver.close()}
});
