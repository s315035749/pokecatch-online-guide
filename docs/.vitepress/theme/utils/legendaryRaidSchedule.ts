import { parisDay } from './honeyTree.ts';

const DAY = 86_400_000;

// Search for the start of this Paris calendar date, not a fixed UTC offset.
function parisMidnight(day: number) {
  let low = (day - 1) * DAY;
  let high = day * DAY;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (parisDay(new Date(mid)) < day) low = mid;
    else high = mid;
  }
  return high;
}

export function legendaryRaidSchedule<T extends { previewDate: string }>(
  raids: readonly T[], firstRaidDate: string, today: number
) {
  // build-mega-guide already applies the client's 2026-12-01 anchor to previewDate.
  // The first playable Tuesday (2026-12-15) is not slot zero. Keep BOSSES order.
  const initialSlot = raids.findIndex(raid => raid.previewDate === firstRaidDate);
  if (initialSlot < 0) return null;

  const first = Date.parse(firstRaidDate) / DAY;
  const week = Math.max(0, Math.ceil((today - first) / 7));
  const opening = first + week * 7;
  const active = today === opening;
  const weeks = raids.map((_, i) => ({
    boss: raids[(initialSlot + week + i) % raids.length],
    date: new Date((opening + i * 7) * DAY).toISOString().slice(0, 10)
  }));
  return {
    weeks,
    active,
    deadline: parisMidnight(active ? opening + 1 : opening)
  };
}

export function raidCountdown(deadline: number, now: number) {
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  const time = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
  return { days: Math.floor(seconds / 86400), time };
}
