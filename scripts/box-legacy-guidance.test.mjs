import assert from 'node:assert/strict';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import vue from '@vitejs/plugin-vue';
import {createSSRApp,h} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {bookmark,bookmarkVersion,boxKey,parseBox,pickBox,readBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {freshDay} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';

const parse=x=>parseBox(JSON.stringify(x));
function raw(){
  return {
    name:'private',link:{to:'sinnoh'},autoSwitch:false,
    mons:[{id:25,level:50,uid:'private-1',reg:'sinnoh'},{id:100,level:70,reg:'kanto2'}],
    under:{extra:3,best:172,slots:[{mons:[{id:1,level:65,reg:'sinnoh'}]}],sent:7},
    pension:{mons:[{mon:{id:2,level:15}}]},candy:{run:{mons:[{src:'private-1'}]}}
  };
}

test('current bookmark download, raw projection and browser read preserve team context',async t=>{
  let file,clicked=false;
  const input=raw();
  runInNewContext(decodeURIComponent(bookmark.slice('javascript:'.length)),{
    location:{origin:'https://pokecatch-online.app'},Blob,setTimeout(){},
    localStorage:{getItem(key){assert.equal(key,'gachamon-save-v1');return JSON.stringify(input);}},
    URL:{createObjectURL(blob){file=blob;return 'blob:test';}},
    document:{createElement(){return {click(){clicked=true;assert.equal(this.download,'pokecatch-box.json');}};}}
  });
  assert.ok(clicked);
  const text=await file.text();
  assert.doesNotMatch(text,/private|uid|sent/);
  const box=parseBox(text);
  assert.deepEqual(box,{...pickBox(input),bookmarkVersion});
  assert.deepEqual(parse(input),{...pickBox(input),boxSource:'save'});
  assert.equal(box.linkTo,'sinnoh');
  assert.deepEqual(box.underground,{extra:3,best:172,slots:4});
  assert.deepEqual(box.factoryIndices,[0]);
  assert.deepEqual(box.mons.map(m=>[m.source,m.away]),
    [['box',true],['box',false],['under',true],['daycare',false]]);
  assert.equal(box.autoSwitch,false);
  const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem(key){assert.equal(key,boxKey);return JSON.stringify(box);}
  }});
  t.after(()=>{if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage;});
  assert.deepEqual(readBox(),box);
});

test('pc-box-1 uses explicit destinations only, never a count or the per-member away flag',()=>{
  const portable=pickBox(raw());
  delete portable.linkTo;
  delete portable.underground;
  delete portable.factoryIndices;
  for(const [linkTo,choice] of [[undefined,''],['unknown',''],[null,'other'],['johto','other'],['sinnoh','sinnoh']]){
    const box=parse({...portable,linkTo});
    assert.equal(box.linkTo,choice?linkTo:undefined);
    assert.equal(freshDay(box).link,choice);
    assert.equal(freshDay(box).slots,0);
    assert.deepEqual(parse(box),box);
    assert.deepEqual(box.mons,portable.mons);
  }
  const input=raw();
  delete input.under;
  delete input.candy;
  delete input.link;
  const plain=parse(input);
  assert.equal(plain.linkTo,null);
  assert.equal(plain.underground,undefined);
  assert.equal(plain.factoryIndices,undefined);
  assert.equal(parse({...input,link:{to:'johto'}}).mons[1].away,true);
  assert.deepEqual(parse({...input,candy:{run:{mons:[]}}}).factoryIndices,[]);
});

test('My Box shows available progress and leaves missing Underground settings to the mode in both locales',async t=>{
  const server=await createServer({
    root:fileURLToPath(new URL('..',import.meta.url)),configFile:false,
    ssr:{noExternal:['vitepress']},server:{middlewareMode:true,hmr:false,watch:null},optimizeDeps:{noDiscovery:true},
    plugins:[vue(),{
      name:'local-box-fixture',enforce:'pre',
      resolveId(id){
        if(id==='vitepress'||id==='../utils/useBox')return '\0'+id;
      },
      load(id){
        if(id==='\0vitepress')return "export const withBase=p=>p,useData=()=>({lang:{value:globalThis.testBoxLang},site:{value:{base:'/'}}})";
        if(id==='\0../utils/useBox')return "import {ref} from 'vue';export const useBox=()=>({box:ref(globalThis.testBox),members:ref([]),error:ref('')})";
      }
    }]
  });
  t.after(async()=>{delete globalThis.testBox;delete globalThis.testBoxLang;await server.close();});
  const {default:View}=await server.ssrLoadModule('/docs/.vitepress/theme/components/MyBoxView.vue');
  for(const lang of ['zh-CN','en-US']){
    globalThis.testBoxLang=lang;
    const render=async overrides=>{
      globalThis.testBox=parse({...pickBox(raw()),factoryIndices:undefined,...overrides});
      return renderToString(createSSRApp({render:()=>h(View)}));
    };
    const zh=lang==='zh-CN';
    const complete=await render({linkTo:null});
    const versionLine=html=>html.match(/class="box-bookmark-version"[^>]*>(.*?)<\/div>/s)[1]
      .split('</span>').slice(0,2).map(label=>label.replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim());
    const source=zh?'Box 来源书签版本':'Box bookmark';
    const latest=(zh?'最新书签版本':'Latest bookmark')+' v'+bookmarkVersion;
    assert.deepEqual(versionLine(complete),[source+' '+(zh?'未知':'Unknown'),latest]);
    assert.deepEqual(versionLine(await render({boxSource:'save'})),[zh?'Box 来源 游戏存档':'Box source Game save',latest]);
    const marked=await render({bookmarkVersion:'0.9.2'});
    assert.deepEqual(versionLine(marked),[source+' v0.9.2',latest]);
    assert.match(marked,/class="older"/);
    assert.match(complete,zh?/无连接目标/:/No active link/);
    assert.match(complete,/F150/);
    assert.match(await render({underground:{extra:0,slots:1,best:0}}),/F1</);
    assert.doesNotMatch(complete,/class="manual"|class="tip"|导出时糖果工厂正在进行|Factory run was active/);
    const old=await render({linkTo:'unknown',underground:undefined});
    const oldFactory=zh?/旧书签未记录工厂占用/:/Older bookmarks omit Factory assignments/;
    assert.match(old,oldFactory);
    assert.doesNotMatch(complete,oldFactory);
    assert.doesNotMatch(await render({linkTo:null,underground:undefined}),oldFactory);
    assert.doesNotMatch(await render({linkTo:undefined,factoryIndices:[]}),oldFactory);
    const quiet=/class="manual"|需手选|Select manually|仅保留普通 Box|Keep regular Box only|地下随机输入|Underground inputs expired/;
    assert.doesNotMatch(old,quiet);
    const split=await render({linkTo:undefined,underground:undefined,mons:pickBox(raw()).mons.filter(m=>m.source==='box')});
    assert.doesNotMatch(split,quiet);
    assert.doesNotMatch(old,zh?/新书签替换旧书签/:/replace your old bookmark/);
    for(const issue of ['LEGACY','BUSY','SCREEN','CAPACITY','INVALID','EXPIRED']){
      const html=await render({undergroundSeedIssue:issue});
      assert.doesNotMatch(html,quiet);
      assert(!html.includes('>'+issue+'<'));
    }
    assert.doesNotMatch(old,/无人可派|no one to send/);
    const home=await render({linkTo:undefined,mons:pickBox(raw()).mons.map(m=>({...m,away:false}))});
    assert.doesNotMatch(home,/class="manual"|无人可派|no one to send/);
    assert.match(home,zh?/原有地区/:/Home side/);
    assert.match(old,zh?/在地下通道派遣中/:/On Underground trips/);
    assert.match(old,zh?/href="\/guide\/underground"/:/href="\/en\/guide\/underground"/);
    for(const x of [{linkTo:undefined,mons:pickBox(raw()).mons.filter(m=>m.source==='box')},{underground:undefined}]){
      const partial=await render(x);
      assert.doesNotMatch(partial,quiet);
    }
    const active=await render({factoryIndices:[]});
    assert.match(active,zh?/神奥/:/Sinnoh/);
    assert.match(active,zh?/导出时糖果工厂正在进行/:/Factory run was active/);
  }
});
