import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {parseBox,bookmark,bookmarkVersion} from '../docs/.vitepress/theme/utils/box.mjs';
import {ladders,tiers,progressFor,prerequisite,reward,stageQueue,summarize,stageRequest,stageKey,bestPlan,deoxysForm} from '../docs/.vitepress/theme/utils/eliteEarnings.mjs';
import {eliteScope} from '../docs/.vitepress/theme/utils/eliteBoxGate.mjs';
import {example} from './box-elite-example.mjs';
const read=v=>parseBox(JSON.stringify(v));
const get=id=>ladders.find(r=>r.id===id);
const save={adv:{unlocked:101,badges:['Forêt']},mons:[{id:150,level:100}],elite:{150:{t:5,r:{t:1,ats:{1:99999}},team:[{uid:'private'}],got:{1:'gem',2:'gem',3:'frame',5:'shiny'}},
  73831:{mc:{caught:true}},71501:{got:{1:'capture'}}},eliteLeague:{kanto:{t:2,gems:{1:'ice',2:null}}}};
const box=read(save);
const rows=ladders.map(row=>({...row,...progressFor(box,row)}));

test('export, import and backup keep reward kinds but no history, identity or party',async()=>{
  let out;
  runInNewContext(decodeURIComponent(bookmark.slice('javascript:'.length)),{
    location:{origin:'https://pokecatch-online.app'},Blob,setTimeout(){},localStorage:{getItem:()=>JSON.stringify(save)},
    URL:{createObjectURL(blob){out=blob}},document:{createElement:()=>({click(){}})}
  });
  const data=await out.text();assert.doesNotMatch(data,/private|uid|team|ats|99999/);
  const {boxSource,...compact}=box;
  assert.equal(boxSource,'save');
  assert.deepEqual(parseBox(data),{...compact,bookmarkVersion});assert.deepEqual(read(box),box);
  const log=progressFor(box,get(150));assert.equal(log.best,1);
  assert.deepEqual(log.rewards.map(r=>r.state),['claimed','claimed','unclaimed','unclaimed','claimed']);
  assert.equal(progressFor(box,get(71501)).rewards[0].state,'unclaimed');
  const owned=new Set([150,383,382]);
  assert.equal(prerequisite(get(71501),box,owned),'');assert.equal(prerequisite(get(73831),box,owned),'');
  assert.equal(prerequisite(get(73821),box,owned),'capture');
  assert.equal(prerequisite(get(77191),box,owned),'missing');
  const fresh=read({adv:null,mons:save.mons});
  assert.equal(prerequisite(get(71501),fresh,owned),'kalos');assert.equal(prerequisite(get(150),fresh,owned),'under');
});
test('unknown is distinct from an empty save, a missing entry or an unpicked gem',()=>{
  const empty=read({adv:null,mons:save.mons}),old=read({mons:save.mons});
  assert.equal(progressFor(empty,get(150)).best,0);assert.equal(progressFor(old,get(150)).best,null);
  assert.ok(progressFor(old,get(150)).rewards.every(r=>r.state==='unknown'));
  assert.ok(progressFor(empty,get(150)).rewards.every(r=>r.state==='unclaimed'));
  const league=progressFor(box,get('kanto'));assert.equal(league.rewards[0].type,'ice');
  assert.equal(league.rewards[1].state,'pending');assert.equal(league.rewards[4].frame,true);
  const incomplete=structuredClone(box);incomplete.eliteProgress.leagues.kanto.gems[1]='';
  assert.equal(progressFor(read(incomplete),get('kanto')).rewards[1].state,'unknown');
});
test('reject malformed imports, keep older compact files',()=>{
  for(const f of [p=>p.zones[150].best=6,p=>p.zones[150].got[1]='bad',p=>p.leagues.kanto.gems[0]='invalid',
    p=>p.leagues.kanto.gems[2]=null,p=>p.leagues.kanto.gems.pop(),p=>p.zones=null]){
    const bad=structuredClone(box);f(bad.eliteProgress);assert.throws(()=>read(bad),RangeError);
  }
  assert.equal(read(example().box).eliteProgress,undefined);
});
test('all 370 ranked stages reach the existing solver with legal requests, one rotating ladder',()=>{
  assert.deepEqual(['boss','mega','league'].map(k=>rows.filter(r=>r.kind===k).length),[60,8,6]);
  const input={...example(),linkTo:null,forme:38602,night:false};
  const keys=new Set();
  for(const {id} of rows)for(const tier of tiers){
    const req=stageRequest(input,id,tier);assert.equal(eliteScope(req).status,'ready',id+'/'+tier);
    keys.add(stageKey(id,tier));
  }
  assert.equal(keys.size,370);assert.equal(deoxysForm(new Date('2026-12-24T05:10:00Z')),386);
  assert.equal(stageRequest(input,386,3).target.forme,38602);assert.equal(stageRequest(input,484,1).night,true);
  assert.equal(stageRequest(input,483,1).night,false);
  assert.equal(reward(get(649),4).item,'chill-drive');assert.equal(reward(get(73831),3).kind,'frame');
  assert.equal(reward(get(73831),5).gem,'fire:4');
});
test('start at next tier, require consecutive passes, never infer clears from an isolated win',()=>{
  const row=rows.find(r=>r.id===150);
  const q=stageQueue(rows,{});assert.equal(q.length,370);assert.equal(q.find(r=>r.id===150).tier,2);
  const results=Object.fromEntries([0,50,1,100,99].map((wins,i)=>[stageKey(row.id,i+1),{selected:{wins,n:100}}]));
  const normal=summarize(row,results,50);assert.equal(normal.through,2);assert.equal(normal.ready.length,0);
  assert.equal(normal.stages[3].pass,true);assert.equal(normal.highest,5);
  assert.equal(normal.advance,true);assert.equal(summarize({...row,gate:'missing'},results,50).advance,false);
  assert.equal(summarize(row,results,80).through,1);
  assert.deepEqual(summarize(row,results,1).ready.map(r=>r.tier),[3,4]);
  assert.equal(stageQueue(rows,results).length,365);
  assert.equal(bestPlan({status:'error'}),null);assert.deepEqual(bestPlan({reason:'NO_LEGAL_TEAM'}),{unavailable:true});
});
