import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const engine = new URL('../../sim/core/engine.mjs', import.meta.url);
const existing = JSON.parse(readFileSync(new URL('../docs/.vitepress/data/friend-safari.json', import.meta.url), 'utf8'));
const migrated = [222, 280, 296, 297, 322, 375, 425, 525, 597, 607, 613, 614, 669, 705, 714];

test('Friend Safari preserves banner order and updates only the 15 migrated direct encounters', { skip: !existsSync(engine) }, async () => {
  const { createEngine } = await import(engine.href);
  const { buildFriendSafari } = await import('./build-friend-safari.mjs');
  const { g } = await createEngine({autoUpdate:false});
  g.Game.load();
  const days = g.CONFIG.SAFARI_DAYS;
  const daily = g.CONFIG.DAILY_SPOTS;
  const state = g.Game.S;
  g.DAYTIME.force('night');
  const data = buildFriendSafari(g);
  assert.deepEqual(buildFriendSafari(g), data);
  assert.equal(g.CONFIG.SAFARI_DAYS, days);
  assert.equal(g.CONFIG.DAILY_SPOTS, daily);
  assert.equal(g.DAYTIME.forced, 'night');
  assert.equal(g.Game.S, state);

  // Accept either side of the data handoff without trusting the old weather.
  const expected = structuredClone(existing);
  const changed = Object.values(expected.pools).flat().filter(entry => migrated.includes(entry.id));
  assert.equal(changed.length, 23);
  for (const entry of changed) entry.conds = ['storm'];
  assert.deepEqual(data, expected);
  assert.deepEqual(data.cycle, [...days.types]);
  assert.equal(data.cycle.length, 18);
  assert.equal(data.zone, days.zone);

  const route = g.STORY.CHAPTERS[101].steps.find(s => s.kind === 'route' && s.name === days.zone);
  const habitat = g.HABITATS[g.Adventure.habitatKey(route)];
  const direct = new Set(['base', 'day', 'night', 'rain', 'storm', 'sun'].flatMap(key =>
    Object.keys(habitat[key]).filter(id => habitat[key][id] > 0).map(Number)));
  assert.equal(direct.size, 269);
  for (const [type, entries] of Object.entries(data.pools)) {
    const ids = [...direct].filter(id => g.Game.DEX[id].types.includes(type));
    assert.deepEqual(entries.map(e => e.id).sort((a,b) => a-b), ids.sort((a,b) => a-b), type);
    for (const { id, conds } of entries) {
      const weather = ['rain', 'storm', 'sun'].find(key => habitat[key][id] > 0);
      const time = habitat.night[id] === 0 ? 'day' : !habitat.base[id] && habitat.night[id] > 0 ? 'night' : null;
      assert.deepEqual(conds, weather || time ? [weather || time] : undefined, type + ':' + id);
    }
  }
  for (const id of migrated) {
    assert.ok(habitat.storm[id] > 0 && !habitat.rain[id], String(id));
    assert.ok(Object.values(data.pools).flat().some(e => e.id === id && e.conds?.[0] === 'storm'));
  }
  assert.ok(!data.pools.water.some(e => e.id === 284));
  assert.ok(!data.pools.dragon.some(e => e.id === 612));
});
