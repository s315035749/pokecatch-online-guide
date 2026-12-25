import test from 'node:test';
import assert from 'node:assert/strict';
import dex from '../docs/.vitepress/data/pokemon-index.json' with {type:'json'};
import rules from '../docs/.vitepress/data/box-rules.json' with {type:'json'};
import {loanPool} from '../docs/.vitepress/theme/utils/undergroundLoanPool.mjs';
import {partyIssue,beingOf} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {boxMembers} from '../docs/.vitepress/theme/utils/box.mjs';
import {statsOf} from '../docs/.vitepress/theme/utils/winStats.mjs';

const pool=loanPool();
const colors=id=>pool.filter(m=>m.id===id).map(m=>m.shiny);
const shinyMega=pool.find(m=>m.id===72481&&m.shiny);

test('loan catalog contains unique, stat-ready alternatives without identities or bonuses',()=>{
  const christmas=Number(!!dex[90125]);
  assert.equal(pool.length,1622+christmas);
  assert.equal(new Set(pool.map(m=>m.id)).size,812+christmas);
  assert.equal(new Set(pool.map(m=>m.id+'/'+m.shiny)).size,pool.length);
  assert.equal(pool.filter(m=>beingOf(m)==='mega').length,84);
  for(const m of pool){
    assert.deepEqual(m,{id:m.id,shiny:m.shiny,level:100,rank:5,up:{},h:'',ban:[]});
    assert.ok(!dex[m.id].legendary&&!dex[m.id].mythical);
    assert.ok(Object.values(statsOf(m)).every(Number.isFinite));
  }
});

test('only attainable colors, including persistent alternate forms and shiny raid patterns',()=>{
  for(const id of [90025,90225,150,151,38601,64602,71501,73821,77191])assert.deepEqual(colors(id),[]);
  for(const id of [66604,66613])assert.deepEqual(colors(id),[true]);
  for(const id of [132,17201,20127,35101,35102,35103,42101,47905,55501,666,66619,67609,68101,71001,71103,70061,70062,72481]){
    assert.deepEqual(colors(id),[false,true]);
  }
});

test('League clearance and the connection split are independent of dex completion',()=>{
  for(const linkTo of ['kanto','sinnoh'])assert.deepEqual(loanPool({linkTo}),[]);
  for(const linkTo of [null,'johto','hoenn','unova','kalos'])assert.deepEqual(loanPool({linkTo}),pool);
  assert.deepEqual(loanPool({completedRegions:['johto']}),[]);
  const early=loanPool({completedRegions:['sinnoh','johto']});
  assert.equal(early.length,476);
  assert.ok(early.some(m=>m.id===72481));
  assert.ok(!early.some(m=>m.id===70061||m.id===658));
  const bonus=shinyDex=>boxMembers({shinyDex,mons:[shinyMega]})[0].shinyBonus;
  assert.deepEqual([bonus([]),bonus(rules.pools.kalos),bonus(rules.pools.johto)],[0,0,20]);
});

test('a loan competes for the same Mega and family slots in the actual party',()=>{
  const issue=(a,b)=>partyIssue('underground',[a,{id:94},b]);
  for(const id of [72481,70941])assert.equal(issue({id},shinyMega),'MEGA_LIMIT');
  assert.equal(issue({id:248},shinyMega),null);
  for(const guest of pool.filter(m=>m.id===248)){
    assert.equal(issue({id:248},guest),guest.shiny?null:'DUPLICATE_FAMILY');
  }
});

test('templates do not share mutable state or accept imported move bans',()=>{
  const options={level:88,rank:3,ban:['fly']};
  const [a,b]=loanPool(options);
  assert.deepEqual([a.level,a.rank,a.ban],[88,3,[]]);
  a.up.spe=2;
  a.ban.push('fly');
  assert.deepEqual([b.up,b.ban,loanPool(options)[0].up,loanPool(options)[0].ban],[{},[],{},[]]);
  assert.equal(loanPool({rank:0})[0].rank,0);
  for(const override of [{level:101},{level:4,rank:1},{rank:-1},{rank:1.5},{rank:6}]){
    assert.throws(()=>loanPool(override),RangeError);
  }
});
