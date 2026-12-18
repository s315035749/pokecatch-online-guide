import test from 'node:test';
import assert from 'node:assert/strict';
import { createRaidSync } from '../docs/.vitepress/theme/utils/dailyRaids.mjs';

const today = '2026-12-18';
const yesterday = '2026-12-17';
const row = { kanto: 18, johto: 189, hoenn: 284, sinnoh: 469, unova: 528, kalos: 663 };
const old = { ...row, kanto: 52 };
const archive = days => Response.json({ schemaVersion: 1, days });
const live = (date, bosses = row) => Response.json({ v: 1, day: date, raids: { days: { [date]: bosses } } });
const missing = () => new Response(null, { status: 404 });
function page(archiveSource, calendarSource) {
  const state = { clock: Date.parse('2026-12-18T00:00:00Z'), dates: [], records: [], calls: [] };
  const sync = createRaidSync({
    archiveUrl: '/archive', regions: Object.keys(row),
    pokedex: Object.fromEntries([...Object.values(row), 52].map(id => [id, {}])),
    now: () => state.clock,
    onDate: date => state.dates.push(date), onRecords: data => state.records.push(data),
    fetchFile: async (url, options) => {
      state.calls.push({ url, options });
      return (url === '/archive' ? archiveSource : calendarSource)(options.signal);
    }
  });
  return Object.assign(state, sync);
}

test('valid archive wins without contacting the calendar', async () => {
  const p = page(() => archive({ [today]: row }));
  await p.check();
  p.clock += 120_000;
  await p.check();
  assert.equal(p.calls.length, 1);
  assert.deepEqual(p.records[0].days[today], row);
});

test('stale archive: show verified live row alongside history and stop retrying', async () => {
  const p = page(() => archive({ [yesterday]: old }), () => live(today));
  await p.check();
  assert.equal(p.records[0].latestDate, today);
  assert.deepEqual(p.records[0].days, { [yesterday]: old, [today]: row });
  assert.ok(p.calls[1].url.endsWith('/2026-12-18.json'));
  assert.equal(p.calls[1].options.credentials, 'omit');
  assert.equal(p.calls[1].options.referrerPolicy, 'no-referrer');
  p.clock += 120_000;
  await p.check();
  assert.equal(p.calls.length, 2);
});

test('stale calendar and partial archive: keep yesterday until same-day retry succeeds', async () => {
  let ready = false;
  const p = page(() => archive({ [yesterday]: old, [today]: { kanto: 18 } }), () => live(ready ? today : yesterday));
  await p.check();
  assert.deepEqual(p.records[0].days, { [yesterday]: old });
  ready = true;
  p.clock += 59_999;
  await p.check();
  assert.equal(p.calls.length, 2);
  p.clock++;
  await Promise.all([p.check(), p.check()]);
  assert.equal(p.calls.length, 4);
  assert.deepEqual(p.records.at(-1).days[today], row);
});

test('a missing Kalos boss is rejected; a later Pages update recovers without the calendar', async () => {
  let ready = false;
  const p = page(() => archive(ready ? { [today]: row } : { [yesterday]: old }), () => live(today, { ...row, kalos: null }));
  await p.check();
  assert.equal(p.records[0].latestDate, yesterday);
  ready = true;
  p.clock += 60_000;
  await p.check();
  assert.equal(p.calls.length, 3);
  assert.deepEqual(p.records.at(-1).days, { [yesterday]: old, [today]: row });
});

test('archive outage: show live data, then restore history without dropping or refetching today', async () => {
  let restored = false;
  const p = page(() => restored ? archive({ [yesterday]: old }) : missing(), () => live(today));
  await p.check();
  assert.deepEqual(p.records[0].days, { [today]: row });
  restored = true;
  p.clock += 60_000;
  await p.check();
  assert.deepEqual(p.records[1].days, { [today]: row, [yesterday]: old });
  assert.equal(p.calls.length, 3);
});

test('Paris midnight aborts an old request even if a late response ignores cancellation', async () => {
  let resolve;
  const late = new Promise(done => { resolve = done; });
  let first = true;
  const p = page(() => first ? late : archive({ [yesterday]: old }), () => live(today));
  p.clock = Date.parse('2026-12-17T22:59:59Z');
  const before = p.check();
  first = false;
  p.clock += 1000;
  await p.check();
  resolve(archive({ [yesterday]: old }));
  await before;
  assert.ok(p.calls[0].options.signal.aborted);
  assert.deepEqual(p.dates, [yesterday, today]);
  assert.equal(p.records.length, 1);
  assert.equal(p.records[0].latestDate, today);
});

test('Paris midnight resumes checks after a completed day and retains old bosses if offline', async () => {
  let first = true;
  const p = page(() => first ? archive({ [yesterday]: old }) : missing(), missing);
  p.clock = Date.parse('2026-12-17T22:59:59Z');
  await p.check();
  first = false;
  p.clock += 1000;
  await p.check();
  assert.deepEqual(p.dates, [yesterday, today]);
  assert.equal(p.records[1].latestDate, yesterday);
  assert.equal(p.calls.length, 3);
});

test('no data and no connectivity: retry; cancelling an open page suppresses late writes', async () => {
  const p = page(missing, missing);
  await p.check();
  assert.deepEqual(p.records, [null]);
  p.clock += 60_000;
  const request = p.check();
  p.cancel();
  await request;
  assert.equal(p.calls.length, 3);
  assert.deepEqual(p.records, [null]);
});
