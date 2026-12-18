import { fetchCalendarBosses, parisDay } from '../../../../shared/daily-raid-calendar.mjs';

const retryMs = 60_000;

// Each source gets its own deadline, including time to read the response body.
async function bounded(request, read) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  request.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 8000);
  try {
    return await read(controller.signal);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    request.removeEventListener('abort', abort);
  }
}

export function createRaidSync({ archiveUrl, regions, pokedex, onDate, onRecords, fetchFile = fetch, now = Date.now }) {
  let day = '';
  let records = null;
  let pending;
  let nextCheck = 0;
  const today = () => parisDay(new Date(now()));
  const complete = row => regions.every(region => {
    const id = row?.[region];
    return Number.isSafeInteger(id) && id > 0 && Object.hasOwn(pokedex, id);
  });

  async function readArchive(signal) {
    const response = await fetchFile(archiveUrl, { cache: 'no-store', signal });
    if (!response.ok) throw new Error('Raid archive HTTP ' + response.status);
    const data = await response.json();
    if (data?.schemaVersion !== 1 || !data.days || typeof data.days !== 'object' || Array.isArray(data.days)) {
      throw new Error('Invalid raid archive');
    }
    return Object.fromEntries(Object.entries(data.days).filter(([date, row]) =>
      /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= day && row && typeof row === 'object' && !Array.isArray(row)
    ));
  }

  async function check() {
    const date = today();
    if (day !== date) {
      pending?.abort();
      pending = undefined;
      day = date;
      nextCheck = 0;
      onDate(date);
    }
    if (pending || now() < nextCheck) return;
    const request = new AbortController();
    pending = request;
    const stale = () => request.signal.aborted || date !== today();
    try {
      const archived = await bounded(request.signal, readArchive);
      if (stale()) return;
      const days = { ...records?.days, ...archived };
      // Older five-region records are valid history, never a complete current day.
      if (!complete(days[date])) {
        delete days[date];
        const row = complete(records?.days[date]) ? records.days[date] :
          await bounded(request.signal, signal => fetchCalendarBosses(date, regions, pokedex, fetchFile, signal));
        if (stale()) return;
        if (row) days[date] = row;
      }
      const latestDate = Object.keys(days).sort().pop();
      records = latestDate ? { schemaVersion: 1, latestDate, days } : null;
      nextCheck = archived && days[date] ? Infinity : now() + retryMs;
      onRecords(records);
    } finally {
      if (pending === request) pending = undefined;
    }
  }
  return { check, cancel: () => pending?.abort() };
}
