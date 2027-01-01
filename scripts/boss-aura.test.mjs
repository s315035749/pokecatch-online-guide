import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { referenceFeatures, verifyReferenceBuild } from './reference-build.mjs';
import { extractNormalCapture } from './mega-rules.mjs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { evaluate, fixed, modes, preset, presets, rules } from '../docs/.vitepress/theme/utils/bossAura.ts';

const row = team => {
  const { hp, damage } = evaluate(team, 'chapter');
  return [fixed(hp), fixed(damage)];
};

test('Rank table uses full precision for the square, including decimal midpoints', () => {
  assert.deepEqual(Array.from({ length: 6 }, (_, r) => row(preset(0, 0, r))), [
    ['1.000','1.000'], ['1.150','1.323'], ['1.323','1.749'],
    ['1.521','2.313'], ['1.749','3.059'], ['2.011','4.046']
  ]);
  assert.deepEqual(presets.map(row), [
    ['1.000','1.000'], ['1.169','1.366'], ['1.169','1.366'],
    ['1.506','2.267'], ['2.011','4.046'], ['1.000','1.000']
  ]);
});

test('Only actual party members count; top slots retain original positions and ties', () => {
  const team = preset(3, 3);
  team[1].enabled = false;
  const result = evaluate(team, 'chapterShiny');
  assert.deepEqual(result.top, [0, 2]);
  assert.equal(result.members.length, 5);
  assert.equal(result.hp, (2 * rules.rankStat ** 5 + 3) / 5);
  assert.deepEqual(evaluate(presets[5], 'chapter').top, []);
  team.forEach(m => { m.enabled = false; });
  assert.deepEqual(evaluate(team, 'legend'), evaluate([], 'legend'));
  assert.equal(evaluate([], 'chapter').hp, 1);
});

test('Separate World Boss phases, event rules and Elite rank scaling', () => {
  const team = preset(3, 3);
  assert.equal(new Set(modes).size, 18);
  for (const mode of modes) {
    const result = evaluate(team, mode, 3);
    if (['legend', 'chapter', 'chapterShiny', 'worldCapture'].includes(mode)) {
      assert.ok(result.active && result.hp > 1);
    } else {
      assert.deepEqual([result.active, result.hp, result.damage, result.top], [false, 1, 1, []], mode);
    }
  }
  for (const mode of ['elite', 'megaElite', 'leagueElite', 'catch']) {
    for (const [i, rank] of [1.4, 2.3, 3.2, 4.1, 5].entries()) {
      assert.ok(evaluate(team, mode, i + 1).members.every(m => m.effectiveRank === (mode === 'catch' ? 1.4 : rank)));
    }
  }
});

// Explicitly opt into the target engine. A frozen shared cache must never be refreshed by tests.
const root = process.env.BOSS_AURA_ENGINE;
test('Official build: cross-check Adventure.rankAura, Game.rankOf, Game.teamMons and Game.fightRank',
  { skip: root ? false : 'Set BOSS_AURA_ENGINE to the isolated build root' }, async t => {
    const files = await Promise.allSettled(['app.js', 'manifest.json'].map(name => readFile(resolve(root, 'cache', name))));
    const failures = files.filter(file => file.status === 'rejected');
    if (failures.length) throw new AggregateError(failures.map(file => file.reason), 'Cannot read isolated engine');
    const [src, metadata] = files.map(file => file.value);
    const reference = verifyReferenceBuild(src, JSON.parse(metadata));
    const { separateNormalCapture } = referenceFeatures(reference);
    if (reference.build === rules.build || reference.version === rules.version) {
      assert.deepEqual([reference.version, reference.build], [rules.version, rules.build]);
    }
    const { createEngine } = await import(pathToFileURL(resolve(root, 'sim/core/engine.mjs')).href);
    const { g, manifest } = await createEngine({ autoUpdate: false });
    const { Game: G, Adventure: A, CONFIG: c } = g;
    G.load();
    assert.equal(manifest.build, reference.build);
    assert.ok(manifest.appUrl.endsWith('/app.' + reference.sha256.slice(0, 10) + '.js'));
    assert.deepEqual([c.VERSION, c.MAX_LEVEL, c.UNDERGROUND.RANK_MAX, c.UNDERGROUND.RANK_STAT, c.LEGEND_ZONE.AURA, c.ELITE.OVER],
      [reference.version, rules.levelCap, rules.maxRank, rules.rankStat, rules.exponent, rules.over]);
    // Verify the actual entry point: earlier builds award a throw at Elite I.
    if (separateNormalCapture) {
      assert.equal(g.MegaRaid.nextStep(73821), 7);
      assert.match(String(A.startZone), /([\w$]+)=([\w$]+)===7;if\(\1&&\(\2=1\).*?elite:\2,.*?\1\?\{mcap:!0\}/);
      const capture = extractNormalCapture(src.toString(), c);
      assert.equal(capture.rate, rules.normalCaptureChance);
      if (c.MEGA_RAID.PITY) assert.deepEqual(capture.pity, {
        firstBoostThrow: 251, increment: .001, separateColors: true
      });
    } else {
      assert.equal(g.MegaRaid.nextStep(73821), 1);
      assert.doesNotMatch(String(A.startZone), /\bmcap\b/);
      assert.equal(g.LegendZones.eliteReward(1, 73821), 'capture');
    }
    assert.equal(c.ELITE.CHROMA.CATCH, rules.normalCaptureChance);
    const kyogre = g.LegendZones.eliteKnobs(73821, 73821, 1, false);
    const revisedKyogre = ['85caf67db8', 'e2057e16bb', '2211e63b0a', '89eb0ac82c', 'ab134b0fa7'].includes(reference.build);
    const adjusted = ['facbf5cb7b', '8d943327fc'].includes(reference.build);
    const expected = adjusted ? rules.primalKyogre : revisedKyogre ? { hp: 3.9, power: .64 } : { hp: 4.5, power: .71 };
    // The Elite calculation retains its unrounded product, independent of the map values.
    assert.ok(Math.abs(kyogre.hp - expected.hp) < 1e-12);
    assert.equal(kyogre.power, expected.power);
    if (revisedKyogre) {
      const zone = g.LegendZones.get(73821);
      assert.deepEqual([zone.hp, zone.power], [expected.hp, expected.power]);
      assert.deepEqual({ ...zone.weatherDamage }, { water: 1.1, fire: .9, grass: .75 });
    }
    if (['89eb0ac82c', 'ab134b0fa7'].includes(reference.build)) {
      assert.deepEqual([c.ELITE.BASE.hp, c.ELITE.BASE.power], [6, 1]);
      for (const tier of c.ELITE.TIERS) {
        assert.deepEqual({ ...g.LegendZones.eliteKnobs(73821, 73821, tier, false) }, { hp: 6 * .65, power: .64 });
      }
      assert.deepEqual({ ...g.LegendZones.eliteKnobs(73821, 73821, 5, true) },
        { hp: 6 * .65 * .8, power: .64 * .96 });
    }
    const r5 = preset(6, 0);
    for (const mode of separateNormalCapture ? ['catch', 'megaElite'] : ['megaElite']) {
      const battle = evaluate(r5, mode, 1);
      assert.deepEqual([battle.hp * kyogre.hp, battle.damage * kyogre.power], [kyogre.hp, kyogre.power]);
    }
    const gyarados = Object.entries(g.MegaChapters.RAIDS).find(([, raid]) => raid.mega === 71301 || g.FORMS.baseOf(raid.mega) === 130);
    assert.ok(gyarados, 'Missing Mega Gyarados chapter');
    const knobs = g.MegaChapters.knobs(gyarados[1].key ?? gyarados[0]);
    assert.ok(knobs.hp > 0 && knobs.power > 0);
    const actualAura = A.rankAura(r5);
    for (const mode of ['chapter', 'chapterShiny']) {
      const battle = evaluate(r5, mode);
      assert.deepEqual([battle.hp * knobs.hp, battle.damage * knobs.power], [knobs.hp * actualAura, knobs.power * actualAura ** 2]);
    }
    // Feed individual nodes into the original battle initializer. The entry
    // above maps Normal Capture to the same Elite I node as the first tier.
    for (const input of [r5, preset(0, 6), preset(3, 3)]) {
      const state = G.freshState();
      state.mons = input.map((m, i) => ({ ...G.makeMon(i + 1, 100), ...m, uid: 'slot-' + i }));
      state.team = state.mons.map(m => m.uid);
      G.sandbox(state, () => {
        const check = (mode, id, elite = 0, chroma = 0) => {
          const node = { type: 'static', id, zone: id, level: c.MAX_LEVEL, elite, chroma, shiny: !!chroma };
          Object.assign(A.state, { nodes: [node], node: 0, battle: null });
          assert.ok(A.step().some(e => e.type === 'battleStart'), mode);
          const { enemies, hpPower, power } = A.state.battle;
          const base = elite ? g.LegendZones.eliteKnobs(id, id, elite, !!chroma) : g.LegendZones.knobs(id, id);
          const result = evaluate(input, mode, elite);
          assert.equal(enemies[0].aura ?? 1, result.aura, mode);
          assert.equal(hpPower, base.hp * result.hp, mode);
          assert.equal(power, base.power * result.damage, mode);
        };
        check('legend', 382);
        check('worldCapture', 493);
        if (separateNormalCapture) check('catch', 73821, 1);
        check('shinyChallenge', 382, 5, 1);
        check('shinyChallenge', 73821, 5, 2);
        for (const tier of c.ELITE.TIERS) {
          check('elite', 382, tier);
          check('megaElite', 73821, tier);
        }
      });
    }
    const team = preset(3, 3).map((m, i) => ({ ...G.makeMon(i + 1, 100), ...m, uid: 'member-' + i }));
    const save = G.freshState();
    save.mons = team;
    let count = 0;
    G.sandbox(save, () => {
      team[0].hp = 0;
      const party = Array.from(G.teamMons([team[0].uid, 'missing', team[4].uid]));
      assert.equal(party.length, 2);
      assert.equal(party[0].hp, 0);
      assert.ok(A.rankAura(party) > 1);
      const world = g.LegendZones.get(493);
      assert.deepEqual([world.wb, world.hp, world.power], [true, 3.9, adjusted ? .48 : .8]);
      function compare(input) {
        const selected = input.filter(m => m.enabled);
        const value = evaluate(input, 'legend');
        const actual = A.rankAura(selected);
        assert.equal(value.hp, actual);
        assert.equal(value.damage, actual ** 2);
        count++;
      }
      compare(party);
      compare([]);
      for (const input of presets) compare(input);
      for (let r = 0; r <= 5; r++) compare(preset(0, 0, r));
      for (let size = 1; size <= 6; size++) {
        for (let bits = 0; bits < 2 ** size; bits++) {
          for (let level = 1; level <= 101; level++) {
            const input = team.slice(0, size).map((m, i) => ({ ...m, shiny: !!(bits & (1 << i)), level: i ? Math.max(1, 101 - level) : level, rank: (level + i) % 6 }));
            compare(input);
          }
        }
      }
      for (const shiny of [false, true]) for (const rank of [-1, 0, 1, 2, 3, 3.75, 4, 5, 6]) {
        const mon = { ...team[0], rank, shiny };
        for (let level = 1; level <= 100; level++) compare([{ ...mon, level }]);
        assert.equal(evaluate([mon], 'chapter').members[0].effectiveRank, G.rankOf(mon));
        for (const mode of ['catch', 'elite', 'megaElite', 'leagueElite', 'shinyChallenge']) for (let tier = 1; tier <= 5; tier++) {
          G.S.adv = mode === 'leagueElite' ? { league: { tier } } : { zone: { elite: mode === 'catch' ? 1 : mode === 'shinyChallenge' ? 5 : tier } };
          const result = evaluate([mon], mode, tier).members[0];
          assert.equal(result.effectiveRank, G.fightRank(mon));
          assert.equal(G.fightRank({ ...mon, foe: true }), G.rankOf(mon));
          assert.equal(result.stat, c.UNDERGROUND.RANK_STAT ** G.fightRank(mon));
        }
      }
    });
    t.diagnostic('Engine ' + manifest.build + ', SHA-256 ' + reference.sha256 + ', aura comparisons: ' + count);
  });
