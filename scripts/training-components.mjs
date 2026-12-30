// Compile real presentation components in memory, without Vite, network or workers.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {transformSync} from 'esbuild';
import * as simulation from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import * as panel from '../docs/.vitepress/theme/utils/tasteOptions.mjs';
import dictionary from '../docs/.vitepress/data/en-dict.json' with { type: 'json' };

const require=createRequire(import.meta.url),vue=require('vue'),ssr=require('vue/server-renderer');
const {parse,compileScript,compileStyle}=require('vue/compiler-sfc');
const dir=new URL('../docs/.vitepress/theme/components/',import.meta.url);
export const source=name=>readFileSync(new URL(name+'.vue',dir),'utf8');
const compiled=new Map();
export function compileModule(name,ssr=true){
  const key=name+':'+ssr;
  if(compiled.has(key))return compiled.get(key);
  const filename=name+'.vue';
  const {descriptor,errors}=parse(source(name),{filename});
  assert.deepEqual(errors,[]);
  for(const style of descriptor.styles)if(!style.src){
    const css=compileStyle({source:style.content,filename,id:'data-v-ui',scoped:true});
    assert.deepEqual(css.errors,[]);
  }
  const {content}=compileScript(descriptor,{id:name,inlineTemplate:true,templateOptions:{ssr}});
  const {code}=transformSync(content,{format:'cjs',loader:descriptor.scriptSetup.lang??'js',target:'node22',
    define:{'import.meta.url':JSON.stringify(new URL(filename,dir).href),'import.meta.env.BASE_URL':'"/guide/"'}});
  const run=new Function('module','require',code+';return module.exports;');
  const load=resolve=>run({exports:{}},resolve);
  compiled.set(key,load);
  return load;
}
export function compile(name){
  const load=compileModule(name);
  return resolve=>load(resolve).default;
}

export function trainingComponents(locale, overrides={}) {
  const deps = {vue, 'vue/server-renderer':ssr, vitepress:{withBase:path=>'/guide'+path},
    '../utils/i18n':{useLocale:()=>locale},
    '../utils/teamSimulation.mjs':simulation, '../utils/tasteOptions.mjs':panel, ...overrides};
  deps['../../data/en-dict.json']=dictionary;
  deps['./BoxMoveSettings.vue']=compileModule('BoxMoveSettings')(key=>deps[key]);
  for(const name of ['TrainingRank','TrainingLevel','TrainingGuest','TrainingShiny','TrainingFlavors','TrainingDetails','TrainingRow','TrainingCard','TrainingUnit']) {
    deps['./'+name+'.vue']=compile(name)(key=>deps[key]);
  }
  return deps;
}
