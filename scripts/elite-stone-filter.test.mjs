import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createStoneFilter } from '../docs/.vitepress/theme/utils/eliteStoneFilter.mjs';

const data = name => JSON.parse(readFileSync(new URL('../docs/.vitepress/data/' + name + '.json', import.meta.url)));
const { stones } = data('mega-guide');
const legendary = new Set(data('mega-raid-challenges').bosses.map(b => b.foeId));
const regular = new Set(data('pokedex-full').list.filter(p => p.cat === 'mega' && !legendary.has(p.id)).map(p => p.id));
const rankMilestones = new Set(stones.filter(t => t.sources.some(s => s.channel === 'milestone' && s.rollUnit === 'rank')).map(t => t.megaId));
const allowed = createStoneFilter(regular, rankMilestones);
const check = (ids, colors, orderIds) => allowed({ ids }, { orderIds, monBuilds: colors.map(s => ({ s })) });

test('compact filter agrees with every color slot in mega-guide without bundling guide data', () => {
  assert.deepEqual(regular, new Set(stones.map(t => t.megaId)));
  assert.equal(regular.size, 42);
  const counts = [0, 0];
  for (const { megaId, sources } of stones) {
    for (const [s, color] of ['normal', 'shiny'].entries()) {
      const guaranteed = sources.some(src => src.rate === 1 && (src.color === color || src.color === 'both') && (
        src.channel === 'story' || src.channel === 'milestone' ||
        (src.channel === 'chapter_raid' && src.rollUnit === 'missingColorWin')
      ));
      assert.equal(check([megaId], [s]), guaranteed, megaId + ' ' + color);
      counts[s] += Number(guaranteed);
    }
  }
  assert.deepEqual(counts, [13, 7]);
  assert.equal(legendary.size, 8);
  for (const id of legendary) for (const color of [0, 1]) assert(check([id], [color]));
});

test('Chapter 86 permits any one normal starter stone, never two, including Charizard X and Y', () => {
  const gifts = stones.filter(t => t.sources.some(s => s.channel === 'story' && s.chapter === 86)).map(t => t.megaId);
  assert.deepEqual(gifts, [70031, 70061, 70062, 70091]);
  for (const id of gifts) {
    assert(check([id, 72481, 73031, 74481], [0, 0, 0, 1]));
    assert(!check([id], [1]));
    for (const other of gifts) if (id !== other) assert(!check([id, other], [0, 0]));
  }
});

test('stone color follows the actual slot and form, including a reordered base and Mega', () => {
  const ids = [72481, 248];
  assert(check(ids, [0, 1]));
  assert(!check(ids, [0, 1], [248, 72481]));
  assert(check(ids, [1, 0], [248, 72481]));
  assert(!allowed({ ids }, {}));
  assert(!check([73031], [1]));
  assert(check([74481, 73761, 71151, 75311, 72821], [1, 1, 1, 1, 1]));
  assert(!check([70651], [0]), 'a guaranteed casino prize slot still needs a random roll');
});
