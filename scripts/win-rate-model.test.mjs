import test from 'node:test';
import assert from 'node:assert/strict';
import {compatibleTables,winModel,defaultMember,bossOnly} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {prepare} from '../docs/.vitepress/theme/utils/winRate.mjs';
import targets from '../docs/.vitepress/data/win-targets.json' with {type:'json'};

const identity={version:'0.6.401',build:'facbf5cb7b',sha256:'95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336'};
const rules={...identity,powerHp:{},rageTeam:true,battle:{activeRage:true}};
test('current tables require the audited source and active-party rage even when all labels agree',()=>{
  const tables=[identity,rules,identity,identity];
  assert.ok(compatibleTables(...tables));
  for(const [i,t] of tables.entries()){
    for(const key of Object.keys(identity))assert.equal(compatibleTables(...tables.with(i,{...t,[key]:'old'})),false);
    if(i>0)assert.equal(compatibleTables(...tables.with(i,undefined)),false);
  }
  assert.equal(compatibleTables(...tables.map(t=>({...t,sha256:'mislabelled'}))),false);
  for(const change of [{powerHp:undefined},{rageTeam:false},{battle:{}},{battle:{activeRage:false}}]){
    assert.equal(compatibleTables(...tables.with(1,{...rules,...change})),false);
  }
  const old={version:'0.6.342',build:'89eb0ac82c',sha256:'9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b'};
  assert.ok(compatibleTables(old,{...old,powerHp:{},rageTeam:true},old,old));
});

test('the actual Worker rejects old messages before inspecting the party or starting a trial',async t=>{
  const messages=[];t.after(()=>delete globalThis.self);
  globalThis.self={postMessage:m=>messages.push(m)};
  await import('../docs/.vitepress/theme/utils/winRate.worker.mjs');
  assert.ok(winModel.includes(targets.sha256));
  for(const model of [undefined,'stale']){
    let read=false;
    self.onmessage({data:{model,get request(){read=true;throw Error('wrong model');}}});
    assert.equal(read,false);assert.deepEqual(messages.pop(),{model:winModel,error:'model'});
  }
  self.onmessage({data:{model:winModel,request:{runs:0}}});
  assert.deepEqual(messages.pop(),{model:winModel,error:true});
});

test('direct boss and Elite stay available independently of wild-route support',()=>{
  const q={mode:'elite',encounter:'zone',target:150,team:[defaultMember(248)],tier:0,night:false};
  assert.equal(prepare(q).mode,'zone');
  assert.equal(prepare({...q,tier:1,encounter:undefined}).mode,'elite');
  const route=()=>prepare({...q,zoneApproach:true});
  if(targets.version==='0.6.401'){
    assert.ok(bossOnly);assert.throws(route,/approach/);assert.match(winModel,/:active$/);
  }else assert.equal(route().condition.zoneApproach,true);
});
