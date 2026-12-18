// In-memory fixtures exercise the serialized format; these are not simulation results.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createEngine } from '../../sim/core/engine.mjs';
import { auditSamples, auditStage } from './audit-raid-union.mjs';
import { readCorePool } from './elite-core-preference.mjs';
import { finalizeEntry, prepareLegendCandidates } from './prune-worker.mjs';
import { assemble } from './publish-raid-repeat.mjs';
import { readData, targets, signature, wilson } from './raid-repeat.mjs';
import { protectedRaids } from './solve-mega-raid-challenges.mjs';
import { makeBucket } from './solve-raid-stages.mjs';
import { digest, windows } from './solve-raid-stages-samples.mjs';
import { validateEvidence, validateMegaRaids } from './validate-mega-raid-challenges.mjs';

const engine = await createEngine({ autoUpdate: false });
const { g } = engine;
g.Game.load();
const core = readCorePool();
const bosses = [...g.MegaRaid.BOSSES];
const source = readData();
const fixtureRows = new Map();
const results = new Map();
for (const foeId of bosses) {
  const cfg = targets[foeId];
  const pair = { foeId, build: cfg.build };
  for (const stage of ['capture', 'elite1']) {
    const capture = stage === 'capture';
    const spec = { foeId, zoneId: foeId, chroma: 0, elite: 1, ...(capture ? { mcap: true } : {}) };
    const ctx = prepareLegendCandidates({ spec, elite: 1 });
    const ids = [3, 6, 9, 12, 15, 18];
    const [start] = windows(bosses, foeId)(stage, capture ? 40000 : 100, 1);
    const wins = capture ? 8500 : 2, n = capture ? 10000 : 100;
    const row = finalizeEntry(ids, ctx.metasFor(ids), ids.map(() => ({ r: 0, t: 0, s: 0 })),
      { wins, winRate: 100 * wins / n, bossHp: 1, avgKo: 1, avgSteps: 1, avgTurns: 1 });
    row.evidence = { start, n, wins, ci95: wilson(wins, n) };
    row.sources = ['regular'];
    fixtureRows.set(`${foeId}/${stage}`, row);
    pair[stage] = makeBucket({ spec, cfg, ctx, core, legal: ctx.eligible }, [row], capture);
  }
  results.set(foeId, pair);
}
const fixture = assemble(source, results, engine);
function reject(change, message) {
  const data = structuredClone(fixture);
  change(data.bosses[0], data);
  assert.throws(() => validateMegaRaids(data, g), message);
}

test('site generation preserves the two retested stages and the legacy II–V buckets', () => {
  const stats = validateMegaRaids(fixture, g);
  assert.equal(stats.buckets, 40);
  assert.equal(stats.captureBuckets, 8);
  const protectedById = protectedRaids(fixture, engine);
  for (const old of source.bosses) {
    const saved = protectedById.get(old.foeId);
    assert.equal(saved.capture, results.get(old.foeId).capture);
    assert.equal(saved.elites[1], results.get(old.foeId).elite1);
    for (const tier of [2, 3, 4, 5]) assert.deepEqual(saved.elites[tier], old.elites[tier]);
  }
  assert.throws(() => protectedRaids({ ...fixture, build: '293b5bb7e4' }, engine), /Missing published raid stages/);
  const incomplete = structuredClone(fixture);
  delete incomplete.bosses.at(-1).capture;
  assert.throws(() => protectedRaids(incomplete, engine), /Missing capture buckets: #73831/);
});

test('rejects mixed stages, stale evidence and wrong boss rewards', () => {
  reject(b => { b.elites[1] = b.capture; }, /unexpected repeat/);
  reject(b => { b.capture = b.elites[1]; }, /Missing repeat/);
  reject(b => { b.elites[1].mcap = true; }, /unexpected mcap/);
  reject(b => { b.elites[1].trials = 10000; }, /trials/);
  reject(b => { b.capture.repeat.build = '293b5bb7e4'; }, /repeat.build/);
  reject(b => { b.capture.repeat.catchRate = 1; }, /repeat.catchRate/);
  reject(b => { b.capture.repeat.minRate = 79; }, /repeat.minRate/);
  reject(b => { b.capture.repeat.misses.push({}); }, /repeat.misses/);
  reject((b, data) => { data.bosses.at(-1).eliteReward = b.eliteReward; }, /#73831 eliteReward/);
  for (const key of ['kind', 'type', 'zh', 'en']) reject(b => { b.eliteReward[key] = 'wrong'; }, /eliteReward/);
});

test('checks eligibility, cost, provenance, order and evidence on both stages', () => {
  for (const get of [b => b.capture, b => b.elites[1]]) {
    reject(b => { get(b).top10[0].ids[0] = get(b).top10[0].ids[1]; }, /illegal team/);
    reject(b => { get(b).squads[0].variants[0].orderIds = [1]; }, /orderIds/);
    reject(b => { get(b).squads[0].variants[0].costScore++; }, /measured cost/);
    reject(b => { get(b).squads[0].variants[0].sources.push('other'); }, /sources/);
    reject(b => { get(b).squads[0].coreCount++; }, /coreCount/);
    reject(b => { delete get(b).squads[0].variants[0].evidence; }, /missing evidence/);
    reject(b => { get(b).squads[0].variants[0].evidence.wins++; }, /measured win rate/);
    reject(b => { get(b).squads[0].variants[0].evidence.ci95[0]++; }, /Wilson CI/);
    reject(b => { get(b).top10[0].evidence = { ...get(b).top10[0].evidence, start: 123456789 }; }, /measured evidence/);
  }
  reject(b => { b.capture.squads[0].ids[0] = b.baseId; }, /illegal team/);
  reject(b => { b.capture.repeat.union.shared++; }, /source statistics/);
  reject(b => {
    const start = b.capture.top10[0].evidence.start;
    b.elites[1].top10[0].evidence.start = start;
    b.elites[1].squads[0].variants[0].evidence.start = start;
  }, /Overlapping verification windows/);
});

test('capture accepts fixed 10k and verifies the initial count on archived extensions', () => {
  const check = (wins, n, initialWins) => validateEvidence({ winRate: 100 * wins / n,
    evidence: { wins, n, initialWins, start: 200000000, ci95: wilson(wins, n) } }, 80, 'fixture');
  assert.equal(check(8200, 10000), true);
  assert.equal(check(8000, 10000), false);
  assert.throws(() => check(33000, 40000, 8300), /unexpected extension/);
  assert.throws(() => check(33000, 40000), /initialWins/);
  assert.throws(() => check(33000, 40000, 10001), /initialWins/);
  assert.equal(check(33000, 40000, 8150), true);
  assert.equal(check(32001, 40000, 8000), false);
});

test('audit refuses a stale plan, a missing independent sample or incorrect sources', () => {
  const foeId = bosses[0], stage = 'capture';
  const bucket = results.get(foeId).capture;
  const row = fixtureRows.get(`${foeId}/${stage}`);
  const { sources, ...sample } = row;
  const { build, version } = targets[foeId];
  const spec = { foeId, zoneId: foeId, elite: 1, chroma: 0, mcap: true };
  const plan = { build, version, phase: stage, spec, foeId, n: 10000, starts: [row.evidence.start], rows: [sample] };
  const key = digest(plan);
  const records = { 'capture-plan': { key, ...plan }, 'capture-samples': { key, foeId, phase: stage, build, rows: [sample] } };
  records['capture-0-initial'] = { key, parts: Array.from({length:20}, (_,i) => ({
    start: sample.evidence.start + i * 500, n:500, wins:Math.floor(sample.evidence.wins / 20) + Number(i < sample.evidence.wins % 20),
    turns:sample.avgTurns*500, ko:sample.avgKo*500, steps:sample.avgSteps*500, bossHp:sample.bossHp
  })) };
  const load = () => auditSamples(name => records[name], bosses, foeId, stage);
  const args = { foeId, stage, bucket, core, archive: { capture: [row], captureUnion: bucket.repeat.union },
    samples: load(), origins: new Map([[signature(sample), new Set(sources)]]) };
  assert.equal(auditStage(args).trials, 10000);
  records['capture-plan'].spec.mcap = false;
  assert.throws(load, /plan digest/);
  assert.throws(() => auditStage({ ...args, samples: [] }), /evidence count/);
  args.origins.get(signature(sample)).add('special');
  assert.throws(() => auditStage(args), /sources/);
});
