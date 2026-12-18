import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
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
    const src = readFileSync(resolve(root, 'cache/app.js'));
    const sha = createHash('sha256').update(src).digest('hex');
    assert.equal(sha, 'a81aa0cb634356f4add01c70aa1139d6d1aab2d91e9c1815d44a2a0dcea20dca');
    const { createEngine } = await import(pathToFileURL(resolve(root, 'sim/core/engine.mjs')).href);
    const { g, manifest } = await createEngine({ autoUpdate: false });
    const { Game: G, Adventure: A, CONFIG: c } = g;
    G.load();
    assert.equal(manifest.build, rules.build);
    assert.ok(manifest.appUrl.endsWith('/app.' + sha.slice(0, 10) + '.js'));
    assert.deepEqual([c.VERSION, c.MAX_LEVEL, c.UNDERGROUND.RANK_MAX, c.UNDERGROUND.RANK_STAT, c.LEGEND_ZONE.AURA, c.ELITE.OVER],
      [rules.version, rules.levelCap, rules.maxRank, rules.rankStat, rules.exponent, rules.over]);
    // The independent capture is not a new set of boss stats. Compare the
    // official coefficients separately from the multipliers shown by the UI.
    const kyogre = g.LegendZones.eliteKnobs(73821, 73821, 1, false);
    assert.deepEqual([kyogre.hp, kyogre.power], [4.5, .71]);
    const r5 = preset(6, 0);
    for (const mode of ['catch', 'megaElite']) {
      const battle = evaluate(r5, mode, 1);
      assert.deepEqual([battle.hp * kyogre.hp, battle.damage * kyogre.power], [4.5, .71]);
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
      assert.deepEqual([world.wb, world.hp, world.power], [true, 3.9, .8]);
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
          assert.equal(result.stat, c.UNDERGROUND.RANK_STAT ** G.fightRank(mon));
        }
      }
    });
    t.diagnostic('Engine ' + manifest.build + ', SHA-256 ' + sha + ', aura comparisons: ' + count);
  });
