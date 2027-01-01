import test from 'node:test';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createServer} from 'vite';
import vue from '@vitejs/plugin-vue';
import {createSSRApp,h,ref} from 'vue';
import {renderToString} from 'vue/server-renderer';
import {deviceVersion} from '../docs/.vitepress/theme/utils/ugSeedDevice.mjs';
import {pickBox,bookmarkVersion} from '../docs/.vitepress/theme/utils/box.mjs';

test('personal team panels distinguish missing, unreadable and imported collections',async t=>{
  // Supply only the VitePress context, sprite index and browser storage state.
  const server=await createServer({
    root:fileURLToPath(new URL('../',import.meta.url)),configFile:false,ssr:{noExternal:['vitepress']},
    server:{middlewareMode:true,watch:null,hmr:false},optimizeDeps:{noDiscovery:true},
    plugins:[vue(),{
      name:'box-panel-inputs',enforce:'pre',
      resolveId(id){
        if(['vitepress','../utils/useBox','../utils/shinySprites.data'].includes(id))return '\0'+id;
      },
      load(id){
        if(id==='\0vitepress')return "import {inject} from 'vue';export const withBase=x=>x,useData=()=>inject('page')";
        if(id==='\0../utils/useBox')return "import {inject} from 'vue';export const useBox=()=>inject('collection')";
        if(id==='\0../utils/shinySprites.data')return 'export const data=[]';
      }
    }]
  });
  t.after(()=>server.close());
  const load=async name=>(await server.ssrLoadModule('/docs/.vitepress/theme/components/'+name+'.vue')).default;
  const Panel=await load('BoxTeamPanel'),Arena=await load('BoxTeamArena');
  const box={...pickBox({mons:[25,94,212].map(id=>({id,level:50}))}),bookmarkVersion};
  const render=(component,props,lang,inventory=null,error='')=>renderToString(
    createSSRApp({render:()=>h(component,props)})
      .component('FeatureVersion',()=>null)
      .provide('page',{lang:ref(lang),site:ref({base:'/'})})
      .provide('collection',{box:ref(inventory),revision:ref(1),error:ref(error)})
  );
  for(const lang of ['zh-CN','en-US']){
    for(const mode of ['elite','bloc','candy','underground']){
      const props={source:'box',mode};
      const empty=await render(Panel,props,lang);
      assert.match(empty,/尚未导入 Box|No Box imported/);
      assert.doesNotMatch(empty,/role="alert"|box-bookmark-version|class="run"/);
      const failed=await render(Panel,props,lang,null,'read-failed');
      assert.equal(failed.match(/read-failed/g)?.length,1);
      assert.match(failed,/role="alert"/);
      assert.match(failed,/重新导入 Box|Reimport Box/);
      assert.doesNotMatch(failed,/尚未导入|No Box imported|box-bookmark-version|class="run"/);
    }
    const props={source:'box',mode:'bloc'};
    const ready=await render(Panel,props,lang,box);
    assert.match(ready,/已导入 3 只|3 Pokémon imported/);
    assert.equal(ready.split('v'+bookmarkVersion).length,2);
    assert.equal(ready.split('v'+deviceVersion).length,2);
    const paired=await render(Panel,props,lang,{...box,bookmarkVersion:deviceVersion});
    assert.equal(paired.split('v'+deviceVersion).length,3);
    assert.doesNotMatch(ready,/class="arena|read-failed|尚未导入 Box|No Box imported/);
    const boss=await render(Panel,{...props,previewTarget:{id:143}},lang,box);
    assert.match(boss,/pad rival/);
    assert.doesNotMatch(boss,/pad player/);
    for(const mode of ['bloc','candy']){
      const html=await render(Arena,{mode,box},lang);
      assert.doesNotMatch(html,/<img|成员预览|My Box · Preview/);
    }
    const team=await render(Arena,{mode:'bloc',box,target:{id:143},report:{recommended:{team:box.mons}}},lang);
    assert.match(team,/pad player/);
    assert.match(team,/pad rival/);
  }
});
