import assert from 'node:assert/strict';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {bookmark,bookmarkVersion,boxMembers,parseBox,pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {availability,inventory} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';

const current=['8d943327fc','/bundle/app.b24eef4629.js'];
const previous=['facbf5cb7b','/bundle/app.95b6422fe0.js'];
const hour=3600000,now=Date.parse('2026-12-30T12:00:00Z');
const mon=(id,uid='test-'+id,shiny=false)=>({uid,id,shiny,level:95,rank:3,reg:'kanto',ban:['tackle']});
const helper=(id,age=hour,extra={})=>({mon:mon(id),sup:1,at:now-age,...extra});
const raw=(...items)=>({v:2,mons:[mon(25)],lastTick:now,adv:{badges:['Forêt']},pension:{mons:items}});
const read=box=>parseBox(JSON.stringify(box));
const ids=box=>box.mons.map(m=>m.id);
const states=box=>box.mons.filter(m=>m.support).map(m=>m.support);
const laying=(uid,shiny=false)=>({mon:mon(132,uid,shiny),sup:1,lay:1});
function compressed({mons,...save}){
  return {...save,fmt:2,mz:{m:mons.map(({uid,id,level,reg,...rest})=>[uid,id,level,0,0,null,0,rest]),r:['kanto'],w:[]}};
}
async function download(save,[build,...paths]=current){
  const window={BUILD:build},origin='https://pokecatch-online.app';
  window.top=window;
  let file,downloads=0;
  runInNewContext(decodeURIComponent(bookmark.slice(11)),{
    location:{origin},window,Blob,atob,btoa,fetch:assert.fail,prompt:assert.fail,alert:assert.fail,
    localStorage:{getItem(key){assert.equal(key,'gachamon-save-v1');return JSON.stringify(save);}},
    URL:{createObjectURL(blob){file=blob;return 'blob:sample';}},
    Date:class extends Date{static now(){return now+24*hour;}},
    document:{scripts:paths.map(path=>({src:origin+path})),querySelector:()=>null,
      createElement:tag=>{assert.equal(tag,'a');return {click(){downloads++;}};}},
    setTimeout(){}
  });
  assert.equal(downloads,1);
  const text=await file.text();
  assert.doesNotMatch(text,/"(?:uid|at|lastTick|wishAt|trainer|hold|owner|lent)":|test-/);
  return JSON.parse(text);
}

test('0.6.41 runs the real bookmark with the game build and its matching app, not the bookmark version',async()=>{
  const input=raw(helper(113,5*hour),helper(531));
  const update=await download(input);
  assert.deepEqual(states(update),['ready','ready']);
  assert.equal(update.bookmarkVersion,'1.2.2');
  assert.deepEqual(ids(read(update)),[25,113,531]);
  assert.deepEqual(await download(compressed(input)),update);
  const old=await download(input,previous);
  assert.deepEqual(states(old),['locked','locked']);
  assert.equal(old.bookmarkVersion,bookmarkVersion);
  const fake={...input,game:'0.6.41',build:current[0],script:current[1],bookmarkVersion};
  for(const source of [[current[0],previous[1]],[previous[0],current[1]],current.concat(previous[1]),[current[0]]])
    assert.deepEqual(states(await download(fake,source)),['locked','locked']);
  assert.deepEqual(read(fake).heldSupports.map(m=>m.id),[113,531]);
  assert.deepEqual(read(compressed(fake)),read(fake));
  const saved=read({...old,bookmarkVersion:'1.2.1'});
  assert.deepEqual(saved.heldSupports.map(m=>m.id),[113,531]);
  assert.deepEqual(read(saved),saved);
});

test('four hours exactly for timed effects, no old item.hold override or wall-clock unlock',async()=>{
  for(const id of [113,115,132,241,242,440,494,517,719]){
    const item=helper(id,4*hour-1,{hold:hour,mon:mon(id,'test-timed',id===132)});
    assert.deepEqual(states(await download(raw(item))),['locked']);
    assert.deepEqual(states(await download(raw({...item,at:now-4*hour,hold:24*hour}))),['ready']);
  }
  const s=raw(helper(241),helper(531));delete s.lastTick;
  assert.deepEqual(states(await download(s)),['unknown','ready']);
  s.pension.tick=now+3*hour;
  assert.deepEqual(states(await download(s)),['ready','ready']);
  assert.deepEqual(states(await download(raw(helper(132,hour,{at:undefined,mon:mon(132,'test-shiny',true)})))),['ready']);
});

test('unlocked helpers and Jirachi do not inherit old six-hour and wish holds',async()=>{
  const s=raw(helper(385,hour,{hold:24*hour}),helper(684));
  s.pension.prep={wishAt:now-hour};
  assert.deepEqual(states(await download(s)),['ready','ready']);
  assert.deepEqual(states(await download(s,previous)),['locked','locked']);
  assert.deepEqual(states(pickBox(s)),['locked','locked']);
  const closed=raw(helper(719));closed.adv.badges=[];
  assert.deepEqual(states(await download(closed)),['ready']);
  s.mons.push(mon(385));
  assert.deepEqual(ids(read(await download(s))),[25,385,684]);
});

test('the independent egg slot coexists with both helpers and keeps collection and planner offsets',async()=>{
  const a=laying('test-lay'),b=helper(132,hour,{mon:mon(132,'test-shiny',true)});
  const s={...raw(a,b,helper(531)),seen:{},seenShiny:{},dex:{132:{shiny:true}},
    eventTeams:{'under:0':['test-25'],lend:['test-25']},candy:{run:{mons:[{src:'test-25'}]}},
    under:{slots:[{mons:[mon(149),{...mon(132,'test-copy',true),lent:{from:1}}]}]}};
  const out=await download(s);
  assert.deepEqual(await download(compressed(s)),out);
  assert.deepEqual(ids(out),[25,149,132,132,531]);
  assert.deepEqual(states(out),['locked','ready']);
  const box=read(out);
  assert.deepEqual(ids(box),[25,149,132,531]);
  assert.equal(box.mons[2].lay,true);
  assert.equal(box.mons[2].source,'daycare');
  assert.equal(box.mons[2].support,undefined);
  assert.deepEqual(box.heldSupports.map(m=>[m.id,m.shiny]),[[132,true]]);
  assert.equal(boxMembers(box,{collection:true}).length,5);
  assert.deepEqual(box.dexDisplay.shiny.caught,[132]);
  assert.deepEqual(box.factoryIndices,[0]);
  assert.deepEqual(box.underground.assignments.drafts[0],[0]);
  const stock=inventory(1,box);
  assert.deepEqual(stock.members.map(m=>m.id),ids(box));
  for(const mode of ['elite','bloc','underground','candy']){
    assert.equal(availability(stock.members[2],mode,{}, {},null),'DAYCARE');
    assert.equal(availability(stock.members[2],mode,{}, {simulation:true},null),'');
  }
  assert.deepEqual(read(box),box);
  assert.deepEqual(read(s),read(compressed(s)));
  assert.equal(read(s).mons.find(m=>m.lay).id,132);
});

test('same UID appears once, while two distinct shiny Ditto may occupy different roles',async()=>{
  const lay=laying('test-lay',true),boost=helper(132,hour,{mon:mon(132,'test-boost',true)});
  const box=read(await download(raw(lay,boost)));
  assert.deepEqual(ids(box),[25,132]);
  assert.equal(box.heldSupports.length,1);
  assert.equal(box.mons[1].lay,true);
  // An overlapping migration record must not make a locked helper selectable.
  const overlap={...lay,mon:boost.mon};
  for(const items of [[overlap,boost],[boost,overlap]]){
    const one=read(await download(raw(...items)));
    assert.deepEqual(ids(one),[25]);
    assert.deepEqual(one.heldSupports.map(m=>m.id),[132]);
  }
  const duplicates=raw(lay,boost,boost);
  assert.deepEqual(read(await download(duplicates)),box);
  duplicates.mons.push(boost.mon);
  const back=read(await download(duplicates));
  assert.deepEqual(ids(back),[25,132,132]);
  assert.equal(back.heldSupports,undefined);
  assert.equal(back.mons[1].source,'box');
  assert.equal(back.mons[2].lay,true);
  const inactive=raw(lay,helper(113),helper(531),helper(241));
  assert.throws(()=>read(pickBox(inactive)),/Invalid Box/);
  assert.throws(()=>read(pickBox(raw(lay,laying('test-more')))),/Invalid Box/);
  for(const patch of [{source:'box'},{id:25},{support:'ready'},{lay:'true'}]){
    const invalid=structuredClone(box);Object.assign(invalid.mons[1],patch);
    assert.throws(()=>read(invalid),/Invalid Box/);
  }
});
