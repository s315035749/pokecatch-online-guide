// Replay the original fixed-rage fixtures with their published tables.
import './fixtures/battle-0342.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const {defaultMember,modeLimit}=await import('../docs/.vitepress/theme/utils/winModes.mjs');
const {prepare,simulate}=await import('../docs/.vitepress/theme/utils/winRate.mjs');
const {fight}=await import('../docs/.vitepress/theme/utils/winCombat.mjs');
const {randomStream}=await import('../docs/.vitepress/theme/utils/winFloors.mjs');

// 0.6.311 Chrome Adventure.step / meter, day, clear, automatic switch.
// Seed 311400 loses members after rage events 21, 35 and 44 of 49.
test('boss rage uses starting party size through knockouts',()=>{
  const party=[248,94,212,47,442,130].map(id=>({...defaultMember(id),shiny:true,shinyBonus:20}));
  for(const [seed,won,damage] of [
    [311000,false,[2405]],
    [311200,false,[3491,4475,6232]],
    [311400,true,[4699,964,5574,3818,4049]],
    [311600,true,[3463,4559,3075,2492,3356,2436]]
  ]){
    const team=party.slice(0,damage.length);
    for(const entry of [{mode:'zone'},{mode:'elite',encounter:'zone',tier:0}]){
      const model=prepare({...entry,target:150,team,night:false});
      const result=fight(model,randomStream(seed));
      assert.deepEqual([result.win,result.damage],[won,damage]);
    }
  }
});

test('raid aura averages the actual team and leaves power unchanged',()=>{
  const team=[248,94].map(id=>({...defaultMember(id),rank:5}));
  const raidAllies=[212,47,442,130].map((id,i)=>({...defaultMember(id),rank:i+1,shiny:i===1}));
  const q={mode:'raid',target:1,night:false,team,raidAllies};
  const model=prepare(q);
  assert.equal(modeLimit('raid'),2);
  assert.equal(model.foes[0].max,23873);
  assert.equal(model.groups[0].power,0.9685534591194969);
  assert.deepEqual(fight(model,randomStream(317900)).damage,[5632,3905,2867,2002,2309,7214]);
  assert.equal(prepare({...q,raidAllies:[]}).foes[0].max,35911);
  assert.equal(prepare({...q,team:team.map(m=>({...m,shiny:true}))}).foes[0].max,17854);
  assert.equal(prepare({...q,team:team.map(m=>({...m,level:25}))}).foes[0].max,17854);
  assert.equal(simulate({...q,runs:100,seed:317900}).damage.length,6);
  assert.throws(()=>prepare({...q,raidAllies:raidAllies.concat(team)}),RangeError);
  assert.throws(()=>prepare({...q,team:team.concat(raidAllies)}),RangeError);
  assert.equal(prepare({...q,mode:'zone',target:150}).allies.length,2);
});

test('Bloc falls back to neutral scoring or the actual status move',()=>{
  for(const [id,target,damage] of [[172,450,549],[132,317,210],[103,317,46591],[248,306,35761]]){
    const q={mode:'bloc',target,team:[defaultMember(id)],night:false,flavor:'all'};
    assert.deepEqual(prepare(q).runTimed(490003).damage,[damage]);
  }
});

test('legacy static events split one ordinary attack and have no rage meter',()=>{
  const team=[248,94,212,47,442,130].map(id=>defaultMember(id));
  for(const [size,seed,win,steps] of [[1,348600,false,4],[3,348700,false,13],[5,348801,true,23],[6,348900,true,22]]){
    const model=prepare({mode:'event',target:146,team:team.slice(0,size),night:false});
    assert.equal(model.foes[0].boss,false);
    let actual;
    const r=fight(model,randomStream(seed),model.groups,(_,result)=>{actual=result.steps;});
    assert.deepEqual([r.win,actual],[win,steps]);
  }
});
