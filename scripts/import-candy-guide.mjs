// Import the accepted paired-day ledger without running the historical solvers.
// node scripts/import-candy-guide.mjs --import <guide.json> | --check
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import meta from '../docs/.vitepress/data/meta.json' with { type: 'json' };

const output = new URL('../docs/.vitepress/data/candy-guide-f43.json', import.meta.url);
export const guideHash = '4104bd76722b3f60a34e8a187112c333e9133229f6e6e9dc423e61c52832c1c2';

export function verifyGuide(bytes) {
  assert.equal(createHash('sha256').update(bytes).digest('hex'), guideHash, 'Expected the approved F43 final export');
  const data = JSON.parse(bytes);
  assert.equal(data.method, 'native-chrome-paired-days');
  assert.deepEqual(data.xpPerCandy, { xl: 202500, big: 810000 });
  assert.deepEqual(data.types.map(r => r.type), Object.keys(meta.types));
  const members = new Map();
  for (const { type, r0, r5: row } of data.types) {
    assert.equal(r0, undefined);
    assert.deepEqual(row.sample, { version: data.gameVersion, build: data.build, days: 30, trials: 60 });
    assert.deepEqual([row.fromFloor, row.night, row.weather, row.autoSwitch], [1, false, 'clear', true]);
    assert.equal(row.team.length, 6);
    assert.deepEqual(row.team.map(m => m.id), row.ids);
    for (const m of row.team) {
      assert.deepEqual([m.level, m.rank, m.shiny, m.shinyBonus, m.tastePct, m.penaltyPct, m.ban], [100, 5, true, 20, 20, 20, []]);
      if (members.has(m.id)) assert.deepEqual(m, members.get(m.id), type + ' changed a fixed profile');
      members.set(m.id, m);
    }
    for (const k of ['rare', 'xl', 'big', 'xp']) assert.equal(row.daily2[k], 2 * row.perRun[k]);
    const { xl, big, xp } = row.daily2;
    assert.equal(xp, Math.round(xl * data.xpPerCandy.xl + big * data.xpPerCandy.big));
  }
  return { guideHash, types: data.types.length, forms: members.size };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [action = '--check', source, ...rest] = process.argv.slice(2);
  assert(!rest.length && (action === '--check' && !source || action === '--import' && source),
    'Use --check or --import <guide.json>');
  if (action === '--import') {
    const bytes = readFileSync(source);
    verifyGuide(bytes);
    writeFileSync(output, bytes);
  }
  console.log(verifyGuide(readFileSync(output)));
}
