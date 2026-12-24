import test from 'node:test';
import assert from 'node:assert/strict';
import rules from '../docs/.vitepress/data/box-rules.json' with {type:'json'};
import {sample} from './box-team-fixtures.mjs';
import {pickBox,parseBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {requestContext,orderedTeam,validateDay,capacity} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {parseLoans} from '../docs/.vitepress/theme/utils/boxTeam/loans.mjs';
import {prepare,simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {createScheduler} from '../docs/.vitepress/theme/utils/boxTeam/scheduler.mjs';

const a={owner:'A',key:'1',id:149,level:99,rank:0,shiny:false,up:{},h:'',ban:[],points:80,
  regionOk:true,usedToday:false,away:false};
const loans=[a,{...a,key:'2',id:130},{...a,owner:'B',usedToday:true,points:15},{...a,owner:'C',regionOk:false}];
function q(){
  const input=sample('underground');
  // The picker keeps two Dragonite only when their colors differ.
  input.box.mons[2].shiny=true;
  return {...input,loans:structuredClone(loans)};
}
const order=['7:0','7:2','loan:7:A:1'];

test('pasted or picked rows are identical, isolated and strict',()=>{
  const data=structuredClone(loans),parsed=parseLoans(data);
  assert.deepEqual(parsed,parseLoans(JSON.stringify(loans)));
  data[0].ban.push('hyper-beam');data[0].up.spa=10;
  assert.deepEqual(parsed,loans);
  for(const key of Object.keys(a)){
    const incomplete={...a};delete incomplete[key];
    assert.throws(()=>parseLoans([incomplete]),RangeError);
  }
  for(const input of [null,'{',{},[null],[a,a],[a,{...a,key:'2',points:40}],
    ['1','2','3','4'].map(key=>({...a,key})),
    ...[{id:150},{id:151},{id:999999},{level:0},{rank:6},{shiny:1},{points:-1},{up:{atk:26},h:'spa'},
      {up:{atk:1},h:'atk'},{up:{money:3}},{ban:['fake']},{owner:'<script>'},{key:'1:A'},
      {name:'extra'},{uid:'extra'},{away:1},{usedToday:null}].map(m=>[{...a,...m}]),
    '[{"__proto__":{"id":149}}]']){
    assert.equal(requestContext({...q(),loans:input}).reason,'INVALID_LOANS');
  }
});

test('no automatic loans from a save, empty input, opt-out or unrelated modes',()=>{
  const raw={mons:[{id:149,level:100}],under:{slots:[{mons:[{...a,lent:{}}]}]},loans};
  const box=pickBox(raw);assert.equal(box.mons.length,1);assert.ok(!('loans' in box));
  delete box.ownedOnly;
  assert.deepEqual(parseBox(JSON.stringify({...box,loans})),box);
  const own=sample('underground'),scope=requestContext(own);
  for(const extra of [{loans:[]},{loans,context:{...own.context,useLoans:false}}])
    assert.deepEqual(requestContext({...own,...extra}),scope);
  for(const mode of ['elite','candy','bloc']){
    const input=sample(mode);assert.deepEqual(requestContext({...input,loans}),requestContext(input));
  }
  const revision=requestContext({...q(),revision:8});
  assert.equal(orderedTeam(revision,{order}).reason,'UNKNOWN_MEMBER');
});

test('one per team, separate copy keys and no reuse or edits',()=>{
  const input=q(),scope=requestContext(input),[one,two,used,locked]=scope.loans;
  assert.equal(scope.stock.members.length,input.box.mons.length);
  assert.ok(!scope.stock.byKey.has(one.key));assert.notEqual(one.key,used.key);
  assert.equal(scope.byKey.get(used.key),'LOAN_USED');assert.equal(scope.byKey.get(locked.key),'REGION');
  const row=orderedTeam(scope,{order});assert.equal(row.status,'ready');
  assert.equal(row.team[1].id,row.team[2].id);
  assert.notEqual(row.team[1].shiny,row.team[2].shiny);
  const same=q();same.box.mons[2].shiny=false;
  assert.equal(orderedTeam(requestContext(same),{order}).reason,'DUPLICATE_FAMILY');
  assert.equal(simulateBatch({...row.condition,team:row.team,seed:31301,runs:2}).n,2);
  assert.throws(()=>prepare({mode:'tower',night:false,team:row.team,fromFloor:1}),RangeError);
  assert.equal(orderedTeam(scope,{order:['7:0',one.key,two.key]}).reason,'LOAN_LIMIT');
  assert.equal(orderedTeam(scope,{order,changes:[{key:one.key,disable:['hyper-beam']}]}).reason,'LOAN_MOVES_LOCKED');
  const trips=[{order,wave:0,slot:0},{order:['7:3','7:4',one.key],wave:0,slot:1}];
  assert.equal(validateDay(scope,trips).reason,'REUSED_TODAY');
  trips[1].order[2]=two.key;assert.equal(validateDay(scope,trips).status,'partial');
  const short=q();short.box.mons.length=2;
  assert.equal(capacity(requestContext(short)).tripUpperBound,1);
  assert.equal(capacity(requestContext({...short,loans:[]})).possible,false);
});

test('Paris day reset releases usage only. Preserve occupancy, link checks, loan taste and bans',()=>{
  const input=q();input.context.snapshot='new-day';input.loans[0].away=true;
  Object.assign(input.loans[2],{shiny:true,up:{spa:20},h:'atk',ban:['hyper-beam']});
  const s=requestContext(input),m=s.loans[2];
  assert.equal(s.byKey.get(s.loans[0].key),'LOAN_BUSY');assert.equal(s.byKey.get(m.key),'');
  assert.deepEqual([m.shinyBonus,m.up,m.h,m.ban],[0,{spa:20},'atk',['hyper-beam']]);
  input.box.shinyDex=rules.pools.kanto.slice();
  const full=requestContext(input);
  assert.equal(full.loans[2].shinyBonus,20);
  const {box,...reuse}=input;
  assert.equal(requestContext(reuse,full.stock).loans[2].shinyBonus,20);
  input.box.linkTo='sinnoh';assert.equal(requestContext(input).byKey.get(m.key),'REGION');
  delete input.box.linkTo;assert.equal(requestContext(input).status,'pending');
});

test('a changed loan invalidates the scheduler even if the Box revision is unchanged',async t=>{
  const workerFactory=()=>({terminate(){},postMessage(msg){
    queueMicrotask(()=>this.onmessage({data:{...msg,result:simulateBatch(msg.input)}}));
  }});
  const scheduler=createScheduler({workerFactory});t.after(()=>scheduler.dispose());
  const input={...q(),order};const run=()=>scheduler.start(input).result;
  assert.equal((await run()).computed,110);assert.equal((await run()).cached,true);
  input.loans[0].level=91;assert.equal((await run()).computed,110);
  input.loans[0].points=input.loans[1].points=14;assert.equal((await run()).computed,110);
  input.loans[0].usedToday=true;assert.equal((await run()).reason,'LOAN_USED');
  input.loans=[];assert.equal((await run()).reason,'UNKNOWN_MEMBER');
});
