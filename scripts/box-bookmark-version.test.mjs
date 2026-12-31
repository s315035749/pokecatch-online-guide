import assert from 'node:assert/strict';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {bookmark,bookmarkVersion,boxKey,boxMembers,parseBox,pickBox,readBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {inventory,inspectTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {statsOf} from '../docs/.vitepress/theme/utils/winStats.mjs';

const read=data=>parseBox(JSON.stringify(data));
const save={
  name:'private-name',bookmarkVersion:'9.9.9',boxSource:'save',
  mons:[212,94,248].map(id=>({id,uid:'private-'+id,level:100,rank:3})),
  under:{best:0,top:180,slots:[{mons:[{id:25,level:45,lent:{from:'private-loan'}}]}]}
};
const compact=pickBox(save);

test('only the game bookmark records its own release, independently of pc-box-1',async()=>{
  assert.equal(bookmarkVersion,'1.2.1');
  const code=decodeURIComponent(bookmark.slice('javascript:'.length));
  let inline;
  runInNewContext(code,{location:{origin:'https://example.org'},alert:assert.fail,confirm:assert.fail,
    localStorage:{getItem:assert.fail},setTimeout(){},
    document:{body:{append:el=>{inline=el;}},createElement:tag=>{
      assert.equal(tag,'p');return {style:{},setAttribute(){}};
    }}});
  assert.match(inline.textContent,/Open the main game tab/);
  let blob,download;
  runInNewContext(code,{
    location:{origin:'https://pokecatch-online.app'},Blob,setTimeout(){},
    localStorage:{getItem(key){assert.equal(key,'gachamon-save-v1');return JSON.stringify(save);}},
    URL:{createObjectURL(file){blob=file;return 'blob:example';}},
    document:{createElement:()=>({click(){download=this.download;}})}
  });
  assert.equal(download,'pokecatch-box.json');
  const text=await blob.text();
  assert.doesNotMatch(text,/private|uid|lent|9\.9\.9/);
  assert.equal(compact.format,'pc-box-1');
  assert.ok(!('bookmarkVersion' in compact)&&!('boxSource' in compact));
  assert.deepEqual(JSON.parse(text),{...compact,bookmarkVersion});
  assert.deepEqual(parseBox(text),{...compact,bookmarkVersion});
  assert.deepEqual(read(save),{...compact,boxSource:'save'});
});

test('storage, backup and reimport retain the original marker without inferring a version from top',t=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  let text;
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem(key){assert.equal(key,boxKey);return text;}
  }});
  t.after(()=>{
    if(previous)Object.defineProperty(globalThis,'localStorage',previous);
    else delete globalThis.localStorage;
  });
  const bestOnly=structuredClone(compact);
  delete bestOnly.underground.top;
  for(const b of [compact,bestOnly,{...compact,boxSource:'save'},
    {...bestOnly,bookmarkVersion},{...compact,bookmarkVersion:'0.9.4'},{...compact,bookmarkVersion:'1.1.0'}]){
    text=JSON.stringify({...b,importId:42,name:'private'});
    const restored=readBox();
    assert.deepEqual(restored,b);
    assert.deepEqual(read(restored),b);
  }
  for(const value of [null,1,['1.0.0'],{name:'private'},'private','1.0.0-private','v1.0.0','1.0.0\n'])
    assert.deepEqual(read({...compact,bookmarkVersion:value,boxSource:'private'}),compact);
  assert.deepEqual(read({...compact,boxSource:'save',bookmarkVersion}),{...compact,boxSource:'save'});
});

test('source metadata has no effect on party eligibility, team inputs, stats or starting floors',()=>{
  const prepare=box=>({
    stats:boxMembers(box).map(m=>statsOf(m)),
    stock:inventory(7,box),
    team:inspectTeam({box,revision:7,mode:'underground',target:{themes:['flooded']},
      context:{unlocked:true,snapshot:'new-day',returnedBeforeStart:true},order:['7:0','7:1','7:2']})
  });
  const original=prepare(compact);
  assert.equal(original.team.status,'ready');
  assert.equal(original.stock.underground.starts.at(-1),150);
  for(const b of [read(save),read({...compact,bookmarkVersion}),read({...compact,bookmarkVersion:'0.9.4'})])
    assert.deepEqual(prepare(b),original);
});
