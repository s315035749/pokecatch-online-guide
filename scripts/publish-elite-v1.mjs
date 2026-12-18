// Run from site: node scripts/publish-elite-v1.mjs [archive] [--check]
// This is a local data export. It does not refresh the engine, rerun fights or deploy.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { prepareLegendCandidates } from './prune-worker.mjs';
import { evalTeamCostV2 } from './elite-cost-model.mjs';
import { mergeEliteCandidates } from './elite-core-preference.mjs';
import { quotaGroups } from '../shared/challenge-quotas.mjs';
import { variantLineup, compareRecommendation } from '../shared/challenge-recommendations.mjs';
import { eliteBucket, withEliteRelease } from '../shared/elite-release.mjs';

const base = new URL('../docs/.vitepress/data/', import.meta.url);
const output = fileURLToPath(new URL('legend-elite-v1.json', base));
const source = fileURLToPath(new URL('../../dot-handoff-20261214/elite-preferred-v1-20261214/', import.meta.url));
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const build = '5c4243f096';
const order = (a, b) => compareRecommendation(a, b, 'cost');
const byFirst = (a, b) => order(a.variants[0], b.variants[0]);
function dictionary(values) {
  const keys = new Map();
  return value => {
    const key = JSON.stringify(value);
    if (!keys.has(key)) keys.set(key, values.push(value) - 1);
    return keys.get(key);
  };
}

export function compileRelease(root = source) {
  const load = name => read(path.join(root, name + '.json'));
  const summary = load('summary'), config = load('config');
  const bosses = read(new URL('legend-challenges.json', base)).bosses;
  const ids = [...new Set(bosses.filter(b => b.hasElite).flatMap(b => b.foeId === 386 ? [386,38601,38602,38603] : [b.foeId]))];
  const expected = ids.flatMap(id => [1,2,3,4,5].map(t => id + '-' + t));
  assert.equal(summary.build, build);
  assert.equal(config.build, build);
  assert.equal(summary.completed, 315);
  assert.deepEqual(summary.buckets.map(b => b.key).sort(), [...expected].sort());
  const core = new Set(config.coreIds);
  const stats = { regular:0, preferred:0, teams:0, variants:0, mixedOrder:0 };
  const release = { version:'1.0.0', gameVersion:'0.6.232', build, trials:100, stats, members:[], presets:[], buckets:{} };
  const member = dictionary(release.members), preset = dictionary(release.presets);
  for (const key of expected) {
    const entry = load(key);
    assert.equal(entry.key, key);
    assert.equal(entry.build, build, key);
    assert.equal(entry.trials, 100, key);
    const [foeId, elite] = key.split('-').map(Number);
    const zoneId = [38601,38602,38603].includes(foeId) ? 386 : foeId;
    const ctx = prepareLegendCandidates({spec:{foeId, zoneId, elite, chroma:0}, elite, existingTop10:[]});
    const rows = entry.groups.flatMap(g => g.variants);
    const bySource = name => rows.filter(r => r.sources.includes(name));
    const groups = mergeEliteCandidates(bySource('regular'), bySource('preferred'), core);
    assert.equal(groups.length, entry.union, key);
    assert.equal(groups.reduce((n,g) => n + g.variants.length, 0), rows.length, key);
    const from = new Map(entry.groups.map(g => [g.compKey, g]));
    for (const group of groups) {
      const original = from.get(group.compKey);
      assert.equal(group.coreCount, original.coreCount, key);
      assert.deepEqual(group.variants.sort(order), original.variants.sort(order), key + ' provenance');
    }
    for (const name of ['regular','preferred']) {
      const count = groups.filter(g => g.variants.some(v => v.sources.includes(name))).length;
      assert.equal(count, entry[name].teams, key + ' ' + name);
      stats[name] += count;
    }
    const squads = groups.sort(byFirst).map(({compKey,coreCount,variants}, i) => {
      const first = variants[0];
      const {ids,namesZh,legendCount,isZeroLegend} = first;
      const builds = variants.map(row => {
        assert.ok(ctx.eligible(row.ids, row.monBuilds), key + ' eligibility');
        assert.equal(row.costScore, evalTeamCostV2(ctx.metasFor(row.ids), row.monBuilds), key + ' cost');
        assert.deepEqual(row.namesZh, row.ids.map(id => namesZh[ids.indexOf(id)]), key + ' name order');
        const { rank, _wins, ids:orderIds, namesZh:labels, legendCount:count, isZeroLegend:zero,
          monBuilds, winRate, sources, avgTurns, avgSteps, avgKo, bossHp, ...details } = row;
        assert.equal(_wins, winRate);
        assert.equal(count, legendCount);
        assert.equal(zero, isZeroLegend);
        const training = { ...details, members:monBuilds.map(member), isZeroShiny:monBuilds.every(b => !b.s),
          isZeroRank:monBuilds.every(b => !b.r), isZeroTaste:monBuilds.every(b => !b.t) };
        return { preset:preset(training), winRate, avgTurns, avgSteps, avgKo, bossHp, sources,
          ...(ids.some((id,j) => id !== orderIds[j]) ? {orderIds} : {}) };
      });
      const plain = variants.find(v => v.monBuilds.every(b => !b.s));
      if (builds.some(v => v.orderIds)) stats.mixedOrder++;
      return { rank:i+1, compKey, coreCount, ids, namesZh, legendCount, isZeroLegend, variants:builds,
        maxWinRate:Math.max(...variants.map(v => v.winRate)), minCostScore:first.costScore, minCostSummary:first.costSummary,
        hasZeroShiny:!!plain, hasZeroRank:variants.some(v => v.monBuilds.every(b => !b.r)),
        hasZeroTaste:variants.some(v => v.monBuilds.every(b => !b.t)), ...(plain ? {minNoShinyCostScore:plain.costScore} : {}) };
    });
    const frontier = [];
    let best = -1;
    const indexed = groups.flatMap((g,i) => g.variants.map((v,j) => ({v,i,j})));
    for (const {v,i,j} of indexed.sort((a,b) => order(a.v,b.v))) {
      if (v.winRate <= best) continue;
      best = v.winRate;
      frontier.push([i,j]);
      if (frontier.length === 10) break;
    }
    release.buckets[key] = {squads, frontier};
    const decoded = eliteBucket(release, foeId, elite);
    release.buckets[key].quotaGroups = quotaGroups(decoded.squads);
    for (const [i,sq] of decoded.squads.entries()) for (const [j,v] of sq.variants.entries()) {
      const raw = groups[i].variants[j];
      assert.deepEqual(variantLineup(sq.ids, v, true), raw.ids, key);
      for (const field of ['monBuilds','winRate','costScore','costSummary','sources','avgTurns','avgSteps','avgKo','bossHp'])
        assert.deepEqual(v[field], raw[field], key + ' ' + field);
    }
    stats.teams += squads.length;
    stats.variants += rows.length;
  }
  assert.deepEqual([stats.regular,stats.preferred,stats.teams,stats.variants], [6372,6334,10772,40042]);
  for (const field of ['regular','preferred']) assert.equal(stats[field], summary[field].teams);
  assert.equal(stats.teams, summary.union);
  const published = withEliteRelease(bosses, release).filter(b => b.hasElite);
  assert.equal(published.length, 63);
  assert.deepEqual(new Set(published.map(b => b.foeId)), new Set(ids));
  for (const b of published) for (let tier = 1; tier <= 5; tier++) {
    const bucket = b.elites[tier];
    assert.ok(!bucket.forms && bucket.squads.length === release.buckets[b.foeId + '-' + tier].squads.length);
  }
  return release;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2);
  const release = compileRelease(args.find(arg => !arg.startsWith('--')));
  const data = JSON.stringify(release) + '\n';
  if (args.includes('--check')) assert.ok(fs.readFileSync(output,'utf8') === data, 'Elite v1 export differs from archive');
  else {
    const tmp = output + '.' + process.pid + '.part';
    fs.writeFileSync(tmp, data, { flag:'wx' });
    fs.renameSync(tmp, output);
  }
  console.log('Elite', release.version, release.stats, Buffer.byteLength(data), 'bytes');
}
