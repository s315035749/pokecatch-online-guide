export const HOUR = 3_600_000;

// The shared market snapshot rolls out separately from the site's game data.
const verifiedMarkets = [
  ['0.6.32', 'd26d21e3d6'],
  ['0.6.33', '85caf67db8'],
  ['0.6.332', 'e2057e16bb'],
  ['0.6.341', '2211e63b0a'],
  ['0.6.342', '89eb0ac82c'],
  ['0.6.35', '4683d5b759'],
  ['0.6.351', 'ab134b0fa7'],
  ['0.6.401', 'facbf5cb7b'],
  ['0.6.41', '8d943327fc']
];

// Only expose forecasts from a verified release. Invalid or stale hours never become normal markets.
export function marketWindow(now, source) {
  if (!Number.isSafeInteger(now) || now < 0 || source?.TRADE_MARKET_TIERS?.length !== 4 ||
      !verifiedMarkets.some(([version, build]) =>
        source.TRADE_MARKET_VERSION === version && source.TRADE_MARKET_BUILD === build)) return null;
  const slots = [];
  for (let i = 0, time = now; i <= 24; i++) {
    let slot;
    try { slot = source.getTradeMarket(time); } catch { break; }
    if (!slot || slot.build !== source.TRADE_MARKET_BUILD || slot.version !== source.TRADE_MARKET_VERSION ||
        !Number.isInteger(slot.index) || slot.index < 0 || slot.index > 3 ||
        slot.startsAtMs !== Math.floor(time / HOUR) * HOUR || slot.endsAtMs !== slot.startsAtMs + HOUR ||
        ![slot.acceptMultiplier, slot.speedMultiplier].every(n => Number.isFinite(n) && n > 0) ||
        typeof slot.isGolden !== 'boolean' || (slot.isGolden && slot.index !== 3)) break;
    slots.push(slot);
    time = slot.endsAtMs;
  }
  if (!slots.length) return null;
  const future = slots.length === 25 ? slots.slice(1) : [];
  return { current: slots[0], future,
    busy: future.find(s => s.key === 'busy'), rush: future.find(s => s.key === 'rush') };
}

export function countdown(until, now) {
  const seconds = Math.max(0, Math.ceil((until - now) / 1000));
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return parts.map(n => String(n).padStart(2, '0')).join(':');
}

// Re-read the wall clock after a suspended tab, bfcache restore or system time change.
export function watchMarketClock(win, doc, publish, read = Date.now) {
  let timer;
  function sync() {
    win.clearTimeout(timer);
    if (doc.hidden) return;
    const now = read();
    publish(now);
    timer = win.setTimeout(sync, 1000 - now % 1000);
  }
  const events = [[doc, 'visibilitychange'], [win, 'pageshow'], [win, 'focus']];
  for (const [target, type] of events) target.addEventListener(type, sync);
  sync();
  return () => {
    win.clearTimeout(timer);
    for (const [target, type] of events) target.removeEventListener(type, sync);
  };
}
