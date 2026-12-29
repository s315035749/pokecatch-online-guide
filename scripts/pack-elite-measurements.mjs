// Final step after import-elite-training and import-elite-dex. Only the
// reviewed public projection may be packed, never rows, trials or card UIDs.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import base from '../docs/.vitepress/data/elite-cards.json' with {type:'json'};
import {measuredTable} from '../docs/.vitepress/theme/utils/eliteMeasured.mjs';

export const reviewedHash = 'b371fed5fa87b70bce6fd63a5676c9fa8b7c23354adb613685300ad49fefe921';
export const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');

export function pack(table) {
  assert.equal(digest(table), reviewedHash, 'unreviewed measurements');
  const {groups, ...source} = table.training;
  const offset = base.members.length;
  const conditions = [], refs = new Map();
  function index(value) {
    if (!value) return null;
    const key = JSON.stringify(value);
    if (!refs.has(key)) refs.set(key, conditions.push(value)-1);
    return refs.get(key);
  }
  const supplement = {
    offset, members:table.members.slice(offset), source, conditions,
    groups:Object.entries(groups).map(([id, {stage, builds}]) => [
      Number(id), stage, builds.map(b => [
        b.team, b.n, b.wins, b.turns, b.night, index(b.requirements), !!b.planningOnly
      ])
    ]),
    dexComparisons:table.dexComparisons
  };
  assert.equal(digest(measuredTable(base, supplement)), reviewedHash, 'wrong base or lossy packing');
  return supplement;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [, , input, output] = process.argv;
  assert(input && output, 'node scripts/pack-elite-measurements.mjs TABLE.json NEW_SUPPLEMENT.json');
  const supplement = pack(JSON.parse(readFileSync(input, 'utf8')));
  writeFileSync(output, JSON.stringify(supplement)+'\n', {flag:'wx'});
  console.log('Packed', supplement.groups.length, 'training groups');
}
