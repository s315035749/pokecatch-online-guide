import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { parse as parseJs, parseExpression } from '@babel/parser';
import { compileScript, parse } from 'vue/compiler-sfc';
import { routeJapanese, jaSpawnCondition } from '../docs/.vitepress/theme/utils/ja-route.mjs';

const read = file => readFileSync(new URL('../docs/' + file, import.meta.url), 'utf8');
const data = file => JSON.parse(read('.vitepress/data/' + file + '.json'));
const components = [
  'ChapterProgressionExplorer', 'ChapterRaidSchedule', 'ClimbBattle', 'ClimbReport',
  'FarmingGuideView', 'GrowthRouteView', 'GrowthTraining', 'LegendaryRouteView',
  'RouteReport', 'SnowballRouteTracker', 'WorldBossBox', 'WorldBossLink', 'WorldBossView'
];
const component = name => read('.vitepress/theme/components/' + name + '.vue');

test('Japanese routes keep the guide components, anchors and legacy boss redirect', () => {
  for (const slug of ['farming', 'growth-route', 'legendary-route', 'progression-teams', 'world-boss']) {
    const path = 'guide/' + slug + '.md';
    const ja = read('ja/' + path);
    const structure = text => text.match(/<[A-Z]\w+[^>]*>|\{#[^}]+\}|^\w+: false$/gm);
    assert.deepEqual(structure(ja), structure(read('en/' + path)), path);
    assert.match(ja, /^# .*[\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Han}]/mu);
  }
  const redirect = read('ja/guide/world-boss.md');
  assert.ok(redirect.includes("withBase('/ja/guide/legendary-challenges?mode=world-boss')"));
  assert.ok(redirect.includes("['boss', 'diff', 'phase']"));
  assert.ok(redirect.includes("key === 'phase' ? 'diff' : key"));
});

// Check calls inside attributes and interpolations as well as script setup.
const js = { sourceType: 'module', plugins: ['typescript'] };
const slots = node => [...node.value.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
function checkCalls(node, name) {
  if (!node || typeof node !== 'object') return;
  if (node.type === 'CallExpression' && ['t', 'tf'].includes(node.callee.name)) {
    const formatted = node.callee.name === 'tf';
    const args = node.arguments;
    const where = name + ' / ' + (args[0].value ?? node.callee.name);
    assert.equal(args.length, formatted ? 4 : 3, where);
    if (formatted) assert.deepEqual(slots(args[3]), slots(args[0]), where);
  }
  for (const child of Object.values(node)) checkCalls(child, name);
}
function checkTemplate(node, name) {
  const inspect = expr => {
    if (expr && /\btf?\s*\(/.test(expr.content)) checkCalls(parseExpression(expr.content, js), name);
  };
  if (node.type === 5) inspect(node.content);
  for (const prop of node.props ?? []) if (prop.type === 7) inspect(prop.exp);
  for (const child of node.children ?? []) checkTemplate(child, name);
}
for (const name of components) {
  test(name + ' compiles and supplies Japanese with matching placeholders', () => {
    const { descriptor, errors } = parse(component(name));
    assert.deepEqual(errors, []);
    checkCalls(parseJs(descriptor.scriptSetup.content, js), name);
    checkTemplate(descriptor.template.ast, name);
    compileScript(descriptor, { id: name, inlineTemplate: true });
  });
}

const plans = data('snowball').plans;
const ids = new Set(plans.flatMap(p => [...p.mainSteps, ...p.specialSteps]).map(s => s.foeId));
const spawns = data('pokedex-full').list.filter(p => ids.has(p.id)).map(p => p.legendInfo);

test('both capture plans cover every encounter condition, including post-clear counters and item roll order', () => {
  assert.equal(spawns.length, ids.size);
  for (const { cond } of spawns) {
    const ja = jaSpawnCondition(cond);
    assert.ok(ja, cond);
    assert.deepEqual(ja.match(/\d+(?:[.,]\d+)*%?/g), cond.match(/\d+(?:[.,]\d+)*%?/g), cond);
    if (cond.includes('已取得或未抽中')) assert.match(ja, /入手済みか外れた場合のみ5%/);
    if (cond.includes('孵化 50')) assert.match(ja, /制覇前にかえした分は数えません/);
    if (cond.includes('30,000')) assert.match(ja, /制覇前に倒した分も数えます/);
  }
  assert.equal(jaSpawnCondition('changed', 'New condition'), 'New condition');
});

test('raid date, candy sizes and sample units remain distinct', () => {
  assert.match(component('ChapterRaidSchedule'), /Intl\.DateTimeFormat\(t\('zh-CN', 'en-US', 'ja-JP'\)/);
  assert.match(component('ClimbReport'), /けいけんアメXL'.*report\.xl/);
  assert.match(component('ClimbReport'), /けいけんアメXXL'.*report\.big/);
  assert.match(component('FarmingGuideView'), /個別経験値\/時/);
  assert.match(component('FarmingGuideView'), /合計経験値\/時/);
});

// The standalone route branch can use the lex group's isolated dictionary.
const dictionary = process.env.JA_ROUTE_DICT || new URL('../docs/.vitepress/data/ja-dict.json', import.meta.url);
test('combined glossary covers chapter paths, foes, raids, farm labels, stages and both plans', {
  skip: !existsSync(dictionary) && 'Set JA_ROUTE_DICT to the isolated F175 glossary before integration'
}, () => {
  const { terms, pokemon } = JSON.parse(readFileSync(dictionary, 'utf8'));
  const { jaRouteTerm, jaRoutePath, jaRaidPlace, jaSpawnPlace } = routeJapanese(source => {
    assert.ok(terms[source], source);
    return terms[source];
  });
  for (const chapter of data('chapters').chapters) {
    jaRouteTerm(chapter.nameZh);
    assert.equal(jaRoutePath(chapter.routeSummaryZh).split(' → ').length, chapter.routeSummaryZh.split(' → ').length);
    for (const branch of chapter.branchPool) if (branch.leaderZh) jaRouteTerm(branch.leaderZh);
  }
  for (const gym of data('win-targets').gyms) jaRouteTerm(gym.name);
  for (const raid of data('mega-guide').chapterRaids) {
    assert.ok(pokemon[raid.megaId]);
    assert.match(jaRaidPlace(raid.placeZh), /・/);
    jaRouteTerm(raid.weatherZh);
  }
  for (const { label } of data('farming-0.6.29').routes) jaRouteTerm(label[0]);
  for (const stage of data('growth-route').stages) jaRouteTerm(stage.titleZh);
  for (const id of ids) assert.ok(pokemon[id], String(id));
  for (const { place, env, roamChapters } of spawns) {
    jaRouteTerm(env);
    const ja = jaSpawnPlace(place);
    if (roamChapters) assert.ok(ja.includes(roamChapters) && ja.includes('15分'));
  }
});
