import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {bookmark,boxKey,boxMembers,parseBox,pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {towerRoster} from '../docs/.vitepress/theme/utils/winStats.mjs';
import {requestContext,inspectTeam,version,reportAlgorithm} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {readSetting,saveSetting,storedReport,keepReport} from '../docs/.vitepress/theme/utils/boxTeam/session.js';
import rules from '../docs/.vitepress/data/box-rules.json' with {type:'json'};

const mon=(id,uid)=>({id,uid,level:100});
const loan={...mon(149,'borrowed'),lent:{from:'fixture'}};
const save={mons:[mon(212,'own')],under:{slots:[{mons:[mon(94,'a'),mon(248,'b'),loan]}]}};
const parse=x=>parseBox(JSON.stringify(x));
const request=box=>({box,revision:7,mode:'underground',target:{themes:['flooded']},
  context:{unlocked:true,snapshot:'new-day',returnedBeforeStart:true},order:['7:1','7:2','7:3']});

test('raw save and both bookmark entry points exclude the borrowed Dragonite before projection',async()=>{
  const before=structuredClone(save),compact=pickBox(save);
  let file;
  runInNewContext(decodeURIComponent(bookmark.slice('javascript:'.length)),{
    location:{origin:'https://pokecatch-online.app'},Blob,setTimeout(){},
    localStorage:{getItem:()=>JSON.stringify(save)},URL:{createObjectURL(blob){file=blob;}},
    document:{createElement:()=>({click(){}})}
  });
  assert.deepEqual(save,before);
  const text=await file.text();
  assert.doesNotMatch(text,/borrowed|fixture|lent|uid/);
  for(const box of [parse(save),parse(compact),parseBox(text)]){
    assert.equal(box.ownedOnly,true);
    assert.deepEqual(box.mons.map(m=>m.id),[212,94,248]);
    const q=request(box);
    const scope=requestContext(q);
    assert.equal(scope.status,'ready');
    assert.deepEqual(scope.eligibility.map(m=>m.reason),['','','']);
    assert.equal(inspectTeam(q).reason,'UNKNOWN_MEMBER');
    q.order[2]='7:0';
    assert.equal(inspectTeam(q).status,'ready');
    q.context.snapshot='now';
    assert.equal(inspectTeam(q).reason,'UNDERGROUND_BUSY');
    const team=boxMembers(box);
    assert.deepEqual(towerRoster(team,1).eligible.map(r=>team[r.index].id),[248,212,94]);
  }
});

test('preserve owned copies, Day Care and Factory offsets, never infer loans from a legacy species',()=>{
  const raw={...save,mons:[loan,mon(149,'real'),mon(212,'factory')],
    candy:{run:{mons:[{src:'factory'}]}},pension:{mons:[{mon:mon(149,'pension')}]}};
  const box=parse(raw);
  assert.deepEqual(box.factoryIndices,[1]);
  assert.deepEqual(box.mons.map(m=>[m.id,m.source]),[[149,'box'],[212,'box'],[94,'under'],[248,'under'],[149,'daycare']]);
  const old=pickBox(save);
  delete old.ownedOnly;
  old.mons.push({...box.mons[0],source:'under'});
  assert.deepEqual(parse(old),old);
  assert.equal(inspectTeam(request(old)).status,'ready');
});

test('Unown variants count once for the regional shiny bonus, never as separate slots',()=>{
  const base=rules.pools.johto.filter(id=>id!==201).slice(0,9);
  const bonus=ids=>boxMembers(parse({mons:[{...mon(212,'a'),shiny:true}],
    dex:Object.fromEntries(ids.map(id=>[id,{shiny:true}]))}))[0].shinyBonus;
  assert.equal(bonus(base),0);
  assert.equal(bonus([...base,20101]),2);
  assert.equal(bonus([...base.slice(1),201,20101,20127]),0);
});

test('settings and trips survive a rules update, reports require the same build, rule, import and target',async t=>{
  const key='pokecatch-guide:box-settings',revision=91,mode='underground';
  const form={revision,form:{resume:{trips:[{order:['91:0','91:1','91:2']}]}}};
  const fields={'underground/form':form,'candy/boxSelection':'water'};
  const report={revision,status:'complete'},scope=v=>JSON.stringify(['plans-1',v,revision]);
  const previous=scope('box-team-2/0.6.292/34d9d7d808');
  const values=new Map([[key,JSON.stringify({scope:previous,fields})],[boxKey,JSON.stringify({...pickBox(save),importId:revision})]]);
  const original=values.get(boxKey);
  let row={scope:previous,entries:[{key:'a',report}]};
  const open=()=>{
    globalThis.window=Object.assign(new EventTarget(),{localStorage:{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)},
      indexedDB:{open(){
        const req={result:{transaction(){
          const get={result:row};
          const tx={objectStore:()=>({get:()=>get,put(value){row=value;}})};
          queueMicrotask(()=>{get.onsuccess();tx.oncomplete();});
          return tx;
        }}};
        queueMicrotask(()=>req.onsuccess());return req;
      }}});
  };
  t.after(()=>delete globalThis.window);
  open();
  assert.deepEqual(readSetting('underground/form'),form);
  assert.equal(await storedReport(mode,'a'),undefined);
  // A result from the same bundle without a per-solver revision is ambiguous.
  row.scope=scope(version);
  assert.equal(await storedReport(mode,'a'),undefined);
  const previousRules=[3,4,5].map(id=>version.replace(/^box-team-[0-9]+/,'box-team-'+id));
  for(const mismatch of [...previousRules,version+'-other']){
    assert.notEqual(mismatch,version);
    row.scope=scope(mismatch);
    assert.equal(await storedReport(mode,'a'),undefined);
  }
  saveSetting('elite/source','box');
  await keepReport(mode,'a',report);
  const current=row.scope;
  assert.deepEqual(JSON.parse(current),['plans-1',version,revision,reportAlgorithm(mode)]);
  // Discard plans made before historical starts or the quick shortlist fix.
  for(const algorithm of ['under-7','under-9-depth-1']){
    row.scope=JSON.stringify(['plans-1',version,revision,algorithm]);
    assert.equal(await storedReport(mode,'a'),undefined);
  }
  row.scope=current;
  open();
  assert.deepEqual(readSetting('underground/form'),form);
  assert.equal(readSetting('candy/boxSelection'),'water');
  assert.deepEqual(await storedReport(mode,'a'),report);
  assert.equal(await storedReport(mode,'b'),undefined);
  assert.equal(values.get(boxKey),original);
  values.set(boxKey,JSON.stringify({...pickBox(save),importId:92}));
  open();
  assert.equal(readSetting('underground/form'),undefined);
  assert.equal(await storedReport(mode,'a'),undefined);
});
