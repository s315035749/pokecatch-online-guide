// Run after vitepress build. The client manifest includes asynchronous views,
// but visiting the homepage must not fetch a guide or the full Pokédex.
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const dist = process.argv[2] ? resolve(process.argv[2]) : resolve(import.meta.dirname, '../docs/.vitepress/dist');
for (const page of ['index.html', 'en/index.html']) {
  const html = readFileSync(resolve(dist, page), 'utf8');
  const scripts = Array.from(
    html.matchAll(/<(?:script|link)\b[^>]*?(?:src|href)="[^"]*?\/(assets\/[^"]+\.js)"/g),
    match => match[1]
  );
  assert(scripts.some(file => file.startsWith('assets/app.')), page + ' has no client entry');
  assert(scripts.some(file => file.includes('index.md.')), page + ' has no page entry');
  const heavy = scripts.filter(file => /\/(?:data-challenges|LegendaryChallengesView|SnowballRouteTracker|QuickDexModal|pokedex-full|UndergroundGuideView)\./.test(file));
  assert.deepEqual(heavy, [], page + ' must load guide modules only on demand');
  const bytes = scripts.reduce((sum, file) => sum + statSync(resolve(dist, file)).size, 0);
  console.log(page, scripts.length, 'initial scripts,', bytes, 'uncompressed bytes');
}
