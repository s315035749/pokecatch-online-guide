import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {transformSync} from 'esbuild';
import * as vue from 'vue';
import * as ssr from 'vue/server-renderer';
import {parse,compileScript} from 'vue/compiler-sfc';
import * as goals from '../docs/.vitepress/theme/utils/undergroundPublic.mjs';
import {evaluateGoal} from '../docs/.vitepress/theme/utils/undergroundGoals.mjs';
import {geodeValue} from '../docs/.vitepress/theme/utils/undergroundBoxLoot.mjs';
import {defaultGoal,normalizeGoal} from '../docs/.vitepress/theme/utils/undergroundBoxGoals.mjs';

const file=new URL('../docs/.vitepress/theme/components/UndergroundPublicGoals.vue',import.meta.url);
const {descriptor,errors}=parse(readFileSync(file,'utf8'),{filename:file.pathname});
assert.deepEqual(errors,[]);
const {content}=compileScript(descriptor,{id:'goals',inlineTemplate:true,templateOptions:{ssr:true}});
const {code}=transformSync(content,{format:'cjs'});

for(const en of [false,true])test('reward hints follow each selection in '+(en?'English':'Chinese'),async()=>{
  const t=(zh,english)=>en?english:zh;
  const imports={vue,'./UndergroundResourceIcon.vue':()=>null,'vue/server-renderer':ssr,'../utils/i18n':{useLocale:()=>({t})},'../utils/undergroundPublic.mjs':goals};
  const module={exports:{}};
  new Function('module','require',code)(module,key=>imports[key]);
  for(let mask=0;mask<64;mask++){
    const goal=goals.goalFromMask(mask);
    const html=await ssr.renderToString(vue.h(module.exports.default,{goal}));
    const hint=html.match(/<p\b[^>]*>(.*?)<\/p>/s)?.[1].replace(/<[^>]*>/g,'').trim();
    assert.equal(hint!==undefined,mask!==31,'default five must leave no hint line');
    assert.equal(html.includes('role="alert"'),!mask);
    assert.equal(html.includes(t('只计算地下','Only Rare Candy')),mask===32);
    assert.equal(html.includes(t('至尊只能直接开出','Supreme gems come only')),mask===16||mask===48);
    assert.equal(html.includes(t('混选默认兼顾','Mixed goals balance')),mask>32);
    assert.equal(html.includes(t('优先高档石','Higher tiers come first')),![0,16,31,32,48,63].includes(mask));
    if(mask===63)assert.equal(hint,
      t('混选默认兼顾糖果和进阶石。','Mixed goals balance candy and gems.'));
  }
});

test('public and imported default goals keep identical net shard and geode values',()=>{
  const goal=goals.goalFromMask(31);
  assert.equal(goals.scheduleId(31,0,'A','0123'),'growth/A/0123');
  assert.deepEqual(normalizeGoal(),goal);
  assert.ok(defaultGoal(goal));
  const loot={shards:280,geodes:[1,2,3,4,5]};
  assert.equal(evaluateGoal(goal,loot).gems.eq,loot.shards+geodeValue(loot.geodes));
  assert.equal(defaultGoal(goals.goalFromMask(63)),false);
});
