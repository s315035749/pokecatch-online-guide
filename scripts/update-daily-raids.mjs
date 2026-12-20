import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { getDailyBosses, parisDay } from './daily-raid-calendar.mjs';

const regions = ['kanto', 'johto', 'hoenn', 'sinnoh', 'unova', 'kalos'];
const indexPath = new URL('../docs/.vitepress/data/pokemon-index.json', import.meta.url);
const archivePath = new URL('../docs/public/data/daily-raids.json', import.meta.url);

function parseJson(raw, label) {
  try {
    return JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new Error(`${label} must contain valid JSON.`);
  }
}

function validateDate(date) {
  const utcDate = new Date(`${date}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith('0000') ||
      Number.isNaN(utcDate.getTime()) || utcDate.toISOString().slice(0, 10) !== date) {
    throw new Error(`Invalid date "${date}". Use a real Gregorian date in YYYY-MM-DD format.`);
  }
}

const normalizeName = (name) => name.trim().replace(/\s+/g, ' ').toLowerCase();
const isId = (value) => typeof value === 'number' || /^\d+$/.test(value);
const isRecord = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

function buildNameIndex(pokedex) {
  const names = new Map();
  for (const { id, nameZh, nameEn } of Object.values(pokedex)) {
    for (const name of [nameZh, nameEn].filter(Boolean)) {
      const key = normalizeName(name);
      if (!names.has(key)) names.set(key, new Set());
      names.get(key).add(id);
    }
  }
  return names;
}

function resolveId(value, label, pokedex, names) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) {
    throw new Error(`${label} requires a Pokédex ID or a Pokémon name.`);
  }
  const token = typeof value === 'string' ? value.trim() : value;
  if (isId(token)) {
    const id = Number(token);
    if (Number.isSafeInteger(id) && Object.hasOwn(pokedex, id)) return id;
    throw new Error(`${label}: unknown Pokédex ID "${token}".`);
  }

  const matches = names.get(normalizeName(token));
  if (!matches) throw new Error(`${label}: unknown Pokémon name "${token}".`);
  if (matches.size !== 1) {
    throw new Error(`${label}: ambiguous Pokémon name "${token}" (IDs ${[...matches].join(', ')}). Use a Pokédex ID.`);
  }
  return matches.values().next().value;
}

function splitList(list, names) {
  const tokens = /[,、，]/.test(list)
    ? list.split(/[,、，]/).map((value) => value.trim())
    : list.split(/\s+/);
  if (tokens.length === regions.length && tokens.every(Boolean)) return tokens;

  // Spaces can also occur inside English names. Require one exact six-name split.
  if (!/[,、，]/.test(list) && tokens.length > regions.length) {
    const maxWords = Math.max(...Array.from(names.keys(), (name) => name.split(' ').length));
    const splits = [];
    function findSplit(start, items) {
      if (items.length === regions.length) {
        if (start === tokens.length) splits.push(items);
        return;
      }
      const last = Math.min(start + maxWords, tokens.length - (regions.length - items.length - 1));
      for (let end = start + 1; end <= last && splits.length < 2; end++) {
        const token = tokens.slice(start, end).join(' ');
        if (isId(token) || names.has(normalizeName(token))) findSplit(end, [...items, token]);
      }
    }
    findSplit(0, []);
    if (splits.length === 1) return splits[0];
  }
  throw new Error('Provide six entries in Kanto, Johto, Hoenn, Sinnoh, Unova, Kalos order. Use commas to separate names with spaces.');
}

function normalizeDays(days, pokedex, names, { allowOptional = [] } = {}) {
  if (!isRecord(days) || !Object.keys(days).length) {
    throw new Error('Provide at least one date and its six raid regions.');
  }
  const optionalSet = new Set(allowOptional);
  return Object.fromEntries(Object.keys(days).sort().reverse().map((date) => {
    validateDate(date);
    const day = days[date];
    if (!isRecord(day)) throw new Error(`${date} requires an object with six raid regions.`);
    const bosses = [];
    for (const region of regions) {
      const label = `${date} / ${region}`;
      if (!Object.hasOwn(day, region)) {
        if (optionalSet.has(region)) continue;
        throw new Error(`Missing region: ${label}.`);
      }
      bosses.push([region, resolveId(day[region], label, pokedex, names)]);
    }
    return [date, Object.fromEntries(bosses)];
  }));
}

async function main() {
  const stringOptions = ['json', 'file', 'ids', 'date', 'source', ...regions];
  const { values } = parseArgs({
    options: {
      ...Object.fromEntries(stringOptions.map((key) => [key, { type: 'string' }])),
      auto: { type: 'boolean' },
      'load-archive': { type: 'boolean' },
      'dry-run': { type: 'boolean' },
      check: { type: 'boolean' }
    }
  });
  const input = (key) => (values[key] ?? process.env[`RAID_${key.toUpperCase()}`])?.trim();
  // An explicit input takes precedence over the workflow/environment value.
  const json = values.json?.trim() ?? (values.file === undefined ? input('json') : undefined);
  const file = values.file?.trim();
  const list = input('ids');
  const byRegion = regions.map(input);
  const date = input('date');
  if ([values.auto, values['load-archive'], json, file, list, byRegion.some(Boolean)].filter(Boolean).length !== 1) {
    throw new Error('Choose one input: --auto, --json / RAID_JSON, --file, --ids / RAID_IDS, or all six region options.');
  }
  if ((values.auto || json || file) && date) {
    throw new Error('Use --date or RAID_DATE with single-day input. Automatic and JSON inputs supply their own dates.');
  }

  const pokedex = parseJson(readFileSync(indexPath, 'utf8'), 'pokemon-index.json');
  const names = buildNameIndex(pokedex);
  const current = parseJson(readFileSync(archivePath, 'utf8'), 'daily-raids.json');
  const before = normalizeDays(current.days, pokedex, names, { allowOptional: ['kalos'] });
  if (values['load-archive']) {
    // Read a single blob. No workflow, script or dependency comes from the data branch.
    const ref = 'refs/remotes/origin/data/daily-raids:daily-raids.json';
    const raw = execFileSync('git', ['show', ref], { encoding: 'utf8' });
    const archive = parseJson(raw, ref);
    const days = normalizeDays(archive.days, pokedex, names);
    if (archive.schemaVersion !== 1 || archive.latestDate !== Object.keys(days)[0] ||
        Object.keys(before).some(day => !Object.hasOwn(days, day))) {
      throw new Error('Invalid archive version, latest date or missing historical days.');
    }
    if (!values['dry-run'] && !values.check) writeFileSync(archivePath, raw);
    console.log('Verified raid archive through ' + archive.latestDate + ' (' + Object.keys(days).length + ' days).');
    return;
  }
  let incoming;
  if (values.auto) {
    const today = parisDay();
    if (before[today] && process.env.GITHUB_EVENT_NAME === 'schedule') {
      console.log('Already published: ' + today + '. Skipping scheduled retry.');
      return;
    }
    const bosses = await getDailyBosses(today, regions, pokedex);
    if (today !== parisDay()) throw new Error('Paris date changed while fetching the calendar.');
    if (before[today] && regions.some(key => before[today][key] !== bosses[key])) {
      throw new Error('Conflicting records for ' + today + '. Use manual inputs to correct the archive.');
    }
    console.log('Verified ' + today + ': ' + regions.map(key => key + '=' + bosses[key]).join(' '));
    incoming = { [today]: bosses };
  } else if (json || file) {
    const payload = parseJson(file ? readFileSync(file, 'utf8') : json, file ? '--file' : 'Raid input');
    incoming = isRecord(payload) && Object.hasOwn(payload, 'days') ? payload.days : payload;
  } else {
    const bosses = list ? splitList(list, names) : byRegion;
    incoming = {
      [date || parisDay()]: Object.fromEntries(regions.map((region, index) => [region, bosses[index]]))
    };
  }

  const updates = normalizeDays(incoming, pokedex, names);
  const merged = { ...before, ...updates };
  const dates = Object.keys(merged).sort().reverse();
  const days = Object.fromEntries(dates.map((key) => [key, merged[key]]));
  const latestDate = dates[0];
  const dryRun = values['dry-run'] || values.check;

  if (dryRun) {
    console.log(`Dry run: validated ${Object.keys(updates).length} date(s). No files written.`);
    for (const [key, day] of Object.entries(updates)) {
      console.log(`${key}  ${regions.map((region) => `${region}=${day[region]}`).join('  ')}`);
    }
  }
  if (latestDate === current.latestDate && JSON.stringify(days) === JSON.stringify(before)) {
    console.log(`No changes to daily-raids.json (latest date: ${latestDate}).`);
    return;
  }
  if (dryRun) {
    console.log(`Would update daily-raids.json (latest date: ${latestDate}).`);
    return;
  }

  const archive = {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    source: input('source') || (values.auto ? 'dayfile' : 'maintainer-sync'),
    latestDate,
    days
  };
  const tempPath = new URL(`daily-raids.${randomUUID()}.tmp`, archivePath);
  try {
    writeFileSync(tempPath, `${JSON.stringify(archive, null, 2)}\n`, { flag: 'wx' });
    renameSync(tempPath, archivePath);
  } finally {
    rmSync(tempPath, { force: true });
  }
  console.log(`Updated daily-raids.json (latest date: ${latestDate}).`);
}

try {
  await main();
} catch (error) {
  console.error(`Raid update failed: ${error.message}`);
  process.exitCode = 1;
}
