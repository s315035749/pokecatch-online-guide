import test from 'node:test';
import assert from 'node:assert/strict';
import {available,challengeStage,challengeRosters,defaultMember,modeLimit,modes,validMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {prepare,simulate} from '../docs/.vitepress/theme/utils/winRate.mjs';
import targets from '../docs/.vitepress/data/win-targets.json' with {type:'json'};
const team=[248,94,212,47,442,130].map(id=>defaultMember(id));
function config(mode,extra={}){
  return {mode,target:available[mode][0].id,team:team.slice(0,modeLimit(mode)),tier:['elite','league'].includes(mode)?1:0,
    night:false,runs:100,seed:2026,fromFloor:3,toFloor:4,flavor:'spa',targetStep:2,boost:1,targetDmg:10000,enemies:[defaultMember(150)],...extra};
}
test('One member’s modifiers have no effect on anyone else and follow party order',()=>{
  const a={...team[0],shiny:true,shinyBonus:2,taste:'atk',tastePct:13.4,penalty:'spa',penaltyPct:7.5};
  const b={...team[1],shiny:true,shinyBonus:18};
  const calc=(...members)=>prepare(config('zone',{team:members})).allies.map(m=>m.stats);
  const [first,second]=calc(a,b);
  assert.deepEqual(calc(b,a),[second,first]);
  const changed=calc({...a,shinyBonus:20},b);
  assert.notDeepEqual(changed[0],first);assert.deepEqual(changed[1],second);
  assert.ok(calc({...a,tastePct:20},b)[0].atk>first.atk);
  assert.ok(calc({...a,penaltyPct:20},b)[0].spa<first.spa);
  assert.ok(calc({...a,shinyBonus:14},b)[0].hp>first.hp);
  assert.deepEqual(calc({...a,shiny:false,shinyBonus:20}),calc({...a,shiny:false,shinyBonus:0}));
  assert.equal(validMember({...a,penalty:'atk'}),false);
  for(const patch of [{shinyBonus:22},{shinyBonus:-2},{shinyBonus:3},{tastePct:-1},{penaltyPct:21},{shinyBonus:Infinity},{level:0}])assert.equal(validMember({...a,...patch}),false);
});
test('All eligible forms have a capture encounter, including Mega and roaming opponents',()=>{
  const ids=available.chroma.map(x=>x.id);
  assert.deepEqual(new Set(ids),new Set(targets.shinyTargets));
  assert.equal(ids.length,new Set(ids).size);
  for(const target of ids){
    const m=prepare(config('chroma',{target}));
    assert.equal(m.tier,5);assert.equal(m.catchRate,0.01);
    assert.ok(Number.isFinite(m.foes[0].max)&&m.foes[0].max>0);
  }
  assert.equal(prepare(config('elite',{target:150,tier:5})).catchRate,0);
  assert.ok(prepare(config('chroma',{target:150})).foes[0].max!==prepare(config('elite',{target:150,tier:5})).foes[0].max);
});
test('Catch estimates account for defeat, win-conditional probability and independent retries',()=>{
  const lost=simulate(config('chroma',{target:150,team:[defaultMember(1,1)]}));
  assert.equal(lost.wins,0);assert.equal(lost.catchChance,0);assert.equal(lost.attempts,null);
  const r=simulate(config('zone',{target:150}));
  assert.ok(r.wins>0);assert.equal(r.catchChance,r.rate*(3/255));
  assert.ok(Math.abs(r.catchIn100-(1-(1-r.catchChance)**100))<1e-10);
  assert.ok(Math.abs(r.attempts*r.catchChance-1)<1e-10);
});
test('Results account for every trial, all damage and active members for each gameplay family',()=>{
  for(const mode of modes){
    const q=config(mode);const r=simulate(q);
    assert.equal(r.n+r.timeouts,q.runs,mode);
    assert.equal(r.wins+Object.values(r.failures).reduce((n,x)=>n+x,0),r.n,mode);
    assert.equal(r.damage.length,q.team.length,mode);
    assert.ok(r.n>0&&Number.isFinite(r.avgDamage)&&r.avgDamage>0,mode);
    assert.equal(r.total,r.damage.reduce((n,x)=>n+x,0),mode);
    assert.ok(r.rate>=0&&r.rate<=1,mode);
    if(modeLimit(mode)<6)assert.throws(()=>prepare({...q,team}),RangeError);
  }
});
test('Inclusive ranges can span over 50 floors while retaining game and simulator limits',()=>{
  const q=config('underground',{fromFloor:11,toFloor:12});
  assert.throws(()=>prepare({...q,toFloor:1001}),RangeError);
  assert.throws(()=>prepare({...q,fromFloor:13}),RangeError);
  const r=simulate(q);assert.ok(r.avgStage<=2&&r.avgStage>=0);
  const tower=config('tower',{team:[{...defaultMember(64602),rank:5}],date:'2026-12-21',fromFloor:200,toFloor:250});
  const groups=prepare(tower).groups;
  assert.deepEqual([groups[0].floor,groups.at(-1).floor,groups.length],[200,250,51]);
  assert.equal(simulate(tower).n,100);
  assert.throws(()=>simulate({...tower,fromFloor:0}),RangeError);
  assert.throws(()=>simulate({...tower,toFloor:250.5}),RangeError);
});
test('Damage goals',()=>{
  const lo=simulate(config('worldboss',{targetDmg:1})),hi=simulate(config('worldboss',{targetDmg:1000000000}));
  assert.equal(lo.rate,1);assert.equal(hi.rate,0);assert.equal(lo.total,hi.total);
  assert.ok(simulate(config('worldboss',{boost:2})).avgDamage>lo.avgDamage);
});

test('Legendary picker keeps roaming and event species, while Mega and Primal forms have a separate picker',()=>{
  const legends=challengeRosters.elite.map(b=>b.id);
  const raids=challengeRosters.mega.map(b=>b.id);
  assert.equal(new Set([...legends,...raids]).size,legends.length+raids.length);
  for(const {id} of [...available.roam,...available.event]) assert.ok(legends.includes(id),'Missing legend '+id);
  for(const id of [71501,71502,73801,73811,73841,77191,73821,73831]) {
    assert.ok(raids.includes(id),'Missing raid '+id);
    assert.ok(!legends.includes(id),'Unexpected raid '+id);
  }
  assert.ok(legends.includes(150) && legends.includes(382) && legends.includes(383));
});
test('Both pickers support normal capture, five elite tiers and shiny capture for eligible opponents',()=>{
  const zones=[...challengeRosters.elite,...challengeRosters.mega];
  const roster=zones.filter(b=>challengeStage(b,1));
  assert.deepEqual(new Set(roster.map(b=>b.id)),new Set(targets.shinyTargets));
  for(const boss of roster){
    const stages=Array.from({length:7},(_,i)=>{
      const spec=challengeStage(boss,i);
      const plan=prepare(config(spec.mode,{...spec,target:boss.id}));
      assert.equal(plan.foes[0].id,i===0?boss.id:boss.eliteId);
      return plan;
    });
    assert.equal(stages[0].catchRate,boss.roam?targets.roamCatch:boss.mega?0.01:3/255);
    assert.deepEqual(stages.slice(1,6).map(s=>s.tier),[1,2,3,4,5]);
    assert.ok(stages.slice(1,6).every(s=>s.catchRate===0));
    assert.equal(stages[6].tier,5);
    assert.equal(stages[6].catchRate,targets.catchRate);
  }
  for(const b of zones.filter(z=>!challengeStage(z,1))){
    assert.equal(challengeStage(b,0).mode,'zone');
    assert.equal(challengeStage(b,6),null);
  }
});

// Observed on v0.6.247, build c3fc96bd86, Lv.100 R0 Tyranitar, no taste.
test('One shiny bonus matches the engine panel at zero, the first step, midrange and cap',()=>{
  const panel=m=>prepare(config('zone',{target:150,team:[m]})).allies[0].stats;
  const mon={...defaultMember(248),shiny:true};
  assert.deepEqual(panel(mon),panel({...mon,shiny:false}));
  for(const [shinyBonus,hp,atk,spa] of [[0,310,273,195],[2,316,278,198],[10,341,300,214],[20,372,327,234]]){
    const actual=panel({...mon,shinyBonus});
    assert.deepEqual([actual.hp,actual.atk,actual.spa],[hp,atk,spa]);
  }
  assert.deepEqual(panel({...mon,shinyBonus:4,dex:18}),panel({...mon,shinyBonus:4}));
});
