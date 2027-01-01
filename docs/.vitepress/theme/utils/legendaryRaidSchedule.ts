import { calendarBase } from '../../../../shared/daily-raid-calendar.mjs';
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

const iso = (day: number) => new Date(day * DAY).toISOString().slice(0, 10);
const beijing = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});

// The calendar determines only the time window. It never supplies a boss by position.
export function raidWindow(now: number) {
  const day = parisDay(new Date(now));
  const daysUntilTuesday = (2 - new Date(day * DAY).getUTCDay() + 7) % 7;
  const start = day + daysUntilTuesday;
  const opens = parisMidnight(start);
  const closes = parisMidnight(start + 1);
  return {
    day: iso(day), week: iso(start), starts: parisMidnight(day), active: daysUntilTuesday === 0,
    expires: parisMidnight(day + 1), deadline: daysUntilTuesday === 0 ? closes : opens,
    beijingStart: beijing.format(opens), beijingEnd: beijing.format(closes)
  };
}

type WindowInfo = ReturnType<typeof raidWindow>;
type Announcement = { week?: unknown; boss?: unknown };
type DayFile = { v?: unknown; day?: unknown; mega?: Announcement; megaNext?: Announcement };

// MegaRaid.POSTERS partitions the directory. Only an announcement selects a group.
export const raidPosters: readonly (readonly number[])[] = [
  [71501, 71502], [77191], [73801, 73811], [73821, 73831, 73841]
];

export function raidGroup<T extends { foeId: number }>(id: number | null, raids: readonly T[]): T[] {
  const poster = id === null ? undefined : raidPosters.find(ids => ids.includes(id));
  if (!poster) return [];
  const group: T[] = [];
  for (const foeId of poster) {
    const boss = raids.find(raid => raid.foeId === foeId);
    if (!boss) return [];
    group.push(boss);
  }
  return group;
}

export function officialBoss(file: DayFile | null, period: WindowInfo, raids: readonly { foeId: number }[]) {
  if (file?.v !== 1 || file.day !== period.day) return null;
  const entry = period.active ? file.mega : file.megaNext;
  if (entry?.week !== period.week) return null;
  const raw = entry.boss;
  const id = typeof raw === 'string' && /^[1-9]\d*$/.test(raw) ? Number(raw) : raw;
  return typeof id === 'number' && raidGroup(id, raids).length ? id : null;
}

// Keep only the validated ID. A response for another Paris day must never win a race.
export function createLegendaryRaidSync(
  raids: readonly { foeId: number }[], publish: (id: number | null, period: WindowInfo) => void,
  fetchFile = fetch, now = Date.now
) {
  let period: WindowInfo | undefined;
  let pending: AbortController | undefined;
  let checkAt = 0;
  function stop() {
    pending?.abort();
    pending = undefined;
    period = undefined;
    checkAt = 0;
  }
  async function check() {
    const time = now();
    if (!period || time >= period.expires || time < period.starts) {
      stop();
      period = raidWindow(time);
      publish(null, period);
    }
    if (pending || time < checkAt) return;
    const current = period;
    const request = new AbortController();
    pending = request;
    const timer = setTimeout(() => request.abort(), 8000);
    let boss: number | null = null;
    try {
      const response = await fetchFile(calendarBase + current.day + '.json', {
        signal: request.signal, cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer'
      });
      if (response.ok) boss = officialBoss(await response.json(), current, raids);
    } catch {
      // Offline, timed out or malformed: keep the same unconfirmed state.
    } finally {
      clearTimeout(timer);
    }
    if (pending !== request) return;
    pending = undefined;
    const finished = now();
    if (request.signal.aborted || finished >= current.expires || finished < current.starts) boss = null;
    publish(boss, current);
    checkAt = finished + (boss === null ? 60_000 : 15 * 60_000);
  }
  return { check, stop };
}

export function raidCountdown(deadline: number, now: number) {
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  const time = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
  return { days: Math.floor(seconds / 86400), time };
}
