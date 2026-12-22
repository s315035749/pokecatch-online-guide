import test from 'node:test';
import assert from 'node:assert/strict';
import guide from '../docs/.vitepress/data/candy-guide.json' with { type: 'json' };
import { candySimulationRequest } from '../docs/.vitepress/theme/utils/candySimulation.mjs';
import { simulate, simulateBatch } from '../docs/.vitepress/theme/utils/winRate.mjs';

const day = { date: '2026-12-25', night: false, autoSwitch: true };
const row = type => guide.types.find(item => item.type === type);

test('all public teams keep their exact order and build, and can start the factory', () => {
  assert.equal(guide.types.length, 18);
  for (const item of guide.types) for (const tier of ['r0', 'r5']) {
    const high = tier === 'r5';
    const { team, ...settings } = candySimulationRequest(item, tier, day);
    assert.deepEqual(settings, {
      mode: 'candy', target: item.type, ...day, fromFloor: 1, runs: 1000, seed: 23001
    });
    assert.equal(team.length, 6);
    assert.deepEqual(team.map(m => m.id), item[tier].ids);
    for (const [i, m] of team.entries()) {
      assert.deepEqual([m.level, m.shiny, m.rank, m.shinyBonus, m.ban], [100, high, high ? 5 : 0, high ? 20 : 0, []]);
      if (!high) assert.equal(m.taste, '');
      else {
        assert.equal(m.taste, { 辣: 'atk', 涩: 'spa' }[item.r5.flavors[i]]);
        assert.deepEqual([m.tastePct, m.penaltyPct], [20, 20]);
        assert.equal(m.penalty, [384, 48701].includes(m.id) ? 'spd' : m.taste === 'atk' ? 'spa' : 'atk');
      }
    }
    assert.equal(simulateBatch({ ...settings, team, runs: 1 }).n, 1);
  }
});

test('Dark R5 uses the published Mega in slot four and an independent, editable request', () => {
  const settings = { date: '2027-02-17', night: true, autoSwitch: false };
  const q = candySimulationRequest(row('dark'), 'r5', settings);
  assert.deepEqual(q.team.map(m => m.id), [64601, 286, 382, 73841, 483, 484]);
  assert.deepEqual([q.team[3].taste, q.team[3].penalty], ['spa', 'atk']);
  assert.deepEqual([q.date, q.night, q.autoSwitch], ['2027-02-17', true, false]);
  q.team.reverse();
  q.team[0].ban.push('test');
  const next = candySimulationRequest(row('dark'), 'r5', day);
  assert.equal(next.team[5].id, 484);
  assert.deepEqual(next.team[5].ban, []);
});

test('a missing date or incomplete R5 flavor does not fall back to a different simulation', () => {
  const water = row('water');
  for (const date of ['', '2026-02-29', '2026-13-01', '2026-2-1']) {
    assert.equal(candySimulationRequest(water, 'r0', { ...day, date }), null);
  }
  for (const flavors of [undefined, ['辣'], [...water.r5.flavors.slice(0, 5), '?']]) {
    assert.equal(candySimulationRequest({ ...water, r5: { ...water.r5, flavors } }, 'r5', day), null);
  }
});

test('the unmodified request runs a 1,000-trial climb to defeat with candy rewards', () => {
  const result = simulate(candySimulationRequest(row('water'), 'r5', day));
  assert.equal(result.n, 1000);
  assert.ok(result.depth.mean > 0);
  assert.ok(result.scheduled.rare > 0 && result.scheduled.xl > 0 && result.scheduled.big > 0);
});
