import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const archive = JSON.parse(readFileSync(new URL('../docs/.vitepress/data/farming-0.6.29.json', import.meta.url)));
const { routes, preLeagues, rules, source } = archive;

test('Farming keeps the measured source and pre-clear sample boundaries', () => {
  assert.deepEqual([source.version, source.build], ['0.6.29', '921f27e475']);
  assert.deepEqual(['exp', 'gold', 'soul'].map(kind => routes.filter(r => r.kind === kind).length), [85, 46, 21]);
  assert.equal(preLeagues.length, 6);
  for (const row of preLeagues) {
    assert.deepEqual(row.available, ['standard', 'offline']);
    for (const mode of row.available) assert.equal(row[mode].n, 10);
  }
});

// The archive rounds expected drops to five decimal places.
function close(actual, expected, id) {
  assert.ok(Math.abs(actual - expected) <= 0.0000051, id + ' ' + actual + ' vs ' + expected);
}

for (const mode of ['standard', 'fast', 'offline']) {
  test('Farming replay of wallet gold, resale and eligible rolls / ' + mode, () => {
    let berryRows = 0;
    for (const row of routes) {
      const m = row[mode];
      assert.ok(m.n > 0);
      assert.equal(m.seeds.length, m.n, row.id);
      close(m.total.mean, m.direct.mean + m.sales, row.id);
      if (row.kind === 'gold' && m.odds > 0 && m.towns > 0) {
        berryRows++;
        close(m.berryExpected.mean, m.odds * m.towns, row.id);
      }
      if (row.kind === 'soul') close(m.soulExpected.mean, rules.soul.rate * m.rolls, row.id);
    }
    assert.equal(berryRows, 26);
  });
}
