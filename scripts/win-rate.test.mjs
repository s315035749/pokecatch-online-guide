import assert from 'node:assert/strict';
import test from 'node:test';
import {simulate,prepare,interval} from '../docs/.vitepress/theme/utils/winRate.mjs';
import refs from '../docs/.vitepress/data/win-reference.json' with {type:'json'};
import targets from '../docs/.vitepress/data/win-targets.json' with {type:'json'};
const [duo,single,trio,elite,normal,party]=refs.samples;
test('All available opponents have finite stats and selectable attacks for every tier',()=>{
  assert.equal(refs.build,targets.build);
  for (const [mode,list] of [['zone',targets.zones],['gym',targets.gyms]]) {
    for (const row of list) for (let tier=0;tier<=(row.adj ? 5 : 0);tier++) {
      const model=prepare({...party,mode,target:row.id,tier});
      assert.ok(model.foes.every(m=>Number.isFinite(m.max)&&m.max>0));
      for(const pair of model.pairs.flat()) for (const option of [pair.out,pair.incoming]) assert.ok(Number.isFinite(option.main.score)&&option.main.score>0);
    }
  }
});
test('Observed starting HP does not change with party size',()=>{
  for(const sample of [duo,single,trio]) assert.deepEqual(prepare(sample).foes.map(m=>m.max),[159,161]);
  // The two normal reference parties and the elite I party have different
  // sizes and ranks. Use their own source's observed boss HP.
  const [normalHp,eliteHp]=refs.version==='0.6.401'?[16688,11924]:[19163,24975];
  for(const sample of [normal,party])assert.equal(prepare(sample).foes[0].max,normalHp);
  assert.equal(prepare(elite).foes[0].max,eliteHp);
});
test('Repeating the seed reproduces the result; team changes matter',()=>{
  const seen=[];
  const run=simulate(duo,p=>seen.push(p.done));
  assert.deepEqual(run,simulate(duo));
  assert.equal(seen.at(-1),duo.runs);
  assert.ok(seen.every((n,i)=>i===0 || n>seen[i-1]));
  assert.notEqual(simulate(party).rate,simulate(normal).rate);
  assert.ok(interval(0,100)[1]>0 && interval(100,100)[0]<1);
});
test('Reference samples: check coarse agreement and accounting, not general accuracy',()=>{
  for (const q of refs.samples) {
    const r=simulate(q);
    console.log(q.mode,q.team.length,`engine ${q.wins}, estimate ${r.wins}, n=${r.n}`);
    assert.equal(r.n+r.timeouts,q.runs);
    assert.equal(r.wins+r.stops.reduce((n,x)=>n+x,0),r.n);
    assert.ok(r.damage.every(n=>Number.isFinite(n)&&n>=0));
    assert.ok(r.alive.every(n=>n>=0 && n<=r.n));
    assert.ok(Math.abs(q.wins/q.runs-r.rate)<=0.12);
  }
});
test('Reject invalid teams, targets, difficulties, and unbounded work',()=>{
  for(const change of [{runs:Infinity},{target:-1},{tier:6},{team:[]},{team:[...party.team,party.team[0]]},{team:[{...single.team[0],level:0}]},{seed:-1},{dex:30}]) assert.throws(()=>simulate({...single,...change}),RangeError);
});
