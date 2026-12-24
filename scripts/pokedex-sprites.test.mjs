import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FORM_SPRITE_SOURCE, pokemonSpriteUrl, shinySpriteUrl } from '../docs/.vitepress/theme/utils/sprite.ts';

const read = name => JSON.parse(readFileSync(new URL('../docs/.vitepress/data/' + name + '.json', import.meta.url), 'utf8'));
const root = new URL('../docs/public/', import.meta.url);

function sprite(path) {
  const png = readFileSync(new URL(path, root));
  assert.equal(png.toString('hex', 0, 8), '89504e470d0a1a0a', path);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [96, 96], path);
  return png;
}

test('图鉴列表和临时图鉴使用同一形态的本地图标', () => {
  for (const { id, num } of read('pokedex-full').list) {
    const path = pokemonSpriteUrl(id, undefined, '');
    assert.equal(pokemonSpriteUrl(id, num, ''), path, String(id));
    const normal = sprite(path);
    const shiny = sprite(shinySpriteUrl(id, ''));
    assert.ok(!normal.equals(shiny), String(id));
  }
  assert.equal(FORM_SPRITE_SOURCE[49317], '493-fairy');
  assert.equal(FORM_SPRITE_SOURCE[716], '716-active');
  assert.notDeepEqual(sprite(pokemonSpriteUrl(49317, 493, '')), sprite(pokemonSpriteUrl(493, 493, '')));
});

test('基础图鉴与超级进化的异色路径均有图标，查询能切换配色', () => {
  for (let id = 1; id <= 721; id++) sprite(shinySpriteUrl(id, ''));
  for (const { id } of [{ id: 452 }, { id: 716 }, ...read('mega-guide').forms]) {
    const normal = sprite(pokemonSpriteUrl(id, undefined, ''));
    const shiny = sprite(shinySpriteUrl(id, ''));
    assert.ok(!normal.equals(shiny), String(id));
  }
});
