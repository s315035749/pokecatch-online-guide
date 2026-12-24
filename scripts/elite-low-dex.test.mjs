import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { withDexRelease } from '../shared/capture-dex-101.mjs';
import { withLowDex, lowDexMemberMatch } from '../docs/.vitepress/theme/utils/eliteLowDex.mjs';
import { elitePublicRequest } from '../docs/.vitepress/theme/utils/elitePublicSimulation.mjs';
import { teamSimulation } from '../docs/.vitepress/theme/utils/teamSimulation.mjs';

const data = key => JSON.parse(readFileSync(new URL('../docs/.vitepress/data/' + key + '.json', import.meta.url)));
const { shiny } = withDexRelease(data('capture-union-v1'), data('capture-dex-101'));
const variants = id => withLowDex(shiny[id].squads, id).flatMap(s => s.variants).filter(v => v.lowDex);

test('append three Hoopa builds and two Groudon builds without replacing, duplicating or mutating archive rows', () => {
  for (const [id, count, builds] of [[720, 39, 3], [73831, 25, 2]]) {
    const source = shiny[id].squads, old = structuredClone(source);
    const merged = withLowDex(source, id);
    assert.equal(merged.length, count);
    assert.equal(new Set(merged.map(s => s.compKey)).size, count);
    assert.equal(variants(id).length, builds);
    for (const [i, s] of old.entries()) {
      const bound = v => ({ ...v, orderIds: v.orderIds ?? s.ids });
      assert.deepEqual(merged[i].variants.filter(v => !v.lowDex).map(bound), s.variants.map(bound));
    }
    assert.deepEqual(source, old);
    assert.deepEqual(withLowDex(merged, id), merged);
  }
  assert.equal(withLowDex(shiny[150].squads, 150), shiny[150].squads);
  assert.ok(lowDexMemberMatch(720, '坦克臭鼬', String));
  assert.ok(lowDexMemberMatch(720, 'skuntank', id => id === 435 ? 'Skuntank' : ''));
});

test('same day request reaches the simulator for each measured rate, including exact partial flavors', () => {
  const expected = [
    [720, 91.75, [72481,248,553,461,560,435], [10,10,10,10,10,10], [16,16,16,16,16,16], 352709],
    [720, 88.78, [72481,248,553,461,560,435], [10,10,10,10,10,10], [16,16,16,16,16,0], 352389],
    [720, 85.11, [72481,248,553,461,560,435], [10,10,6,10,6,10], [16,16,16,16,16,16], 327483],
    [73831, 97.96, [279,226,70801,382,365,272], [8,8,10,0,8,8], [0,12,16,16,12,16], 458107],
    [73831, 87.95, [226,70801,279,365,272,80], [0,10,10,10,10,10], [16,16,16,16,16,16], 322176]
  ];
  for (const [id, rate, order, bonus, blocks, cost] of expected) {
    const v = variants(id).find(b => b.winRate === rate);
    assert.equal(v.costScore, cost);
    const { request } = v.lowDex;
    assert.deepEqual(teamSimulation({ version: 1, request }).request, request);
    const { team, ...stage } = request;
    assert.deepEqual(stage, { mode: 'elite', target: id, encounter: 'chroma', tier: 0, seed: id === 720 ? 43000001 : 33000001,
      runs: 10000, night: false, autoSwitch: true });
    assert.deepEqual(team.map(m => m.id), order);
    assert.deepEqual(team.map(m => m.shinyBonus), bonus);
    assert.deepEqual(team.map(m => m.shiny), bonus.map(Boolean));
    assert.ok(team.every(m => m.rank === 5 && m.level === 100 && m.ban.length === 0));
    const flavor = id === 720 ? 'atk' : 'spa';
    assert.deepEqual(team.map(m => m.up?.[flavor] ?? 0), blocks.map(b => b === 16 ? 25 : b === 12 ? 21.0377 : 0));
  }
});

test('same Slowbro slots retain both the historical night entry and the independent day entry', () => {
  const row = withLowDex(shiny[73831].squads, 73831).find(s => s.compKey === '80,226,272,279,365,70801');
  const [old, added] = row.variants;
  assert.notEqual(old.variantIdx, added.variantIdx);
  assert.deepEqual([old.winRate, old.dexCheck.wins, added.winRate], [92, 871, 87.95]);
  const night = elitePublicRequest({ id: 73831, tier: 0, encounter: 'chroma' }, old.orderIds, old.monBuilds);
  assert.equal(night.night, true);
  assert.deepEqual(night.team, added.lowDex.request.team);
});
