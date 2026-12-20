import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { referenceFeatures } from './reference-build.mjs';
import { tradeInfoFor } from './reference-special.mjs';
import { buildDexSearch } from '../docs/.vitepress/theme/utils/pokedexSearch.ts';

const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const output = name => read('../docs/.vitepress/data/' + name + '.json');

test('Mega 分类查询只选超级形态，物种查询仍展开对应进化链', () => {
  const { list } = output('pokedex-full');
  const search = buildDexSearch(list, output('pokedex-grid'));
  const megaIds = new Set(output('mega-guide').forms.map(form => form.id));
  for (const term of [' Mega ', 'mEgA', '超级进化']) {
    assert.deepEqual(search(term, () => true).ids, megaIds);
  }
  for (const term of ['小火龙', 'Charmander']) {
    const { ids } = search(term, () => false);
    for (const id of [4, 5, 6, 70061, 70062]) assert.ok(ids.has(id));
  }
});

test('全量同步不能把历史求解成果改标为当前引擎版本', () => {
  const current = output('mega-guide');
  const inputs = {
    leagues: 'leagues_top10', chapters: 'chapters_guide', farming: 'farming_guide',
    priority: 'priority_guide', 'type-tiers': 'type_tiers', snowball: 'snowball_plan',
    'legends-lookup': 'legends_top10_global'
  };
  for (const [name, input] of Object.entries(inputs)) {
    const produced = output(name);
    if (produced.gameVersion !== current.gameVersion && produced.build !== current.build) continue;
    const raw = read('../../data/rankings/' + input + '.json');
    assert.equal(produced.gameVersion, raw.gameVersion, name + ' version');
    assert.equal(produced.build, raw.build, name + ' build');
  }
});

test('两页的推币机参数必须来自当前构建，章节保底须按逐次失败概率核算', () => {
  const guide = output('mega-guide');
  const push = guide.mechanics.coinPusher;
  assert.deepEqual(output('casino').coinPusher, push);
  // This suite also runs with published data alone. Check the exact pair against the trade source.
  const { worldTrade } = tradeInfoFor(guide.gameVersion, guide.build);
  assert.deepEqual([worldTrade.sourceVersion, worldTrade.build], [guide.gameVersion, guide.build]);
  const { pusherSkyEvery } = referenceFeatures({ version: guide.gameVersion, build: guide.build, sha256: worldTrade.sha256 });
  const modern = pusherSkyEvery === 50;
  assert.deepEqual(push.binWidths, modern ? [24, 80, 64, 80, 24] : [30, 66, 80, 66, 30]);
  assert.deepEqual([push.skyEvery, push.eligibleThreshold, push.resetOn, push.awardOn], [pusherSkyEvery, 3300, 'display', 'prizeSlot']);
  const raids = guide.chapterRaids.filter(raid => raid.dropPolicy === 'perColor');
  assert.equal(raids.length, 9);
  const curves = modern
    ? [['normal', 30, 223, 0.035], ['shiny', 10, 106, 0.04]]
    : [['normal', 31, 127, 0.04], ['shiny', 6, 102, 0.04]];
  for (const raid of raids) {
    for (const [color, start, end, firstRate] of curves) {
      const curve = raid.pity[color];
      const rows = curve.rows;
      assert.equal(rows.length, end);
      assert.equal(curve.guarantee, end);
      assert.equal(rows[start - 2].rate, 0.03);
      assert.ok(Math.abs(rows[start - 1].rate - firstRate) < 1e-10);
      assert.equal(rows.at(-1).rate, 1);
      assert.ok(rows.at(-2).rate < 1);
      const expected = rows.reduceRight((next, row) => 1 + (1 - row.rate) * next, 0);
      assert.ok(Math.abs(expected - curve.expectedWins) < 1e-8);
    }
  }
});
