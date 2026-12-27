import test from 'node:test';
import assert from 'node:assert/strict';
import dex from '../docs/.vitepress/data/pokemon-index.json' with {type:'json'};
import rules from '../docs/.vitepress/data/box-rules.json' with {type:'json'};
import full from '../docs/.vitepress/data/pokedex-full.json' with {type:'json'};
import {loanPool} from '../docs/.vitepress/theme/utils/undergroundLoanPool.mjs';
import {partyIssue,beingOf} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {boxMembers} from '../docs/.vitepress/theme/utils/box.mjs';
import {statsOf} from '../docs/.vitepress/theme/utils/winStats.mjs';
import {loanMembers} from '../docs/.vitepress/theme/utils/boxTeam/loans.mjs';
import {shortlistLoans,candidateRows} from '../docs/.vitepress/theme/utils/undergroundBoxCandidates.mjs';

const pool=loanPool();
const colors=id=>pool.filter(m=>m.id===id).map(m=>m.shiny);
const shinyMega=pool.find(m=>m.id===72481&&m.shiny);

test('every hypothetical color takes the exact Quick Dex form’s primary and disliked tastes',()=>{
  const byId=new Map(full.list.map(m=>[m.id,m]));
  const flavors={辣:'atk',涩:'spa',甜:'spe',酸:'def',苦:'spd'};
  const christmas=Number(!!dex[90125]);
  assert.equal(pool.length,1622+christmas);
  assert.equal(new Set(pool.map(m=>m.id)).size,812+christmas);
  assert.equal(new Set(pool.map(m=>m.id+'/'+m.shiny)).size,pool.length);
  assert.equal(pool.filter(m=>beingOf(m)==='mega').length,84);
  for(const m of pool){
    const {main,hate}=byId.get(m.id).tasteRec;
    const up=flavors[main.split('（')[0]],h=flavors[hate.split('（')[0]];
    assert(up&&h&&up!==h);
    assert.deepEqual(m,{id:m.id,shiny:m.shiny,level:100,rank:5,up:{[up]:rules.taste.max},h,ban:[]});
    assert.ok(!dex[m.id].legendary&&!dex[m.id].mythical);
    assert.ok(Object.values(statsOf(m)).every(Number.isFinite));
  }
});

test('a narrow cave ranking retains a compatible generalist and tries the highest open floor',()=>{
  const shinyDex=Object.entries(rules.pools).flatMap(([k,p])=>k==='unova'?p.slice(0,Math.ceil(.9*p.length)):p);
  const guests=loanMembers(1,pool.map(m=>({...m,key:m.shiny?'shiny':'normal',owner:'pool_'+m.id,
    points:0,regionOk:true,usedToday:false,away:false})),shinyDex);
  for(const [theme,ids,leaders,extra] of [
    ['galleries',[71421,644],[409,697,142],289],['ancient',[149,212],[72821,70651,73761],74451]
  ]){
    const mons=ids.map((id,i)=>({id,key:'1:'+i,source:'box',level:100,rank:5,shiny:true,
      up:id===644?{atk:25}:{},h:id===644?'spa':'',ban:[]}));
    const owners=boxMembers({mons,shinyDex});
    const {picks}=shortlistLoans(owners,guests,[],[theme],'quick');
    assert.deepEqual(picks.slice(0,3).map(p=>p.m.id),leaders);
    assert(picks.length<=5);
    const guest=picks.find(p=>p.m.id===extra)?.m;
    assert(guest?.shiny);
    assert.equal(partyIssue('underground',[...owners,guest]),null);
    const {rows}=candidateRows([...owners,guest],1,[1,25,50,75,100,150],[theme],'quick');
    assert(rows.some(r=>r.fromFloor===150&&r.order.includes(guest.key)));
    const roster=[...owners,{...owners[0],key:'1:2'},{...owners[1],key:'1:3'},...picks.map(p=>p.m)];
    const joint=candidateRows(roster,2,[1,25,50,75],[theme],'quick',true);
    assert(joint.rows.some(r=>r.fromFloor===75&&r.order.includes(guest.key)));
    assert(joint.rows.every(r=>r.fromFloor<=75));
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
  const before={...a.up};
  a.up.spe=2;
  a.ban.push('fly');
  assert.deepEqual([b.up,b.ban,loanPool(options)[0].up,loanPool(options)[0].ban],[before,[],before,[]]);
  assert.equal(loanPool({rank:0})[0].rank,0);
  for(const override of [{level:101},{level:4,rank:1},{rank:-1},{rank:1.5},{rank:6}]){
    assert.throws(()=>loanPool(override),RangeError);
  }
});
