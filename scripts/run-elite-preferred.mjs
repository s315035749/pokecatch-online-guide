// node site/scripts/run-elite-preferred.mjs HANDOFF FOLLOWUP OUTPUT WORKERS [key ...]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { createEngine } from '../../sim/core/engine.mjs';
import { readCorePool, eliteFinalSeed, mergeEliteCandidates } from './elite-core-preference.mjs';

const [root, follow, out, count, ...filter] = process.argv.slice(2);
const parallel = Number(count);
assert(root && follow && out && Number.isInteger(parallel) && parallel >= 1 && parallel <= 17);
const json = f => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const hash = f => createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const baseline = json(path.join(root, 'snapshot-manifest.json'));
const done = json(path.join(follow, 'final.json'));
assert(done.checksPassed && done.complete === 315 && done.build === baseline.build);
const saved = new Map(baseline.files.map(x => [x.path, x.sha256]));
const additions = new Map(done.copied.map(x => [x.path, x.sha256]));
function readOld(name) {
  const rel = `old-method-research/${name}.json`;
  const source = additions.has(rel) ? follow : path.join(root, 'snapshot');
  const f = path.join(source, 'elite', rel);
  assert.equal(hash(f), additions.get(rel) ?? saved.get('elite/' + rel), rel);
  return json(f);
}
const manifest = readOld('manifest');
const engine = await createEngine({ autoUpdate: false, indexStoryForSimulation: true });
assert.equal(manifest.build, engine.manifest.build);
assert.equal(manifest.build, done.build);
assert.equal(new Set(manifest.jobs.map(j => j.key)).size, 315);
const preferredCore = readCorePool();
const dependencies = ['prune-worker', 'elite-core-preference', 'elite-cost-model', 'legend-lineup-rules', 'shiny-dex-helper', 'elite-frontier', 'run-elite-preferred'];
const fingerprint = () => Object.fromEntries(dependencies.map(name => [name, hash(new URL(`./${name}.mjs`, import.meta.url))]));
const files = fingerprint();
assert.equal(files['elite-cost-model'], manifest.files.cost);
assert.equal(files['legend-lineup-rules'], manifest.files.rules);
assert.equal(hash(new URL('../shared/challenge-quotas.mjs', import.meta.url)), manifest.files.quota);
const settings = { build: manifest.build, files, originalWorker: manifest.files.worker, coreIds: [...preferredCore].sort((a, b) => a - b) };
const jobs = manifest.jobs.filter(j => !filter.length || filter.includes(j.key));
assert.equal(jobs.length, filter.length || 315);
const evidence = new Map();
for (const job of jobs) {
  const old = readOld(job.key);
  assert.equal(old.build, manifest.build);
  assert.equal(old.key, job.key);
  assert.equal(old.originalBucket.trials, 100);
  assert.deepEqual(old.paired.seeds, [eliteFinalSeed(job.foeId, job.elite, 0), 93931, 100]);
  evidence.set(job.key, old.originalBucket.qualifiedArchive);
}
const quickStats = rows => {
  const teams = new Map(rows.map(r => [[...r.ids].sort((a,b) => a-b).join(','), r.ids]));
  const counts = [...teams.values()].map(ids => ids.filter(id => preferredCore.has(id)).length);
  return { teams: teams.size, coreSlots: counts.reduce((a,b) => a+b, 0), atLeastFour: counts.filter(n => n >= 4).length };
};
const emit = (name, data) => {
  const target = path.join(out, name + '.json');
  const tmp = `${target}.${process.pid}.part`;
  fs.writeFileSync(tmp, JSON.stringify(data), { flag: 'wx' });
  fs.linkSync(tmp, target);
  fs.unlinkSync(tmp);
};
fs.mkdirSync(out, { recursive: true });
const config = path.join(out, 'config.json');
if (fs.existsSync(config)) assert.deepEqual(json(config), settings);
else emit('config', settings);
const queue = [];
const summary = [];
for (const job of jobs) {
  const file = path.join(out, job.key + '.json');
  if (!fs.existsSync(file)) { queue.push(job); continue; }
  const prev = json(file);
  assert.equal(prev.key, job.key);
  assert.equal(prev.build, settings.build);
  assert.equal(prev.regular.teams, quickStats(evidence.get(job.key)).teams);
  assert(prev.groups.length >= prev.regular.teams);
  summary.push(prev.metrics);
}
const checkAll = job => {
  const old = evidence.get(job.key);
  const groups = mergeEliteCandidates(old, [], preferredCore);
  assert.equal(groups.length, quickStats(old).teams);
};
jobs.forEach(checkAll);
const lanes = Math.min(parallel, queue.length, Math.max(1, os.availableParallelism()-4), Math.max(0, Math.floor((os.freemem()/1048576 - 6144)/480)));
if (queue.length && !lanes) throw new Error('Not enough memory to reserve 6 GiB');
console.log(JSON.stringify({ build: settings.build, jobs: jobs.length, remaining: queue.length, lanes, out }));
let failure;
async function lane() {
  const worker = new Worker(new URL('./prune-worker.mjs', import.meta.url));
  try {
    while (!failure && queue.length) {
      const job = queue.shift();
      const msg = await new Promise((resolve, reject) => {
        const onError = err => { worker.off('message', onMessage); reject(err); };
        const onMessage = msg => { worker.off('error', onError); resolve(msg); };
        worker.once('error', onError);
        worker.once('message', onMessage);
        worker.postMessage({ id: job.key, spec: job.spec, elite: job.elite, existingTop10: [], historyFirst: false, preferredCore, includeQualifiedArchive: true });
      });
      if (!msg.ok) throw new Error(`${job.key}: ${msg.error}`);
      assert.equal(msg.id, job.key);
      assert.equal(msg.result.foeId, job.foeId);
      assert.equal(msg.result.elite, job.elite);
      const { qualifiedArchive: fresh, trials, searchBattles, testedBuilds } = msg.result.bucket;
      assert.equal(trials, 100);
      assert(searchBattles >= 100 * testedBuilds);
      assert.deepEqual(fingerprint(), files);
      const old = evidence.get(job.key);
      const groups = mergeEliteCandidates(old, fresh, preferredCore);
      const regular = quickStats(old), preferred = quickStats(fresh);
      assert(groups.length >= regular.teams && groups.length >= preferred.teams);
      assert(groups[0].variants[0].costScore <= Math.min(...old.map(x => x.costScore)));
      const metrics = { key: job.key, regular, preferred, union: groups.length, searchBattles, testedBuilds };
      emit(job.key, { ...metrics, metrics, build: settings.build, trials, researchOnly: true, groups });
      summary.push(metrics);
      console.log(JSON.stringify({ completed: summary.length, ...metrics }));
    }
  } catch (err) { failure ??= err; }
  finally { await worker.terminate(); }
}
await Promise.all(Array.from({ length: lanes }, lane));
if (failure) throw failure;
assert.equal(summary.length, jobs.length);
assert.deepEqual(fingerprint(), files);
for (const [key,h] of Object.entries(baseline.baseline)) {
  assert.equal(hash(new URL(`../docs/.vitepress/data/${key}.json`, import.meta.url)), h);
}
const total = key => summary.reduce((s,row) => s + row[key], 0);
const stats = key => {
  const sum = field => summary.reduce((s,row) => s + row[key][field], 0);
  return { teams: sum('teams'), meanCoreMembers: sum('coreSlots') / sum('teams'), atLeastFour: sum('atLeastFour') };
};
const totals = { build: manifest.build, completed: summary.length, regular: stats('regular'), preferred: stats('preferred'), union: total('union'), searchBattles: total('searchBattles'), researchOnly: true };
if (summary.length === 315 && !fs.existsSync(path.join(out,'summary.json'))) emit('summary', { ...totals, buckets: summary });
console.log(JSON.stringify(totals));
