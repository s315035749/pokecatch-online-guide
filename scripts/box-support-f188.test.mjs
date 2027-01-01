import assert from 'node:assert/strict';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {h} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {compileModule,trainingComponents} from './training-components.mjs';
import {bookmark,boxKey,boxMembers,parseBox,pickBox,readBox,storeBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {inventory,availability} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {towerRoster} from '../docs/.vitepress/theme/utils/winStats.mjs';

const parse=x=>parseBox(JSON.stringify(x));
const hour=3600000,at=Date.parse('2026-12-30T06:00Z');
const mon=(id,uid='private-'+id)=>({id,uid,level:95,rank:3,shiny:true,reg:'kanto',ban:['tackle']});
const helper=(id,more={})=>({mon:mon(id),sup:1,at,...more});
const save=(...items)=>({lastTick:at+6*hour-1,mons:[mon(25)],pension:{mons:items}});
const ids=box=>box.mons.map(m=>m.id);
const count=box=>boxMembers(box,{collection:true}).length;

test('locked supports are owned but absent from every team input and Tower even after a simulated pickup',()=>{
  const raw=save(helper(113),{mon:mon(212)},helper(241,{at:at-hour}));
  raw.dex={113:{shiny:true}};raw.seen={113:true};raw.seenShiny={};
  const snapshot=structuredClone(raw);
  for(const input of [raw,pickBox(raw)]){
    const box=parse(input);
    assert.deepEqual(ids(box),[25,212,241]);
    assert.deepEqual(box.heldSupports.map(m=>[m.id,m.support]),[[113,'locked']]);
    assert.deepEqual(box.dexDisplay.shiny.caught,[25,113,212,241]);
    assert.deepEqual(box.shinyDex,[113]);
    assert.equal(count(box),4);
    assert.deepEqual(parse(box),box);
    const stock=inventory(3,box);
    assert.deepEqual(stock.members.map(m=>m.id),ids(box));
    assert.equal(stock.members[2].support,'ready');
    for(const mode of ['underground','bloc','elite','candy']){
      assert.equal(availability(stock.members[2],mode,{}, {},null),'DAYCARE');
      assert.equal(availability(stock.members[2],mode,{}, {simulation:true},null),'');
    }
    const members=boxMembers(box);
    assert.ok(towerRoster(members,1).eligible.every(r=>members[r.index].id!==113));
    assert.doesNotMatch(JSON.stringify(box),/private|uid|lastTick|wishAt|"at"/);
  }
  assert.deepEqual(raw,snapshot);
});

test('saved clock boundaries, migrated Ditto, wish readiness and a custom 24-hour hold',()=>{
  const state=(item,elapsed,prep)=>{
    const raw=save(item);raw.lastTick=at+elapsed;raw.pension.prep=prep;
    return pickBox(raw).mons.at(-1).support;
  };
  assert.equal(state(helper(113),6*hour-1),'locked');
  assert.equal(state(helper(113),6*hour),'ready');
  assert.equal(state(helper(132,{at:undefined}),0),'ready');
  assert.equal(state(helper(385),0),'ready');
  const wish=helper(385,{hold:24*hour});
  assert.equal(state(wish,24*hour-1,{wishAt:at}),'locked');
  assert.equal(state(wish,24*hour,{wishAt:at}),'ready');
  assert.equal(state(wish,hour,{wishAt:at-23*hour}),'ready');
  const uncertain=save(helper(241));delete uncertain.lastTick;
  assert.equal(parse(uncertain).heldSupports[0].support,'unknown');
  uncertain.pension.tick=at+6*hour;
  assert.equal(parse(uncertain).mons[1].support,'ready');
});

test('a returned Mega is owned once, a second same-form copy survives, an unmigrated helper needs a new snapshot',()=>{
  const raw=save(helper(71151));raw.lastTick+=hour;
  assert.equal(parse(raw).heldSupports[0].support,'unknown');
  raw.mons.push(mon(71151),mon(71151,'another'));
  const box=parse(raw);
  assert.deepEqual(ids(box),[25,71151,71151]);assert.equal(count(box),3);
  assert.ok(box.mons.every(m=>m.source==='box'&&m.rank===3));
  raw.pension.mons=[];
  assert.deepEqual(parse(raw),box);
});

test('a loan card rotation is not a second Pokémon or an assignment; exclude inbound copies by identity',()=>{
  const raw=save({mon:mon(149,'mine')});
  raw.eventTeams={lend:['private-25']};
  raw.fl={out:['private-25'],copies:{x:mon(149)},under:{x:1},used:{y:1}};
  raw.under={slots:[{mons:[mon(149,'mine2'),{...mon(149,'copy'),lent:{from:'private'}}]}]};
  const before=parse(raw);delete raw.fl;delete raw.eventTeams;
  assert.deepEqual(before,parse(raw));
  assert.deepEqual(ids(before),[25,149,149]);
  assert.deepEqual(before.mons.map(m=>m.source),['box','under','daycare']);
});

test('Shiny requests are distinct from deposits, history, a wish list and undisclosed mystery outcomes',()=>{
  const req=want=>({want,mon:mon(25),owner:'private',anyId:52,ready:123,no:1});
  const raw={...save(),tradeOut:req(10),worldOuts:[req(10),req(0),req(20101),null,{want:44,mon:{id:5}}],
    tradeIn:req(22),mktOut:[req(23)],tradeWish:[6],dex:{6:{shiny:true}},seen:{}};
  const box=parse(raw);
  assert.deepEqual(box.pendingShiny,[10,20101]);
  assert.deepEqual(box.shinyDex,[6]);assert.deepEqual(ids(box),[25]);
  assert.doesNotMatch(JSON.stringify(box),/private|anyId|owner|tradeOut|tradeIn|worldOuts|mktOut/);
  assert.deepEqual(parse(box),box);
  assert.throws(()=>parse({...box,pendingShiny:['10']}),/Invalid Box/);
});

test('legacy Day Care, held-only backups, invalid support fields and repeated storage reads',t=>{
  const old=pickBox(save({mon:mon(113)}));assert.deepEqual(parse(old),old);
  assert.throws(()=>parse({...old,mons:[{...old.mons[0],support:'locked'}]}));
  assert.throws(()=>parse({...old,heldSupports:[old.mons[1]]}));
  assert.throws(()=>parse(save(helper(113),helper(241),helper(132))));
  assert.throws(()=>parse({...old,mons:[],heldSupports:[]}));
  const box=parse({...save(helper(113)),mons:[]});
  assert.equal(count(box),1);assert.equal(box.mons.length,0);
  let value;
  const storage={setItem(key,text){assert.equal(key,boxKey);value=text;},getItem(){return value;}};
  const oldStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});
  t.after(()=>{if(oldStorage)Object.defineProperty(globalThis,'localStorage',oldStorage);else delete globalThis.localStorage;});
  storeBox(storage,box,7);
  assert.deepEqual(readBox(),box);assert.deepEqual(parse(readBox()),box);
});

test('real bookmark keeps the exact daily and reserve inputs and maps used individuals through a held slot',async()=>{
  const raw={...save(helper(113),{mon:mon(212)},helper(241,{at:at-hour})),
    dex:{564:{},566:{},696:{},698:{}},seen:{493:true},
    trainer:{id:'private',since:15},v:2,mega:{r0:1},travel:{to:['johto','hoenn','sinnoh','unova','kalos']},
    adv:{badges:['Forêt'],chapter:101,unlocked:102},eventTeams:{'under:0':['private-25']},
    candy:{run:{mons:[{src:'private-25'}]}},worldOuts:[{want:10,mon:mon(13)}],
    under:{n:104,sent:9,day:'2026-12-30',slots:[],extra:3,best:15,top:175,rec:1,
      used:Object.fromEntries(['private-113','private-212','private-241',...Array.from({length:24},(_,i)=>'past-'+i)].map(u=>[u,1])),
      plates:{dragon:1},next:['industrial','crystal','flooded','volcanic']}};
  async function download(s){
    const origin='https://pokecatch-online.app',window={BUILD:'facbf5cb7b'};window.top=window;
    let file,clicks=0;
    runInNewContext(decodeURIComponent(bookmark.slice(11)),{
      location:{origin},window,Blob,atob,btoa,fetch:assert.fail,prompt:assert.fail,confirm:assert.fail,alert:assert.fail,
      localStorage:{getItem:()=>JSON.stringify(s)},setTimeout(){},Date:class extends Date{static now(){return raw.lastTick;}},
      URL:{createObjectURL(blob){file=blob;}},document:{scripts:[{src:origin+'/bundle/app.95b6422fe0.js'}],
        querySelector:()=>null,createElement:()=>({click(){clicks++;}})}
    });
    assert.equal(clicks,1);const text=await file.text();
    assert.equal(/"(?:uid|trainer|lastTick|anyId|owner|worldOuts)":|"private/.test(text),false);
    return JSON.parse(text);
  }
  const packed={...raw,fmt:2,mz:{m:[[raw.mons[0].uid,25,95,0,0,null,0,{rank:3,shiny:true,ban:['tackle']}]],r:['kanto'],w:[]}};
  delete packed.mons;
  const full=await download(raw),small=await download(packed);
  assert.deepEqual(small,full);assert.deepEqual(parse(raw),parse(packed));
  assert.equal(full.undergroundSeedIssue,'SCREEN');
  assert.deepEqual(full.undergroundSeed.used,[1,2,3]);
  const box=parse(full);
  assert.deepEqual(box.undergroundSeed.used,[1,2]);
  assert.deepEqual(box.undergroundSeed.rows,full.undergroundSeed.rows);
  assert.deepEqual(ids(box),[25,212,241]);assert.deepEqual(box.pendingShiny,[10]);
  assert.deepEqual(box.factoryIndices,[0]);assert.deepEqual(box.underground.assignments.drafts[0],[0]);
  assert.equal(box.undergroundReserve.length,20);assert.equal(box.undergroundSeedIssue,'SCREEN');
  assert.deepEqual(parse(box),box);
});

test('pickup notice distinguishes ordinary Day Care, ready supports and returning teammates in all three languages',async()=>{
  const box=parse({...save(helper(241,{at:at-hour}),{mon:mon(212)},helper(113)),under:{slots:[{mons:[mon(149)]}]}});
  const order=['9:1','9:2','loan:9:1:0','9:3'];
  for(const [i,title] of ['辅助位','support slots','サポート枠'].entries()){
    const deps=trainingComponents({t:(...words)=>words[i],pokeName:n=>'#'+n});
    const notice=compileModule('BoxDayCareNotice')(id=>deps[id]).default;
    const html=await renderToString(h(notice,{box,order}));
    assert(html.includes(title));assert.match(html,/#212.*#241.*#149/s);
    assert.doesNotMatch(html,/#113|#25/);
  }
});
