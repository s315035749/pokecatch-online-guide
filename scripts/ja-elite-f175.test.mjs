// Static UI checks. No battle, Box or locale data loading is needed here.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseExpression } from '@babel/parser';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';
import { stripTypeScriptTypes } from 'node:module';

const read = file => readFileSync(new URL('../docs/' + file, import.meta.url), 'utf8');
const components = ['BossAuraCalculator', 'BossAuraView', 'EliteBattleReport', 'EliteBoxRankings',
  'EliteBoxResult', 'EliteBoxSettings', 'EliteCoreTeams', 'EliteDexComparison', 'EliteEarningsView',
  'EliteLineup', 'EliteTeamSimulation', 'EliteWinCard', 'LegendBossLookup', 'LegendaryChallengesView'];
const slots = s => (s.match(/\{\w+\}/g) ?? []).sort();
const calls = new Map();
for (const name of components) {
  const filename = name + '.vue';
  const source = read('.vitepress/theme/components/' + filename);
  const { descriptor, errors } = parse(source, { filename });
  assert.deepEqual(errors, [], filename);
  const id = 'ja-elite-' + name;
  const { bindings } = compileScript(descriptor, { id });
  for (const ssr of [false, true]) {
    const result = compileTemplate({ id, filename, ssr, ssrCssVars: [], source: descriptor.template.content,
      compilerOptions: { bindingMetadata: bindings } });
    assert.deepEqual(result.errors, [], filename);
  }
  // Read nested translation calls too (e.g. location inside a formatted sentence).
  for (const m of source.matchAll(/\b(tf?)\(/g)) {
    const where = filename + ' line ' + source.slice(0, m.index).split('\n').length;
    let expr;
    for (let i = source.indexOf(')', m.index); i !== -1; i = source.indexOf(')', i + 1)) {
      try { expr = parseExpression(source.slice(m.index, i + 1), { plugins: ['typescript'] }); break; }
      catch (error) { if (!(error instanceof SyntaxError)) throw error; } // nested call
    }
    assert.ok(expr, where);
    const args = expr.arguments;
    if (args[0].type === 'SpreadElement') {
      assert.ok(['EliteBoxSettings','EliteEarningsView'].includes(name), where);
      assert.equal((source.match(/:\['[^']+','[^']+','[^']+'\]/g) ?? []).length, name === 'EliteBoxSettings' ? 3 : 6, where);
      continue;
    }
    assert.equal(args.length, m[1] === 'tf' ? 4 : 3, where);
    const ja = args.at(-1);
    if (args[0].type === 'StringLiteral') {
      assert.equal(ja.type, 'StringLiteral', where);
      assert.ok(ja.value, where);
      assert.deepEqual(slots(ja.value), slots(args[0].value), where);
      calls.set(args[0].value, ja.value);
    } else if (args[0].type === 'TemplateLiteral') {
      const vars = a => a.expressions.map(x => source.slice(m.index + x.start, m.index + x.end)).sort();
      assert.deepEqual(vars(ja), vars(args[0]), where);
    }
  }
}
assert.equal(calls.get('击败率'), '撃破率');
assert.equal(calls.get('投球 {b} · 实捕 {s}'), '投球 {b}・捕獲成功 {s}');
assert.equal(calls.get('异色首领属性 +15%'), '色違いボスの能力 +15%');
assert.match(calls.get('好友卡图鉴（非亲密度）'), /親密度とは別/);
const lookup = JSON.parse(read('.vitepress/data/legends-lookup.json'));
const moduleText = read('.vitepress/theme/components/LegendBossLookup.vue');
const pools = moduleText.split('const poolJa:')[1].split('};')[0];
for (const boss of [...lookup.progressionBosses, ...lookup.globalBosses]) {
  assert.ok(pools.includes("'" + boss.progressNote + "': '"), boss.progressNote);
}
const jaAura = read('.vitepress/theme/utils/ja-elite.ts');
stripTypeScriptTypes(jaAura);
for (const match of read('.vitepress/theme/utils/bossAuraText.ts').matchAll(/^  (\w+): \{/gm)) {
  assert.ok(jaAura.includes('  ' + match[1] + ': { name: '), match[1]);
}
for (const [page, slug, tag] of [
  ['guide/legendary-challenges', 'elite-challenges-v1-0-1', 'LegendaryChallengesView'],
  ['reference/boss-aura', 'boss-aura', 'BossAuraView'], ['tools/elite-earnings', 'elite-rewards', 'EliteEarningsView']
]) {
  const md = read('ja/' + page + '.md');
  assert.ok(md.includes('{#' + slug + '}') && md.includes('<' + tag + ' />'), page);
}
console.log(components.length + ' components compiled (client and SSR), ' + calls.size + ' labels, all lookup notes and 3 Japanese routes checked.');
