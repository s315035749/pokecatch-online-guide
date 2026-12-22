import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { priorityRanking, weeklyChange, matchesPriority } from '../docs/.vitepress/theme/utils/priorityRanking.mjs';

const data = name => JSON.parse(readFileSync(new URL(`../docs/.vitepress/data/${name}.json`, import.meta.url)));
const { groups } = data('marginal-axis');
const { systems } = data('priority-2d');

test('single-mode places follow weekly changes even when the mode scores are all zero', () => {
  const rows = priorityRanking(groups['start/shiny'], { dim: 'res', resSub: 'ug' });
  const losses = rows.filter(row => row.value < 0);
  assert.ok(new Set(losses.map(row => row.rank)).size > 1);
  assert.equal(weeklyChange('ug', losses.find(row => row.item.id === 289).value), '-9.063');
  assert.equal(weeklyChange('bloc', -0.001), '-0.001');
  assert.equal(weeklyChange('candy', 2879566.241), '+2,879,566');
  assert.equal(weeklyChange('bloc', 0), '0');
});

test('a tie spans filtered rows and skips the next place', () => {
  const items = [
    { id: 5, num: 5, nameZh: '火恐龙', combo: 9.01 },
    { id: 6, num: 6, nameZh: '喷火龙', combo: 9.03 },
    { id: 4, num: 4, nameZh: '小火龙', combo: 8.9 }
  ];
  const rows = priorityRanking(items, { dim: 'combo' });
  assert.deepEqual(rows.map(r => [r.item.id, r.rank, r.tied]), [[6, 1, true], [5, 1, true], [4, 3, false]]);
  assert.equal(rows.slice(0, 1)[0].tied, true);
  assert.equal(rows.filter(r => matchesPriority(r.item, ' #004 ', r.item.nameZh))[0].rank, 3);
  assert.ok(matchesPriority(items[2], 'CHar', 'Charmander'));
  assert.ok(matchesPriority(items[2], '小火', 'Charmander'));
});

test('Dex numbers match all forms without treating form IDs as Dex numbers', () => {
  const forms = groups['start/shiny'].filter(item => matchesPriority(item, '#479', item.nameZh));
  assert.equal(forms.length, 6);
  assert.equal(new Set(forms.map(item => item.id)).size, 6);
  assert.ok(forms.every(item => !matchesPriority(item, '47903', item.nameZh)));
});

test('all supplied steps and modes order their actual selected metric and retain every entry', () => {
  function verify(items, settings, metric) {
    const rows = priorityRanking(items, settings);
    assert.deepEqual(rows.map(row => row.metric), items.map(metric).sort((a, b) => b - a));
    for (const [i, row] of rows.entries()) {
      assert.ok(Number.isFinite(row.value));
      const same = i > 0 && row.value === rows[i - 1].value;
      assert.equal(row.rank, same ? rows[i - 1].rank : i + 1);
      assert.equal(row.tied, same || row.value === rows[i + 1]?.value);
    }
  }
  for (const [group, items] of Object.entries(groups)) {
    for (const mode of ['ug', 'bloc', 'candy']) {
      verify(items, { dim: 'res', resSub: mode }, item => item.weekly[mode]);
    }
    for (const dim of ['combo', 'res']) {
      verify(items, { dim, resSub: 'all' }, item => item[dim]);
      if (group.includes('rank')) {
        verify(items, { dim, resSub: 'all', ignoreCost: true }, item => item[dim + 'NoCost']);
      }
    }
  }
  for (const { items } of Object.values(systems)) {
    verify(items, { dim: 'end', endSub: 'all' }, item => item.end);
    for (const mode of ['ug', 'bloc', 'candy', 'elite']) {
      verify(items, { dim: 'end', endSub: mode }, item => item.endDetail[mode]);
    }
  }
});
