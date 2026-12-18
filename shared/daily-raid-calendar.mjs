export const calendarBase = 'https://qglircqqrtgdvxawisoz.supabase.co/storage/v1/object/public/day/';
const paris = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' });
export const parisDay = (now = new Date()) => paris.format(now);

// Read only today's six bosses. Never import the rest of the daily file.
export async function fetchCalendarBosses(date, regions, pokedex, fetchFile = fetch, signal = AbortSignal.timeout(20000)) {
  const response = await fetchFile(calendarBase + date + '.json', {
    credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store', signal
  });
  if (!response.ok) throw new Error('Daily calendar ' + date + ': HTTP ' + response.status);
  const calendar = await response.json();
  const row = calendar?.raids?.days?.[date];
  if (calendar?.v !== 1 || calendar.day !== date || !row || typeof row !== 'object' || Array.isArray(row)) {
    throw new Error('Missing or outdated daily calendar for ' + date);
  }
  const bosses = {};
  for (const region of regions) {
    const id = row[region];
    if (!Number.isSafeInteger(id) || id <= 0 || !Object.hasOwn(pokedex, id)) {
      throw new Error('Invalid or missing boss for ' + date + ' / ' + region);
    }
    bosses[region] = id;
  }
  return bosses;
}
