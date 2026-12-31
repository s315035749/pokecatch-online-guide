import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createGuideTranslator } from '../docs/.vitepress/theme/utils/ja-guide.mjs';
import { tradeConditionJa } from '../docs/.vitepress/theme/utils/ja-growth.mjs';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const data = name => JSON.parse(read('docs/.vitepress/data/' + name + '.json'));
const ja = createGuideTranslator(data('ja-dict'), term => assert.fail('Missing term: ' + term));
const sync = read('scripts/sync-data.mjs');

test('Inkay and Malamar show the same flip requirement in both directions and in all three evolution tables', () => {
  // Exercise the two level formatters without running sync or loading the game.
  const source = sync.slice(sync.indexOf('const formatEvoCond ='), sync.indexOf('const evosRaw ='));
  const [zh, en] = runInNewContext(source + '\n[formatEvoCond, formatEvoCondEn]', {
    g: { CONFIG: { FLIP_EVOLUTIONS: { 687: true }, TIME_EVOLUTIONS: {} } }
  });
  const edge = { fromId: 686, toId: 687, level: 30 };
  const { list } = data('pokedex-full');
  const forward = list.find(p => p.id === 686).evoTo.find(e => e.id === 687);
  const reverse = list.find(p => p.id === 687).evoFrom;
  assert.equal(reverse.id, 686);
  for (const e of [forward, reverse]) {
    assert.equal(e.cond, zh(edge));
    assert.equal(e.condEn, en(edge));
  }
  for (const format of [zh, en]) assert.equal(format({ fromId: 281, toId: 282, level: 30 }), 'Lv.30');
  for (const [prefix, condition, evolve] of [
    ['', forward.cond, '进化'], ['en/', forward.condEn, 'Evolve'], ['ja/', ja(forward.cond), '進化']
  ]) {
    const rows = read('docs/' + prefix + 'reference/evolutions.md').split(/\r?\n/);
    const matches = rows.filter(row => row.includes('(#686)') && row.includes('(#687)'));
    assert.equal(matches.length, 1);
    assert.ok(matches[0].endsWith('| ' + condition + ' |'), matches[0]);
    assert.match(condition, /^Lv\.30\+ · .*↻/);
    assert.ok(condition.includes(evolve));
  }
  assert.equal(tradeConditionJa(forward.cond), ja(forward.cond).replace(' · ', '・'));
});

test('the rare pachinko group ends with a 3% Rowap Berry and still totals 16%', () => {
  const rows = data('casino').pachinko.holeDrops;
  const rare = rows.find(row => row.tierEn.startsWith('Rare '));
  assert.equal(rare.tierEn, 'Rare (16.0%)');
  for (const [items, name] of [[rare.items, '雾莲果'], [rare.itemsEn, 'Rowap Berry'], [ja(rare.items), 'レンブのみ']]) {
    assert.ok(items.endsWith(name + ' (3%)'), items);
    assert.deepEqual([...items.matchAll(/(\d+)%/g)].map(m => Number(m[1])), [4, 3, 3, 3, 3]);
  }
  for (const line of [rare.items, rare.itemsEn]) assert.ok(sync.includes(line), line);
});
