import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parisDay } from '../docs/.vitepress/theme/utils/honeyTree.ts';
import { legendaryRaidSchedule, raidCountdown } from '../docs/.vitepress/theme/utils/legendaryRaidSchedule.ts';

const { legendRaids: bosses, mechanics: { firstRaidDate } } = JSON.parse(
  readFileSync(new URL('../docs/.vitepress/data/mega-guide.json', import.meta.url), 'utf8')
);
const firstCycle = [
  ['2026-12-15', 73821], ['2026-12-22', 77191], ['2026-12-29', 71502], ['2027-01-05', 73841],
  ['2027-01-12', 73811], ['2027-01-19', 73831], ['2027-01-26', 71501], ['2027-02-02', 73801]
];
const at = instant => legendaryRaidSchedule(bosses, firstRaidDate, parisDay(new Date(instant)));
const pairs = schedule => schedule.weeks.map(({ date, boss }) => [date, boss.foeId]);

test('the client anchor is not a playable Tuesday; the initial window matches the preview across New Year', () => {
  assert.deepEqual(bosses.map(b => b.foeId), [71501, 73801, 73821, 77191, 71502, 73841, 73811, 73831]);
  for (const instant of ['2026-11-20T12:00Z', '2026-12-01T12:00Z', '2026-12-08T12:00Z', '2026-12-14T22:59:59.999Z']) {
    const next = at(instant);
    assert.equal(next.active, false);
    assert.equal(next.deadline, Date.parse('2026-12-14T23:00Z'));
    assert.deepEqual(pairs(next), firstCycle);
  }
});

test('Tuesday opens at Paris midnight, Wednesday switches immediately to the next boss', () => {
  const open = Date.parse('2026-12-14T23:00Z');
  const end = Date.parse('2026-12-15T23:00Z');
  for (const instant of [open, open + 1, end - 1]) {
    const current = at(instant);
    assert.equal(current.active, true);
    assert.equal(current.deadline, end);
    assert.deepEqual(pairs(current), firstCycle);
  }
  const next = at(end);
  assert.equal(next.active, false);
  assert.equal(next.deadline, Date.parse('2026-12-21T23:00Z'));
  assert.deepEqual(pairs(next), [...firstCycle.slice(1), ['2027-02-09', 73821]]);
  assert.deepEqual(pairs(at(next.deadline)), pairs(next));
  assert.equal(at(next.deadline).active, true);
});

test('all eight positions rotate without reordering over two cycles, including 2027-02-09', () => {
  const ids = firstCycle.map(([, id]) => id);
  for (let w = 0; w < 16; w++) {
    const noon = Date.UTC(2026, 11, 15 + 7 * w, 12);
    const current = at(noon);
    assert.equal(current.active, true);
    assert.deepEqual(pairs(current), ids.map((_, i) => [
      new Date(noon + i * 7 * 86400000).toISOString().slice(0, 10), ids[(w + i) % 8]
    ]));
  }
});

test('spring and autumn weeks use the destination Paris offset for the countdown and both boundaries', () => {
  for (const [previous, start, end, hours] of [
    ['2027-03-22T23:00Z', '2027-03-29T22:00Z', '2027-03-30T22:00Z', 167],
    ['2027-10-25T22:00Z', '2027-11-01T23:00Z', '2027-11-02T23:00Z', 169]
  ]) {
    const open = Date.parse(start);
    const close = Date.parse(end);
    const previousEnd = at(previous).deadline;
    assert.equal(open - Date.parse(previous), hours * 3600000);
    assert.equal(at(previousEnd).deadline, open);
    assert.equal(at(open - 1).active, false);
    assert.equal(at(open).active, true);
    assert.equal(at(open).deadline, close);
    assert.equal(at(close - 1).active, true);
    assert.equal(at(close).active, false);
    assert.equal(at(close).weeks[0].boss.foeId, at(open).weeks[1].boss.foeId);
    assert.deepEqual(raidCountdown(open, previousEnd), hours === 167
      ? { days: 5, time: '23:00:00' } : { days: 6, time: '01:00:00' });
  }
});

test('the timer rounds up the final fraction of a second and never goes negative', () => {
  assert.deepEqual(raidCountdown(86400000, 0), { days: 1, time: '00:00:00' });
  assert.deepEqual(raidCountdown(1000, 999), { days: 0, time: '00:00:01' });
  assert.deepEqual(raidCountdown(1000, 1001), { days: 0, time: '00:00:00' });
});
