import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boxMembers, parseBox, pickBox } from '../docs/.vitepress/theme/utils/box.mjs';
import { createTradeDex, bonusProgress, tiers } from '../docs/.vitepress/theme/utils/shinyTrade.mjs';

const data = name => JSON.parse(readFileSync(new URL(`../docs/.vitepress/data/${name}.json`, import.meta.url)));
const { regions, byId, readShinies, registeredSpecies, rank } = createTradeDex(data('pokedex-full').list, data('pokedex-grid'));
const target = (id, area, known = []) => rank(area, byId.get(id).rarity, new Set(known)).find(p => p.id === id);

test('Box and trade progress credit any Unown or Vivillon once, including multiple forms', () => {
  const mons = [212, 212, 130].map((id, i) => ({ id, level: 100, shiny: i !== 1 }));
  const nine = [152,153,154,155,156,157,158,159,160];
  const letters = Array.from({ length: 27 }, (_, i) => 20101 + i);
  const patterns = Array.from({ length: 19 }, (_, i) => 66601 + i);
  for (const extra of [[], ...letters.map(id => [id]), letters, [201, ...letters]]) {
    const dex = Object.fromEntries([...nine, ...extra].map(id => [id, { shiny: true }]));
    const box = parseBox(JSON.stringify(pickBox({ mons, dex })));
    const known = registeredSpecies(box.shinyDex);
    const expected = extra.length ? 2 : 0;
    assert.equal(bonusProgress(known.size, 94).bonus, expected);
    assert.deepEqual(boxMembers(box).map(m => m.shinyBonus), [expected, 0, 0]);
    assert.equal(!!target(201, 'johto', known), !extra.length);
  }
  for (const forms of [...patterns.map(id => [id]), patterns, [666, ...patterns]]) {
    const known = registeredSpecies(forms);
    assert.deepEqual([...known], [666]);
    assert.ok(!target(666, 'kalos', known));
    const shinyDex = [650,651,652,653,654,655, ...forms];
    assert.equal(boxMembers({ mons: [{ id: 700, shiny: true }], shinyDex })[0].shinyBonus, 2);
  }
});

test('old and current Box histories give identical ordered routes to manual entries in all 18 filters', () => {
  const manual = readShinies('[3,6,11,132,201,351,387,585,666,669]');
  const exported = pickBox({ mons: [{ id: 25, shiny: true, level: 10 }] });
  const shinyDex = [70031,70061,70062,6,11,132,20102,20127,35101,387,58503,66601,66619,66904,
    90025,90225,610,442,151,71501,999999];
  const { format, autoSwitch, mons } = exported;
  for (const input of [{format, autoSwitch, mons, shinyDex}, {...exported, shinyDex}]) {
    const box = parseBox(JSON.stringify(input));
    const known = registeredSpecies(Object.freeze(box.shinyDex));
    assert.deepEqual(known, manual);
    assert.equal(known.has(25), false);
    assert.equal(known.has(11), true);
    for (const {key} of regions) for (const tier of tiers) {
      assert.deepEqual(rank(key, tier, known), rank(key, tier, manual), key + '/' + tier);
    }
  }
});

test('regional denominators, thresholds, eligibility and full Dex', () => {
  assert.deepEqual(regions.map(r => r.total), [146, 94, 125, 91, 138, 66]);
  assert.deepEqual(bonusProgress(14,146), { bonus: 0, next: 15 });
  assert.deepEqual(bonusProgress(15,146), { bonus: 2, next: 30 });
  assert.deepEqual(bonusProgress(66,66), { bonus: 20, next: null });
  assert.ok(regions[0].ids.includes(132));
  for (const { key, ids } of regions) {
    for (const tier of tiers) {
      const choices = rank(key, tier, new Set());
      assert.ok(choices.length);
      assert.equal(rank(key, tier, new Set(ids)).length, 0);
      assert.equal(new Set(choices.map(p => p.id)).size, choices.length);
      for (const pick of choices) {
        const mon = byId.get(pick.id);
        if (mon.id !== mon.num) assert.deepEqual([mon.num, mon.cat, tier], [201, 'unown', 'uncommon']);
        assert.equal(mon.rarity, tier);
        assert.ok(!mon.tradeInfo && mon.id !== 132);
        assert.ok(pick.added.every(id => ids.includes(id)));
      }
    }
  }
});

test('prefer low levels, then rerank by missing entries and stop when done', () => {
  const first = rank('kanto', 'common', new Set())[0];
  assert.deepEqual(first.added, [10,11,12]);
  assert.deepEqual(rank('kanto', 'common', new Set([11]))[0].added, [13,14,15]);
  assert.deepEqual(target(10,'kanto',[12]).steps.map(s => s.id), [10,11]);
  assert.deepEqual(target(11,'kanto').added, [11,12]);
});

test('one branch, no other-region credit, timed items and forms', () => {
  assert.deepEqual(target(265,'hoenn',[266]).added, [265,268,269]);
  assert.deepEqual(target(133,'kanto').added, [133,134]);
  assert.deepEqual(target(133,'johto',[196]).added, [197]);
  const via = target(133,'johto',[196]).steps[1].via;
  assert.equal(via.en, 'Soothe Bell · Night');
  assert.equal(via.zh, '安抚之铃 · 夜晚');
  assert.deepEqual(target(664,'kalos').added, [664,665,666]);
  assert.deepEqual(readShinies('[66603,66615,666,20101,70031,610,442,151,999999]'), new Set([666,201,3]));
  assert.equal(readShinies('{').size,0);
});

test('arrival trade evolution is distinct from using an item later or bringing a partner', () => {
  assert.deepEqual(target(64,'kanto').added, [64,65]);
  assert.ok(target(64,'kanto').steps[1].arrival);
  assert.deepEqual(target(64,'kanto',[65]).added, [64]);
  assert.deepEqual(target(64,'kanto',[64]).added, [65]);
  assert.equal(target(64,'kanto',[64,65]), undefined);
  assert.equal(target(63,'kanto').steps[2].via.en, 'Link Cable');
  assert.match(target(588,'unova').steps[1].via.en, /Shelmet/);
});

test('each automatic evolution adds both missing registrations and sorts ahead of paid item paths', () => {
  for (const id of [64,67,75,93,525,533,708,710]) {
    const { region, rarity } = byId.get(id);
    const options = rank(region, rarity, new Set());
    const arrival = options.find(p => p.id === id);
    assert.deepEqual(arrival.added, [id, id+1]);
    assert.equal(arrival.extra, 0);
    assert.ok(options.slice(0, options.indexOf(arrival)).every(p => p.gain > 2 || p.gain === 2 && !p.extra));
  }
});

test('Unown B through ? share one Uncommon option, independent of the Common A request', () => {
  const missing = regions.find(r => r.key === 'johto').ids.filter(id => id !== 201);
  const options = tier => rank('johto', tier, new Set(missing));
  assert.deepEqual(options('common').map(p => p.id), [201]);
  const uncommon = options('uncommon');
  assert.deepEqual(uncommon.map(p => p.id), [20101]);
  assert.deepEqual(uncommon[0].added, [201]);
  assert.deepEqual(options('rare'), []);
  for (const id of [201,20101,20126,20127]) {
    for (const tier of tiers) assert.deepEqual(rank('johto', tier, registeredSpecies([...missing,id])), []);
  }
});
