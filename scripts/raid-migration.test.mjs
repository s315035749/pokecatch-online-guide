import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEngine } from '../../sim/core/engine.mjs';
import { assemble, checkStages, firstReward, raidOrder, variants } from './publish-raid-repeat.mjs';
import { wilson, readData, signature } from './raid-repeat.mjs';
import { restrictedMisses, checkMisses } from './raid-restrictions.mjs';
import { validateEvidence } from './validate-mega-raid-challenges.mjs';

test('Restricted capture results distinguish a failed measurement from a qualifying build',()=>{
  const miss={lane:'zeroAll',minimum:null,peak:79.835,n:40000,wins:31934,initialWins:8010,start:120000000,ci95:wilson(31934,40000)};
  const rows=restrictedMisses([miss,{lane:'zeroShiny',minimum:0}]);
  assert.equal(rows.length,1);
  checkMisses(rows,80,validateEvidence,'capture');
  assert.throws(()=>checkMisses([...rows,...rows],80,validateEvidence,'capture'));
  assert.throws(()=>checkMisses([{...rows[0],rate:80}],80,validateEvidence,'capture'));
  assert.throws(()=>checkMisses([{...rows[0],rate:85,wins:34000,ci95:wilson(34000,40000)}],80,validateEvidence,'capture'));
});

const engine=await createEngine({autoUpdate:false});
engine.g.Game.load();
const current=readData();
const ids=raidOrder(engine.g);
const stage=b=>({foeId:b.foeId,build:current.build,capture:b.capture,elite1:b.elites[1]});

test('Eight first-clear rewards use the primary Supreme Gem, including Water for #73821',()=>{
  const types=['water','rock','psychic','dragon','dragon','ground','psychic','dragon'];
  assert.deepEqual(ids.map(id=>firstReward(engine.g,id).type),types);
  assert.equal(firstReward(engine.g,73821).zh,'水属性至尊宝石');
  assert.equal(firstReward(engine.g,73821).en,'Water Supreme Gem');
});

test('Publishing refuses a missing rotation result instead of copying Elite I to capture',()=>{
  assert.throws(()=>assemble(current,new Map(),engine),/Missing completed stage results for #73821/);
});

test('Live capture recommendations and first clears stay distinct on reassembly',()=>{
  const results=new Map(current.bosses.map(b=>[b.foeId,stage(b)]));
  const rebuilt=assemble(current,results,engine);
  for(const boss of rebuilt.bosses){
    const original=current.bosses.find(b=>b.foeId===boss.foeId);
    assert.deepEqual(boss,original);
    assert.equal(boss.eliteReward.type,boss.types[0]);
    const rows=variants(boss.capture);
    const posted=new Map(rows.map(row=>[signature(row),row]));
    for(const recommendation of boss.capture.top10){
      const match=posted.get(signature(recommendation));
      assert(match);
      assert.deepEqual(match.evidence,recommendation.evidence);
      assert.equal(match.costScore,recommendation.costScore);
    }
  }
  const row=structuredClone(results.get(73821));
  assert.throws(()=>checkStages({...row,elite1:row.capture},73821,current.build));
  assert.throws(()=>checkStages({...row,build:'293b5bb7e4'},73821,current.build));
  const sample=row.capture.squads[0].variants[0];
  sample.evidence.wins--;
  assert.throws(()=>checkStages(row,73821,current.build));
});
