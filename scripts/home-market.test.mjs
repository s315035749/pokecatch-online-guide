import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as source from '../shared/trade-market.mjs';
import { HOUR, countdown, marketWindow, watchMarketClock } from '../docs/.vitepress/theme/utils/homeMarket.mjs';

const at = iso => marketWindow(Date.parse(iso), source);

// Exercise the same reader with the verified 0.6.33 snapshot, independently
// of which snapshot has been promoted for the market guide.
async function loadMarket033() {
  const reader = new URL('../shared/trade-market.mjs?home-test=033', import.meta.url);
  const fixture = new URL('./reference-trade-033.json', import.meta.url);
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL === reader.href && specifier === './trade-market-data.json') {
        return { url: fixture.href, shortCircuit: true };
      }
      return next(specifier, context);
    }
  });
  try { return await import(reader.href); } finally { hook.deregister(); }
}
const market033 = await loadMarket033();

test('0.6.33 snapshot supplies the current hour, next 24 slots and one-off golden hour', () => {
  const t = Date.parse('2026-12-19T14:59:59.999Z');
  const window = marketWindow(t, market033);
  assert.ok(window, 'the verified 0.6.33 market must be available');
  assert.equal(window.current.version, '0.6.33');
  assert.equal(window.current.build, '85caf67db8');
  assert.equal(window.current.remainingMs, 1);
  assert.equal(window.future.length, 24);
  assert.equal(window.future[0].isGolden, true);
  assert.deepEqual(window.future[0], marketWindow(t + 1, market033).current);
  assert.equal(window.future.filter(slot => slot.isGolden).length, 1);
  assert.equal(marketWindow(t + 1 + 24 * HOUR, market033).current.isGolden, false);
  const midnight = marketWindow(Date.parse('2026-12-19T23:59:59.999Z'), market033);
  assert.equal(midnight.future.map(slot => slot.index).join(''), '101111110101231201121011');
  assert.equal(midnight.busy.startsAtMs, Date.parse('2026-12-20T12:00Z'));
  assert.equal(midnight.rush.startsAtMs, Date.parse('2026-12-20T13:00Z'));
});

test('the verified current snapshot crosses midnight without repeating the golden hour', () => {
  const { current, future } = at('2026-12-19T15:59:59.999Z');
  assert.deepEqual([current.version, current.build, current.isGolden], [source.TRADE_MARKET_VERSION, source.TRADE_MARKET_BUILD, true]);
  assert.equal(future.length, 24);
  assert.ok(future.every((s, i) => !s.isGolden && s.startsAtMs === current.endsAtMs + i * HOUR));
});

test('only verified version and build pairs pass, even when slots match the claimed release', () => {
  const now = Date.parse('2026-12-26T00:00Z');
  // Metadata-only fixtures isolate the gate from the active shared snapshot.
  const releases = new Map([
    ['0.6.32', 'd26d21e3d6'], ['0.6.33', '85caf67db8'], ['0.6.332', 'e2057e16bb'],
    ['0.6.341', '2211e63b0a'], ['0.6.342', '89eb0ac82c'], ['0.6.35', '4683d5b759'],
    ['0.6.351', 'ab134b0fa7'], ['0.6.401', 'facbf5cb7b'], ['0.6.41', '8d943327fc']
  ]);
  for (const version of [...releases.keys(), '0.6.40', 'unknown']) {
    for (const build of [...releases.values(), '4e68b45bee', 'unknown']) {
      const provider = { ...market033, TRADE_MARKET_VERSION: version, TRADE_MARKET_BUILD: build,
        getTradeMarket: time => ({ ...market033.getTradeMarket(time), version, build }) };
      const result = marketWindow(now, provider);
      if (releases.get(version) === build) assert.equal(result?.future.length, 24, version);
      else assert.equal(result, null, version + ' / ' + build);
    }
  }
});

const fixedHours = [
  ['2026-12-19T14:59Z', 1, 1, 1, false],
  ['2026-12-19T15:59Z', 3, 3, 2.5, true],
  ['2026-12-19T16:00Z', 0, 0.3, 0.6, false],
  ['2026-12-20T15:59Z', 2, 2, 1.6, false]
];

test('active snapshot keeps all four hourly levels, multipliers and the one-off override', () => {
  for (const [iso, ...expected] of fixedHours) {
    const { current, future } = at(iso);
    assert.deepEqual([current.index, current.acceptMultiplier, current.speedMultiplier, current.isGolden], expected, iso);
    assert.equal(future.length, 24);
    assert.deepEqual(future[0], source.getTradeMarket(current.endsAtMs));
  }
});

test('a verified provider cannot return a slot from another verified snapshot', () => {
  const now = Date.parse('2026-12-19T15:59Z');
  for (const [version, build] of [['0.6.351', 'ab134b0fa7'], ['0.6.401', 'facbf5cb7b'], ['0.6.41', '8d943327fc']]) {
    const provider = { ...market033, TRADE_MARKET_VERSION: version, TRADE_MARKET_BUILD: build };
    assert.equal(marketWindow(now, provider), null);
  }
});

test('0.6.33 rejects stale or missing current data and hides a forecast missing even its last slot', () => {
  const now = Date.parse('2026-12-26T00:00Z');
  assert.equal(marketWindow(now, { ...market033, TRADE_MARKET_TIERS: undefined }), null);
  assert.equal(marketWindow(now, { ...market033, getTradeMarket: () => market033.getTradeMarket(now - HOUR) }), null);
  assert.equal(marketWindow(now, { ...market033, getTradeMarket: () => null }), null);
  assert.equal(marketWindow(now, { ...market033, getTradeMarket: () => ({
    ...market033.getTradeMarket(now), version: '0.6.32', build: 'd26d21e3d6'
  }) }), null);
  const missing = marketWindow(now, { ...market033, getTradeMarket: time =>
    time === now + 24 * HOUR ? null : market033.getTradeMarket(time) });
  assert.deepEqual(missing, { current: market033.getTradeMarket(now), future: [], busy: undefined, rush: undefined });
});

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
  test('shared hourly market and 24-hour outlook match the verified WorldTrade engine', async () => {
    const { HOME_MARKET_CACHE: cacheDir, HOME_MARKET_ENGINE: engine } = process.env;
    assert.ok(cacheDir && engine, 'Set both the isolated cache and the engine path');
    const manifest = JSON.parse(readFileSync(join(cacheDir, 'manifest.json'), 'utf8'));
    const { verifyReferenceBuild } = await import('./reference-build.mjs');
    const ref = verifyReferenceBuild(readFileSync(join(cacheDir, 'app.js')), manifest);
    assert.ok(['3d4b31f6fd', '9e78ef7b17', 'd26d21e3d6', '85caf67db8', 'e2057e16bb',
      '2211e63b0a', '89eb0ac82c', '4683d5b759', 'ab134b0fa7', 'facbf5cb7b', '8d943327fc'].includes(ref.build));
    const provider = ref.build === '85caf67db8' ? market033 : source;
    if (['89eb0ac82c', '4683d5b759', 'ab134b0fa7', 'facbf5cb7b', '8d943327fc'].includes(ref.build)) {
      assert.deepEqual([provider.TRADE_MARKET_VERSION, provider.TRADE_MARKET_BUILD], [ref.version, ref.build]);
    }
    assert.equal(manifest.build, ref.build);
    assert.equal(manifest.appUrl, `https://pokecatch-online.app/bundle/app.${ref.sha256.slice(0, 10)}.js`);
    const { createEngine } = await import(pathToFileURL(engine).href);
    const { g } = await createEngine({ cacheDir, autoUpdate: false });
    const { WorldTrade: trade, CONFIG: { WORLD_TRADE: rules } } = g;
    const start = Date.parse('2026-12-18T00:00Z');
    const hours = ['facbf5cb7b', '8d943327fc'].includes(ref.build)
      ? [...fixedHours.map(([iso]) => Math.floor(Date.parse(iso) / HOUR) * HOUR),
        Date.parse('2026-12-19T23:00Z'), Date.parse('2026-12-20T00:00Z')]
      : Array.from({ length: 195 * 24 }, (_, i) => start + i * HOUR);
    for (const at of hours) {
      const m = marketWindow(at, provider);
      for (const instant of [at, at + HOUR - 1]) {
        const slot = provider.getTradeMarket(instant);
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
