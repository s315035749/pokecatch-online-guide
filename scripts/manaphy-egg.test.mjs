import test from 'node:test';
import assert from 'node:assert/strict';
import dex from '../docs/.vitepress/data/pokedex-full.json' with { type: 'json' };
import { eggColor, secondEgg } from '../shared/manaphy-egg.mjs';

test('Manaphy keeps the first Egg route and adds the second quest once in both languages', () => {
  const card = dex.list.find(row => row.id === 490);
  for (const lang of ['zh','en']) {
    const note = card.acquisition[lang];
    assert.match(note, /70%/);
    assert.match(note, /20.*220.*223.*226/s);
    assert.equal(note.match(/100/g).length, 1);
    assert.ok(note.includes(secondEgg[lang]) && note.includes(eggColor[lang]));
  }
  assert.match(card.acquisition.zh, /上阵.*第二颗.*全是异色.*普通色/s);
  assert.match(card.acquisition.en, /active party.*second.*all your Manaphy are Shiny.*regular/s);
});

test('Phione and other species do not inherit the Manaphy quest', () => {
  for (const lang of ['zh', 'en']) {
    assert.deepEqual(dex.list.filter(row => row.acquisition?.[lang]?.includes(secondEgg[lang])).map(row => row.id), [490]);
  }
});
