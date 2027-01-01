import * as eliteStages from '../docs/.vitepress/theme/utils/eliteBoxStages.mjs';
import {trainingComponents} from './training-components.mjs';
import * as guideHelpers from '../docs/.vitepress/theme/utils/eliteBoxView.mjs';
import * as challengeForms from '../docs/.vitepress/theme/utils/challengeForms.mjs';
import preview from '../docs/.vitepress/data/elite-core.json' with {type:'json'};
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { transformSync } from 'esbuild';
import * as vue from 'vue';
import { compileScript, compileStyle, compileTemplate, parse } from 'vue/compiler-sfc';
import * as renderer from 'vue/server-renderer';
import * as quotas from '../shared/challenge-quotas.mjs';
import * as recommendations from '../shared/challenge-recommendations.mjs';

const filename = 'LegendaryChallengesView.vue';
const file = new URL(`../docs/.vitepress/theme/components/${filename}`, import.meta.url);
const { descriptor, errors } = parse(readFileSync(file, 'utf8'), { filename });
assert.deepEqual(errors, []);
const id = 'data-v-challenge-test';
const script = compileScript(descriptor, { id });
const options = {
  filename, id, source: descriptor.template.content, scoped: true,
  compilerOptions: { bindingMetadata: script.bindings, expressionPlugins: ['typescript'] }
};
const ssr = compileTemplate({ ...options, ssr: true, ssrCssVars: descriptor.cssVars });
assert.deepEqual(ssr.errors, []);

// Run the SFC in memory with real Vue reactivity and the interaction handlers.
function compile(source) {
  const { code } = transformSync(source, { loader: 'ts', format: 'cjs' });
  return new Function('module', 'require', 'navigator', 'setTimeout', 'window', code);
}
const meta = { exports: {} };
compile(readFileSync(new URL('../utils/legendChallengeMeta.ts', file), 'utf8'))(meta);
const setupModule = compile(script.content);
const renderModule = compile(ssr.code);

const tipsFile = new URL('./OfficialMegaRaidTips.vue', file);
const tipsSfc = parse(readFileSync(tipsFile, 'utf8'), { filename: 'OfficialMegaRaidTips.vue' });
assert.deepEqual(tipsSfc.errors, []);
const tipsModule = compile(compileScript(tipsSfc.descriptor, {
  id: 'data-v-raid-tips-test', inlineTemplate: true, templateOptions: { ssr: true }
}).content);
const eliteSfc=parse(readFileSync(new URL('./EliteMegaRules.vue',file),'utf8'),{filename:'EliteMegaRules.vue'});
assert.deepEqual(eliteSfc.errors,[]);
const eliteModule=compile(compileScript(eliteSfc.descriptor,{
  id:'data-v-elite-mega-test',inlineTemplate:true,templateOptions:{ssr:true}
}).content);
const official = JSON.parse(readFileSync(new URL('../../data/mega-guide.json', file), 'utf8'));

test('compiles client template, SSR, script and scoped styles', () => {
  const client = compileTemplate(options);
  assert.deepEqual(client.errors, []);
  compile(client.code);
  for (const style of descriptor.styles) {
    assert.deepEqual(compileStyle({ filename, id, scoped: style.scoped, source: style.content }).errors, []);
  }
});

test('lineup displays translated final bans, the measured lead and one-feed percentages',async()=>{
  const source=name=>parse(readFileSync(new URL('./'+name,file),'utf8'),{filename:name}).descriptor;
  const module=compile(compileScript(source('EliteLineup.vue'),{
    id:'lineup',inlineTemplate:true,templateOptions:{ssr:true}
  }).content);
  for(const en of [false,true]) {
    const t=(zh,english)=>en?english:zh;
    const locale={t,pokeName:String,typeName:String};
    const imports=trainingComponents(locale,{
      '../utils/sprite':{shinySpriteUrl:String},'../utils/quickDex':{openQuickDex(){}}});
    const loaded={exports:{}};
    module(loaded,k=>imports[k]);
    const member={id:409,level:100,rank:1,shiny:true,shinyBonus:6,h:'spa',up:{atk:10.0377},ban:['earthquake']};
    const render=m=>renderer.renderToString(vue.h(loaded.exports.default,{team:[m],lead:0}));
    const html=await render(member);
    assert.ok(html.includes(t('禁用 地震','Disable Earthquake')));
    assert.ok(html.includes(t('先发','Lead')));
    assert.ok(html.includes(t('物攻 +10.91%','Attack +10.91%')));
    assert.ok(html.includes(t('特攻 −20%','Sp. Atk −20%')));
    assert.doesNotMatch(await render({...member,ban:[]}),/box-moves/);
  }
});

function variant(variantIdx, costScore, winRate, avgTurns, shiny = 0) {
  return {
    variantIdx, costScore, winRate, avgTurns, costSummary: `cost${costScore}`,
    rankMaterials: { counts: [variantIdx, 0, 0, 0, 0], fusedCommon: variantIdx, counterValue: 0 },
    monBuilds: Array.from({ length: 6 }, (_, i) => ({ s: i ? 0 : shiny, t: 0, r: 0, lbl: `v${variantIdx}` }))
  };
}
function squad(first, ...variants) {
  const ids = [first, 21, 22, 23, 24, 25];
  return { ids, namesZh: ids.map(String), compKey: ids.join(','), variants };
}
const megaForms = JSON.parse(readFileSync(new URL('../docs/.vitepress/data/pokedex-full.json', import.meta.url)))
  .list.filter(p => p.cat === 'mega');
const { bosses: raids } = JSON.parse(readFileSync(new URL('../docs/.vitepress/data/mega-raid-challenges.json', import.meta.url)));

function view(ctx) {
  const isEn = vue.ref(false);
  const t = (zh, en) => isEn.value ? en : zh;
  const tf = (zh, en, vars) => t(zh, en).replace(/\{(\w+)\}/g, (_, k) => vars[k]);
  const identity = value => value;
  const modules = {
    vue: { ...vue, onMounted() {}, onUnmounted() {} }, 'vue/server-renderer': renderer,
    vitepress: { useRouter: () => ({}) },
    '../../data/elite-core.json': preview,
    '../utils/boxTeam/session': {readSetting:()=>undefined,saveSetting:()=>{}},
    '../utils/eliteBoxView.mjs': guideHelpers,
    '../utils/eliteBoxStages.mjs': eliteStages,
    '../utils/challengeForms.mjs': challengeForms,
    '../../data/mega-guide.json': official,
    '../../data/meta.json': { types: {} }, '../../data/pokedex-full.json': { list: megaForms },
    '../utils/pageContext': { challengeRegion: vue.ref('all'), DEX_REGIONS: ['all', 'kanto'] },
    '../utils/i18n': { regionZh: identity, useLocale: () => ({ isEn, t, tf, regionName: identity, pokeName: String, typeName: identity }) },
    '../utils/domainI18n': { useDomainI18n: () => ({ trCostText: identity, trMove: identity, trTerm: identity }) },
    '../utils/legendChallengeMeta': meta.exports,
    '../utils/quickDex': {}, '../utils/sprite': { pokemonSpriteUrl: String },
    './EliteBoxResult.vue': {render:()=>null},
  };
  let clipboard;
  const location = new URL('https://example.org/guide/legendary-challenges');
  function load(factory) {
    const module = { exports: {} };
    factory(module, name => {
      assert.ok(Object.hasOwn(modules, name), `Unexpected import: ${name}`);
      return modules[name];
    }, { clipboard: { writeText: text => { clipboard = text; } } }, () => {}, {
      location, history: { state: null, replaceState(_state, _title, url) { location.href = url; } }
    });
    return module.exports;
  }
  modules['./OfficialMegaRaidTips.vue'] = load(tipsModule).default;
  modules['./EliteMegaRules.vue']=load(eliteModule).default;
  const scope = vue.effectScope();
  ctx.after(() => scope.stop());
  const state = scope.run(() => load(setupModule).default.setup({}, { expose() {} }));
  const { ssrRender } = load(renderModule);
  const html = () => renderer.renderToString(vue.createSSRApp({ setup: () => state, ssrRender }));
  const vm = vue.proxyRefs(state);
  vm.selectDifficulty('0');
  return { vm, html, location, copied: () => clipboard };
}
test('the home banner uses the same bilingual picks when the calendar changes',async()=>{
  const filename='LegendaryRaidBanner.vue';
  const {descriptor}=parse(readFileSync(new URL(filename,file),'utf8'),{filename});
  const script=compileScript(descriptor,{id});
  const template=compileTemplate({id,filename,ssr:true,ssrCssVars:descriptor.cssVars,
    source:descriptor.template.content,compilerOptions:{bindingMetadata:script.bindings}});
  assert.deepEqual(template.errors,[]);
  const { raidGroup } = await import('../docs/.vitepress/theme/utils/legendaryRaidSchedule.ts');
  let change,english=false;
  const t=(zh,en)=>english?en:zh,identity=x=>x;
  const modules={
    vue:{...vue,onMounted(){},onUnmounted(){}},'vue/server-renderer':renderer,vitepress:{withBase:identity},
    '../../data/mega-guide.json':official,
    '../../data/meta.json':JSON.parse(readFileSync(new URL('../../data/meta.json',file))),
    '../utils/i18n':{useLocale:()=>({t,tf:t,pokeName:String,typeName:identity,localePath:identity})},
    '../utils/legendaryRaidSchedule':{
      raidGroup,createLegendaryRaidSync(list,update){assert.equal(list,official.legendRaids);change=update;return {};},
      raidCountdown:()=>({days:0,time:'01:00'})
    },
    '../utils/quickDex':{},'../utils/sprite':{pokemonSpriteUrl:String},'../utils/typeColor':{getTypeTextColor:identity}
  };
  function load(factory){
    const m={exports:{}};
    factory(m,k=>modules[k]);
    return m.exports;
  }
  modules['./OfficialMegaRaidTips.vue']=load(tipsModule).default;
  const state=load(compile(script.content)).default.setup({},{expose(){}});
  const {ssrRender}=load(compile(template.code));
  state.now.value=Date.UTC(2027,0,19,12);
  for(const raid of official.legendRaids){
    change(raid.foeId,{week:'2027-01-19',active:true});
    assert.equal(state.expanded.value,null);
    state.expanded.value=raid.foeId;
    for(english of [false,true]){
      const app=vue.createSSRApp({setup:()=>state,ssrRender});
      app.component('FeatureVersion',{render:()=>null});
      const page=await renderer.renderToString(app);
      assert.deepEqual([...page.matchAll(/mode=mega-raid&amp;boss=(\d+)/g)].map(m=>+m[1]),
        raidGroup(raid.foeId,official.legendRaids).map(r=>r.foeId));
      const list=page.split('id="legend-picks-'+raid.foeId+'"')[1].split('</div></div>')[0];
      assert.deepEqual([...list.matchAll(/<img\b[^>]*\bsrc="(\d+)"/g)].map(m=>+m[1]),raid.officialTips.map(m=>m.id));
      for(const m of raid.officialTips)assert.ok(list.includes('>'+(english?m.nameEn:m.nameZh)+'<'));
    }
  }
});

test('normal rules expose current form-specific multipliers and the missed-throw boundary in both languages',async ctx=>{
  const {vm,html,location}=view(ctx);
  for(const [id,hp,power] of [[717,5.542,.443],[718,10.159,.531],[719,9.138,.853],[720,17.439,.619],[72001,12.911,.264]]){
    location.search='?mode=boss&boss='+id+'&diff=0';
    vm.selectChallengeFromUrl();
    await vue.nextTick();
    assert.deepEqual(vm.normalKnobs,{hp,power});
    for(const en of [false,true]){
      vm.isEn=en;
      const page=await html();
      assert.ok(page.includes('HP ×'+hp+(en?', damage ×':'，伤害 ×')+power));
      assert.ok(page.includes(en?'throw 251':'第 251 球'));
    }
  }
});

test('every Tuesday raid defaults to capture and preserves explicit Elite and Shiny links', async ctx => {
  const { vm, location, html } = view(ctx);
  assert.ok(raids.length);
  assert.ok(!vm.diffOptions.some(d => d.key === 'capture'));
  vm.selectMode('mega-raid');
  await vue.nextTick();
  assert.equal(vm.selectedDiff, 'capture');
  assert.equal(location.searchParams.get('diff'), 'capture');
  for (const raid of raids) {
    location.search = `?mode=mega-raid&boss=${raid.foeId}&diff=1`;
    vm.selectChallengeFromUrl();
    await vue.nextTick();
    assert.equal(vm.selectedDiff, '1');
    assert.deepEqual(vm.eliteTarget,{id:raid.foeId,tier:1});
    location.search = `?boss=${raid.foeId}`;
    vm.selectChallengeFromUrl();
    await vue.nextTick();
    assert.equal(vm.selectedDiff, 'capture');
    assert.equal(location.searchParams.get('mode'), 'mega-raid');
    assert.equal(location.searchParams.get('boss'), String(raid.foeId));
    assert.equal(location.searchParams.get('diff'), 'capture');
    const content = await html();
    const start = content.indexOf('>官方推荐宝可梦</summary>');
    const end = content.indexOf('</details>', start);
    assert.ok(start >= 0 && end > start, 'Missing official picks section');
    assert.ok(content.indexOf('>本站实测阵容</strong>', end) > end, 'Tested teams must follow the picks');
    const picks = Array.from(content.slice(start, end).matchAll(/<img\b[^>]*\bsrc="(\d+)"/g), m => Number(m[1]));
    assert.equal(picks.length, 12, 'Official picks for boss ' + raid.foeId);
    const tips = official.legendRaids.find(row => row.foeId === raid.foeId).officialTips;
    assert.deepEqual(picks, tips.map(m => m.id));
    vm.isEn = true;
    const english = await html();
    vm.isEn = false;
    assert.ok(english.includes('Official Pokémon picks'));
    for (const m of tips) {
      assert.ok(content.slice(start, end).includes('>' + m.nameZh + '<'));
      assert.ok(english.includes('>' + m.nameEn + '<'));
    }
    assert.ok(!content.includes('周二轮换 #'));
    for(const {key} of vm.diffOptions) {
      vm.selectDifficulty(key);
      await vue.nextTick();
      assert.equal(location.searchParams.get('diff'),key);
      assert.equal(vm.eliteTarget.id,raid.foeId);
      assert.equal(vm.eliteTarget.tier,Number(key)||0);
      const htmlText=await html();
      assert.doesNotMatch(htmlText,/lc-archive|其他配队与更多筛选|80%|置信区间/);
      if(key==='1' && raid.eliteReward) {
        assert.ok(htmlText.includes(raid.eliteReward.zh));
        vm.isEn=true;
        assert.ok((await html()).includes(raid.eliteReward.en));
        vm.isEn=false;
      }
    }
  }
});

test('Deoxys formes, drives, chapters and league preserve separate targets',async ctx=>{
  const {vm,location}=view(ctx);
  for(const boss of [386,38601,38602,38603,64901,64902,64903,64904]){
    location.search='?mode=boss&boss='+boss+'&diff=chroma';
    vm.selectChallengeFromUrl();
    await vue.nextTick();
    assert.equal(vm.eliteTarget.encounter,'chroma');
    assert.equal(vm.eliteTarget.forme??vm.eliteTarget.id,boss);
    if(boss>64900) assert.equal(vm.teamSource,'public');
  }
  location.search='?mode=chapter-mega-raid&boss=70181&diff=shiny';
  vm.selectChallengeFromUrl();
  await vue.nextTick();
  assert.ok(vm.eliteTarget.shinyFoe);
  location.search='?mode=league&region=kanto&diff=2';
  vm.selectChallengeFromUrl();
  await vue.nextTick();
  assert.deepEqual(vm.eliteTarget,{id:'kanto',tier:2,encounter:'league'});
});

// Keep the shared historical quota tests independent of the new public UI.
test('the ten displayed teams retain each reachable cost target and the best available peak', () => {
  const pool = Array.from({ length: 10 }, (_, i) => squad(i + 1, variant(1, i, 2, 40)));
  for (const rate of recommendations.WIN_RATE_TARGETS) pool.push(squad(100 + rate, variant(1, rate, rate, 30)));
  pool.push(squad(201, variant(1, 101, 100, 10)), squad(202, variant(1, 102, 95, 5)));
  const ids = entries => quotas.selectQuotaSquads(entries, { normal: false }).map(s => s.ids[0]);
  const selected = ids(pool);
  assert.deepEqual(selected, ids([...pool].reverse()));
  assert.equal(new Set(selected).size, 10);
  for (const id of [1, 120, 150, 180, 190, 195, 200, 201]) assert.ok(selected.includes(id));
  assert.ok(!selected.includes(202));
  const partial = pool.filter(s => s.variants[0].winRate < 95);
  partial.push(squad(203, variant(1, 120, 94, 10)));
  assert.ok(ids(partial).includes(203));
});

test('a new perfect team does not displace cheaper intermediate wins when slots remain', () => {
  const pool = Array.from({ length: 10 }, (_, i) => squad(i + 1, variant(1, i + 1, 2, 35)));
  pool.push(
    squad(11, variant(1, 11, 50, 30), variant(2, 15, 95, 26)),
    squad(12, variant(1, 12, 77, 28), variant(2, 16, 97, 25)),
    squad(13, variant(1, 13, 76, 28), variant(2, 17, 96, 25)),
    squad(14, variant(1, 18, 100, 25)),
    squad(15, variant(1, 19, 100, 22))
  );
  const selected = quotas.selectQuotaSquads(pool);
  assert.equal(selected.length, 10);
  assert.deepEqual(selected.map(s => s.ids[0]).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 11, 12, 14, 15]);
  assert.deepEqual(quotas.selectQuotaSquads(pool.toReversed()), selected);
});
