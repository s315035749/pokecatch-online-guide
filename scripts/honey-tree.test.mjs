import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { nextVisits, parisDay } from '../docs/.vitepress/theme/utils/honeyTree.ts';
import { buildHoneyTree } from './build-honey-tree.mjs';
import { encounterPlace, matchesEncounter } from './encounter-location.mjs';
import { createWildDirectory } from './pokedex-habitats.mjs';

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

test('Paris clock changes leave the rotation on the same calendar day', () => {
  for (const date of ['2026-03-29', '2026-10-25']) {
    const day = Date.parse(date) / DAY;
    for (const stamp of ['00:59:59', '01:00:00']) {
      assert.equal(parisDay(new Date(`${date}T${stamp}Z`)), day);
    }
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

const year = new Date(data.firstDay * DAY).getUTCFullYear();
const offline = { skip: !existsSync(engine) };

async function loadGame() {
  const { createEngine } = await import(engine.href);
  const { g } = await createEngine({ autoUpdate: false });
  g.Game.load();
  return g;
}

test('the published schedule matches the game for every day and both languages', offline, async () => {
  const g = await loadGame();
  const built = buildHoneyTree(g, year);
  // The published file can still have the pre-weather schema during migration.
  const { firstDay, days, pool, share, locations } = built;
  assert.deepEqual({ firstDay, days, pool, share }, {
    firstDay: data.firstDay, days: data.days, pool: data.pool, share: data.share
  });
  assert.deepEqual(locations.map(({ allowedWeather, ...loc }) => loc),
    data.locations.map(({ allowedWeather, ...loc }) => loc));
  if (data.pools) assert.deepEqual(built, data);
  if (year === 2026) assert.equal(days.length, 1826);
  const newYear = Date.UTC(year + 1, 0, 1) / DAY;
  const visits = nextVisits(built, newYear - 1);
  assert.equal(visits[0].date, `${year}-12-31`);
  assert.ok(visits.some(v => v.date.startsWith(`${year + 1}-`)));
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
  assert.deepEqual(Array.from(spot.gap), [7, 14]);
  assert.deepEqual(Array.from(spot.rare, group => Array.from(group, key => g.I18N['zh-Hans'][key])),
    [['互动广场'], ['206号道路', '211号道路']]);
  const start = Date.parse(spot.from) / DAY - firstDay;
  for (const group of spot.rare) {
    const names = Array.from(group, key => g.I18N.en[key]);
    let last, count = 0;
    for (let i = Math.max(0, start); i < days.length; i++) {
      const name = locations[days[i]].en;
      if (!names.includes(name)) continue;
      if (last != null) assert.ok(i - last >= spot.gap[0] && i - last <= spot.gap[1]);
      if (start >= 0) assert.equal(name, names[count % names.length]);
      last = i;
      count++;
    }
    assert.ok(count > 1);
  }
});

test('Honey Tree shares use the full active weights, not the local encounter denominator', offline, async () => {
  const g = await loadGame();
  const { pools, pool } = buildHoneyTree(g, year);
  const spot = g.CONFIG.DAILY_SPOTS.find(s => s.honey);
  for (const [mode, total] of [['base', 100], ['sun', 110]]) {
    const expected = { ...spot.pool, ...(mode === 'sun' ? spot.when.sun : {}) };
    const rows = pools[mode];
    assert.deepEqual(Object.fromEntries(rows.map(p => [p.id, p.weight])), expected);
    assert.equal(rows.reduce((n, p) => n + p.weight, 0), total);
    assert.ok(Math.abs(rows.reduce((n, p) => n + p.poolShare, 0) - 100) < 1e-10);
    for (const p of rows) assert.equal(p.poolShare, p.weight * 100 / total);
  }
  assert.deepEqual(pools.base.map(p => ({ id: p.id, percent: p.poolShare })), pool);
  assert.deepEqual(pools.sun.map(p => [p.id, +p.poolShare.toFixed(2)]), [
    [412, 27.27], [415, 22.73], [420, 18.18], [265, 9.09], [42101, 9.09], [190, 7.27], [214, 4.55], [446, 1.82]
  ]);
});

test('only the unlocked, scheduled stop with local daylight sun qualifies for Sunshine Form', offline, async () => {
  const g = await loadGame();
  const spot = g.CONFIG.DAILY_SPOTS.find(s => s.honey);
  const { firstDay, days, locations } = buildHoneyTree(g, year);
  const wild = createWildDirectory(g, JSON.parse(readFileSync(new URL('../docs/.vitepress/data/meta.json', import.meta.url))).types);
  const stops = locations.map((loc, i) => {
    const ci = loc.chapter - 1;
    const step = g.STORY.CHAPTERS[ci].steps.find(s => s.wild && g.I18N.en[s.name] === loc.en);
    const windows = wild({ ...step, ch: ci }, ci).filter(row => row.id === 42101).flatMap(row => row.encounterWindows);
    const day = firstDay + days.indexOf(i);
    const visit = { day, zone: g.Adventure.spotOn(spot, day), sourceKind: 'honey' };
    const local = { ...encounterPlace(g, step, ci), day, spot: visit, phase: 'day', weather: 'sun', unlocked: true };
    assert.equal(visit.zone, step.name);
    assert.equal(windows.length, loc.allowedWeather.day.includes('sun') ? 1 : 0, loc.en);
    return { local, windows };
  });
  const all = stops.flatMap(s => s.windows);
  assert.equal(all.length, 13);
  assert.ok(all.every(w => w.sourceKind === 'honey' && w.dailyZone === w.location));
  const { local, windows: [window] } = stops[0];
  const other = stops.find(s => s.local.chapter === local.chapter && s.local.location !== local.location).local;
  const here = { ...local, weather: 'clear' };
  const elsewhere = { ...other, day: local.day, spot: local.spot };
  assert.ok(!all.some(w => matchesEncounter(w, here) || matchesEncounter(w, elsewhere)));
  for (const phase of ['morning', 'day']) assert.equal(matchesEncounter(window, { ...local, phase }), true);
  for (const change of [{ phase: 'night' }, { unlocked: false }, { day: local.day + 1 },
    { spot: { ...local.spot, zone: other.location } }, { spot: { ...local.spot, sourceKind: 'feebas' } }]) {
    assert.equal(matchesEncounter(window, { ...local, ...change }), false);
  }
  for (const key of ['weather', 'phase', 'spot', 'day', 'unlocked']) {
    assert.equal(matchesEncounter(window, { ...local, [key]: undefined }), null);
  }
});

test('Sunshine Cherrim matches both Pokédex languages and excludes Route 215 and night', offline, async () => {
  const g = await loadGame();
  const { locations, encounterPctByLocation: odds } = buildHoneyTree(g, year);
  const sunny = locations.filter(l => l.allowedWeather.day.includes('sun'));
  assert.equal(sunny.length, 13);
  assert.ok(locations.every(l => !l.allowedWeather.night.includes('sun')));
  const rain = locations.findIndex(l => l.zh === '215号道路');
  assert.deepEqual(locations[rain].allowedWeather.day, ['clear', 'rain', 'fog']);
  assert.ok(odds[rain].base[446] > 0);
  assert.ok(!('sun' in odds[rain]));
  const pct = name => odds[locations.findIndex(l => l.zh === name)].sun[42101].toFixed(3);
  assert.equal(pct('花苑花田'), '1.482');
  assert.equal(pct('210号道路（南）'), '1.298');
  const dex = JSON.parse(readFileSync(new URL('../docs/.vitepress/data/pokedex-full.json', import.meta.url)));
  const form = dex.list.find(p => p.id === 42101);
  for (const [lang, rows, other, marker, weather] of [
    ['zh', form.habitats, 'Ch.84 12号道路', '甜甜蜜树', '大晴天'],
    ['en', form.habitatsEn, 'Ch.84 Route 12', 'Honey Tree', 'Sunny']
  ]) {
    const honey = rows.filter(row => row.includes(marker));
    assert.equal(honey.length, sunny.length);
    for (const loc of sunny) {
      assert.ok(honey.some(row => row.startsWith(`Ch.${loc.chapter} ${loc[lang]}`) && row.includes(weather)), loc.en);
    }
    const wild = rows.filter(row => !row.includes(marker));
    assert.equal(wild.length, 1);
    assert.ok(wild[0].startsWith(other) && wild[0].includes(weather));
  }
});

test('unboosted day examples match active zonePool entries in every season and cloak', offline, async () => {
  const g = await loadGame();
  const { CONFIG, Game, DAYTIME, Adventure } = g;
  const daily = CONFIG.DAILY_SPOTS;
  const spot = daily.find(s => s.honey);
  const { locations, encounterPctByLocation: odds, preview } = buildHoneyTree(g, year);
  assert.deepEqual(preview.seasons, Array.from(DAYTIME.SEASONS, s => s.key));
  assert.equal(preview.phase, 'day');
  assert.equal(preview.boosts, false);
  try {
    DAYTIME.force('day');
    for (const [i, loc] of locations.entries()) {
      const ci = loc.chapter - 1;
      const step = g.STORY.CHAPTERS[ci].steps.find(s => s.wild && g.I18N.en[s.name] === loc.en);
      const scene = { ...step, ch: ci };
      const climate = g.WEATHER.climateOf(scene);
      assert.deepEqual(loc.allowedWeather.day, ['clear', ...Object.keys(climate).filter(k => climate[k] > 0)]);
      CONFIG.DAILY_SPOTS = [{ ...spot, zones: [step.name], rare: undefined }];
      for (const { key } of DAYTIME.SEASONS) {
        DAYTIME.forceSeason(key);
        for (const [mode, weather] of [['base', null], ['sun', 'sun']]) {
          if (weather && !climate.sun) continue;
          const active = Adventure.zonePool({ ...scene, weather }, ci, false, null, true, false);
          const ids = [loc.cloak, 415, 420, 265, 190, 214, 446];
          if (weather) ids.push(42101);
          const expected = Object.fromEntries(ids.map(id => [id, active.find(p => p.on && p.id === id).pct * 100]));
          assert.deepEqual(odds[i][mode], expected, `${loc.en} ${key} ${mode}`);
          const total = active.filter(p => p.on).reduce((n, p) => n + p.w, 0);
          for (const id of ids) {
            const weight = active.find(p => p.on && p.id === id).w;
            assert.ok(Math.abs(odds[i][mode][id] - weight * 100 / total) < 1e-10, `${loc.en} ${mode} #${id}`);
          }
        }
      }
    }
  } finally {
    CONFIG.DAILY_SPOTS = daily;
    DAYTIME.force(null);
    DAYTIME.forceSeason(null);
  }
});

test('preview restores the caller even when the encounter engine throws', offline, async () => {
  const g = await loadGame();
  const { Game, CONFIG, DAYTIME } = g;
  const state = Game.S;
  const daily = CONFIG.DAILY_SPOTS;
  DAYTIME.force('night');
  DAYTIME.forceSeason('winter');
  const clean = () => {
    assert.equal(Game.S, state);
    assert.equal(CONFIG.DAILY_SPOTS, daily);
    assert.equal(DAYTIME.forced, 'night');
    assert.equal(DAYTIME.season(0).key, 'winter');
  };
  const built = buildHoneyTree(g, year);
  clean();
  assert.equal(built.encounterPctByLocation[0].sun[42101].toFixed(3), '1.482');
  const broken = Object.create(g);
  broken.Adventure = { ...g.Adventure, zonePool() {
    assert.notEqual(Game.S, state);
    throw new Error('preview interrupted');
  } };
  assert.throws(() => buildHoneyTree(broken, year), /preview interrupted/);
  clean();
});
