import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getDailyBosses, parisDay } from './daily-raid-calendar.mjs';

const date = '2026-12-16';
const row = { kanto: 11, johto: 166, hoenn: 269, sinnoh: 402, unova: 617, kalos: 666 };
const regions = Object.keys(row);
const dex = JSON.parse(readFileSync(new URL('../docs/.vitepress/data/pokemon-index.json', import.meta.url)));
const file = { v: 1, day: date, raids: { days: { [date]: row } } };
const load = data => getDailyBosses(date, regions, dex, async () => Response.json(data));

test('Paris calendar changes at local midnight in winter and summer', () => {
  assert.equal(parisDay(new Date('2026-12-15T22:59:59Z')), '2026-12-15');
  assert.equal(parisDay(new Date('2026-12-15T23:00:00Z')), date);
  assert.equal(parisDay(new Date('2026-07-13T21:59:59Z')), '2026-07-13');
  assert.equal(parisDay(new Date('2026-07-13T22:00:00Z')), '2026-07-14');
});

test('takes only the six bosses for the requested day', async () => {
  assert.deepEqual(await load({ ...file, raids: { days: {
    '2026-12-15': { kanto: 41 }, [date]: { ...row, ignored: 100 }
  } } }), row);
});

test('rejects stale, missing and malformed data', async () => {
  for (const bad of [{ ...file, day: '2026-12-15' }, { ...file, v: 2 }, { ...file, raids: {} }]) {
    await assert.rejects(load(bad), /calendar/);
  }
  for (const kalos of [undefined, null, '666', 0, 666.5, 999999]) {
    await assert.rejects(load({ ...file, raids: { days: { [date]: { ...row, kalos } } } }), /kalos/);
  }
  await assert.rejects(getDailyBosses(date, regions, dex, async () => new Response(null, { status: 404 })), /HTTP 404/);
});
