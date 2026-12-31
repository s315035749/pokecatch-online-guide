import assert from 'node:assert/strict';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {bookmark,bookmarkVersion,boxKey,parseBox,pickBox,readBox,storeBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {seedForBox,seedRules,dayMaterial,parisDay} from '../docs/.vitepress/theme/utils/ugSeedExport.mjs';

const time=Date.parse('2026-12-30T07:00:00Z');
const raw=()=>({
  v:2,trainer:{id:'unit-private',since:15},mega:{r0:1},travel:{to:['johto','hoenn','sinnoh','unova','kalos']},
  adv:{badges:['Forêt'],chapter:101,unlocked:102},autoSwitch:false,
  dex:Object.fromEntries([25,564,566,696,698].map(id=>[id,{shiny:id===25}])),seen:{493:true},
  mons:[25,130,49301].map((id,i)=>({uid:'private-'+i,id,shiny:i===0,rank:3,level:90,ban:['thunderbolt'],reg:'kanto'})),
  under:{n:104,sent:8,day:'2026-12-30',slots:[],extra:3,best:15,top:175,rec:1,
    used:Object.fromEntries(Array.from({length:24},(_,i)=>['private-'+(i+1),1])),
    plates:{dragon:1},next:['industrial','crystal','flooded','volcanic']}
});
function pack(save){
  const s=structuredClone(save);
  s.fmt=2;
  s.mz={dx:1,s:[493],w:[],r:['kanto'],m:s.mons.map(({uid,id,level,reg,...rest})=>[uid,id,level,0,0,null,0,rest])};
  s.dex=Object.fromEntries(Object.entries(s.dex).map(([id,d])=>[id,[1,2,0,d.shiny]]));
  delete s.mons;delete s.seen;
  return s;
}
function download(s,{screen=true,build=seedRules.build,script=seedRules.script}={}){
  let file,count=0,screenReads=0;
  const origin='https://pokecatch-online.app';
  const win={BUILD:build};win.top=win;
  const document={
    scripts:[{src:origin+script}],
    querySelector(){
      screenReads++;
      return screen?{querySelector(css){
        const i=Number(css.match(/data-bay="(\d)"/)[1]);
        return {querySelector:key=>key==='.ug-scene.t-'+s.under.next[i]};
      }}:null;
    },
    createElement(tag){
      assert.equal(tag,'a');
      return {click(){assert.equal(this.download,'pokecatch-box.json');count++;}};
    }
  };
  class LocalURL extends URL{static createObjectURL(blob){file=blob;return 'blob:test';}}
  runInNewContext(decodeURIComponent(bookmark.slice(11)),{
    location:{origin},window:win,document,alert:assert.fail,confirm:assert.fail,prompt:assert.fail,fetch:assert.fail,
    Blob,URL:LocalURL,Date:class extends Date{static now(){return time;}},setTimeout(){},btoa,atob,
    localStorage:{getItem(k){assert.equal(k,'gachamon-save-v1');return JSON.stringify(s);}}
  });
  assert.equal(count,1);
  return {screenReads,file:file.text().then(JSON.parse)};
}
const read=b=>parseBox(JSON.stringify(b));
test('0.6.401 keeps both ticket sets and never combines them with another build',async()=>{
  const save=raw();
  const newest={game:'0.6.401',build:'facbf5cb7b',script:'/bundle/app.95b6422fe0.js'};
  const file=await download(pack(save),newest).file;
  const parsed=read(file);
  assert.equal(parsed.undergroundSeedIssue,undefined);
  for(const key of ['game','build','script']){
    assert.equal(parsed.undergroundSeed[key],newest[key]);
    assert.equal(file.undergroundReserve[key],newest[key]);
  }
  assert.deepEqual(parsed.undergroundSeed.shown,save.under.next);
  assert.equal(parsed.undergroundSeed.rows.length,2);
  assert.equal(parsed.undergroundReserve.length,20);
  const prior=await download(save).file;
  assert.deepEqual(prior.undergroundSeed.rows,file.undergroundSeed.rows);
  assert.deepEqual(prior.undergroundReserve.rows,file.undergroundReserve.rows);
  for(const [a,b] of [[prior,file],[file,prior]]){
    const mixed=read({...a,undergroundReserve:b.undergroundReserve});
    assert.deepEqual(mixed.undergroundSeed,a.undergroundSeed);
    assert.equal(mixed.undergroundReserve,undefined);
    const declined=await download(save,{build:a.undergroundSeed.build,script:b.undergroundSeed.script}).file;
    assert.equal(declined.undergroundSeedIssue,'VERSION');
    assert.equal(declined.undergroundSeed,undefined);
    assert.deepEqual(declined.mons,prior.mons);
  }
});
test('one download keeps occupied and packed inventory and excludes loans and hidden refreshes',async()=>{
  assert.doesNotMatch(decodeURIComponent(bookmark.slice(11)),/\b(alert|confirm|prompt|showModal|checkbox|dialog)\b/);
  for(const count of [1,4]){
    const save=raw();
    save.under.slots=Array.from({length:count},()=>({mons:[{id:25,level:51},{id:94,level:72,lent:{}}]}));
    save.under.next=['private-hidden'];
    save.pension={mons:[{mon:{id:94,level:45}}]};
    save.candy={run:{mons:[{src:'private-1'}]}};
    for(const input of [save,pack(save)]){
      const {file,screenReads}=download(input);
      const output=await file;
      assert.deepEqual(output,{...pickBox(save),bookmarkVersion,undergroundSeedIssue:'BUSY'});
      assert.equal(screenReads,0);
      assert.equal(read(output).mons.length,4+count);
      assert.deepEqual(read(input),read(save));
      assert(!JSON.stringify(output).includes('private'));
    }
  }
});
test('unavailable Underground adds only an allowlisted reason, never a popup',async()=>{
  for(const [reason,edit,options] of [
    ['LOCKED',s=>delete s.under],['DATE',s=>s.under.day='2026-12-29'],['VERSION',()=>{},{build:'other'}],
    ['VERSION',()=>{},{script:'/bundle/app.other.js'}],['VERSION',()=>{},{script:seedRules.script+'?stale'}],['UNAVAILABLE',()=>{},{build:null}],
    ['DONE',s=>s.under.sent=10],['COUNTER',s=>delete s.under.n],['POOL',s=>delete s.dex[696]],
    ['COUNTER',s=>delete s.trainer],['UNAVAILABLE',s=>s.under.next[1]=s.under.next[0]]
  ]){
    const s=raw();edit(s);
    const result=await download(s,options).file;
    assert.deepEqual(result,{...pickBox(s),bookmarkVersion,undergroundSeedIssue:reason});
    assert.equal(read(result).undergroundSeedIssue,reason);
  }
});
test('screen alone may be supplied later and never probes unseen slots',async()=>{
  const s=raw(),full=await download(s).file;
  const noScreen=await download(s,{screen:false}).file;
  assert.equal(noScreen.undergroundSeedIssue,'SCREEN');
  assert.deepEqual(read(noScreen).undergroundSeed,{...full.undergroundSeed,shown:[]});
  Object.defineProperty(s.under,'next',{get(){assert.fail();}});
  assert.deepEqual(seedForBox(s,pickBox(s),s.under.day,()=>[],seedRules,()=>0).shown,[]);
  assert.equal(read({...noScreen,undergroundSeedIssue:'BUSY'}).undergroundSeedIssue,'INVALID');
  assert.equal(read({...full,undergroundSeedIssue:'SCREEN'}).undergroundSeed,undefined);
  assert.equal(read({...noScreen,undergroundSeed:undefined}).undergroundSeedIssue,'INVALID');
  assert.equal(read({...pickBox(s),undergroundSeedIssue:'private'}).undergroundSeedIssue,'INVALID');
});
test('idle screen must match save; no access to hidden refresh or arithmetic while busy',()=>{
  const s=raw();s.under.slots.push({});
  Object.defineProperty(s.under,'next',{get(){assert.fail();}});
  assert.throws(()=>seedForBox(s,pickBox(s),s.under.day,assert.fail,seedRules,assert.fail),/BUSY/);
  const a=raw();
  assert.throws(()=>seedForBox(a,pickBox(a),a.under.day,()=>a.under.next.slice().reverse(),seedRules,assert.fail),/UNAVAILABLE/);
});
test('seeded bookmark recovers exactly the remaining rows, owned offsets and plate forms',async()=>{
  const s=raw();
  for(const input of [s,pack(s)]){
    const result=await download(input).file;
    assert.equal(result.undergroundSeedIssue,undefined);
    const box=read(result),seed=box.undergroundSeed;
    assert.deepEqual(seed.rows.map(x=>x.n),[104,105]);
    assert.deepEqual(seed.rows[1],dayMaterial(s.trainer,105));
    assert.deepEqual(seed.used,[1,2]);
    assert.deepEqual(seed.plates,['fire','dragon']);
    assert.deepEqual(seed.shown,s.under.next);
    assert(!/private|"(uid|trainer|next|since|lent)":/.test(JSON.stringify(result)));
  }
});
test('one to ten remaining, no extra rows, no guesses for spent or missing entries',()=>{
  for(let sent=0;sent<=9;sent++){
    const s=raw();s.under.sent=sent;
    s.under.used=Object.fromEntries(Array.from({length:3*sent},(_,i)=>[i,1]));
    const v=seedForBox(s,pickBox(s),parisDay(time),()=>s.under.next,seedRules,(_,n)=>n);
    assert.deepEqual(v.rows,Array.from({length:10-sent},(_,i)=>104+i));
  }
});
test('bad or excessive fields are isolated from the ordinary import',()=>{
  const s=raw(),box=pickBox(s);
  const seed=seedForBox(s,box,parisDay(time),()=>s.under.next,seedRules,dayMaterial);
  for(const mutate of [v=>v.version++,v=>v.day='2026-02-30',
    v=>v.uid=1,v=>v.sent++,v=>v.n=-1,v=>v.n=2**53,v=>v.shown[1]=v.shown[0],v=>v.shown[2]='other',
    v=>v.plates.push('other'),v=>v.plates.push('fire'),v=>v.used.push(1),v=>v.used.push(9),v=>v.rows.reverse(),
    v=>v.rows.pop(),v=>v.rows[0].token='private',v=>v.rows[0].plan[1]=-1,v=>v.rows[1].fight[0]=2**32,
    v=>v.rows[0].loot53='!',v=>v.rows[0].loot53='/'+v.rows[0].loot53.slice(1)]){
    const v=structuredClone(seed);mutate(v);
    const text=JSON.stringify({...box,undergroundSeed:v});
    const parsed=parseBox(text);
    assert.equal(parsed.undergroundSeedIssue,'INVALID');
    assert.equal(parsed.undergroundSeed,undefined);
    assert.deepEqual(parsed.mons,box.mons);
  }
  for(const change of [{game:'other'},{build:'wrong'},{script:'/bundle/app.other.js'},{script:undefined},
    {game:'0.6.354',build:'94ea9c5723',script:undefined}]){
    const old=read({...box,undergroundSeed:{...seed,...change}});
    assert.equal(old.undergroundSeedIssue,'VERSION');
    assert.equal(old.undergroundSeed,undefined);
    assert.deepEqual(old.mons,box.mons);
  }
  assert.throws(()=>read({...box,mons:[],undergroundSeed:seed}),/Invalid Box/);
});
test('only direct local readers get current-day material; old saves, copies, workers and backups stay ordinary',t=>{
  const s=raw(),ordinary=pickBox(s);
  const b={...ordinary,undergroundSeed:seedForBox(s,ordinary,parisDay(time),()=>s.under.next,seedRules,dayMaterial)};
  t.mock.method(Date,'now',()=>time);
  globalThis.localStorage={getItem:key=>key===boxKey?JSON.stringify(b):null};
  t.after(()=>{delete globalThis.localStorage;});
  const local=readBox();
  assert.deepEqual(local.undergroundSeed,b.undergroundSeed);
  for(const copy of [structuredClone(local),{...local},JSON.parse(JSON.stringify(local))])assert.deepEqual(copy,read(ordinary));
  Date.now.mock.mockImplementation(()=>time+86400000);
  assert.equal(local.undergroundSeed,undefined);
  assert.equal(readBox().undergroundSeed,undefined);
  assert.deepEqual(readBox().mons,b.mons);
});

test('import retries quota atomically and excludes issues from snapshots, keeps only current-day data',async t=>{
  const s=raw(),input=read(await download(s,{screen:false}).file);
  t.mock.method(Date,'now',()=>time);
  let writes=0,limit=10000,text='old';
  globalThis.localStorage={getItem:()=>text,setItem(k,v){
    assert.equal(k,boxKey);
    writes++;
    if(v.length>limit)throw new DOMException('quota','QuotaExceededError');
    text=v;
  }};
  t.after(()=>{delete globalThis.localStorage;});
  storeBox(localStorage,input,9);
  assert.equal(writes,2);
  assert.equal(readBox().undergroundSeedIssue,'CAPACITY');
  assert.equal(JSON.parse(text).importId,9);
  assert.deepEqual(readBox().mons,input.mons);
  assert.equal(readBox().undergroundSeed,undefined);
  assert(!JSON.stringify(readBox()).includes('undergroundSeed'));
  limit=0;
  const prior=text;
  assert.throws(()=>storeBox(localStorage,input,10),/quota/);
  assert.equal(text,prior);
  limit=Infinity;
  storeBox(localStorage,input,11);
  const live=readBox();
  assert.equal(live.undergroundSeedIssue,'SCREEN');
  assert.deepEqual(live.undergroundSeed.shown,[]);
  assert(!JSON.stringify(live).includes('undergroundSeed'));
  Date.now.mock.mockImplementation(()=>time+86400000);
  assert.equal(live.undergroundSeedIssue,'EXPIRED');
  assert.equal(live.undergroundSeed,undefined);
  storeBox(localStorage,input,12);
  assert.equal(readBox().undergroundSeedIssue,'EXPIRED');
  assert(!text.includes('loot53'));
  storeBox(localStorage,read(pickBox(s)),13);
  assert.equal(readBox().undergroundSeedIssue,'LEGACY');
  assert.equal(readBox().undergroundSeed,undefined);
});
