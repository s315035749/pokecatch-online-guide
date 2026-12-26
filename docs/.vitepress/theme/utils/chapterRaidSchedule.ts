import guide from '../../data/mega-guide.json' with { type: 'json' };

const HOUR = 3_600_000;

// WEATHER.chance uses FNV-1a with a 32-bit avalanche finalizer.
function weatherRoll(input: string) {
  let hash = 0x811c9dc5;
  for (const char of input) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193);
  }
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return ((hash ^ (hash >>> 16)) >>> 0) / 0x100000000;
}

type WeatherChoice = { weight: number; opens: boolean };
type Raid = {
  key: string;
  naturalWeather?: {
    key: string; chance: number; dawn: number; dusk: number;
    day: WeatherChoice[]; night: WeatherChoice[];
  } | null;
};

function oddRun(key: string, slot: number, threshold: number, limit: number) {
  let hits = 0;
  while (hits < limit && weatherRoll(`${key}|${slot - hits}`) < threshold) hits++;
  return hits % 2 === 1;
}

// Public hours exclude the player's Rowap Berry and stone ownership.
const profiles = new Map((guide.chapterRaids as Raid[]).map(r => [r.key, r.naturalWeather]));
export function isChapterRaidOpen(key: string, slot: number, threshold: number, w = profiles.get(key)) {
  if (oddRun('mraid:' + key, slot, threshold, 16)) return true;
  if (!w || !oddRun(w.key, slot, w.chance, 64)) return false;
  const hour = new Date(slot * HOUR).getHours();
  const choices = hour < w.dawn || hour >= w.dusk ? w.night : w.day;
  let roll = weatherRoll(`${slot}|${w.key}`) * choices.reduce((n, c) => n + c.weight, 0);
  for (const { weight, opens } of choices) {
    roll -= weight;
    if (roll <= 0) return opens;
  }
  return choices[0].opens;
}

type RaidRow<T> = {
  time: string;
  repeated: boolean;
  cells: ({ start: number; raids: T[] } | null)[];
};

export function chapterRaidSchedule<T extends Raid>(
  raids: readonly T[], threshold: number, now: number, dayCount: 1 | 7
) {
  const today = new Date(now);
  const midnight = (offset: number) =>
    new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset);
  const days = Array.from({ length: dayCount }, (_, index) => midnight(index));
  const rows = new Map<string, RaidRow<T>>();

  // Game slots are UTC hours. Local calendar days can have 23 or 25 hours.
  for (const [index, day] of days.entries()) {
    const end = midnight(index + 1).getTime();
    const seen = new Set<string>();
    for (let slot = Math.ceil(day.getTime() / HOUR); slot * HOUR < end; slot++) {
      const start = slot * HOUR;
      const time = new Date(start).toTimeString().slice(0, 5);
      const repeated = seen.has(time);
      seen.add(time);
      const active = raids.filter(raid => isChapterRaidOpen(raid.key, slot, threshold, raid.naturalWeather));
      if (!active.length) continue;
      const key = repeated ? `${time}#2` : time;
      let row = rows.get(key);
      if (!row) {
        row = { time, repeated, cells: Array(dayCount).fill(null) };
        rows.set(key, row);
      }
      row.cells[index] = { start, raids: active };
    }
  }
  return {
    days,
    rows: [...rows.values()].sort((a, b) => a.time.localeCompare(b.time) || Number(a.repeated) - Number(b.repeated)),
    currentHour: Math.floor(now / HOUR) * HOUR
  };
}
