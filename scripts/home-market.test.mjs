import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as source from '../shared/trade-market.mjs';
import { HOUR, countdown, marketWindow, watchMarketClock } from '../docs/.vitepress/theme/utils/homeMarket.mjs';

const at = iso => marketWindow(Date.parse(iso), source);

test('golden override is not daily; a normal rush is not a golden hour', () => {
  const golden = Date.parse('2026-12-19T15:00Z');
  const read = time => marketWindow(time, source).current;
  assert.equal(read(golden - 1).isGolden, false);
  assert.equal(read(golden).isGolden, true);
  assert.equal(read(golden + HOUR - 1).isGolden, true);
  assert.equal(read(golden + HOUR).isGolden, false);
  const nextDay = read(golden + 24 * HOUR);
  assert.deepEqual([nextDay.index, nextDay.acceptMultiplier, nextDay.speedMultiplier, nextDay.isGolden], [2, 2, 1.6, false]);
  const rush = read(golden + 48 * HOUR);
  assert.deepEqual([rush.index, rush.isGolden], [3, false]);
});

test('exact boundaries, all four levels and nearest busy and rush hours across midnight', () => {
  const m = at('2026-12-19T23:59:59.999Z');
  const next = m.current.endsAtMs;
  assert.equal(next, Date.parse('2026-12-20T00:00Z'));
  assert.equal(m.future.length, 24);
  assert.equal(m.future.map(x => x.index).join(''), '101111110101231201121011');
  assert.equal(m.busy.startsAtMs, Date.parse('2026-12-20T12:00Z'));
  assert.equal(m.rush.startsAtMs, Date.parse('2026-12-20T13:00Z'));
  assert.deepEqual(at('2026-12-20T00:00Z').current, m.future[0]);
  assert.equal(countdown(next, next - 1), '00:00:01');
  assert.equal(countdown(next, next - HOUR), '01:00:00');
  assert.equal(countdown(next, next + HOUR), '00:00:00');
  assert.equal(countdown(m.future.at(-1).startsAtMs, m.current.startsAtMs), '24:00:00');
});

test('missing rules, stale hours or invalid multipliers never supply a default or a partial forecast', () => {
  const now = Date.parse('2026-12-20T00:01Z');
  const first = source.getTradeMarket(now);
  for (const provider of [null, {}, { ...source, TRADE_MARKET_TIERS: [] }, { ...source, TRADE_MARKET_BUILD: 'old' },
    { ...source, getTradeMarket: () => { throw Error('missing rules'); } },
    { ...source, getTradeMarket: () => source.getTradeMarket(now - HOUR) },
    { ...source, getTradeMarket: () => ({ ...first, index: -1 }) },
    { ...source, getTradeMarket: () => ({ ...first, speedMultiplier: NaN }) }]) {
    assert.equal(marketWindow(now, provider), null);
  }
  const gap = marketWindow(now, { ...source, getTradeMarket: () => first });
  assert.equal(gap.current.index, 1);
  assert.deepEqual(gap.future, []);
  assert.equal(gap.busy, undefined);
  assert.equal(gap.rush, undefined);
});

test('hourly updates use wall time after tab suspension, bfcache restore and clock correction', () => {
  const win = new EventTarget();
  const doc = new EventTarget();
  let ms = Date.parse('2026-12-20T12:59:59.940Z');
  const jobs = new Map();
  let id = 0;
  win.setTimeout = (fn, delay) => { jobs.set(++id, { fn, delay }); return id; };
  win.clearTimeout = key => jobs.delete(key);
  const levels = [];
  const stop = watchMarketClock(win, doc, time => levels.push(marketWindow(time, source)?.current.index), () => ms);
  assert.equal(jobs.get(id).delay, 60);
  ms += 60;
  jobs.get(id).fn();
  doc.hidden = true;
  doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(jobs.size, 0);
  ms += 12 * HOUR;
  doc.hidden = false;
  doc.dispatchEvent(new Event('visibilitychange'));
  ms = Date.parse('2026-12-20T01:00Z');
  win.dispatchEvent(new Event('pageshow'));
  ms = Date.parse('2026-12-20T12:00Z');
  win.dispatchEvent(new Event('focus'));
  assert.deepEqual(levels, [2, 3, at('2026-12-21T01:00Z').current.index, 0, 2]);
  assert.equal(jobs.size, 1);
  stop();
  win.dispatchEvent(new Event('pageshow'));
  assert.equal(jobs.size, 0);
});

// Run only when the isolated official build is supplied. Never update the shared cache.
if (process.env.HOME_MARKET_CACHE || process.env.HOME_MARKET_ENGINE) {
  test('shared market and next 24 hours agree with the verified 0.6.311, 0.6.313 or 0.6.32 WorldTrade', async () => {
    const { HOME_MARKET_CACHE: cacheDir, HOME_MARKET_ENGINE: engine } = process.env;
    assert.ok(cacheDir && engine, 'Set both the isolated cache and the engine path');
    const manifest = JSON.parse(readFileSync(join(cacheDir, 'manifest.json'), 'utf8'));
    const { verifyReferenceBuild } = await import('./reference-build.mjs');
    const ref = verifyReferenceBuild(readFileSync(join(cacheDir, 'app.js')), manifest);
    assert.ok(['3d4b31f6fd', '9e78ef7b17', 'd26d21e3d6'].includes(ref.build));
    assert.equal(manifest.build, ref.build);
    assert.equal(manifest.appUrl, `https://pokecatch-online.app/bundle/app.${ref.sha256.slice(0, 10)}.js`);
    const { createEngine } = await import(pathToFileURL(engine).href);
    const { g } = await createEngine({ cacheDir, autoUpdate: false });
    const { WorldTrade: trade, CONFIG: { WORLD_TRADE: rules } } = g;
    const start = Date.parse('2026-12-18T00:00Z');
    for (let at = start; at < start + 195 * 24 * HOUR; at += HOUR) {
      const m = marketWindow(at, source);
      for (const instant of [at, at + HOUR - 1]) {
        const slot = source.getTradeMarket(instant);
        assert.equal(slot.index, trade.moodLevel(instant));
        assert.equal(slot.acceptMultiplier, trade.mood(instant));
        assert.equal(slot.speedMultiplier, trade.speed(instant));
        assert.equal(slot.isGolden, rules.SHINY_GOLDEN.includes(new Date(instant).toISOString().slice(0, 13)));
        assert.equal(slot.remainingMs, at + HOUR - instant);
      }
      assert.equal(m.current.endsAtMs, at + HOUR);
      assert.equal(m.future.length, 24);
      for (const [i, slot] of m.future.entries()) {
        const instant = at + (i + 1) * HOUR;
        assert.equal(slot.startsAtMs, instant);
        assert.equal(slot.index, trade.moodLevel(instant));
      }
    }
  });
}
