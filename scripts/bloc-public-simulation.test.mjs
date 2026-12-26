import test from 'node:test';
import assert from 'node:assert/strict';
import data from '../docs/.vitepress/data/bloc-boss.json' with { type: 'json' };
import rules from '../docs/.vitepress/data/box-rules.json' with { type: 'json' };
import { blocPublicRequest, singleFlavors } from '../docs/.vitepress/theme/utils/blocPublicSimulation.mjs';
import { flavors } from '../docs/.vitepress/theme/utils/blocBoxRewards.mjs';
import { prepare, simulate } from '../docs/.vitepress/theme/utils/winRate.mjs';
import { statsOf } from '../docs/.vitepress/theme/utils/winStats.mjs';

const boss = id => data.bosses.find(row => row.bossId === id);

test('all public boss, tier and flavor combinations prepare in the exact guide order', () => {
  assert.equal(data.bosses.length, 16);
  assert.deepEqual(Object.keys(singleFlavors), flavors);
  for (const row of data.bosses) {
    for (const tier of ['r0', 'r5']) {
      const plan = row.plans[tier];
      for (const flavor of [...flavors, 'all']) {
        const request = blocPublicRequest(row, tier, flavor);
        const { team, ...conditions } = request;
        assert.deepEqual(conditions, {
          mode: 'bloc', target: row.bossId, flavor, tier: 0,
          night: false, autoSwitch: true, seed: 23001, runs: 1000
        });
        assert.equal(team.length, 10);
        assert.deepEqual(team.map(m => m.id), plan.ids);
        const model = prepare(request);
        assert.equal(model.steps.length - 1, flavor === 'all' ? 17 : 13);
        for (const [i, m] of team.entries()) {
          const shiny = tier === 'r5';
          const profile = plan.tasteProfiles?.[i];
          assert.equal(m.level, 100);
          assert.equal(m.rank, shiny ? 5 : 0);
          assert.equal(m.shiny, shiny);
          assert.equal(m.shinyBonus, shiny ? data.mechanics.shinyDexMaxPct : 0);
          assert.equal(m.taste, profile?.boost ?? '');
          assert.equal(m.penalty, profile?.penalty ?? '');
          assert.equal(m.tastePct, shiny ? 20 : 0);
          assert.equal(m.penaltyPct, shiny ? 20 : 0);
          assert.deepEqual(m.ban, []);
          // Cross-check the editable simulator percentages against the raw taste scale.
          const up = shiny ? { [profile.boost]: rules.taste.max } : {};
          assert.deepEqual(model.allies[i].stats, statsOf({ ...m, up, h: profile?.penalty }));
        }
      }
    }
  }
});

test('actual form IDs, mixed attackers and the two tier orders survive a JSON round trip', () => {
  const q = JSON.parse(JSON.stringify(blocPublicRequest(boss(214), 'r5', 'def')));
  assert.equal(q.team[0].id, 73841);
  const rayquaza = q.team.find(m => m.id === 384);
  assert.equal(rayquaza.taste, 'spa');
  assert.equal(rayquaza.penalty, 'spd');
  assert.ok(blocPublicRequest(boss(450), 'r5', 'atk').team.some(m => m.id === 73821));
  const bare = blocPublicRequest(boss(143), 'r0', 'spa');
  const trained = blocPublicRequest(boss(143), 'r5', 'spa');
  assert.notDeepEqual(bare.team.map(m => m.id), trained.team.map(m => m.id));
  trained.team.reverse();
  trained.team[0].ban.push('scratch');
  const next = blocPublicRequest(boss(143), 'r5', 'all');
  assert.deepEqual(next.team.map(m => m.id), boss(143).plans.r5.ids);
  assert.ok(next.team.every(m => m.ban.length === 0));
});

test('no date, fallback flavor or inferred dislike when required settings are missing', () => {
  for (const flavor of ['', undefined, 'weekday', '2026-12-20']) {
    assert.equal(blocPublicRequest(boss(317), 'r5', flavor), null);
  }
  assert.equal(blocPublicRequest(boss(317), 'r1', 'atk'), null);
  const row = structuredClone(boss(214));
  const profile = row.plans.r5.tasteProfiles.find(p => p.penalty === 'spd');
  delete profile.penalty;
  assert.equal(blocPublicRequest(row, 'r5', 'all'), null);
  assert.ok(blocPublicRequest(row, 'r0', 'all'));
});

test('the simulator accepts the unmodified public request for weekend and weekday fights', () => {
  for (const [id, tier, flavor, regular, rainbow] of [
    // 0.6.33: the current Hoopa Unbound uses Hyperspace Hole here.
    [317, 'r5', 'all', 31.996, 5],
    [214, 'r0', 'def', 21.99, 3],
    [214, 'r5', 'def', 30, 3]
  ]) {
    const { n, bloc } = simulate(blocPublicRequest(boss(id), tier, flavor));
    assert.deepEqual([n, bloc.blocks, bloc.rainbow], [1000, regular, rainbow]);
  }
});
