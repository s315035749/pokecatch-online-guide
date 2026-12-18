import { readFileSync } from 'node:fs';
import { fetchCalendarBosses } from '../shared/daily-raid-calendar.mjs';
export { parisDay } from '../shared/daily-raid-calendar.mjs';

export async function getDailyBosses(date, regions, pokedex, fetchFile = fetch) {
  const bosses = await fetchCalendarBosses(date, regions, pokedex, fetchFile);
  for (const [region, id] of Object.entries(bosses)) {
    const file = new URL('../docs/public/sprites/pokemon/shiny/' + id + '.png', import.meta.url);
    const png = readFileSync(file);
    if (png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a' || png.length < 24 ||
        !png.readUInt32BE(16) || !png.readUInt32BE(20)) {
      throw new Error('Invalid shiny sprite for ' + region + ' / ' + id);
    }
  }
  return bosses;
}
