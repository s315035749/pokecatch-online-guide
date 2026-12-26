import test from 'node:test';
import assert from 'node:assert/strict';
import {groudon,regionsFor,groudonSquads} from '../docs/.vitepress/theme/utils/primalGroudon.mjs';
import {teamSimulation,guideSettings} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {challengeStage} from '../docs/.vitepress/theme/utils/winModes.mjs';
import rules from '../docs/.vitepress/data/win-rules.json' with {type:'json'};
import {simulate,simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';

test('Primal Groudon has seven independent stages, with one continuous team until Shiny capture',()=>{
  const {plans}=groudon;
  assert.deepEqual(Object.keys(plans).sort(),['1','2','3','4','5','capture','chroma']);
  const first=plans.capture[0];
  assert.deepEqual(first.ids,[382,70031,45,407,103,465]);
  for(const key of ['capture','1','2','3','4','5']){
    assert.deepEqual(plans[key][0].ids,first.ids);
    assert.deepEqual(plans[key][0].points.map(p=>p.dex),[40,50,60,70,80,90,100]);
    assert(plans[key].every(p=>!p.extra.length));
  }
  assert.deepEqual(plans.chroma[0].ids,first.ids.with(1,70801));
  assert.deepEqual(plans.chroma[0].points.map(p=>p.dex),[80,90,100]);
  assert.deepEqual(plans.chroma[0].extra,[70801]);
  assert.deepEqual(regionsFor(first).sort(),['hoenn','kanto','sinnoh']);
  assert.deepEqual(regionsFor(plans.chroma.find(p=>p.name==='pair')).sort(),['hoenn','johto','kanto','sinnoh']);
});

function* editorBuilds(){
  let count=0;
  for(const diff of Object.keys(groudon.plans))for(const plan of groudonSquads(diff,k=>k))for(const build of plan.variants){
    const request=build.measured;
    const point={dex:build.monBuilds[0].sd*10,wins:Math.round(build.winRate*10),turns:Math.round(build.avgTurns*1000)};
    for (const [i,m] of request.team.entries()) {
      const b=build.monBuilds[i];
      assert.equal(b.r,m.rank);assert.equal(b.spct,m.shinyBonus);
      assert.equal(b.t,m.taste?17:0);
      assert.equal(b.lbl, ['闪+'+m.shinyBonus+'%',m.taste==='atk'?'辣+20%':m.taste?'涩+20%':'','R5'].filter(Boolean).join('·'));
    }
    const value=teamSimulation(JSON.parse(JSON.stringify({version:1,request})));
    assert.equal(value.screen,'mega');assert.equal(request.target,73831);
    const stage=diff==='chroma'?6:diff==='capture'?0:Number(diff);
    const {mode,tier}=challengeStage(value.row,stage);
    const q=guideSettings(value.request,{mode,tier,night:request.night,team:value.request.team,target:request.target,runs:request.runs,seed:request.seed},true);
    assert.deepEqual(q.team.map(m=>m.id),plan.ids);
    assert(q.team.every(m=>m.shiny&&m.rank===5&&m.level===100&&m.shinyBonus===point.dex/5));
    assert.equal(q.runs,groudon.trials);assert.equal(q.seed,request.seed);
    assert.deepEqual(q.team.map(m=>m.taste),request.team.map(m=>m.taste));
    assert.equal(q.night,request.night);
    yield {q,request,stage,point};
    count++;
  }
  assert.equal(count,61+166);
}

test('all Primal Groudon builds round-trip and all seven stages run under the loaded rules',()=>{
  const seen=new Set();
  for(const {request,stage,point} of editorBuilds()){
    assert.ok(point.wins>=([0,6].includes(stage)?825:20));
    if(seen.has(stage))continue;
    seen.add(stage);
    const result=simulateBatch({...request,seed:111050000+stage,runs:1});
    assert.equal(result.n,1);
    assert(result.turns>0);
    if(stage===0||stage===6)assert(result.steps>0);
    assert.equal(result.catchRate??0,stage===0||stage===6 ? .01 : 0);
    if(stage===1)assert.deepEqual(point,{dex:40,wins:923,turns:8220});
  }
  assert.equal(seen.size,7);
});

// Explicit replay fails on a mismatched site. Current builds run the transfer
// and stage tests above, without treating the archive as a live score oracle.
const replay=rules.version===groudon.version||process.env.ELITE_GROUDON_REPLAY==='1';
test('Primal Groudon public builds reproduce every published score through the full editor',{
  skip:!replay && 'Requires the original 0.6.31 simulator and data (set ELITE_GROUDON_REPLAY=1 for a strict check)'
},()=>{
  assert.equal(rules.version,groudon.version);
  assert.equal(rules.build,groudon.build);
  assert.equal(rules.sha256,'b82d7dc96753ce27c48ac7cf2aa835ca52eeb3adaf22f505b231b7c0f81ebb4a');
  let count=0;
  for(const {q,stage,point} of editorBuilds()){
    const result=simulate(q);
    assert.equal(result.n,1000);assert.equal(result.wins,point.wins);
    assert.equal(result.avgTurns,point.turns/1000);
    assert.equal(result.catchRate,stage===0||stage===6 ? .01 : 0);
    assert.ok(point.wins>=(result.catchRate?825:20));count++;
  }
  assert.equal(count,61+166);
});
