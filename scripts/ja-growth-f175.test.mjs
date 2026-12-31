import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { babelParse, compileScript, parse } from 'vue/compiler-sfc';
import { tradeConditionJa } from '../docs/.vitepress/theme/utils/ja-growth.mjs';
import { createTradeDex, tiers } from '../docs/.vitepress/theme/utils/shinyTrade.mjs';

const read = path => readFileSync(new URL('../docs/' + path, import.meta.url), 'utf8');
const component = name => read('.vitepress/theme/components/' + name);
const data = key => JSON.parse(read('.vitepress/data/' + key + '.json'));
const pages = ['core-growth', 'core-pokemon-pools', 'rank-priority', 'shiny-priority', 'shiny-rank-priority',
  'shiny-trade', 'taste-priority', 'tower-priority', 'type-tier-list'];
const views = ['CoreGrowthView', 'CoreLineups', 'CorePoolLinks', 'PriorityGuideView', 'PriorityMatrixView',
  'RankPriorityView', 'ShinyPriorityView', 'ShinyTradeView', 'TastePriorityView', 'TowerPriorityView', 'TypeTierListView'];

test('Japanese growth pages keep the English entries, anchors, visibility settings and local routes', () => {
  const structure = md => md.match(/^(?:search|aside): .*|\{#[\w-]+\}|<[A-Z]\w+|\]\([^)]+\)/gm);
  for (const slug of pages) {
    const ja = read('ja/guide/' + slug + '.md');
    const en = read('en/guide/' + slug + '.md');
    assert.match(ja, /^# .*[ぁ-んァ-ン]/m, slug);
    assert.deepEqual(structure(ja), structure(en.replaceAll('/en/guide/', '/ja/guide/')), slug);
    assert.doesNotMatch(ja, /\/en\/|\]\(\/guide\//);
  }
});

// Check the compiled template as well as setup code. Vue may qualify calls with $setup.
function translations(node, label) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'CallExpression') {
    const name = node.callee.name ?? node.callee.property?.name;
    if (name === 't' || name === 'tf') {
      const args = node.arguments;
      if (!args.some(arg => arg.type === 'SpreadElement')) {
        assert.equal(args.length, name === 'tf' ? 4 : 3, label + ' ' + args[0].value);
        if (name === 'tf') {
          const vars = s => (s.value.match(/\{\w+\}/g) ?? []).sort();
          assert.deepEqual(vars(args[3]), vars(args[0]), label + ' ' + args[0].value);
        }
      }
    }
  }
  for (const [k,v] of Object.entries(node)) if (k !== 'loc') translations(v, label);
}
test('all growth templates compile and translated placeholders match', () => {
  const check = (code, name) => translations(babelParse(code, {sourceType:'module', plugins:['typescript']}), name);
  for (const view of views) {
    const filename = view + '.vue';
    const { descriptor, errors } = parse(component(filename), { filename });
    assert.deepEqual(errors, []);
    check(compileScript(descriptor, { id:'growth', inlineTemplate:true }).content, view);
  }
  check(component('corePoolLabels.ts'), 'corePoolLabels');
});

test('data-driven growth tables cover every published requirement and stat row', () => {
  const bindings = (source, name) => {
    const ast = babelParse(source, { sourceType:'module', plugins:['typescript'] });
    const variables = ast.program.body.flatMap(node => node.declarations ?? []);
    const table = variables.find(v => v.id.name === name).init.properties;
    return new Map(table.map(p => [p.key.value, p.value.elements?.[1].value ?? p.value.value]));
  };
  const archive = parse(component('PriorityGuideView.vue')).descriptor.scriptSetup.content;
  const items = bindings(archive, 'GROWTH_ITEM');
  const extra = bindings(archive, 'GROWTH_EXTRA');
  for (const row of data('priority').growthTable) {
    assert.match(items.get(row.item), /[ぁ-んァ-ン]/);
    assert.match(extra.get(row.extra), /[ぁ-んァ-ン]/);
  }
  const labels = component('corePoolLabels.ts');
  const gate = bindings(labels, 'gateNotesJa');
  const ledger = read('guide/core-pokemon-pools.md').split('{#gate}')[1];
  const keys = Array.from(ledger.matchAll(/\| #(\d+) \|/g), m => Number(m[1]));
  assert.equal(keys.length, 12);
  assert.deepEqual(new Set(gate.keys()), new Set(keys));
  for (const key of keys) assert.match(gate.get(key), /[ぁ-んァ-ン]/);
  assert.deepEqual([...bindings(labels, 'formNamesJa').keys()], [...bindings(labels, 'formNames').keys()]);
});

test('all trade evolution labels localize without changing the route, including time and party requirements', () => {
  const dex = data('pokedex-full').list;
  const { regions, rank } = createTradeDex(dex, data('pokedex-grid'));
  const labels = new Set(dex.flatMap(m => m.evoTo.map(e => e.cond.replace(/^道具：/, ''))));
  for (const area of regions) for (const tier of tiers) {
    for (const option of rank(area.key, tier, new Set())) {
      for (const step of option.steps) if (step.via) labels.add(step.via.zh);
    }
  }
  for (const original of labels) {
    const ja = tradeConditionJa(original);
    assert.match(ja, /[ァ-ヶぁ-ん]|^Lv\.\d+$|・[昼夜]$/, original);
    assert.deepEqual(ja.match(/\d+/g), original.match(/\d+/g));
  }
  assert.equal(tradeConditionJa('换入即进化'), '交換時に進化');
  assert.equal(tradeConditionJa('锐利之爪 · 夜晚'), 'するどいツメ・夜');
  assert.equal(tradeConditionJa('队伍携带小嘴蜗时升级'), 'チョボマキを手持ちに入れてレベルアップ');
  assert.equal(tradeConditionJa('Lv.50 · 下雨或雷暴或浓雾'), 'Lv.50・雨・雷雨・濃霧のいずれか');
});
