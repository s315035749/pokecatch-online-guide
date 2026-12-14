import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { nextVisits, parisDay } from '../docs/.vitepress/theme/utils/honeyTree.ts';
import { buildHoneyTree } from './build-honey-tree.mjs';

const data = JSON.parse(readFileSync(new URL('../docs/.vitepress/data/honey-tree.json', import.meta.url)));
const engine = new URL('../../sim/core/engine.mjs', import.meta.url);
const DAY = 86_400_000;

test('Paris midnight falls at different UTC hours in winter and summer', () => {
  for (const midnight of ['2026-12-12T23:00:00Z', '2026-07-12T22:00:00Z']) {
    const stamp = Date.parse(midnight);
    const day = Math.floor(stamp / DAY) + 1;
    assert.equal(parisDay(new Date(stamp - 1)), day - 1);
    assert.equal(parisDay(new Date(stamp)), day);
  }
});

test('each route appears once at its earliest date, including today, with no rollover at expiry', () => {
  const { firstDay, days, locations } = data;
  assert.equal(locations.length, 14);
  assert.equal(data.share, 0.15);
  assert.equal(data.pool.reduce((sum, p) => sum + p.percent, 0), 100);
  assert.equal(data.pool.find(p => p.id === 446).percent, 2);
  assert.deepEqual(locations.filter(l => l.cloak === 41201).map(l => l.zh), ['206号道路', '211号道路']);
  assert.deepEqual(locations.filter(l => l.cloak === 41202).map(l => l.zh), ['互动广场']);
  assert.equal(locations.filter(l => l.cloak === 412).length, 11);
  const start = Math.floor(days.length / 2);
  const visits = nextVisits(data, firstDay + start);
  assert.equal(visits.length, locations.length);
  assert.equal(visits[0].today, true);
  assert.equal(visits.filter(v => v.today).length, 1);
  assert.equal(new Set(visits.map(v => v.zh)).size, locations.length);
  for (const [i, visit] of visits.entries()) {
    if (i) assert.ok(visits[i - 1].date < visit.date);
    const location = locations.findIndex(l => l.en === visit.en);
    assert.equal(Date.parse(visit.date) / DAY, firstDay + days.indexOf(location, start));
  }
  assert.deepEqual(nextVisits(data, firstDay - 1), []);
  assert.equal(nextVisits(data, firstDay + days.length - 1).length, 1);
  assert.deepEqual(nextVisits(data, firstDay + days.length), []);
});

test('the published schedule matches the game for every day and both languages', { skip: !existsSync(engine) }, async () => {
  const { createEngine } = await import(engine.href);
  const { g } = await createEngine({ autoUpdate: false });
  g.Game.load();
  const year = new Date(data.firstDay * DAY).getUTCFullYear();
  assert.deepEqual(buildHoneyTree(g, year), data);
  const spot = g.CONFIG.DAILY_SPOTS.find(s => s.honey);
  for (const [offset, index] of data.days.entries()) {
    const key = g.Adventure.spotOn(spot, data.firstDay + offset);
    const loc = data.locations[index];
    assert.equal(loc.zh, g.I18N['zh-Hans'][key]);
    assert.equal(loc.en, g.I18N.en[key]);
    const step = g.STORY.CHAPTERS[loc.chapter - 1].steps.find(s => s.name === key && s.wild);
    assert.ok(step);
    assert.equal(loc.cloak, g.Adventure.capeOf(412, step));
  }
});
