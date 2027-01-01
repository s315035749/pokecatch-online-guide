// Static regression for the authenticated 0.6.401 projection. No battle loop or live event.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { verifyReferenceBuild } from './reference-build.mjs';
import { extractNormalCapture } from './mega-rules.mjs';

const file = path => new URL(path, import.meta.url);
const json = path => JSON.parse(readFileSync(file(path)));
const dex = json('../docs/.vitepress/data/pokedex-full.json');
const builds = {
  '0.6.401': ['facbf5cb7b', '95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336'],
  '0.6.41': ['8d943327fc', 'b24eef46296f786b553799317c35bab96ca95d9cb3f69efde312d363ecf2bde9']
};
const current = builds[dex.dexRules?.version];
const ids = new Map(dex.list.map(p => [p.id, p]));
const index = json('../docs/.vitepress/data/pokemon-index.json');
const available = existsSync(file('../../cache/app.js'));
const capture = json('../docs/.vitepress/data/mega-guide.json').mechanics.normalCapture;

test('0.6.401 dex and index agree on all forms and revised stats', { skip: !current }, () => {
  assert.equal(dex.dexRules.build, current[0]);
  assert.equal(ids.size, 910);
  for (const [id, p] of ids) {
    assert.deepEqual([index[id].nameZh, index[id].nameEn, index[id].bst], [p.nameZh, p.nameEn, p.bst], String(id));
  }
  assert.equal(json('../docs/.vitepress/data/en-dict.json').terms.皮卡丘, 'Pikachu');
  assert.equal(index[49307].formZh, '毒');
  assert.equal(index[49312].formZh, '岩石');
  assert.equal(index[72001].nameZh, '解放胡帕');
  assert.deepEqual([184, 289, 308, 660].map(id => ids.get(id).stats.atk), [90, 100, 100, 95]);
  assert.equal(ids.get(289).stats.spa, 60);
  assert.equal(ids.get(289).stats.spe, 60);
  assert.deepEqual([287, 288, 289].map(id => ids.get(id).rarity), ['uncommon', 'uncommon', 'rare']);
  for (const [id, label, power] of [[716, '大地掌控', 130], [486, '捏碎', 120], [498, '高温重压', 80]]) {
    assert.equal(ids.get(id).topMoves.find(m => m.nameZh === label)?.power, power);
  }
});

test('variable power labels keep the original move rankings and distinguish user from target HP', { skip: !current }, () => {
  const { powerNotes } = dex;
  assert.equal(Object.keys(powerNotes).length, 11);
  assert.equal(ids.get(129).topMoves.find(move => move.nameZh === '抓狂').power, 40);
  for (const [name, value] of [['抓狂', '20–200'], ['起死回生', '20–200'], ['捏碎', '≤120'], ['喷火', '≤150'], ['喷水', '≤150']]) {
    assert.equal(powerNotes[name].label, value);
  }
  assert.match(powerNotes.捏碎.zh, /对手 HP/);
  assert.match(powerNotes.喷火.en, /user HP/);
  assert.match(powerNotes.硬撑.ja, /やけど/);
  assert.equal(dex.list.filter(p => p.topMoves.some(m => powerNotes[m.nameZh])).length, 55);
});

test('0.6.401 Arceus has separate regular and weekly Shiny sources', { skip: !current }, () => {
  const forms = dex.list.filter(p => p.num === 493);
  assert.equal(forms.length, 18);
  for (const p of forms) {
    const { shinyUnlock, elite } = p.legendInfo;
    assert.equal(p.rarity, 'supreme');
    assert.equal(p.catchPct, 1);
    assert.equal(elite, '-');
    assert.deepEqual([shinyUnlock.kind, shinyUnlock.formId, shinyUnlock.requiredStage], ['worldBoss', p.id, 5]);
    assert.match(shinyUnlock.zh, /地下通道.*18.*第二盾.*前四阶.*每球 1%.*每届限一只/);
    assert.match(shinyUnlock.en, /Underground.*18.*second shield.*Supreme Gem.*1% per ball/);
    const note = p.id === 493 ? p.acquisition.zh : p.formNote;
    assert.match(note, /普通色本体.*消耗石板.*异色不能用石板/);
  }
});

if (current && available) {
  const { createEngine } = await import('../../sim/core/engine.mjs');
  const { g, manifest } = await createEngine({ autoUpdate: false, indexStoryForSimulation: false });
  g.Game.load();
  const app = readFileSync(file('../../cache/app.js'), 'utf8');
  assert.equal(verifyReferenceBuild(app, manifest).sha256, current[1]);
  test('Mega throws 249, 250, 251 and cap use separate per-boss counters', () => {
    assert.deepEqual(extractNormalCapture(app, g.CONFIG), capture);
    for (const id of g.MegaRaid.BOSSES) {
      for (const [tries, expected] of [[0, .01], [248, .01], [249, .01], [250, .011], [251, .012], [1238, .999], [1239, 1], [1240, 1]]) {
        for (const group of ['mc', 'cx']) {
          const state = { elite: { [id]: { [group]: { tries } } } };
          g.Game.sandbox(state, () => {
            assert.ok(Math.abs(g.MegaRaid.odds(id, group === 'cx') - expected) < 1e-12);
            assert.equal(g.MegaRaid.odds(id, group !== 'cx'), .01);
            assert.equal(g.MegaRaid.odds(g.MegaRaid.BOSSES.find(other => other !== id), group === 'cx'), .01);
          });
        }
      }
    }
    const mutated = app.replace(/\.MegaRaid\.odds\(([\w$]+\.zone),!0\)/, '.MegaRaid.odds($1)');
    assert.notEqual(mutated, app);
    assert.throws(() => extractNormalCapture(mutated, g.CONFIG), /missing or ambiguous shiny throw/);
  });
  test('learnAll uses the exact Mega, trim or base ID', () => {
    const level = (id, move) => g.Game.learnAllOf({ id }).find(([, key]) => key === move)?.[0];
    assert.deepEqual([6, 70061, 70062].map(id => level(id, 'dragon-claw')), [44, 48, undefined]);
    assert.equal(level(676, 'double-edge'), 85);
    for (let id = 67601; id <= 67609; id++) assert.equal(level(id, 'double-edge'), undefined);
    assert.equal(level(73831, 'heat-crash'), 66);
    assert.equal(level(716, 'geomancy'), 65);
    assert.equal(g.Game.movePower('geomancy', { id: 716 }), 130);
    assert.equal(g.Game.powerLabel('reversal'), '20–200');
  });
}
