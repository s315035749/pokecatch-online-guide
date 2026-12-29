import test from 'node:test';
import assert from 'node:assert/strict';
import guide from '../docs/.vitepress/data/candy-guide-f43.json' with { type: 'json' };
import { candyBattleInput, candyGuide, candySimulationRequest } from '../docs/.vitepress/theme/utils/candySimulation.mjs';
import { teamSimulation } from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import { simulate, simulateBatch } from '../docs/.vitepress/theme/utils/winRate.mjs';
import { readFileSync } from 'node:fs';
import { verifyGuide } from './import-candy-guide.mjs';
import { fixture, historical } from './candy-guide-fixture.mjs';

const day = { date: '2026-12-25', autoSwitch: true };
const rows = candyGuide(guide);
const old = candyGuide(historical);

test('public entry keeps the published six, their form, build, order and flavor penalties', () => {
  assert.equal(Object.keys(rows).length, 18);
  for (const { type, r5 } of guide.types) {
    const request = candyBattleInput(rows[type], day);
    const link = candySimulationRequest(rows[type], day);
    assert.deepEqual(link, request);
    const { team, ...settings } = request;
    assert.deepEqual(settings, {
      mode: 'candy', target: type, ...day, night: false, fromFloor: 1, runs: 1000, seed: 23001
    });
    assert.equal(team.length, 6);
    assert.deepEqual(team.map(m => m.id), r5.ids);
    assert.deepEqual(teamSimulation({ version: 1, request }).request, request);
    assert.deepEqual(team, r5.team);
    assert.deepEqual(rows[type].daily2, r5.daily2);
    assert.equal(candySimulationRequest(rows[type], { ...day, autoSwitch: false }).autoSwitch, false);
  }
  assert.deepEqual(rows.steel.ids, [250, 485, 643, 383, 647, 73821]);
  assert.equal(rows.steel.daily2.xp, 266679000);
  assert.equal(old.dark.sample.trials, 12);
  assert.equal(old.dark.rewardVersion, '0.6.247');
});

test('public entry keeps the Dark Mega in slot four and returns an editable copy', () => {
  const q = candySimulationRequest(old.dark, { date: '2027-02-17', autoSwitch: false });
  assert.deepEqual(q.team.map(m => m.id), [64601, 286, 382, 73841, 483, 484]);
  assert.deepEqual([q.team[3].taste, q.team[3].penalty], ['spa', 'atk']);
  assert.deepEqual([q.date, q.night, q.autoSwitch], ['2027-02-17', false, false]);
  q.team.reverse();
  q.team[0].ban.push('test');
  const next = candySimulationRequest(old.dark, day);
  assert.equal(next.team[5].id, 484);
  assert.deepEqual(next.team[5].ban, []);
});

test('public entry refuses missing dates, incomplete flavors and missing R5 results', () => {
  for (const date of ['', '2026-02-29', '2026-13-01', '2026-2-1']) {
    assert.equal(candySimulationRequest(old.water, { date }), null);
  }
  const water = historical.types.find(row => row.type === 'water');
  for (const flavors of [undefined, ['辣'], [...water.r5.flavors.slice(0, 5), '?']]) {
    assert.deepEqual(candyGuide({ ...historical, types: [{ ...water, r5: { ...water.r5, flavors } }] }), {});
  }
  assert.deepEqual(candyGuide({ ...historical, types: [{ ...water, r5: undefined }] }), {});
});

test('public entry transfers raw dual flavors, exact percentages, moves and actual switches without recomputing rewards', () => {
  const data = fixture();
  const { grass, water } = candyGuide(data);
  assert.equal(water, undefined);
  assert.equal(grass.historical, false);
  assert.deepEqual(grass.daily2, data.types[0].r5.daily2);
  const q = candySimulationRequest(grass, { date: day.date });
  assert.equal(q.autoSwitch, false);
  assert.equal(q.night, false);
  assert.deepEqual(q.team, grass.team.map(({ sw, n, ...combat }) => combat));
  assert.deepEqual(teamSimulation({ version: 1, request: q }).request, q);
  q.team[0].up.spa = 1;
  q.team[1].ban.pop();
  assert.equal(grass.team[0].up.spa, 8);
  assert.deepEqual(grass.team[1].ban, ['overheat']);
});

test('public entry isolates mismatched models, night, unavailable moves, invalid parties and partial samples', () => {
  const grass = candyGuide(fixture()).grass;
  for (const changes of [{ appSha: '0'.repeat(64) }, { night: true }, { weather: 'rain' }, { fromFloor: 11 },
    { sample: { ...grass.sample, build: 'different' } }]) {
    assert.equal(candySimulationRequest({ ...grass, ...changes }, day), null);
  }
  for (const mutate of [r => r.team[1].ban.push('leaf-storm'), r => { r.team[2] = r.team[1]; r.ids[2] = r.ids[1]; },
    r => { r.team[0].h = 'spa'; }, r => { r.team[4].id = r.ids[4] = 73841; }]) {
    const row = structuredClone(grass);
    mutate(row);
    assert.equal(candySimulationRequest(row, day), null);
  }
  for (const mutate of [r => r.team.pop(), r => r.ids.reverse(), r => delete r.team[1].ban,
    r => delete r.daily2.xp, r => delete r.autoSwitch, r => delete r.sample.days,
    r => { r.reach[95] = 101; }, r => { r.team[0].up = {}; }]) {
    const data = fixture();
    mutate(data.types[0].r5);
    assert.deepEqual(candyGuide(data), {});
  }
});

test('public entry pins the accepted ledger and isolates the historical generators', () => {
  const bytes = readFileSync(new URL('../docs/.vitepress/data/candy-guide-f43.json', import.meta.url));
  assert.equal(verifyGuide(bytes).forms, 46);
  assert.throws(() => verifyGuide(readFileSync(new URL('../docs/.vitepress/data/candy-guide.json', import.meta.url))), /approved/);
  for (const script of ['solve-candy-core', 'reprice-candy-core', 'solve-candy-factory', 'sync-data']) {
    assert.doesNotMatch(readFileSync(new URL('./' + script + '.mjs', import.meta.url), 'utf8'), /candy-guide-f43/);
  }
});

test('public entry limits cross-version estimates to the reviewed export and unchanged lineups', () => {
  for (const change of [g => g.method += '-other', g => g.appSha = 'a'.repeat(64),
    g => g.types[0].r5.source += '-other', g => g.types[0].r5.daily2.rare++, g => g.types.pop()]) {
    const data = structuredClone(guide);
    change(data);
    assert.equal(candySimulationRequest(candyGuide(data).steel, day), null);
  }
  for (const change of [r => r.team.reverse(), r => r.team[0].tastePct--, r => r.team[2].ban.push('overheat'),
    r => r.team[1].shinyBonus--, r => r.type = 'grass', r => r.source += '-other', r => r.night = true]) {
    const { steel } = candyGuide(structuredClone(guide));
    change(steel);
    assert.equal(candySimulationRequest(steel, day), null);
  }
});

// Run new estimates, without treating them as replays of the original days.
test('battle regression for a single climb per compatible public team', () => {
  for (const row of Object.values(rows)) {
    assert.equal(simulateBatch({ ...candySimulationRequest(row, day), runs: 1 }).n, 1);
  }
});

test('the unmodified request runs a 1,000-trial climb to defeat with candy rewards', () => {
  const result = simulate(candySimulationRequest(old.water, day));
  assert.equal(result.n, 1000);
  assert.ok(result.depth.mean > 0);
  assert.ok(result.scheduled.rare > 0 && result.scheduled.xl > 0 && result.scheduled.big > 0);
});
