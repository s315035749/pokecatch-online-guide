import assert from 'node:assert/strict';
import test from 'node:test';
import {sample} from './box-team-fixtures.mjs';
import {inspectTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {prepare,simulate,simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {fight} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {randomStream} from '../docs/.vitepress/theme/utils/winFloors.mjs';
import {summarize} from '../docs/.vitepress/theme/utils/boxTeam/statistics.mjs';

test('split seeds reproduce a single batch and published reports for all four modes',()=>{
  for(const mode of ['underground','bloc','candy','elite']){
    const {condition,team}=inspectTeam(sample(mode));
    const q={...condition,team,seed:29201,runs:100};
    const whole=simulate(q);
    const parts=[simulateBatch({...q,runs:27}),simulateBatch({...q,seed:29228,runs:73})];
    const merged=summarize(q,parts);
    const single=summarize(q,[simulateBatch(q)]);
    assert.deepEqual(merged,single);
    assert.equal(merged.avgDamage,whole.avgDamage);
    assert.equal(merged.exits,whole.exits);
    assert.throws(()=>summarize(q,[parts[0],parts[0]]),/Overlapping/);
    if(whole.depth){
      for(const k of ['median','mean','low','high','lowest'])assert.equal(merged[k],whole.depth[k]);
    }
    if(mode==='candy')for(const k of ['rare','xl','big'])assert.equal(merged[k],whole.scheduled[k]);
    if(mode==='bloc')for(const k of ['blocks','rainbow','median','low','high'])assert.equal(merged[k],whole.bloc[k]);
    if(mode==='elite')assert.equal(merged.wins,whole.wins);
    if(mode==='underground')assert.equal(merged.lootVerified,false);
  }
});

test('factory settlement includes 50 only for runs that reached the reward',()=>{
  const batch=(seed,n,counts)=>({seed,n,counts,turns:0,wins:0,damage:0,exits:0});
  const q={mode:'candy',fromFloor:1};
  const before=summarize(q,[batch(1,2,{48:1,49:1})]);
  const at=summarize(q,[batch(3,1,{50:1})]);
  const both=summarize(q,[batch(1,2,{48:1,49:1}),batch(3,1,{50:1})]);
  assert.equal(both.median,49);
  assert.ok(at.rare>before.rare||at.big>before.big||at.xl>before.xl);
  for(const k of ['rare','xl','big'])assert.equal(both[k],(2*before[k]+at[k])/3);
});

test('a shared map cannot reuse enemy scores across teams for any of 20 trials',()=>{
  const {team,condition}=inspectTeam(sample('underground'));
  const a={...condition,team,seed:29201,toFloor:20,runs:100};
  const b={...a,team:[team[1],team[2],team[0]]};
  const cache=new Map();
  for(let i=0;i<20;i++){
    prepare(a,i,cache);
    const reused=prepare(b,i,cache),fresh=prepare(b,i);
    assert.deepEqual(fight(reused,randomStream(73001+i)),fight(fresh,randomStream(73001+i)));
  }
});
