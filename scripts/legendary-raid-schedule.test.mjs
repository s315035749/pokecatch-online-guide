import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createLegendaryRaidSync, officialBoss, raidCountdown, raidGroup, raidWindow } from '../docs/.vitepress/theme/utils/legendaryRaidSchedule.ts';

const load = name => JSON.parse(readFileSync(new URL('../docs/.vitepress/data/' + name + '.json', import.meta.url), 'utf8'));
const { legendRaids: raids } = load('mega-guide');
const windowAt = stamp => raidWindow(Date.parse(stamp));
const fri = {
  v: 1, day: '2026-12-18', mega: { week: '2026-12-15', boss: 73821 },
  megaNext: { week: '2026-12-22', boss: 73801 }
};
const tue = {
  v: 1, day: '2026-12-22', mega: { week: '2026-12-22', boss: 73831 },
  megaNext: { week: '2026-12-29', boss: 71502 }
};
const ok = data => ({ ok: true, json: async () => data });

test('each announced member opens the full poster in game order for both calendar slots', () => {
  const directory = [...raids].reverse();
  for (const [file, field] of [[fri, 'megaNext'], [tue, 'mega']]) {
    const period = windowAt(file.day + 'T12:00Z');
    for (const poster of [[71501, 71502], [77191], [73801, 73811], [73821, 73831, 73841]]) {
      for (const id of poster) {
        const entry = { week: period.week, boss: String(id), bosses: [77191, 123] };
        const current = { ...file, [field]: entry };
        const marker = officialBoss(current, period, directory);
        assert.deepEqual(raidGroup(marker, directory).map(r => r.foeId), poster);
        assert.equal(officialBoss(current, period, directory.filter(r => r.foeId !== poster[0])), null);
      }
    }
  }
  assert.deepEqual(raidGroup(null, raids), []);
  assert.equal(officialBoss({ ...tue, mega: { ...tue.mega, boss: 999 } }, windowAt(tue.day + 'T12:00Z'),
    [...raids, { foeId: 999 }]), null);
});

test('the Paris day itself can be 23 or 25 hours while the Tuesday window stays 24 hours', () => {
  for (const [day, hours, hour] of [['2027-03-28', 23, '06:00'], ['2027-10-31', 25, '07:00']]) {
    const period = windowAt(day + 'T12:00Z');
    assert.equal(period.expires - period.starts, hours * 3600000);
    assert.equal(period.beijingStart, hour);
    assert.equal(raidWindow(period.deadline).deadline - period.deadline, 86400000);
  }
});

test('Wednesday through Monday: use only the next Paris Tuesday announcement, including across New Year', () => {
  for (const date of ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04']) {
    const period = windowAt(date + 'T12:00Z');
    assert.equal(period.week, '2027-01-05');
    assert.equal(period.active, false);
    assert.equal(period.deadline, Date.parse('2027-01-04T23:00Z'));
    const announced = { week: period.week, boss: '73841' };
    assert.equal(officialBoss({ v: 1, day: date, megaNext: announced }, period, raids), 73841);
    assert.equal(officialBoss({ v: 1, day: date, mega: announced }, period, raids), null);
  }
  const period = windowAt('2026-12-18T00:32Z');
  assert.equal(officialBoss(fri, period, [...raids].reverse()), 73801);
});

test('Paris Tuesday uses only the current event and switches at both midnights', () => {
  const open = Date.parse('2026-12-21T23:00Z');
  const close = Date.parse('2026-12-22T23:00Z');
  assert.equal(raidWindow(open - 1).active, false);
  assert.equal(raidWindow(open - 1).deadline, open);
  for (const instant of [open, close - 1]) {
    const period = raidWindow(instant);
    assert.equal(period.active, true);
    assert.equal(period.deadline, close);
    assert.equal(officialBoss(tue, period, raids), 73831);
    assert.equal(officialBoss({ ...tue, mega: null, megaNext: tue.mega }, period, raids), null);
    assert.equal(officialBoss({ ...tue, mega: { week: '2026-12-15', boss: 73801 } }, period, raids), null);
  }
  assert.equal(raidWindow(close).active, false);
  assert.equal(raidWindow(close).week, '2026-12-29');
  assert.equal(officialBoss(tue, raidWindow(close), raids), null);
});

test('no fallback when the calendar schema, date, week or boss is invalid', () => {
  const period = windowAt('2026-12-18T00:32Z');
  for (const file of [null, {}, { ...fri, v: 2 }, { ...fri, day: '2026-12-17' }, { ...fri, day: '2026-12-19' },
    { ...fri, megaNext: null }, { ...fri, megaNext: fri.mega }, { ...fri, megaNext: { week: '2026-12-29', boss: 73801 } }]) {
    assert.equal(officialBoss(file, period, raids), null);
  }
  for (const boss of [undefined, 0, -1, 1, 73801.1, 999999, true, null, [], [73801], ' 73801', '73801a', '73801.0', '0x12049']) {
    assert.equal(officialBoss({ ...fri, megaNext: { week: period.week, boss } }, period, raids), null);
  }
});

test('spring and autumn use Paris calendar midnight and the matching Beijing start/end', () => {
  for (const [before, open, end, hour, days, time] of [
    ['2027-03-23T23:00Z', '2027-03-29T22:00Z', '2027-03-30T22:00Z', '06:00', 5, '23:00:00'],
    ['2027-10-26T22:00Z', '2027-11-01T23:00Z', '2027-11-02T23:00Z', '07:00', 6, '01:00:00']
  ]) {
    const period = windowAt(before);
    assert.equal(period.deadline, Date.parse(open));
    assert.deepEqual(raidCountdown(period.deadline, Date.parse(before)), { days, time });
    assert.equal(period.beijingStart, hour);
    assert.equal(period.beijingEnd, hour);
    assert.equal(windowAt(open).active, true);
    assert.equal(windowAt(open).deadline, Date.parse(end));
    assert.equal(windowAt(end).active, false);
    assert.deepEqual(raidCountdown(Date.parse(end), Date.parse(end) - 1), { days: 0, time: '00:00:01' });
  }
});

test('no credentials, only today’s public JSON; failures clear the announcement and later recover', async () => {
  let now = Date.parse('2026-12-18T07:00Z');
  const calls = [], published = [];
  const results = [ok(fri), { ok: false }, new Error('network'), { ok: true, json() { throw Error('not JSON'); } }, ok(fri)];
  const sync = createLegendaryRaidSync(raids, id => published.push(id), async (url, opts) => {
    calls.push([url, opts]);
    const response = results.shift();
    if (response instanceof Error) throw response;
    return response;
  }, () => now);
  await sync.check();
  assert.equal(calls.length, 1);
  assert.match(calls[0][0], /^https:\/\/qglircqqrtgdvxawisoz\.supabase\.co\/storage\/v1\/object\/public\/day\/2026-12-18\.json$/);
  for (const [key, value] of Object.entries({ credentials: 'omit', cache: 'no-store', redirect: 'error', referrerPolicy: 'no-referrer' })) {
    assert.equal(calls[0][1][key], value);
  }
  assert.equal(published.at(-1), 73801);
  await sync.check();
  assert.equal(calls.length, 1);
  now += 15 * 60_000;
  for (const expected of [null, null, null, 73801]) {
    await sync.check();
    assert.equal(published.at(-1), expected);
    now += 60_000;
  }
  sync.stop();
});

test('midnight invalidates an outstanding request even if the transport ignores cancellation', async () => {
  let now = Date.parse('2026-12-21T22:59:59Z');
  let resolveOld;
  const events = [];
  const sync = createLegendaryRaidSync(raids, (id, period) => events.push([id, period.day]),
    url => url.endsWith('21.json') ? new Promise(resolve => { resolveOld = resolve; }) : Promise.resolve(ok(tue)), () => now);
  const slow = sync.check();
  now += 1000;
  await sync.check();
  resolveOld(ok({ ...fri, day: '2026-12-21' }));
  await slow;
  assert.deepEqual(events, [[null, '2026-12-21'], [null, '2026-12-22'], [73831, '2026-12-22']]);
  now += 86400000;
  await sync.check();
  assert.deepEqual(events.at(-1), [null, '2026-12-23']);
  sync.stop();
});

test('recommendations are separate from the schedule and contain twelve known Pokémon per boss', () => {
  const { version, build, tips } = load('official-mega-raid-tips');
  const dex = load('pokemon-index');
  assert.equal(version, '0.6.26');
  assert.equal(build, '289ea66b06');
  assert.equal(Object.keys(tips).length, 8);
  assert.equal(raids.length, 8);
  for (const raid of raids) {
    assert.ok(!('previewDate' in raid));
    assert.equal(raid.officialTips.length, 12);
    assert.equal(new Set(raid.officialTips.map(m => m.id)).size, 12);
    assert.ok(raid.officialTips.every(m => m.nameZh && m.nameEn && dex[m.id]));
    // Preserve the archived schedule-independent 0.6.26 fixture checks.
    const picks = tips[raid.foeId];
    assert.equal(picks.length, 12);
    assert.equal(new Set(picks).size, 12);
    assert.ok(picks.every(id => dex[id]?.nameZh && dex[id].nameEn));
  }
});
