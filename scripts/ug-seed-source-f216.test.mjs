import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {bookmark,parseBox,pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {matchesSeedVersion,parisDay,seedForBox,seedRules,dayMaterial} from '../docs/.vitepress/theme/utils/ugSeedExport.mjs';
import {marker,initialRecord,advance,beginDay,confirmDay,bindDay,materialize,recordEvent} from '../docs/.vitepress/theme/utils/ugSeedDays.mjs';
import {packTrip} from '../docs/.vitepress/theme/utils/ugSeedPack.mjs';
import {matchesSeed} from '../docs/.vitepress/theme/utils/ugSeedRules.mjs';
import {startSeedDay,nextNumber} from '../docs/.vitepress/theme/utils/ugSeedUi.mjs';

const model={version:1,game:'0.6.40',build:'4e68b45bee',script:'/bundle/app.279cf4dacc.js'};
const previous={version:1,game:'0.6.401',build:'facbf5cb7b',script:'/bundle/app.95b6422fe0.js'};
const current={version:1,game:'0.6.41',build:'8d943327fc',script:'/bundle/app.b24eef4629.js'};
const sources=[model,previous,current];
const today='2026-12-30',tomorrow='2026-12-31',now=Date.parse(today+'T12:00Z');
const shown=['industrial','crystal','flooded','volcanic'];
const parse=o=>parseBox(JSON.stringify(o));
function save(sent=9){
  const mons=[25,130,143,25].map((id,i)=>({uid:'sample-'+i,id,level:95,rank:3,shiny:i===0,reg:'kanto',ban:i?[]:['thunderbolt']}));
  return {v:2,trainer:{id:'synthetic',since:15},mega:{r0:1},travel:{to:['johto','hoenn','sinnoh','unova','kalos']},
    adv:{badges:['Forêt'],chapter:101,unlocked:102},seen:{493:true},dex:{564:{},566:{},696:{},698:{}},mons,
    under:{slots:[],day:today,extra:3,sent,n:95+sent,next:shown,top:175,best:15,rec:1,plates:{dragon:1},
      used:Object.fromEntries(Array.from({length:sent*3},(_,i)=>[i===0?'sample-3':'past-'+i,1]))}};
}
function pack(s){
  const {mons,dex,seen,...rest}=s;
  return {...rest,fmt:2,mz:{r:['kanto'],w:[],s:Object.keys(seen).map(Number),dx:1,
    m:mons.map(({uid,id,level,reg,...m})=>[uid,id,level,0,0,null,0,m])},
    dex:Object.fromEntries(Object.keys(dex).map(k=>[k,[1,2,0,false]]))};
}
async function download(s,{screen=true,build=current.build,app=current.script,repeat=false}={}){
  const origin='https://pokecatch-online.app',window={BUILD:build};window.top=window;
  const scripts=[{src:origin+app}];if(repeat)scripts.push(scripts[0]);
  let file,clicks=0;
  const document={scripts,querySelector:()=>screen?{querySelector:q=>{
    const i=Number(q.match(/data-bay="(\d)"/)[1]);
    return {querySelector:css=>css==='.ug-scene.t-'+shown[i]};
  }}:null,createElement:()=>({click(){clicks++;}})};
  runInNewContext(decodeURIComponent(bookmark.slice(11)),{location:{origin},window,document,Blob,atob,btoa,
    fetch:assert.fail,prompt:assert.fail,alert:assert.fail,confirm:assert.fail,Date:class extends Date{static now(){return now;}},
    setTimeout(){},localStorage:{getItem:key=>{assert.equal(key,'gachamon-save-v1');return JSON.stringify(s);}},
    URL:{createObjectURL(blob){file=blob;return 'blob:test';}}});
  assert.equal(clicks,1);
  const text=await file.text();
  assert(!/"(uid|trainer|next|since|lent)":/.test(text));
  return JSON.parse(text);
}

test('0.6.41 compressed save keeps the remaining launch, twenty reserve rows and exact source through two new days',async()=>{
  const s=save(),file=await download(pack(s)),box=parse(file);
  assert.equal(box.undergroundSeedIssue,undefined);
  const seed=box.undergroundSeed;
  assert.equal(seed.rows.length,1);
  assert.equal(file.undergroundReserve.first,105);
  assert.equal(box.undergroundReserve.length,20);
  for(const [key,value] of Object.entries(current)){
    assert.equal(seed[key],value);
    assert.equal(file.undergroundReserve[key],value);
  }
  assert.deepEqual(seed.used,[3]);
  assert.deepEqual(seed.shown,shown);
  assert.deepEqual(box.mons.map(m=>m.id),[25,130,143,25]);
  assert.deepEqual(box.mons[0].ban,['thunderbolt']);
  assert.equal(nextNumber(seed,startSeedDay({box,revision:1,seed},today)),104);
  const record=initialRecord(seed,1,21);
  const sent=recordEvent(record,{sent:10,pending:[{}],plates:['dragon']},'send');
  const next=advance(sent,tomorrow,10,shown,true);
  const last=advance(next,'2027-01-01',10,shown,true);
  for(const [i,r] of [next,last].entries()){
    const result=materialize(r,box.undergroundReserve.slice(i*10,i*10+10),box);
    assert.deepEqual([result.game,result.build,result.script],[current.game,current.build,current.script]);
    assert.deepEqual([result.n,result.sent,result.used,result.plates],[105+10*i,0,[],['dragon']]);
    assert.equal(startSeedDay({seed:result,revision:1,box},r.day).sent,0);
    for(const row of result.rows)assert(JSON.stringify(row)===JSON.stringify(dayMaterial(s.trainer,row.n)));
  }
  assert.throws(()=>advance(last,'2027-01-02',10,shown,true),/EMPTY/);
  for(const other of [previous,model]){
    const mixed=parse({...file,undergroundReserve:{...file.undergroundReserve,...other}});
    assert.equal(mixed.undergroundReserve,undefined);
    assert.equal(mixed.undergroundSeed.game,current.game);
  }
});

test('exact triples only, including independently valid bundles and modified paths',async()=>{
  let accepted=0;
  for(const {game} of sources)for(const {build} of sources)for(const {script} of sources){
    const tuple={version:1,game,build,script};
    const expected=sources.some(x=>x.game===game&&x.build===build&&x.script===script);
    assert.equal(matchesSeedVersion(tuple),expected);
    assert.equal(matchesSeed(tuple),expected);
    if(expected)accepted++;
  }
  assert.equal(accepted,3);
  for(const fields of [{version:2},{script:current.script+'?v=2'},{build:undefined},{game:'0.6.410'}])
    assert(!matchesSeedVersion({...current,...fields}));
  for(const options of [{build:previous.build},{app:model.script},{app:current.script+'?v=2'},{repeat:true},{build:'invalid'}]){
    const file=await download(save(),options);
    assert.equal(file.undergroundSeedIssue,'VERSION');
    assert(!file.undergroundSeed&&!file.undergroundReserve);
    assert.equal(parse(file).mons.length,4);
  }
});

test('screen missing, partial day, occupied, exhausted, legacy and regular inventory stay distinct',async()=>{
  const partial=parse(await download(save(8),{screen:false}));
  assert.equal(partial.undergroundSeedIssue,'SCREEN');
  assert.equal(partial.undergroundSeed.rows.length,2);
  assert.deepEqual(partial.undergroundSeed.shown,[]);
  assert.equal(partial.undergroundReserve.length,20);
  const filled={...partial.undergroundSeed,shown};
  assert.equal(nextNumber(filled,startSeedDay({box:partial,seed:filled,revision:1},today)),103);
  assert.throws(()=>startSeedDay({box:partial,seed:filled,revision:1},tomorrow),/EXPIRED/);
  const occupied=save();
  occupied.under.slots=[{mons:[{...occupied.mons[0],uid:'another'},{...occupied.mons[1],lent:true}]}];
  const busy=parse(await download(occupied));
  assert.equal(busy.undergroundSeedIssue,'BUSY');
  assert.equal(busy.mons.length,5);
  assert.equal(parse(await download(save(10))).undergroundSeedIssue,'DONE');
  assert.equal(parse(pickBox(save())).undergroundSeedIssue,'LEGACY');
  for(const source of sources){
    const raw=save(0),box=pickBox(raw);
    const seed=seedForBox(raw,box,parisDay(now),()=>shown,{...seedRules,...source},dayMaterial);
    assert.equal(parse({...box,undergroundSeed:seed}).undergroundSeed.rows.length,10);
    assert.equal(parse({...box,undergroundSeed:{...seed,script:'fake'}}).undergroundSeedIssue,'VERSION');
  }
});

// Model the record read and atomic write, without a browser clock or a worker.
function database(t,record,readTrip=()=>assert.fail('mixed source must fail before reading rows')){
  const writes=[];
  const db={close(){},transaction(){
    const tx={abort(){tx.aborted=true;queueMicrotask(()=>tx.onabort());},
      objectStore:()=>({put(value){writes.push(value);},get(key){
        const read={result:key==='record'?record:readTrip(key)};
        if(key==='record')queueMicrotask(()=>{read.onsuccess();if(!tx.aborted)tx.oncomplete();});
        return read;
      }})};
    return tx;
  }};
  const mocks={indexedDB:{open(){const req={result:db};queueMicrotask(()=>req.onsuccess());return req;}},
    localStorage:{getItem:key=>key===marker?'17':null}};
  for(const [key,value] of Object.entries(mocks)){
    const old=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true});
    t.after(()=>{if(old)Object.defineProperty(globalThis,key,old);else delete globalThis[key];});
  }
  return writes;
}

test('a valid but different stored source cannot advance or confirm even with matching revision and counter',async t=>{
  const s=save(),box=pickBox(s);
  const seed=seedForBox(s,box,today,()=>shown,{...seedRules,...current},dayMaterial);
  const prior=initialRecord(seed,17,21);
  const writes=database(t,{...prior,...previous});
  bindDay(seed,prior);
  t.mock.method(Date,'now',()=>now);
  await assert.rejects(confirmDay(seed,17,{sent:10,pending:[{}],plates:[]},'send'),/VERSION/);
  t.mock.method(Date,'now',()=>now+86400000);
  await assert.rejects(beginDay(prior,10,shown,true,box),/VERSION/);
  assert.equal(writes.length,0);
});

test('matching stored source can confirm and reopen with the correct first ordinal',async t=>{
  const s=save(),box=pickBox(s);
  const seed=seedForBox(s,box,today,()=>shown,{...seedRules,...current},dayMaterial);
  const prior=initialRecord(seed,17,21);
  const latest={...prior};
  const writes=database(t,latest,n=>packTrip(dayMaterial(s.trainer,n)));
  bindDay(seed,prior);
  let clock=now;
  t.mock.method(Date,'now',()=>clock);
  await confirmDay(seed,17,{sent:10,pending:[{}],plates:['dragon']},'send');
  assert.equal(writes[0].confirmed,10);
  Object.assign(latest,writes[0]);
  clock+=86400000;
  const resumed=await beginDay(writes[0],10,shown,true,box);
  assert.equal(writes.length,2);
  assert.deepEqual([resumed.seed.game,resumed.seed.n,resumed.seed.sent],[current.game,105,0]);
  assert.deepEqual(resumed.seed.rows[0],dayMaterial(s.trainer,105));
});
