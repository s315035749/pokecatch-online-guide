import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {pickBox,parseBox,storeBox,readBox,bookmarkVersion,bookmark} from '../docs/.vitepress/theme/utils/box.mjs';
import {parisDay,dayMaterial,seedRules,seedSources,deviceSource} from '../docs/.vitepress/theme/utils/ugSeedExport.mjs';
import {createBookmark} from '../docs/.vitepress/theme/utils/ugSeedExportPanel.mjs';
import {generatePair,installCode,prepareDevice,deviceSeed,deviceVersion} from '../docs/.vitepress/theme/utils/ugSeedDevice.mjs';
import {countForm,initialRecord,recordEvent,advance,withBoxWrite,installDevice} from '../docs/.vitepress/theme/utils/ugSeedDays.mjs';

const now=Date.parse('2026-03-27T10:00Z'),day=i=>parisDay(now+i*86400000),shown=seedRules.themes.slice(0,4);
function synthetic(sent=0){
  const mons=Array.from({length:32},(_,i)=>({uid:'fixture-'+i,id:[25,130,184,6][i%4],level:96,rank:5,ban:i?[]:['thunderbolt']}));
  return {v:2,trainer:{id:crypto.randomUUID(),since:19},mega:{r0:1},travel:{to:['johto','hoenn','sinnoh','unova','kalos']},
    adv:{badges:['Forêt'],chapter:101,unlocked:102},seen:{493:true},dex:{564:{},566:{},696:{},698:{},25:{shiny:true}},mons,
    under:{slots:[],day:day(0),extra:3,sent,n:100+sent,next:shown,top:160,best:15,rec:1,plates:{dark:1},
      used:Object.fromEntries(mons.slice(0,3*sent).map(m=>[m.uid,1]))}};
}

async function download(pair,s,visible=true,profile=deviceSource,at=now){
  const code=pair?await installCode(pair):null;
  const url=pair?createBookmark(pickBox,deviceVersion,code):bookmark;
  const origin='https://pokecatch-online.app';
  let file,clicks=0,done;
  const wait=new Promise(resolve=>{done=resolve;});
  const win={BUILD:profile.build};win.top=win;
  const document={scripts:[{src:origin+profile.script}],querySelector:()=>visible?{querySelector:q=>{
    const i=Number(q.match(/data-bay="(\d)"/)[1]);
    return {querySelector:c=>c==='.ug-scene.t-'+shown[i]};
  }}:null,createElement:t=>{assert.equal(t,'a');return {click(){clicks++;done();}}}};
  class LocalURL extends URL{static createObjectURL(blob){file=blob;return 'blob:local';}}
  runInNewContext(decodeURIComponent(url.slice(11)),{location:{origin},window:win,URL:LocalURL,
    crypto,TextEncoder,document,Blob,btoa,atob,Date:class extends Date {static now(){return at;}},
    alert:assert.fail,fetch:assert.fail,confirm:assert.fail,prompt:assert.fail,setTimeout(){},
    localStorage:{getItem:key=>{assert.equal(key,'gachamon-save-v1');return JSON.stringify(s);}}});
  await wait;
  const text=await file.text();
  assert.equal(clicks,1);
  assert(!text.includes(s.trainer.id)&&!/"(trainer|since|uid|states|next)":/.test(text));
  if(pair)assert(!text.includes(code)&&!/"(rows|loot53)":/.test(text));
  return text;
}
const receive=(pair,text,watermark=-1,time=now)=>prepareDevice(parseBox(text),7,{pair,watermark},time);
const start=secret=>({...initialRecord(secret.header,7,null),at:now,shown:secret.header.shown,grant:secret.grant});
function reload(input,t){
  const map=new Map();
  t.mock.method(Date,'now',()=>now);
  globalThis.localStorage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
  t.after(()=>delete globalThis.localStorage);
  storeBox(localStorage,parseBox(input),7);
  const box=readBox();
  assert(!/underground(Device|Seed|Reserve)|sealed|grant/i.test(JSON.stringify(box)));
  return box;
}

test('device bookmark uses only this browser and one exact projection',async t=>{
  const pair=await generatePair(),s=synthetic(8);
  assert(!pair.privateKey.extractable);
  const file=await download(pair,s),secret=await receive(pair,file);
  assert.equal(secret.header.used.length,24);
  await assert.rejects(receive(await generatePair(),file),/PAIR/);
  await assert.rejects(receive(pair,file,now),/REIMPORT/);
  await assert.rejects(receive(pair,file,now,now+86400000),/REIMPORT/);
  await assert.rejects(receive(pair,file,-1,now-1),/EXPIRED/);
  await assert.rejects(receive(pair,file,-1,now+86400000),/EXPIRED/);
  const tampered=JSON.parse(file);
  tampered.mons[0].level--;
  await assert.rejects(receive(pair,JSON.stringify(tampered)),/PAIR/);
  const box=reload(file,t),record=start(secret);
  const seed=await deviceSeed(pair,secret,box,record);
  assert.equal(seed.rows.length,2);
  assert.equal(seed.used.length,24);
  assert.equal(record.n,108);
  assert.throws(()=>advance(record,day(1),7,shown,true),/COUNTER/);
  assert.equal(advance(record,day(1),8,shown,true).n,108);
  assert.equal(advance(record,day(1),10,shown,true).n,110);
  await assert.rejects(deviceSeed(pair,secret,box,{...record,revision:9}),/STALE/);
  box.mons[0].ban=[];
  await assert.rejects(deviceSeed(pair,secret,box,record),/STALE/);
});

test('same inputs as fresh export on days 1, 4, 9 and after a gap, including Paris DST',async t=>{
  const s=synthetic(),pair=await generatePair(),file=await download(pair,s);
  const box=reload(file,t),secret=await receive(pair,file);
  let record=start(secret);
  for(const [i,n] of [[0,100],[3,130],[8,180],[225,183]]){
    if(i)record=advance(record,day(i),n-record.n,shown,true);
    assert.equal(record.n,n);
    const seed=await deviceSeed(pair,secret,box,record);
    const at=now+i*86400000;
    const fresh=structuredClone(s);
    fresh.under.day=day(i);fresh.under.n=n;
    const direct=parseBox(await download(null,fresh,true,deviceSource,at));
    assert.equal(direct.bookmarkVersion,'1.2.2');
    assert.equal(direct.undergroundReserve.length,20);
    const {rows:directRows,...directHeader}=direct.undergroundSeed;
    const {rows,...header}=seed;
    // The two encoders enumerate header fields in different orders.
    // Preserve array order and compare the encoded per-trip bytes exactly.
    assert.deepEqual(header,directHeader);
    assert.equal(rows.length,directRows.length);
    for(const [j,row] of rows.entries()){
      assert(JSON.stringify(row)===JSON.stringify(directRows[j]),'bounded export day '+(i+1)+' trip '+j);
    }
    const next=await receive(pair,await download(pair,fresh,true,deviceSource,at),-1,at);
    const comparison=await deviceSeed(pair,next,box,start(next));
    assert(JSON.stringify(seed)===JSON.stringify(comparison));
    for(const [j,row] of seed.rows.entries()){
      const expected=dayMaterial(s.trainer,n+j);
      assert.equal(row.n,n+j);
      assert(JSON.stringify(row.plan)===JSON.stringify(expected.plan));
      assert(JSON.stringify(row.fight)===JSON.stringify(expected.fight));
      assert(row.loot53===expected.loot53);
    }
  }
});

test('review is mandatory, actual counts include recalls, gap excludes confirmed trips',async()=>{
  const pair=await generatePair(),file=await download(pair,synthetic(),false);
  const record=start(await receive(pair,file));
  assert.throws(()=>advance(record,day(0),0,shown,false),/VERIFY/);
  assert.throws(()=>advance(record,day(0),0,[],true),/SCREEN/);
  assert.equal(countForm(record,day(1)).value,10);
  assert.equal(advance(record,day(1),0,shown,true).n,100);
  const sent=recordEvent(record,{sent:3,plates:[],pending:[1,2,3]},'send');
  assert.throws(()=>countForm(sent,day(0)),/STALE/);
  const collected=recordEvent(sent,{sent:3,plates:['fire'],pending:[]},'collect');
  assert.equal(countForm(collected,day(1)).value,3);
  assert.equal(countForm(collected,day(3)).value,'');
  assert.equal(advance(collected,day(3),1,shown,true).n,104);
  assert.throws(()=>advance(collected,day(3),'',shown,true),/COUNTER/);
  assert.throws(()=>advance(collected,day(3),10,shown,false),/VERIFY/);
  assert.throws(()=>advance(collected,day(3),10,shown.map(()=>shown[0]),true),/SCREEN/);
  assert.throws(()=>countForm({...record,at:Date.now()+60000},day(0)),/DATE/);
});

test('wrong build, active expedition and completed day remain ordinary exports',async()=>{
  const pair=await generatePair(),busy=synthetic();busy.under.slots=[{team:[]}];
  for(const [s,profile,reason] of [[synthetic(),seedSources[1],'VERSION'],[busy,undefined,'BUSY'],[synthetic(10),undefined,'DONE']]){
    const b=parseBox(await download(pair,s,true,profile));
    assert.equal(b.undergroundSeedIssue,reason);
    assert.equal(b.mons.length,32);
  }
});

test('storage permission denied keeps the ordinary write available exactly once',async()=>{
  const before=Object.getOwnPropertyDescriptor(globalThis,'navigator');
  const denied=new DOMException('disabled','SecurityError');
  try{
    Object.defineProperty(globalThis,'navigator',{configurable:true,value:{locks:{request:async()=>{throw denied;}}}});
    assert.equal(await installDevice(),null);
    let calls=0;
    await withBoxWrite(locked=>{assert.equal(locked,false);calls++;});
    assert.equal(calls,1);
    navigator.locks.request=(_,work)=>work();
    await assert.rejects(withBoxWrite(locked=>{assert.equal(locked,true);calls++;throw denied;}),/disabled/);
    assert.equal(calls,2);
  }finally{
    if(before)Object.defineProperty(globalThis,'navigator',before);
    else delete globalThis.navigator;
  }
});

test('0.6.41 paired compressed inventory remaps daily locks around the helper and egg slots',async t=>{
  const s=synthetic(8);
  s.lastTick=now;
  const deposit=(id,uid,age,lay=false)=>({mon:{id,uid,level:90,rank:1,reg:'kanto'},sup:1,at:now-age,...lay&&{lay:1}});
  s.pension={mons:[deposit(113,'locked',4*3600000-1),deposit(132,'egg',1,true),deposit(494,'ready',4*3600000)]};
  delete s.under.used['fixture-0'];
  delete s.under.used['fixture-1'];
  s.under.used.locked=1;
  s.under.used.ready=1;
  const {mons,...packed}=s;
  packed.fmt=2;
  packed.mz={r:['kanto'],w:[],m:mons.map(({uid,id,level,...extra})=>[uid,id,level,0,null,null,0,extra])};
  const pair=await generatePair(),file=await download(pair,packed);
  const box=reload(file,t),secret=await receive(pair,file);
  const original=await receive(pair,await download(pair,s));
  assert.deepEqual(original.header,secret.header);
  assert.equal(box.bookmarkVersion,deviceVersion);
  assert.equal(bookmarkVersion,'1.2.2');
  assert.deepEqual(box.heldSupports.map(m=>m.id),[113]);
  assert.equal(box.mons[32].lay,true);
  assert.equal(box.mons[33].support,'ready');
  assert.deepEqual(box.mons[0].ban,['thunderbolt']);
  assert.deepEqual(secret.header.used,[...Array.from({length:22},(_,i)=>i+2),33]);
  const first=start(secret);
  const seed=await deviceSeed(pair,secret,box,first);
  assert.deepEqual(seed.used,secret.header.used);
  const next=await deviceSeed(pair,secret,box,advance(first,day(1),10,shown,true));
  assert.deepEqual([next.n,next.sent,next.used],[110,0,[]]);
  assert(next.rows.every((r,i)=>JSON.stringify(r)===JSON.stringify(dayMaterial(s.trainer,110+i))));
});

test('a finite-compatible older build cannot supply a paired header, record or confirmation',async t=>{
  const pair=await generatePair(),s=synthetic(8),text=await download(pair,s);
  const secret=await receive(pair,text),record=start(secret),box=reload(text,t);
  for(const other of seedSources.filter(x=>x!==deviceSource)){
    const file=JSON.parse(text);
    Object.assign(file.undergroundDevice.header,other);
    await assert.rejects(receive(pair,JSON.stringify(file)),/VERSION/);
    const mixed={...record,...other};
    assert.throws(()=>countForm(mixed,day(1)),/VERSION/);
    assert.throws(()=>recordEvent(mixed,{sent:9,pending:[{}],plates:[]},'send'),/VERSION/);
    await assert.rejects(deviceSeed(pair,secret,box,mixed),/VERSION/);
    const old=parseBox(await download(pair,s,true,other));
    assert.equal(old.undergroundSeedIssue,'VERSION');
    assert.equal(old.mons.length,32);
  }
});

test('day totals count successful starts once, including recalled trips, never an unconfirmed plan',async()=>{
  const pair=await generatePair(),s=synthetic(8),first=start(await receive(pair,await download(pair,s)));
  assert.equal(first.confirmed,8);
  assert.throws(()=>recordEvent(first,{sent:8,pending:[],plates:[]},'send'),/STALE/);
  assert.equal(advance(first,day(1),8,shown,true).n,108);
  const launched=recordEvent(first,{sent:9,pending:[{}],plates:first.plates},'send');
  assert.throws(()=>recordEvent(launched,{sent:9,pending:[{}],plates:first.plates},'send'),/STALE/);
  const back=recordEvent(launched,{sent:9,pending:[],plates:first.plates},'collect');
  assert.equal(countForm(back,day(1)).value,9);
  assert.equal(advance(back,day(1),9,shown,true).n,109);
  assert.throws(()=>advance(back,day(1),8,shown,true),/COUNTER/);
  assert.equal(advance(back,day(4),0,shown,true).n,109);
  assert.equal(advance(back,day(4),21,shown,true).n,130);
  assert.throws(()=>advance(back,day(4),32,shown,true),/COUNTER/);
});
