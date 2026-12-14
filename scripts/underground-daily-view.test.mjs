import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const data = JSON.parse(readFileSync(new URL('../docs/.vitepress/data/underground-daily-batches.json', import.meta.url)));
test('published data pins the native build, full daily quota and the Paris reset', () => {
  assert.equal(data.gameVersion, '0.6.232');
  assert.equal(data.build, '5c4243f096');
  assert.equal(data.defaultProfile, 'allRobust');
  assert.equal(data.limits.slots, 4);
  assert.equal(data.limits.maxTrips, 10);
  assert.equal(data.schema, 4);
  assert.equal(data.limits.timeZone, 'Europe/Paris');
  assert.equal(data.limits.dayMinutes, 1440);
  assert.equal(data.limits.capMin, undefined);
  assert.equal(data.limits.budgetMin, undefined);
  assert.equal(data.comparison.pairs, 32);
  assert.ok(data.comparison.ci95[0] <= data.comparison.meanDelta && data.comparison.meanDelta <= data.comparison.ci95[1]);
});

for (const [key, profile] of Object.entries(data.profiles)) {
  test(key + ': each of the 15 first screens yields ten legal body-distinct recommendations', () => {
    assert.equal(profile.holdout.runs, 32);
    assert.equal(profile.teams.length, 10);
    const teams = new Map(profile.teams.map(team => [team.id, team]));
    const firstScreens = new Set();
    const bodies = new Set();
    for (const team of teams.values()) {
      assert.equal(team.ids.length, 3);
      assert.ok(!team.ids.includes(64903), 'the unsupported shiny Fire Genesect candidate must not be published');
      assert.equal(team.bodyIds.length, 3);
      assert.ok(data.themeKeys.includes(team.key));
      assert.equal(team.fromFloor, 150);
      assert.equal(team.holdout.runs, 32);
      for (const body of team.bodyIds) {
        assert.ok(!bodies.has(body));
        bodies.add(body);
      }
    }
    assert.equal(bodies.size, 30);
    for (const route of profile.routes) {
      assert.equal(route.missing.length, 2);
      assert.equal(new Set(route.missing).size, 2);
      assert.ok(route.missing.every(x => data.themeKeys.includes(x)));
      const token = route.missing.slice().sort().join(',');
      assert.ok(!firstScreens.has(token));
      firstScreens.add(token);
      assert.ok(route.observedMaxWallMin >= route.holdoutWallMin);
      assert.ok(route.waves.length <= (key === 'fourWaves' ? 4 : 6));
      assert.equal(route.waves.flat().length, 10);
      assert.equal(new Set(route.waves.flat()).size, 10);
      let forbidden = new Set(route.missing);
      for (const wave of route.waves) {
        assert.ok(wave.length > 0 && wave.length <= 4);
        assert.ok(wave.every(id => teams.has(id)));
        const caveKeys = wave.map(id => teams.get(id).key);
        assert.equal(new Set(caveKeys).size, wave.length);
        assert.ok(caveKeys.every(key => !forbidden.has(key)));
        forbidden = new Set(wave.length === 1 ? [...forbidden, ...caveKeys] : caveKeys);
      }
      assert.ok(route.waves[0].every(id => !route.missing.includes(teams.get(id).key)));
    }
    assert.equal(firstScreens.size, 15);
  });
}
