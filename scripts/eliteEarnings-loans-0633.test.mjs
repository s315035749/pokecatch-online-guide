import assert from 'node:assert/strict';
import test from 'node:test';
import pools from '../docs/.vitepress/data/box-rules.json' with {type:'json'};
import {boxMembers} from '../docs/.vitepress/theme/utils/box.mjs';
import * as loans from '../docs/.vitepress/theme/utils/boxTeam/loans.mjs';
import {prepare} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {statsOf} from '../docs/.vitepress/theme/utils/winStats.mjs';

const card={owner:'P0',key:'snow',id:74601,shiny:true,rank:5,level:100,up:{spa:25},h:'atk',ban:[],points:80,
  usedToday:false,away:false,regionOk:true};
const dex=pools.pools.sinnoh.slice(0,Math.ceil(pools.pools.sinnoh.length*.3));
const box={mons:[461,471,699,131,365].map(id=>({id,level:100,rank:5,shiny:true,up:{},h:'',ban:[]})),shinyDex:dex};
const team=boxMembers(box),target={id:384,tier:5};
const input={revision:3,linkTo:null,target,team,slot:0,loan:card,eliteBest:4};
test('sb is an optional card field, distinct from the temporary Underground party bonus',()=>{
  for(const sb of [0,6,20]){
    const c={...card,sb},[m]=loans.loanMembers(3,[c],dex);
    assert.deepEqual(loans.parseLoans(JSON.stringify([c])),[c]);
    assert.equal(m.sb,sb);assert.equal(m.shinyBonus,6);assert.equal(statsOf(m).spa,688);
  }
  for(const sb of [null,false,'0',-2,1.5,21,undefined])assert.throws(()=>loans.parseLoans([{...card,sb}]),RangeError);
  assert.deepEqual(loans.parseLoans([card]),[card]);
});
test('one loan changes just its own combat slot, preserving the other Sinnoh shiny',()=>{
  for(const [value,expected,spa] of [[{sb:20},20,779],[{sb:0},0,649],[{},10,714],[{shiny:false},0,649]]){
    const result=loans.eliteLoanTeam({...input,loan:{...card,...value}});
    assert.equal(result.status,'ready');assert.equal(result.loanKey,'loan:3:P0:snow');
    assert.equal(result.team[0].shinyBonus,expected);assert.equal(result.team[1].shinyBonus,6);
    assert.equal(statsOf(result.team[0],5).spa,spa);
    assert.doesNotThrow(()=>prepare({mode:'elite',target:384,tier:5,team:result.team,night:false}));
  }
  assert.equal(team.length,5);
});
test('challenge loans enforce occupancy, legal order, species and actual entry type',()=>{
  const check=(change,reason)=>assert.equal(loans.eliteLoanTeam({...input,...change}).reason,reason);
  for(const [change,reason] of [[{usedToday:true},'LOAN_USED'],[{away:true},'LOAN_BUSY'],[{regionOk:false},'REGION'],
    [{id:461},'DUPLICATE_FAMILY'],[{id:150},'INVALID_LOANS'],[{id:151},'INVALID_LOANS']])check({loan:{...card,...change}},reason);
  check({linkTo:'hoenn'},'REGION');check({linkTo:'kanto'},'REGION');check({linkTo:undefined},'UNKNOWN_REGION');
  check({eliteBest:5},'REPLAY_OWN_ONLY');check({eliteBest:2},'PREVIOUS_TIER');check({eliteBest:undefined},'UNKNOWN_PROGRESS');
  check({target:{id:73821,tier:5},eliteBest:5},'ALREADY_CLEARED');
  check({target:{id:245,tier:0,encounter:'roam'}},'LOAN_MODE');
  check({team:[...team,team[0]]},'TEAM_SIZE');
  check({team:[{...team[0],id:74451}]},'MEGA_LIMIT');
  check({team:[{...team[0],source:'loan'}]},'LOAN_LIMIT');
  check({team:[{id:144},{id:151}]},'LEGEND_LIMIT');
  for(const target of [{id:150,tier:0,encounter:'zone'},{id:384,tier:0,encounter:'chroma'},
    {id:73821,tier:0,encounter:'mega'},{id:'johto',tier:1,encounter:'league'},
    {id:74481,tier:0,encounter:'chapterRaid',shinyFoe:true}]){
    assert.equal(loans.eliteLoanTeam({...input,target,eliteBest:target.encounter==='league'?0:5}).status,'ready');
  }
});

test('the same input card cannot be inserted twice, even after battle projection',()=>{
  const once=loans.eliteLoanTeam({...input,team:team.slice(0,2),slot:1});
  assert.equal(once.team[1].key,once.loanKey);
  assert.equal(loans.eliteLoanTeam({...input,team:once.team}).reason,'LOAN_LIMIT');
});
