import * as eliteHelpers from '../shared/elite-release.mjs';
import * as guideHelpers from '../docs/.vitepress/theme/utils/eliteBoxView.mjs';
import * as stoneFilter from '../docs/.vitepress/theme/utils/eliteStoneFilter.mjs';
import { elitePublicRequest } from '../docs/.vitepress/theme/utils/elitePublicSimulation.mjs';
import { teamSimulation } from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import * as lowDex from '../docs/.vitepress/theme/utils/eliteLowDex.mjs';
import * as groudon from '../docs/.vitepress/theme/utils/primalGroudon.mjs';
import * as challengeForms from '../docs/.vitepress/theme/utils/challengeForms.mjs';
import * as dexHelpers from '../shared/capture-dex-101.mjs';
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

// Run the SFC in memory with real Vue reactivity and the shared ranking rules.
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
const official = JSON.parse(readFileSync(new URL('../../data/mega-guide.json', file), 'utf8'));

test('compiles client template, SSR, script and scoped styles', () => {
  const client = compileTemplate(options);
  assert.deepEqual(client.errors, []);
  compile(client.code);
  for (const style of descriptor.styles) {
    assert.deepEqual(compileStyle({ filename, id, scoped: style.scoped, source: style.content }).errors, []);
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
function sample() {
  return { top10: [], squads: [
    squad(1, variant(1, 0, 80, 5), variant(2, 100, 98, 9, 1), variant(3, 200, 96, 3, 1), variant(4, 0, 79, 1)),
    squad(2, variant(1, 20, 94, 1), variant(2, 40, 100, 7, 1)),
    squad(3, variant(1, 50, 95, 2, 1))
  ] };
}

const megaForms = JSON.parse(readFileSync(new URL('../docs/.vitepress/data/pokedex-full.json', import.meta.url)))
  .list.filter(p => p.cat === 'mega');
const { bosses: raids } = JSON.parse(readFileSync(new URL('../docs/.vitepress/data/mega-raid-challenges.json', import.meta.url)));

// Keep the capture and first-clear lineups distinct even before the new results are published.
function raidFixture() {
  const first = squad(7, variant(1, 12, 20, 7));
  const regular = { ...variant(1, 40, 90, 6), sources: ['regular'],
    evidence: { n: 10000, wins: 9000, ci95: [89.4, 90.57] } };
  const special = { ...variant(2, 60, 95, 5, 1), sources: ['preferred', 'special'],
    evidence: { n: 10000, wins: 9500, ci95: [94.56, 95.41] } };
  const team = squad(8, regular, special);
  special.orderIds = team.ids.toReversed();
  return {
    ...raids.find(b => b.foeId === 73821),
    eliteReward: { kind: 'gem', type: 'water', zh: '水系至尊宝石', en: 'Supreme Water Gem' },
    elites: { 1: { elite: 1, squads: [first], top10: [{ ...first, ...first.variants[0] }] }, 2: sample() },
    capture: {
      elite: 1, squads: [team], top10: [{ ...team, ...regular }], minCostScore: regular.costScore,
      repeat: { minRate: 80, version: '0.6.247', build: 'c3fc96bd86', catchRate: 0.01, misses: [],
        union: { regular: { teams: 1 }, preferred: { teams: 1 }, shared: 1, dual: { teams: 1 },
          specialOnly: 0, combined: { teams: 1, variants: team.variants.length } } }
    }
  };
}

function view(ctx, normal = sample(), elite = sample(), chroma = sample(), megaRaids = [{ foeId: 900 }], snapshot = null) {
  const isEn = vue.ref(false);
  const t = (zh, en) => isEn.value ? en : zh;
  const tf = (zh, en, vars) => t(zh, en).replace(/\{(\w+)\}/g, (_, k) => vars[k]);
  const identity = value => value;
  const bosses = [720, 150].map(foeId => ({
    foeId, nameZh: String(foeId), region: 'kanto', hasElite: true, normal: structuredClone(normal), elites: { 1: structuredClone(elite) }
  }));
  const modules = {
    vue: { ...vue, onMounted() {}, onUnmounted() {} }, 'vue/server-renderer': renderer,
    vitepress: { useRouter: () => ({}) },
    '../../../../shared/challenge-quotas.mjs': quotas,
    '../../../../shared/challenge-recommendations.mjs': recommendations,
    '../../data/legend-challenges.json': { bosses: snapshot?.bosses ?? bosses },
    '../../../../shared/elite-release.mjs': eliteHelpers,
    '../utils/boxTeam/session': {readSetting:()=>undefined,saveSetting:()=>{}},
    '../utils/eliteBoxView.mjs': guideHelpers,
    '../utils/primalGroudon.mjs': groudon,
    '../utils/eliteLowDex.mjs': lowDex,
    '../utils/eliteStoneFilter.mjs': stoneFilter,
    '../utils/challengeForms.mjs': challengeForms,
    '../../../../shared/capture-dex-101.mjs': dexHelpers,
    '../../data/capture-dex-101.json?raw': JSON.stringify(snapshot?.dexRelease ?? null),
    '../../data/capture-union-v1.json?raw': JSON.stringify(snapshot?.captureUnion ?? { normal: {}, shiny: {} }),
    '../../data/legend-elite-v1.json?raw': JSON.stringify(snapshot?.release ?? { version: '1.0.0', gameVersion: '0.6.232' }),
    '../../data/legend-capture-challenges.json': snapshot?.chroma ?? {
      bosses: { 720: chroma, ...Object.fromEntries(megaRaids.map(raid => [raid.foeId, chroma])) }, catchRate: 0.1
    },
    '../../data/league-challenges.json': { leagues: snapshot?.leagues ?? [] },
    '../../data/mega-guide.json': official,
    '../../data/mega-raid-challenges.json': { bosses: megaRaids },
    '../../data/chapter-mega-raids.json': { bosses: snapshot?.chapters ?? [{ foeId: 901 }] },
    '../../data/meta.json': { types: {} }, '../../data/pokedex-full.json': { list: megaForms },
    '../utils/pageContext': { challengeRegion: vue.ref('all'), DEX_REGIONS: ['all', 'kanto'] },
    '../utils/i18n': { regionZh: identity, useLocale: () => ({ isEn, t, tf, regionName: identity, pokeName: String }) },
    '../utils/domainI18n': { useDomainI18n: () => ({ trCostText: identity, trMove: identity, trTerm: identity }) },
    '../utils/legendChallengeMeta': meta.exports,
    '../utils/quickDex': {}, '../utils/sprite': { pokemonSpriteUrl: String },
    // This harness renders the public archive. The Box panel has its own tests.
    './EliteBoxResult.vue': {render:()=>null},
    './TeamAvatarStrip.vue': {
      props: ['ids', 'captions'],
      render() { return vue.h('span', { 'data-order': this.ids.join(',') }, this.captions?.join('/')); }
    }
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
  const scope = vue.effectScope();
  ctx.after(() => scope.stop());
  const state = scope.run(() => load(setupModule).default.setup({}, { expose() {} }));
  const { ssrRender } = load(renderModule);
  const html = () => renderer.renderToString(vue.createSSRApp({ setup: () => state, ssrRender }));
  const vm = vue.proxyRefs(state);
  vm.selectDifficulty('0');
  return { vm, html, location, copied: () => clipboard };
}

function order(vm) {
  return vm.resolvedSquads.map(row => [row.squad.ids[0], row.activeVariant.variantIdx]);
}

test('repeat raid translates actual rank, gem, shiny Dex and taste requirements', () => {
  const source = readFileSync(new URL('../docs/.vitepress/theme/utils/domainI18n.ts', import.meta.url), 'utf8');
  const dictionary = JSON.parse(readFileSync(new URL('../docs/.vitepress/data/en-dict.json', import.meta.url)));
  const isEn = vue.ref(true);
  const module = { exports: {} };
  compile(source)(module, name => {
    if (name === '../../data/en-dict.json') return dictionary;
    if (name === './i18n') return { useLocale: () => ({ isEn, t: (zh, en) => isEn.value ? en : zh }) };
    throw new Error('Unexpected translation dependency: ' + name);
  });
  const { trCostText } = module.exports.useDomainI18n();
  const squads = raids.flatMap(raid => raid.capture?.squads ?? []);
  for (const v of squads.flatMap(s => s.variants)) {
    for (const text of [v.costSummary, ...v.monBuilds.map(m => m.lbl)]) {
      assert.doesNotMatch(trCostText(text), /\p{Script=Han}/u, text);
    }
  }
  const summary = '共 7 阶/8 颗宝石(含传说1阶)';
  assert.equal(trCostText(summary), '7 ranks / 8 gems (1 Legendary rank)');
  assert.equal(trCostText('共 6 阶/6 颗宝石(0传说阶)'), '6 ranks / 6 gems (0 Legendary ranks)');
  isEn.value = false;
  assert.equal(trCostText(summary), summary);
});

test('the home banner uses the same bilingual picks when the calendar changes',async()=>{
  const filename='LegendaryRaidBanner.vue';
  const {descriptor}=parse(readFileSync(new URL(filename,file),'utf8'),{filename});
  const script=compileScript(descriptor,{id});
  const template=compileTemplate({id,filename,ssr:true,ssrCssVars:descriptor.cssVars,
    source:descriptor.template.content,compilerOptions:{bindingMetadata:script.bindings}});
  assert.deepEqual(template.errors,[]);
  let change,english=false;
  const t=(zh,en)=>english?en:zh,identity=x=>x;
  const modules={
    vue:{...vue,onMounted(){},onUnmounted(){}},'vue/server-renderer':renderer,vitepress:{withBase:identity},
    '../../data/mega-guide.json':official,
    '../../data/meta.json':JSON.parse(readFileSync(new URL('../../data/meta.json',file))),
    '../utils/i18n':{useLocale:()=>({t,tf:t,typeName:identity,localePath:identity})},
    '../utils/legendaryRaidSchedule':{
      createLegendaryRaidSync(list,update){assert.equal(list,official.legendRaids);change=update;return {};},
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
    assert.equal(state.expanded.value,false);
    state.expanded.value=true;
    for(english of [false,true]){
      const app=vue.createSSRApp({setup:()=>state,ssrRender});
      app.component('FeatureVersion',{render:()=>null});
      const page=await renderer.renderToString(app);
      const list=page.slice(page.indexOf('id="legend-official-picks"'));
      assert.deepEqual([...list.matchAll(/<img\b[^>]*\bsrc="(\d+)"/g)].map(m=>+m[1]),raid.officialTips.map(m=>m.id));
      for(const m of raid.officialTips)assert.ok(list.includes('>'+(english?m.nameEn:m.nameZh)+'<'));
    }
  }
});

test('normal rules expose current form-specific multipliers and the missed-throw boundary in both languages',async ctx=>{
  const bosses=JSON.parse(readFileSync(new URL('../../data/legend-challenges.json',file))).bosses;
  const {vm,html,location}=view(ctx,sample(),sample(),sample(),raids,{bosses});
  for(const [id,hp,power] of [[717,5.62,.439],[718,10.01,.53],[719,10.07,.826],[720,19.94,.542],[72001,20.17,.168]]){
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
  const chroma = sample();
  const { vm, location, html } = view(ctx, sample(), sample(), chroma, raids);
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
    assert.equal(vm.currentBucket, raid.elites[1]?.repeat ? null : raid.elites[1] ?? null);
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
    assert.deepEqual(vm.diffOptions.map(d => d.key), ['capture', '1', '2', '3', '4', '5', 'chroma']);
    for (const { key, bucket } of vm.diffOptions) {
      vm.selectDifficulty(key);
      await vue.nextTick();
      assert.equal(location.searchParams.get('diff'), key);
      assert.equal(vm.currentBucket, bucket ?? null);
      if (key === 'capture') {
        assert.equal(vm.currentBucket, raid.capture?.repeat ? raid.capture : null);
        if (raid.capture?.squads?.length) {
          const { union, misses } = raid.capture.repeat;
          const rendered = await html();
          assert.doesNotMatch(rendered, /阵容来源：共|未达标的限制组合|置信区间/);
          assert.deepEqual(vm.repeatRaid.union, union);
          assert.deepEqual(vm.repeatRaid.misses, misses);
          assert.equal(vm.featuredBuild.costScore, raid.capture.minCostScore);
          const archive=vm.resolvedSquads.filter(row=>!row.activeVariant.measured);
          assert.equal(archive.length, raid.capture.squads.length);
          assert.equal(archive.flatMap(row => row.eligibleVariants).length,
            raid.capture.squads.flatMap(s => s.variants).length);
        }
      } else {
        assert.equal(vm.repeatRaid, undefined);
        assert.doesNotMatch(await html(), /专项搜索|常规算法/);
        if (key !== '1') assert.equal(vm.currentBucket, key === 'chroma' ? chroma : raid.elites[key]);
        else if (raid.eliteReward) {
          assert.ok((await html()).includes(`精英 I 首通奖励：${raid.eliteReward.zh}`));
          vm.isEn = true;
          assert.ok((await html()).includes(`Elite I first-clear reward: ${raid.eliteReward.en}`));
          vm.isEn = false;
        }
      }
    }
    location.searchParams.set('diff', 'capture');
    vm.selectChallengeFromUrl();
    assert.equal(vm.selectedDiff, 'capture');
  }
});

test('capture never borrows Elite teams or reports untested builds as failed', async ctx => {
  const { capture, ...pending } = raidFixture();
  const old = { ...pending, foeId: 902, elites: { 1: capture } };
  const empty = { ...pending, foeId: 903, capture: { ...capture, top10: [], squads: [], testedBuilds: 8 } };
  const { vm, html } = view(ctx, sample(), sample(), sample(), [pending, old, empty]);
  vm.selectMode('mega-raid');
  await vue.nextTick();
  assert.equal(vm.currentBucket, null);
  assert.equal(vm.featuredBuild, undefined);
  assert.equal(vm.compactBucketCost(vm.diffOptions[0].bucket), '—');
  const zh = await html();
  assert.match(zh, /普通捕获配队尚未公布/);
  assert.match(zh, /捕获率为 1%/);
  assert.doesNotMatch(zh, /没有达到|首通成本|95% 置信区间|data-order=/);
  vm.selectedMegaRaidId = old.foeId;
  vm.selectDifficulty('1');
  await vue.nextTick();
  assert.equal(vm.currentBucket, null);
  assert.doesNotMatch(await html(), /95% 置信区间|data-order=/);
  vm.selectedMegaRaidId = empty.foeId;
  vm.selectDifficulty('capture');
  await vue.nextTick();
  assert.match(await html(), /没有达到通关率要求/);
});

test('Elite I keeps the measured order with its training and rejects a changed member', async ctx => {
  const raid = structuredClone(raidFixture());
  const squad = raid.elites[1].squads[0];
  const base = squad.variants[0];
  const v = { ...base, variantIdx: 2, orderIds: [...squad.ids].reverse(), monBuilds: [...base.monBuilds].reverse() };
  squad.variants = [base, v, { ...v, variantIdx: 3, orderIds: [999999, ...v.orderIds.slice(1)] }];
  raid.elites[1].squads = [squad];
  const { vm, html } = view(ctx, sample(), sample(), sample(), [raid]);
  vm.selectMode('mega-raid');
  vm.selectDifficulty('1');
  await vue.nextTick();
  vm.selectVariant(squad.compKey, v.variantIdx);
  await vue.nextTick();
  const row = vm.resolvedSquads.find(r => r.squad.compKey === squad.compKey);
  assert.equal(row.eligibleVariants.length, 2);
  assert.deepEqual([...row.squad.ids], v.orderIds);
  assert.deepEqual(row.activeVariant.monBuilds, v.monBuilds);
});

test('capture evidence follows each build, and Elite I shows its own first-clear reward', async ctx => {
  const raid = raidFixture();
  const { vm, html } = view(ctx, sample(), sample(), sample(), [raid]);
  vm.selectMode('mega-raid');
  await vue.nextTick();
  assert.equal(vm.repeatRaid.minRate, 80);
  const zh = await html();
  assert.match(zh, /重复挑战：通关率 ≥80%/);
  assert.doesNotMatch(zh, /置信区间|阵容来源：|筛选后最高|本轮独立复测最高/);
  assert.match(zh, /<summary[^>]*>游戏规则<\/summary>/);
  assert.match(zh, /普通捕获支持离线补算/);
  assert.match(zh, /普通捕获前需持有首领对应的基础形态/);
  assert.match(zh, /最近 8 小时。巴黎时间周二结束后，已开打的一场可以结算/);
  assert.match(zh, /每胜投 1 球，捕获率为 1%/);
  assert.match(zh, /超过 R1 的星级加成只计 10%，没有阶级光环/);
  assert.doesNotMatch(zh, /击败精英 I 后|重打 I 阶|精英 I 首通奖励|lc-recommendation/);
  assert.deepEqual(vm.repeatRaid.union, raid.capture.repeat.union);
  assert.equal(vm.featuredBuild.costScore, raid.capture.minCostScore);
  assert.equal(vm.qualifiedBuild({winRate: 99}), false);
  assert.equal(vm.qualifiedBuild({winRate: 80, evidence:{n:10000,wins:8000,ci95:[79.2,80.8]}}), false);
  for (const squad of raid.capture.squads) {
    for (const v of squad.variants) {
      vm.selectVariant(squad.compKey, v.variantIdx);
      await vue.nextTick();
      const row = vm.resolvedSquads.find(r => r.squad.compKey === squad.compKey);
      assert.deepEqual([...row.squad.ids], v.orderIds ?? squad.ids);
      assert.equal(row.activeVariant.costScore, v.costScore);
      assert.deepEqual(row.activeVariant.sources, v.sources);
      assert.deepEqual(row.activeVariant.monBuilds, v.monBuilds);
      assert.deepEqual(row.activeVariant.evidence, v.evidence);
      assert(vm.repeatEvidence(row.activeVariant).includes((100*v.evidence.n/v.evidence.wins).toFixed(1)));
    }
  }
  vm.isEn = true;
  const en = await html();
  assert.doesNotMatch(en, /Best matching (win|clear) rate|lc-peak/);
  assert.match(en, /Repeat battles: ≥80% clear rate/);
  assert.match(en, /Normal Capture supports offline progress/);
  assert.match(en, /own the base form of the boss/);
  assert.match(en, /last 8 hours.*Tuesday ends in Paris.*no new battle can start/);
  assert.match(en, /one throw per win, with a 1% catch chance/);
  assert.match(en, /above R1 count at 10%. There is no rank aura/);
  assert.doesNotMatch(en, /Team sources:|95% CI|confidence interval/);
  assert.doesNotMatch(en, /Standard search|Core preference|Targeted search/);
  assert.match(en, /attempts per catch on average/);
  assert.ok(vm.resolvedSquads.some(r => r.activeVariant.sources.join('/') === 'preferred/special'));
  vm.onlyZeroShiny = true;
  await vue.nextTick();
  assert.equal(maxEligibleRate(vm), 90);
  assert.deepEqual(vm.resolvedSquads[0].activeVariant.sources, ['regular']);
  vm.toggleMemberConstraint(8, 'missing');
  await vue.nextTick();
  assert.equal(vm.resolvedSquads.length, 0);
  vm.selectDifficulty('1');
  await vue.nextTick();
  assert.equal(vm.activeFilterCount, 0);
  assert.equal(vm.featuredBuild.winRate, 20);
  const first = await html();
  assert.ok(first.includes(`Elite I first-clear reward: ${raid.eliteReward.en}`));
  assert.match(first, /Lowest verified first-clear cost/);
  assert.doesNotMatch(first, /1% catch chance|Team sources:|95% CI|Repeat battles|is-offline-ok/);
  vm.isEn = false;
  const firstZh = await html();
  assert.ok(firstZh.includes(`精英 I 首通奖励：${raid.eliteReward.zh}`));
  assert.match(firstZh, /精英 I–V 不支持离线补算/);
  assert.doesNotMatch(firstZh, /离线最多补算最近 8 小时/);
  assert.doesNotMatch(firstZh, /捕获率为 1%|阵容来源|95% 置信区间/);
  vm.selectDifficulty('chroma');
  await vue.nextTick();
  const shiny = await html();
  assert.match(shiny, /异色捕获循环支持离线补算/);
  assert.match(shiny, /离线最多补算最近 8 小时/);
  assert.doesNotMatch(shiny, /精英 I 首通奖励|普通捕获：每胜|阵容来源/);
});

test('uses one qualifying variant for ranking and display; bilingual SSR follows selection', async ctx => {
  const { vm, html } = view(ctx);
  await vue.nextTick();
  assert.deepEqual(order(vm), [[1, 1], [2, 1], [3, 1]]);
  assert.equal(vm.featuredBuild.winRate, 80);
  assert.equal(vm.resolvedSquads[0].eligibleVariants.length, 3);
  assert.match(await html(), /首捕推荐.*最低成本.*稳定通关.*快速通关/s);
  vm.recommendationMode = 'stable';
  assert.deepEqual(order(vm), [[2, 2], [1, 2], [3, 1]]);
  assert.equal(vm.featuredLabel, '稳定通关');
  vm.recommendationMode = 'fast';
  vm.isEn = true;
  await vue.nextTick();
  assert.deepEqual(order(vm), [[3, 1], [1, 3], [2, 2]]);
  assert.equal(vm.featuredBuild.winRate, 95);
  assert.equal(vm.featuredLabel, 'Fast clear');
  assert.match(await html(), /Lowest cost.*Reliable clear.*aria-pressed="true"[^>]*>Fast clear/s);
});

test('rare gems display the same conversion and counter cost as the measured variant', async ctx => {
  const build = variant(1, 34000, 85, 16.1);
  build.rankMaterials = { counts: [0, 0, 10, 0, 0], fusedCommon: 90, counterValue: 3400 };
  const { vm } = view(ctx, { top10: [], squads: [squad(1, build)] });
  await vue.nextTick();
  assert.match(vm.resolvedSquads[0].materialText, /稀有 ×10.*3 合 1.*普通 ×90.*3400 碎片/);
  vm.isEn = true;
  await vue.nextTick();
  assert.match(vm.resolvedSquads[0].materialText, /90 Common at 3:1/);
});

test('manual changes keep the recommendation on its own tier and copy the displayed build', async ctx => {
  const { vm, html, copied } = view(ctx);
  vm.recommendationMode = 'stable';
  await vue.nextTick();
  const key = vm.resolvedSquads[0].squad.compKey;
  assert.match(vm.resolvedSquads[0].materialText, /普通 ×2/);
  vm.selectVariant(key, 1);
  const { squad, activeVariant: v, materialText } = vm.resolvedSquads[0];
  assert.equal(squad.compKey, key);
  assert.match(materialText, /普通 ×1/);
  assert.equal(vm.featuredBuild.variantIdx, 2);
  const rendered = await html();
  assert.match(rendered, /class="vb-cost" data-v-challenge-test>稳定通关</);
  assert.doesNotMatch(rendered, /class="[^"]*pc-badge-purple[^"]*" data-v-challenge-test>稳定通关</);
  await vm.copyBuild(key, squad.ids, squad.namesZh, v.monBuilds, v.costSummary, v.winRate, v.avgTurns);
  assert.match(copied(), /cost20.*94%.*1 回合.*2\(v1\)/);
  vm.recommendationMode = 'fast';
  await vue.nextTick();
  assert.deepEqual(order(vm), [[3, 1], [1, 3], [2, 2]]);
  assert.equal(vm.copiedKey, '');
});

test('box and quick filters clear overrides; fast falls back to stable below 95%', async ctx => {
  const { vm } = view(ctx);
  vm.recommendationMode = 'fast';
  await vue.nextTick();
  const key = vm.resolvedSquads[1].squad.compKey;
  vm.selectVariant(key, 1);
  vm.toggleMemberConstraint(2, 'noShiny');
  await vue.nextTick();
  assert.deepEqual(order(vm), [[3, 1], [1, 3], [2, 1]]);
  vm.selectVariant(key, 2);
  vm.onlyZeroShiny = true;
  await vue.nextTick();
  assert.deepEqual(order(vm), [[2, 1], [1, 1]]);
  assert.equal(vm.featuredLabel, '稳定通关');
  vm.clearAllFilters();
  await vue.nextTick();
  vm.selectVariant(key, 1);
  vm.selectBoss(150);
  await vue.nextTick();
  assert.deepEqual(order(vm), [[3, 1], [1, 3], [2, 2]]);
});

test('one Normal card displays, filters and copies each actual order from the worker', async ctx => {
  const { prepareLegendCandidates, finalizeEntry, finishBucket } = await import('./prune-worker.mjs');
  const task = { elite: 0, spec: { zoneId: 720, foeId: 720, chroma: 0 } };
  const { metasFor } = prepareLegendCandidates(task);
  const roster = [248, 461, 553, 560, 625, 430];
  const orders = [roster, roster.toReversed(), [...roster.slice(1), roster[0]]];
  const entries = orders.map((ids, i) => {
    const wins = [100, 100, 95][i];
    const builds = ids.map((_, slot) => ({ s: 0, t: slot ? 0 : i, r: slot ? 0 : i }));
    return finalizeEntry(ids, metasFor(ids), builds, {
      wins, winRate: wins, avgTurns: [12, 6, 3][i], avgKo: 0, avgSteps: 24, bossHp: 100
    });
  });
  const { bucket } = finishBucket(task, new Map(entries.entries()), 80, quotas.QUOTA_KEYS);
  assert.equal(bucket.searchBattles, 0);
  assert.equal(bucket.top10.length, 1);
  const { vm, html, copied } = view(ctx, JSON.parse(JSON.stringify(bucket)));
  for (const [i, mode] of ['cost', 'stable', 'fast'].entries()) {
    vm.recommendationMode = mode;
    await vue.nextTick();
    assert.equal(vm.resolvedSquads.length, 1);
    const { squad, activeVariant: v, materialText } = vm.resolvedSquads[0];
    const entry = entries[i];
    assert.deepEqual(squad.ids, entry.ids);
    assert.deepEqual(squad.namesZh, entry.namesZh);
    assert.deepEqual(v.monBuilds, entry.monBuilds);
    assert.equal(vm.featuredBuild, v);
    assert.equal(v.avgTurns, entry.avgTurns);
    assert.equal(v.winRate, entry.winRate);
    assert.ok(materialText.includes(['无需进阶宝石', '×1', '×3'][i]));
    assert.ok((await html()).includes(`data-order="${entry.ids.join(',')}"`));
    await vm.copyBuild(squad.compKey, squad.ids, squad.namesZh, v.monBuilds, v.costSummary, v.winRate, v.avgTurns);
    assert.ok(copied().endsWith(entry.ids.map((id, j) => `${id}(${entry.monBuilds[j].lbl})`).join(' / ')));
  }
  assert.deepEqual(vm.bucketMembers.filter(m => m.everTaste).map(m => m.id).sort(), [430, 461]);
  vm.onlyZeroShiny = true;
  vm.toggleMemberConstraint(461, 'noTaste');
  await vue.nextTick();
  assert.deepEqual(vm.resolvedSquads[0].squad.ids, orders[1]);
  vm.selectVariant(vm.resolvedSquads[0].squad.compKey, 1);
  assert.deepEqual(vm.resolvedSquads[0].squad.ids, orders[0]);
});

test('elite and shiny keep their original sort and have no selector', async ctx => {
  const { vm, html } = view(ctx);
  vm.recommendationMode = 'fast';
  for (const diff of ['1', 'chroma']) {
    vm.selectDifficulty(diff);
    await vue.nextTick();
    assert.deepEqual(order(vm), [[1, 1], [2, 1], [3, 1]]);
    assert.equal(vm.resolvedSquads[0].eligibleVariants.length, diff === '1' ? 4 : 3);
    assert.equal(vm.featuredBuild, vm.lowestVerified);
    assert.doesNotMatch(await html(), /lc-recommendation/);
  }
});

test('legacy top10 groups tiers, excludes sub-80 builds and does not price missing costs at zero', async ctx => {
  const team = (id, cost, rate) => ({ ...squad(id), ...variant(1, cost, rate, 5) });
  const { vm } = view(ctx, { top10: [team(1, undefined, 100), team(2, 4, 80), team(2, 6, 95), team(3, 0, 79)] });
  await vue.nextTick();
  assert.deepEqual(order(vm), [[2, 1], [1, 1]]);
  vm.recommendationMode = 'stable';
  assert.deepEqual(order(vm), [[1, 1], [2, 2]]);
});

test('all six groups reserve the fastest team and refill after member exclusions', async ctx => {
  const squads = Array.from({ length: 12 }, (_, i) => squad(i + 1, variant(1, i, 96, 12 - i)));
  const quotaGroups = quotas.quotaGroups(squads);
  const { vm } = view(ctx, { top10: [], squads, quotaGroups });
  await vue.nextTick();
  vm.recommendationMode = 'fast';
  assert.equal(quotas.QUOTA_KEYS.length, 6);
  for (const key of quotas.QUOTA_KEYS) {
    vm.clearAllFilters();
    vm.onlyZeroRank = key.includes('Rank');
    vm.onlyZeroTaste = key.includes('Taste');
    vm.onlyZeroShiny = key.includes('Shiny');
    await vue.nextTick();
    assert.equal(quotas.quotaKeyFor(vm.activeQuickFilters), key);
    assert.equal(vm.resolvedSquads.length, 10);
    assert.deepEqual(order(vm).map(([id]) => id), [12, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    assert.equal(vm.lowestVerified.costScore, 0);
    vm.toggleMemberConstraint(12, 'missing');
    assert.deepEqual(order(vm).map(([id]) => id), [11, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    assert.equal(vm.filterStats.zeroShiny, 10);
    assert.equal(vm.featuredBuild.avgTurns, 2);
    assert.deepEqual(quotas.quotaGroups(squads), quotaGroups);
  }
  vm.onlyZeroRank = vm.onlyZeroShiny = vm.onlyZeroTaste = true;
  assert.equal(vm.resolvedSquads.length, 10);
  assert.equal(vm.featuredBuild.avgTurns, 2);
});

function maxEligibleRate(vm) {
  return Math.max(0, ...vm.matchedSquads.flatMap(s => s.variants.map(v => v.winRate)));
}

test('filtered peak follows all eligible builds, never the manually selected tier', async ctx => {
  const a = squad(1, variant(1, 10, 81, 9), variant(2, 20, 98, 7), variant(3, 30, 100, 6, 1));
  const { vm } = view(ctx, { squads: [a], top10: [] });
  await vue.nextTick();
  assert.equal(maxEligibleRate(vm), 100);
  vm.onlyZeroShiny = true;
  await vue.nextTick();
  assert.equal(maxEligibleRate(vm), 98);
  assert.equal(vm.featuredBuild.winRate, 81);
  vm.selectVariant(a.compKey, 2);
  assert.equal(maxEligibleRate(vm), 98);
  vm.selectVariant(a.compKey, 1);
  assert.equal(maxEligibleRate(vm), 98);
  vm.toggleMemberConstraint(1, 'missing');
  assert.equal(maxEligibleRate(vm), 0);
  assert.equal(vm.resolvedSquads.length, 0);
});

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

// The pilot is supplied explicitly so the default suite never reads local or production data.
if (process.env.CHALLENGE_VIEW_PILOT) {
  test('all seven pilot matchups retain reachable costs and peaks in filtered team cards', async ctx => {
    const { buckets } = JSON.parse(readFileSync(process.env.CHALLENGE_VIEW_PILOT, 'utf8'));
    const totals = { groups: 0, targets: 0, normalModes: 0 };
    assert.equal(Object.keys(buckets).length, 7);
    for (const [name, bucket] of Object.entries(buckets)) {
      const normal = name.startsWith('normal:');
      const elite = name.startsWith('elite:');
      const floor = elite ? 2 : 80;
      const { vm } = view(ctx, normal ? bucket : sample(), elite ? bucket : sample(), !normal && !elite ? bucket : sample());
      await vue.nextTick();
      if (!normal) vm.selectDifficulty(elite ? '1' : 'chroma');
      await vue.nextTick();
      for (const key of quotas.QUOTA_KEYS) {
        vm.clearAllFilters();
        vm.onlyZeroRank = key.includes('Rank');
        vm.onlyZeroTaste = key.includes('Taste');
        vm.onlyZeroShiny = key.includes('Shiny');
        await vue.nextTick();
        const match = v => v.winRate >= floor && quotas.matchesQuota(key, v);
        const all = bucket.squads.flatMap(s => s.variants.filter(match));
        const distinct = new Set(bucket.squads.filter(s => s.variants.some(match)).map(s => [...s.ids].sort().join(',')));
        const label = `${name} ${key}`;
        const rows = vm.resolvedSquads;
        assert.equal(rows.length, Math.min(distinct.size, quotas.QUOTA_LIMIT), label);
        if (!all.length) continue;
        totals.groups++;
        const cards = rows.flatMap(r => r.eligibleVariants);
        assert.ok(cards.every(match), label);
        assert.equal(maxEligibleRate(vm), Math.max(...all.map(v => v.winRate)), label);
        assert.equal(Math.max(...cards.map(v => v.winRate)), maxEligibleRate(vm), label);
        const min = (vs, t) => Math.min(...vs.filter(v => v.winRate >= t).map(v => v.costScore));
        assert.equal(min(cards, floor), min(all, floor), label);
        for (const t of recommendations.WIN_RATE_TARGETS) {
          if (t < floor || !Number.isFinite(min(all, t))) continue;
          assert.equal(min(cards, t), min(all, t), `${label} >=${t}`);
          totals.targets++;
        }
        if (normal) for (const mode of ['stable', 'fast']) {
          vm.recommendationMode = mode;
          await vue.nextTick();
          const best = all.toSorted((a, b) => recommendations.compareRecommendation(a, b, mode))[0];
          assert.equal(recommendations.compareRecommendation(vm.featuredBuild, best, mode), 0, `${label} ${mode}`);
          totals.normalModes++;
        }
      }
    }
    ctx.diagnostic(JSON.stringify(totals));
  });
  test('normal:720 pilot ranks actual saved builds', async ctx => {
    const pilot = JSON.parse(readFileSync(process.env.CHALLENGE_VIEW_PILOT, 'utf8'));
    const bucket = pilot.buckets['normal:720'];
    const historyFirst = pilot.review?.version === '2.3';
    const quickest = historyFirst ? [1259562, 100, 4.2] : [348788, 100, 4.6];
    const { vm } = view(ctx, bucket);
    await vue.nextTick();
    for (const mode of ['cost', 'stable', 'fast']) {
      vm.recommendationMode = mode;
      await vue.nextTick();
      assert.equal(vm.resolvedSquads.length, historyFirst ? 40 : pilot.review ? 38 : 34);
      const { costScore, winRate, avgTurns } = vm.featuredBuild;
      assert.deepEqual([costScore, winRate, avgTurns], mode === 'cost' ? [20800, 86, 13.3] : quickest);
      for (const row of vm.resolvedSquads) {
        const variants = bucket.squads.find(s => s.compKey === row.squad.compKey).variants;
        const best = variants.filter(v => v.winRate >= 80).sort((a, b) => recommendations.compareRecommendation(a, b, mode))[0];
        assert.equal(row.activeVariant.variantIdx, best.variantIdx);
      }
    }
    if (pilot.review) {
      vm.onlyZeroRank = true;
      vm.recommendationMode = 'cost';
      await vue.nextTick();
      assert.equal(vm.featuredBuild.costScore, 54754);
      const key = '248,461,491,675,717,72481';
      const team = () => vm.resolvedSquads.find(row => row.squad.compKey === key);
      const tier = team().eligibleVariants.find(v => v.costScore === 55074);
      assert.ok(tier);
      vm.selectVariant(key, tier.variantIdx);
      await vue.nextTick();
      const { squad, activeVariant: v } = team();
      assert.deepEqual(squad.ids, [717, 491, 72481, 248, 675, 461]);
      assert.ok(v.monBuilds.every(m => m.r === 0));
      assert.deepEqual([v.costScore, v.winRate, v.avgTurns], [55074, 85, 10.3]);
    }
  });
}

test('Elite v1 keeps the measured order and training, skips one-win or substituted lineups, and displays sources', async ctx => {
  const elite = sample();
  elite.release = '1.0.0';
  const sq = elite.squads[0];
  const base = { ...sq.variants[0], winRate: 2, sources:['regular'] };
  const alt = { ...base, variantIdx: 2, orderIds:[...sq.ids].reverse(), sources:['regular','preferred'],
    winRate: 18, monBuilds:base.monBuilds.map((b,i) => ({ ...b, r: i, lbl: 'R'+i })) };
  sq.variants = [base, alt, { ...base, variantIdx:3, winRate:1 },
    { ...alt, variantIdx:4, orderIds:[999999,...alt.orderIds.slice(1)] }];
  elite.squads=[sq];
  const { vm, html } = view(ctx, sample(), elite);
  vm.selectDifficulty('1');
  await vue.nextTick();
  vm.selectVariant(sq.compKey, 2);
  const row = vm.resolvedSquads.find(r => r.squad.compKey === sq.compKey);
  assert.equal(row.eligibleVariants.length, 2);
  assert.deepEqual([...row.squad.ids], alt.orderIds);
  assert.deepEqual(row.activeVariant.monBuilds, alt.monBuilds);
  const text = await html();
  assert.match(text, /v1\.0\.0/);
  assert.match(text, /0\.6\.232/);
  assert.doesNotMatch(text,/常规算法|核心偏好算法/);
  vm.selectDifficulty('0');
  assert.doesNotMatch(await html(), /0\.6\.232/);
});

test('Deoxys links expose each form under its own boss for all five tiers and the matching shiny lineup', async ctx => {
  const { readFileSync } = await import('node:fs');
  const data = name => JSON.parse(readFileSync(new URL('../docs/.vitepress/data/' + name + '.json', import.meta.url), 'utf8'));
  const ids = [386,38601,38602,38603];
  const bosses = data('legend-challenges').bosses.filter(b => ids.includes(b.foeId));
  const release = data('legend-elite-v1');
  const chroma = data('legend-capture-challenges');
  const { vm, html, location } = view(ctx, sample(), sample(), sample(), undefined, {bosses, release, chroma});
  for (const id of ids) {
    location.search = '?mode=boss&boss=' + id + '&diff=1';
    vm.selectChallengeFromUrl();
    await vue.nextTick();
    assert.equal(vm.currentBoss.foeId, id);
    assert.equal(vm.selectedDiff, '1');
    assert.equal(vm.currentBoss.hasElite, true);
    assert.equal(vm.currentBoss.noEliteReason, null);
    const content = await html();
    assert.doesNotMatch(content, /代欧奇希斯轮换形态|精英配队列在代欧奇希斯普通形态/);
    assert.match(content, /四种形态共用代欧奇希斯（#386）的精英入口和通关进度/);
    assert.match(content, /每周自动轮换/);
    for (const tier of ['1','2','3','4','5']) {
      vm.selectDifficulty(tier);
      await vue.nextTick();
      const expected = release.buckets[id+'-'+tier].squads;
      assert.equal(vm.currentBucket.forms, undefined);
      assert.deepEqual(vm.bucketSquads.map(s => s.compKey), expected.map(s => s.compKey));
    }
    vm.selectDifficulty('chroma');
    assert.equal(vm.currentBucket, chroma.bosses[386].forms[id]);
    vm.selectDifficulty('0');
    assert.equal(vm.currentBucket, bosses.find(b => b.foeId === id).normal);
    vm.selectDifficulty('5');
    const other = ids[(ids.indexOf(id) + 1) % ids.length];
    vm.selectBoss(other);
    await vue.nextTick();
    assert.equal(location.searchParams.get('boss'), String(other));
    assert.equal(location.searchParams.get('diff'), '5');
  }
});

test('dual capture replaces legacy data, keeps both sources and measured order, and does not fall back for a miss', async ctx => {
  const normal = sample(), shiny = sample();
  for (const bucket of [normal, shiny]) {
    const squad = bucket.squads[0];
    const base = { ...squad.variants[0], winRate:80, sources:['regular'] };
    const alt = { ...base, variantIdx:2, orderIds:[...squad.ids].reverse(), winRate:91, sources:['regular','preferred'],
      monBuilds:base.monBuilds.map((b,i) => ({ ...b, r:i, lbl:'R'+i })) };
    squad.variants=[base,alt,{ ...base,variantIdx:3,winRate:79 },{...alt,variantIdx:4,orderIds:[999999,...alt.orderIds.slice(1)]}];
    Object.assign(bucket,{squads:[squad],captureUnion:true,gameVersion:'0.6.247',trials:100});
  }
  const empty={ ...shiny,squads:[],top10:[],bestTestedWinRate:78 };
  const captureUnion={normal:{720:normal},shiny:{720:shiny,150:empty},catchRate:0.1};
  const {vm,html}=view(ctx,sample(),sample(),sample(),undefined,{captureUnion});
  for(const key of ['0','chroma']) {
    vm.selectDifficulty(key);
    await vue.nextTick();
    const sq=(key==='0'?normal:shiny).squads[0];
    vm.selectVariant(sq.compKey,2);
    const row=vm.resolvedSquads[0];
    assert.equal(vm.resolvedSquads.length,1);
    assert.equal(row.eligibleVariants.length,2);
    assert.deepEqual(row.activeVariant.sources, sq.variants[1].sources);
    assert.deepEqual([...row.squad.ids],sq.variants[1].orderIds);
    assert.deepEqual(row.activeVariant.monBuilds,sq.variants[1].monBuilds);
    assert.doesNotMatch(await html(),/常规算法|核心偏好算法/);
  }
  vm.selectBoss(150);
  await vue.nextTick();
  assert.equal(vm.resolvedSquads.length,0);
  assert.match(await html(),/最高实测击败率 78%/);
});

test('capture UI merges equal permutations with both sources, not different builds or battle results', async ctx => {
  const shiny = sample(), sq = shiny.squads[0];
  const first = { ...sq.variants[0], winRate:96, sources:['regular'],
    monBuilds:sq.variants[0].monBuilds.map((m,i)=>({...m,r:i})) };
  const other = { ...first, variantIdx:2, orderIds:[...sq.ids].reverse(),
    monBuilds:[...first.monBuilds].reverse(), sources:['preferred'] };
  const different = { ...other, variantIdx:3, monBuilds:first.monBuilds };
  const slower = { ...other, variantIdx:4, avgTurns:first.avgTurns+1 };
  sq.variants = [first,other,different,slower];
  Object.assign(shiny,{squads:[sq],captureUnion:true,trials:100,gameVersion:'0.6.247'});
  const captureUnion={normal:{},shiny:{720:shiny}};
  const {vm}=view(ctx,sample(),sample(),sample(),undefined,{captureUnion});
  vm.selectDifficulty('chroma');
  await vue.nextTick();
  const rows=vm.bucketSquads[0].variants;
  assert.deepEqual(rows.map(v=>v.variantIdx),[1,3,4]);
  assert.deepEqual(rows[0].sources,['regular','preferred']);
  assert.deepEqual(first.sources,['regular']);
  assert.equal(sq.variants.length,4);
  vm.selectVariant(sq.compKey,3);
  assert.deepEqual(vm.resolvedSquads[0].activeVariant.monBuilds,different.monBuilds);
});

test('real Hoopa pilot displays every qualifying capture roster and its verified training variants', async ctx => {
  const { existsSync } = await import('node:fs');
  const preview = new URL('../../capture-union-0247/pilot-preview.json', import.meta.url);
  if (!existsSync(preview)) return ctx.skip('Requires completed local capture pilot');
  const captureUnion = JSON.parse(readFileSync(preview,'utf8'));
  const { vm, html } = view(ctx,sample(),sample(),sample(),undefined,{captureUnion});
  for (const [key,mode] of [['0','normal'],['chroma','shiny']]) {
    vm.selectDifficulty(key);
    await vue.nextTick();
    const bucket = captureUnion[mode][720];
    const expected = bucket.squads.map(s => s.compKey).sort();
    assert.deepEqual(vm.resolvedSquads.map(r=>r.squad.compKey).sort(),expected);
    const rows = vm.resolvedSquads.flatMap(r=>r.eligibleVariants);
    assert.ok(rows.every(v => v.winRate >= 80 && v.sources.length > 0));
    assert.equal(rows.length,bucket.union.displayVariants);
    const text=await html();
    assert.match(text,/0\.6\.247/);
    assert.doesNotMatch(text,/核心偏好算法/);
    if (bucket.union.history?.builds) {
      const historical = vm.resolvedSquads.find(s=>s.eligibleVariants.some(v=>v.sources.includes('history')));
      assert.ok(historical,mode+' must keep qualified history');
      const variant=historical.eligibleVariants.find(v=>v.sources.includes('history'));
      vm.selectVariant(historical.squad.compKey,variant.variantIdx);
      await vue.nextTick();
      assert.ok(vm.resolvedSquads.find(r=>r.squad.compKey===historical.squad.compKey).activeVariant.sources.includes('history'));
      assert.doesNotMatch(await html(),/旧阵容复测/);
    }
    const both=vm.resolvedSquads.find(r=>r.eligibleVariants.some(v=>v.sources.includes('regular')&&v.sources.includes('preferred')));
    if (both) {
      vm.selectVariant(both.squad.compKey,both.eligibleVariants.find(v=>v.sources.includes('regular')&&v.sources.includes('preferred')).variantIdx);
      await vue.nextTick();
      assert.doesNotMatch(await html(),/常规算法|核心偏好算法/);
    }
  }
});

test('a versioned capture release never backfills a missing shiny raid with old teams', async ctx => {
  const [first, second] = [73811, 73801].map(id => raids.find(r => r.foeId === id));
  const fresh = {...sample(), captureUnion:true, combatOnly:'raid', gameVersion:'0.6.247'};
  const captureUnion = {build:'c3fc96bd86', normal:{}, shiny:{[first.foeId]:fresh}, catchRate:0.1};
  const {vm,location,html} = view(ctx, sample(), sample(), sample(), [first, second], {captureUnion});
  for (const [raid,expected] of [[first,fresh],[second,null]]) {
    location.search = '?mode=mega-raid&boss='+raid.foeId+'&diff=chroma';
    vm.selectChallengeFromUrl();
    await vue.nextTick();
    assert.equal(vm.selectedDiff,'chroma');
    assert.deepEqual(vm.currentBucket,expected);
    if (expected) {
      assert.match(await html(),/按异色团体战开场条件模拟/);
      vm.isEn = true;
      assert.match(await html(),/Win rates cover combat only/);
    } else assert.doesNotMatch(await html(),/Win rates cover combat only/);
  }
});

test('full release maps all 138 encounter links to the measured squads and visible configurations', async ctx => {
  const data = key => JSON.parse(readFileSync(new URL('../docs/.vitepress/data/'+key+'.json',import.meta.url),'utf8'));
  const captureUnion = data('capture-union-v1');
  assert.equal(captureUnion.build, 'c3fc96bd86');
  const {vm,location} = view(ctx,sample(),sample(),sample(),raids,{
    bosses:data('legend-challenges').bosses,release:data('legend-elite-v1'),captureUnion
  });
  const raidIds = new Set(raids.map(b => b.foeId));
  for (const [mode, count] of [['normal',67], ['shiny',71]]) {
    const entries = Object.entries(captureUnion[mode]);
    assert.equal(entries.length,count);
    for (const [id,b] of entries) {
      const type = raidIds.has(+id) ? 'mega-raid' : 'boss';
      const diff = mode === 'shiny' ? 'chroma' : '0';
      location.search = '?mode='+type+'&boss='+id+'&diff='+diff;
      vm.selectChallengeFromUrl();
      await vue.nextTick();
      assert.equal(vm.selectedDiff,diff,b.union.key);
      assert.deepEqual(vm.currentBucket,b,b.union.key+' must not use legacy fallback');
      const archive = vm.resolvedSquads.filter(r=>!r.activeVariant.measured);
      assert.deepEqual(archive.map(r => r.squad.compKey).sort(),b.squads.map(s => s.compKey).sort(),b.union.key);
      const builds = archive.flatMap(r=>r.eligibleVariants);
      assert.equal(builds.length,b.union.displayVariants,b.union.key);
      assert.ok(builds.every(row=>row.winRate>=80 && row.sources.length>0),b.union.key);
      if (type==='mega-raid') assert.equal(b.combatOnly,'raid');
    }
  }
});

test('Primal Groudon filters every distinct team and applies all conditions to the same build',async ctx=>{
  const data=key=>JSON.parse(readFileSync(new URL('../docs/.vitepress/data/'+key+'.json',import.meta.url)));
  const {vm,location,html}=view(ctx,sample(),sample(),sample(),raids,{
    captureUnion:data('capture-union-v1'),dexRelease:data('capture-dex-101'),bosses:data('legend-challenges').bosses
  });
  location.search='?mode=mega-raid&boss=73831&diff=capture';
  vm.selectChallengeFromUrl();await vue.nextTick();
  for(const [key,original,newCount] of [['capture',32,11],['1',40,13],['2',6,33],['3',6,34],['4',8,34],['5',6,34],['chroma',25,28]]){
    vm.selectDifficulty(key);await vue.nextTick();
    const all=vm.resolvedSquads;
    assert.equal(all.length,original+newCount,key);
    assert.equal(new Set(all.map(x=>[...x.squad.ids].sort().join(','))).size,all.length,key);
    assert.equal(all.filter(x=>x.activeVariant.measured).length,newCount,key);
    assert.ok(all[0].activeVariant.measured);
    const page=await html();
    assert.match(page,/更多筛选/);assert.doesNotMatch(page,/只换第 2 位|另练|原榜配队|核心池配队/);
    assert.equal(page.split('team-row').length-1,all.length);
    assert.equal(page.split('历史成绩来自 0.6.31').length-1,newCount);
    if (key==='1') {
      vm.isEn=true;
      assert.equal((await html()).split('Recorded in 0.6.31').length-1,newCount);
      vm.isEn=false;
    }
    for(const id of [382,70031,70801,226,465])for(const field of ['missing','noShiny','noTaste']){
      vm.toggleMemberConstraint(id,field);await vue.nextTick();
      const allowed=all.flatMap(row=>row.eligibleVariants.filter(v=>{
        const index=(v.orderIds??row.squad.ids).indexOf(id);
        return index<0 || (field==='noShiny'&&!v.monBuilds[index].s) || (field==='noTaste'&&!v.monBuilds[index].t);
      }));
      const actual=vm.resolvedSquads.flatMap(row=>row.eligibleVariants);
      assert.equal(actual.length,allowed.length,key+' '+id+' '+field);
      assert.ok(actual.length>0);
      if(id===382&&field==='missing') assert.ok(actual.some(x=>x.measured));
      vm.clearAllFilters();await vue.nextTick();
    }
    vm.onlyZeroLegend=true;await vue.nextTick();
    assert.ok(vm.resolvedSquads.some(x=>x.activeVariant.measured));
    assert.ok(vm.resolvedSquads.every(x=>x.squad.isZeroLegend));
    vm.clearAllFilters();await vue.nextTick();
    vm.onlyZeroShiny=true;await vue.nextTick();
    assert.ok(vm.resolvedSquads.every(x=>x.eligibleVariants.every(v=>v.monBuilds.every(m=>!m.s))));
    vm.clearAllFilters();await vue.nextTick();
  }
  const rain = () => vm.resolvedSquads.find(r => r.squad.compKey === '226,272,279,365,382,70801');
  assert.deepEqual(rain().squad.ids, [279,226,70801,382,365,272]);
  assert.equal(rain().activeVariant.winRate, 97.96);
  vm.selectVariant(rain().squad.compKey, rain().eligibleVariants.find(v => !v.lowDex).variantIdx);
  assert.deepEqual(rain().squad.ids, [382,226,70801,279,365,272]);
  assert.equal(rain().activeVariant.winRate, 83);
  vm.clearAllFilters();
  const first=vm.resolvedSquads[0];
  assert.equal(first.activeVariant.winRate,87.2);
  assert.equal(first.eligibleVariants.length,4);
  assert.equal(vm.slotCaption(first.activeVariant.monBuilds[1]),'闪+16%·涩+20%·R5');
  vm.toggleMemberConstraint(70801,'noTaste');await vue.nextTick();
  assert.equal(vm.resolvedSquads[0].activeVariant.winRate,88.3);
  assert.equal(vm.resolvedSquads[0].activeVariant.monBuilds[1].t,0);
  vm.toggleMemberConstraint(382,'missing');await vue.nextTick();
  assert.ok(vm.resolvedSquads.length>0);
  for(const row of vm.resolvedSquads) for(const v of row.eligibleVariants){
    const ids=v.orderIds??row.squad.ids;
    assert.ok(!ids.includes(382));
    if(ids.includes(70801)) assert.equal(v.monBuilds[ids.indexOf(70801)].t,0);
  }
});

for (const [mode, link, reorder] of [
  ['boss', 'boss=720&diff=chroma', true],
  ['league', 'region=kanto&diff=1', false],
  ['mega-raid', 'boss=73821&diff=1', true],
  ['chapter-mega-raid', 'boss=70181&diff=normal', false]
]) test(mode + ': No RNG Mega counts teams, keeps matching builds and transfers the selected slots', async ctx => {
  const shiny = variant(1, 10, 93, 5, 1), ordinary = variant(2, 20, 91, 6), plain = variant(3, 30, 86, 7);
  const mixed = squad(72481, shiny, ordinary, plain);
  // In the second build only Spearow is shiny, and can lead on stages supporting permutations.
  if (reorder) ordinary.orderIds = [21, 72481, 22, 23, 24, 25];
  Object.assign(ordinary.monBuilds[reorder ? 0 : 1], { s: 1, sd: 5, spct: 10, sreg: 'kanto' });
  const bucket = { top10: [], captureUnion: true, squads: [mixed,
    squad(73031, variant(1, 35, 90, 6, 1)), squad(70651, variant(1, 25, 90, 6)),
    squad(71501, variant(1, 40, 95, 6))] };
  const megas = raids.map(raid => raid.foeId === 73821 ? { ...raid, elites: { 1: bucket } } : raid);
  const { vm, location } = view(ctx, sample(), sample(), bucket, megas, {
    leagues: [{ region: 'kanto', elites: { 1: bucket } }],
    chapters: [{ foeId: 70181, shinyOnly: false, encounters: { normal: bucket } }]
  });
  location.search = '?mode=' + mode + '&' + link;
  vm.selectChallengeFromUrl();
  await vue.nextTick();
  assert.equal(vm.mode, mode);
  const row = () => vm.resolvedSquads.find(r => r.squad.ids.includes(72481));
  assert.equal(vm.resolvedSquads.length, 4);
  assert.equal(vm.bucketFilterStats.noRegularMega, 2);
  assert.equal(vm.filterStats.noRegularMega, 2);
  assert.equal(vm.quickChipVisible.noRegularMega, true);
  vm.selectVariant(mixed.compKey, 1);
  assert.equal(row().activeVariant.variantIdx, 1);
  vm.onlyNoRegularMega = true;
  await vue.nextTick();
  assert.equal(vm.selectedVariantIdx[mixed.compKey], undefined);
  assert.equal(vm.resolvedSquads.length, 2);
  assert.deepEqual(row().eligibleVariants.map(v => v.variantIdx), [2, 3]);
  assert.equal(row().activeVariant.variantIdx, 2);
  const current = row();
  const request = elitePublicRequest(vm.eliteTarget, current.squad.ids, current.activeVariant.monBuilds);
  const received = teamSimulation({ version: 1, request }).request;
  assert.deepEqual(received.team.map(m => m.id), ordinary.orderIds ?? mixed.ids);
  assert.deepEqual(received.team.filter(m => m.shiny).map(m => m.id), [21]);
  vm.selectVariant(mixed.compKey, 3);
  assert.equal(row().activeVariant.variantIdx, 3);
  vm.onlyNoLegendMega = true;
  await vue.nextTick();
  assert.equal(vm.filterStats.noRegularMega, 1);
  assert.equal(vm.resolvedSquads.length, 1);
  vm.toggleMemberConstraint(21, 'noShiny');
  assert.equal(row().activeVariant.variantIdx, 3);
  vm.onlyZeroShiny = true;
  assert.equal(vm.filterStats.noRegularMega, 1);
  assert.equal(row().eligibleVariants.length, 1);
  vm.toggleMemberConstraint(72481, 'missing');
  assert.equal(vm.filterStats.noRegularMega, 0);
  assert.equal(vm.resolvedSquads.length, 0);
  vm.clearAllFilters();
  await vue.nextTick();
  assert.equal(vm.resolvedSquads.length, 4);
  assert.equal(row().activeVariant.variantIdx, 1);
});

test('Hoopa uses one cost-ordered card and filters the actual color and taste of each build', async ctx => {
  const data = key => JSON.parse(readFileSync(new URL('../docs/.vitepress/data/' + key + '.json', import.meta.url)));
  const { vm, location, html } = view(ctx, sample(), sample(), sample(), raids, {
    captureUnion: data('capture-union-v1'), dexRelease: data('capture-dex-101'), bosses: data('legend-challenges').bosses
  });
  location.search = '?mode=boss&boss=720&diff=chroma';
  vm.selectChallengeFromUrl();
  await vue.nextTick();
  const card = () => vm.resolvedSquads.find(r => r.activeVariant.lowDex);
  assert.equal(vm.resolvedSquads.length, 39);
  vm.searchQuery = '坦克臭鼬';
  vm.regionFilter = 'kanto';
  assert.ok(!vm.filteredBosses.some(b => b.foeId === 720));
  vm.regionFilter = 'kalos';
  assert.ok(vm.filteredBosses.some(b => b.foeId === 720));
  vm.regionFilter = 'all';
  vm.searchQuery = '';
  assert.deepEqual(card().eligibleVariants.map(v => v.winRate), [85.11, 88.78, 91.75]);
  const costs = vm.resolvedSquads.map(r => r.eligibleVariants[0].costScore);
  assert.deepEqual(costs, [...costs].sort((a, b) => a - b));
  assert.doesNotMatch(await html(), /每队 100 场|只列实测达标的最低异色/);
  vm.selectVariant(card().squad.compKey, card().eligibleVariants[2].variantIdx);
  assert.equal(card().activeVariant.winRate, 91.75);
  vm.toggleMemberConstraint(435, 'noTaste');
  await vue.nextTick();
  assert.equal(card().eligibleVariants.length, 1);
  assert.equal(card().activeVariant.winRate, 88.78);
  vm.toggleMemberConstraint(435, 'noShiny');
  assert.equal(card(), undefined);
  vm.clearAllFilters();
  vm.onlyZeroLegend = true;
  assert.equal(card().eligibleVariants.length, 3);
  vm.filtersOpen = true;
  assert.match(await html(), /第 86 章四选一，只计一枚普通石/);
  vm.isEn = true;
  assert.match(await html(), /Chapter 86 covers one of four regular stones/);
  vm.onlyNoRegularMega = true;
  assert.equal(card(), undefined, 'the story gift cannot cover Shiny Mega Tyranitar');
  vm.clearAllFilters();
  assert.equal(card().eligibleVariants.length, 3);
  vm.selectDifficulty('5');
  await vue.nextTick();
  assert.equal(card(), undefined);
});

test('Groudon v1.0.1 exposes only the minimum measured bonus across orders, ranks and tastes',async ctx=>{
  const read=key=>JSON.parse(readFileSync(new URL('../docs/.vitepress/data/'+key+'.json',import.meta.url),'utf8'));
  const captureUnion=read('capture-union-v1');
  const row=JSON.parse(readFileSync(new URL('./fixtures/elite-dex-101-groudon.json',import.meta.url),'utf8'));
  const compKey='80,226,279,365,382,70801';
  const dexRelease={version:'1.0.1',selection:'minimum-per-roster-1',sizes:{"kanto":146,"johto":94,"hoenn":125,"sinnoh":91,"unova":138,"kalos":66},full:true,build:captureUnion.build,baseRevision:captureUnion.revision,
    raidRevision:captureUnion.fixedRaids.revision,roamRevision:captureUnion.roaming.revision,
    additions:[{key:'shiny-73831',compKey,rows:[row]}]};
  const {vm,location,html}=view(ctx,sample(),sample(),sample(),raids,{captureUnion,dexRelease,bosses:read('legend-challenges').bosses});
  location.search='?mode=mega-raid&boss=73831&diff=chroma';
  vm.selectChallengeFromUrl();await vue.nextTick();
  assert.doesNotMatch(await html(),/primal-switch|只换第 2 位|另练|原榜配队/);
  assert.ok(vm.resolvedSquads[0].activeVariant.measured);
  const current=()=>vm.resolvedSquads.find(v=>v.squad.compKey===compKey);
  const active=()=>current().activeVariant;
  assert.equal(current().eligibleVariants.length,1);
  const second=vm.resolvedSquads.find(v=>v.squad.compKey==='80,226,272,279,365,70091');
  assert.equal(second.eligibleVariants.length,1);
  assert.equal(second.activeVariant.shinyDexReqs.kanto,50);
  assert.equal(second.squad.maxWinRate,82);
  assert.equal(active().winRate,85);
  assert.equal(active().monBuilds[1].spct,4);
  assert.equal(active().dexCheck.wins,836);
  assert.equal(active().dexCheck.saved,28);
  const low=await html();
  assert.ok(low.includes('独立复测 836 胜 / 1000 场'), 'Missing independent battle count');
  assert.match(low,/比原档少 28 种/);
  assert.ok(low.includes('最低实测异色加成'));
  vm.selectVariant(compKey,1);await vue.nextTick();
  assert.equal(active().winRate,85);assert.equal(active().monBuilds[1].spct,4);
  assert.equal(active().dexCheck.wins,836);
  assert.equal(vm.currentBucket.squads.find(s=>s.compKey===compKey).maxWinRate,85);
  vm.isEn=true;await vue.nextTick();
  assert.ok((await html()).includes('Lowest tested shiny bonus'));
  assert.equal(active().shinyDexReqs.johto,20);
  assert.equal(active().shinyDexReqs.hoenn,50);
  assert.deepEqual(current().squad.ids,row.orderIds);
});
