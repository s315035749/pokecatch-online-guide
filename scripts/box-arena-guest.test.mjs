import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {parse,compileScript} from 'vue/compiler-sfc';
import {transformSync} from 'esbuild';
import {reactive,computed} from 'vue';

test('Underground arena resolves guest slots from the selected trip, never the import revision',()=>{
  const file=new URL('../docs/.vitepress/theme/components/BoxTeamArena.vue',import.meta.url);
  const {descriptor}=parse(readFileSync(file,'utf8'),{filename:file.pathname});
  const {content}=compileScript(descriptor,{id:'BoxTeamArena'});
  const {code}=transformSync(content,{format:'cjs'});
  const imports={vue:{computed},'../utils/i18n':{useLocale:()=>({})},'../utils/shinySprites.data':{data:[]}};
  const mod={exports:{}};
  new Function('module','require',code)(mod,id=>imports[id]??{});
  const mons=[{id:94},{id:212},{id:445}];
  const loan={id:72481,shiny:true};
  const own={order:['2:0','2:1','2:2']};
  const props=reactive({mode:'underground',box:{mons},dispatchPlan:'income',report:{
    income:{trips:[{...own,protected:true},{order:['2:1','loan:2:sim:guest','2:0'],loan}]},
    easy:{trips:[own]}
  }});
  const {party}=mod.exports.default.setup(props,{expose(){}});
  assert.deepEqual(party.value,[mons[1],loan,mons[0]]);
  props.dispatchPlan='easy';
  assert.deepEqual(party.value,mons);
  props.report.easy.trips[0].protected=true;
  assert.deepEqual(party.value,[]);
});
