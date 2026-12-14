const DAY = 86_400_000;
const paris = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Paris', year: 'numeric', month: 'numeric', day: 'numeric'
});

// Calendar days, not elapsed 24-hour intervals: Paris changes clocks twice a year.
export function parisDay(now: Date) {
  const parts = Object.fromEntries(paris.formatToParts(now).map(p => [p.type, p.value]));
  return Date.UTC(+parts.year, +parts.month - 1, +parts.day) / DAY;
}

type Schedule = {
  firstDay: number;
  days: number[];
  locations: { chapter: number; zh: string; en: string; cloak: number }[];
};

export function nextVisits(schedule: Schedule, today: number) {
  const { firstDay, days, locations } = schedule;
  const start = today - firstDay;
  const seen = new Set<number>();
  const visits = [];
  for (let i = start; i >= 0 && i < days.length && seen.size < locations.length; i++) {
    const index = days[i];
    if (seen.has(index)) continue;
    seen.add(index);
    visits.push({
      ...locations[index],
      date: new Date((firstDay + i) * DAY).toISOString().slice(0, 10),
      today: i === start
    });
  }
  return visits;
}
