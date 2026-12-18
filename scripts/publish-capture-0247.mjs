// Rebuild the audited 0.6.247 capture archive from the original receipts and the
// independent, encounter-conditioned simulations. The serial checkpoints remain partial.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {root, digest, read, primaryEvidence} from './solve-capture-union.mjs';
import {continuation, partialHistory, serialDir} from './serial-capture.mjs';
import {supplement} from './solve-raid-chroma.mjs';
import {historyPlan} from './replay-raid-chroma.mjs';
import {context, union} from './solve-roam-duels.mjs';
import {buildBucket, verifyUnion} from './publish-capture-union.mjs';

const target = fileURLToPath(new URL('../docs/.vitepress/data/capture-union-v1.json', import.meta.url));
const remaining = ['shiny-73801', 'shiny-73811'];
const serial = name => read(path.join(serialDir, name+'.json'));
const json = value => JSON.parse(JSON.stringify(value));
const keys = list => list.map(row => row.key).sort();

export function validateCoverage(jobs, initial, duels, roamJobs) {
  assert.equal(jobs.length, 138);
  assert.equal(new Set(keys(jobs)).size, jobs.length);
  for (const job of jobs) assert.equal(job.key, job.mode+'-'+job.spec.foeId);
  assert.equal(jobs.filter(job => job.mode === 'normal').length, 67);
  assert.equal(jobs.filter(job => job.mode === 'shiny').length, 71);
  for (const [audit, size] of [[initial,128], [duels,136]]) {
    assert.equal(audit.verified, size);
    assert.equal(audit.results.length, size);
    assert.deepEqual(keys([...audit.results, ...audit.blocked]), keys(jobs), 'Duplicate or missing capture target');
  }
  assert.deepEqual(keys(duels.blocked), remaining);
  assert.deepEqual(keys(initial.blocked), [...remaining, ...keys(roamJobs)].sort());
  const index = new Map(duels.results.map(row => [row.key, row]));
  for (const original of initial.results) assert.deepEqual(index.get(original.key), original, original.key);
  return index;
}

export async function inputs() {
  const ctx = await context();
  const {current, h} = ctx;
  const primary = primaryEvidence(current), patch = supplement(current, primary), rh = historyPlan(patch);
  const ext = continuation(current, primary);
  const status = serial('status'), initial = serial('capture-audit'), duels = serial('capture-duel-audit');
  assert.deepEqual(status.revisions, {primary:primary.revision, solver:current.revision, history:h.revision, raid:patch.revision});
  assert.equal(initial.raid, patch.revision);
  assert.equal(initial.raidHistory, rh.revision);
  assert.equal(initial.history, h.revision);
  assert.equal(duels.history, h.revision);
  assert.equal(duels.revision, ctx.revision);
  assert.equal(duels.mode, ctx.manifest.mode);
  assert.equal(duels.scope, 'offline-combat-only');
  const index = validateCoverage(current.jobs, initial, duels, ctx.jobs);
  assert.deepEqual(keys([...h.jobs, ...patch.jobs]), keys(current.jobs));
  for (const set of [ctx, h, patch]) assert.equal(digest(read(path.join(set.dir, 'plan.json'))), set.revision);
  assert.deepEqual(read(path.join(ext.dir, 'plan.json')), {parent:primary.revision, revision:current.revision, plan:current.manifest});
  const checkpoint = read(path.join(h.dir, 'progress.json'));
  const complete = read(path.join(ctx.dir, 'complete.json'));
  assert.equal(complete.revision, ctx.revision);
  assert.deepEqual(Object.keys(complete.verified).sort(), keys(ctx.jobs));
  return {ctx, current, primary, ext, h, patch, rh, checkpoint, complete, index};
}

function existingBucket(job, state) {
  const {ctx, primary, ext, h, checkpoint, complete, index} = state;
  const {hash, ...expected} = index.get(job.key);
  let bucket;
  if (ctx.jobs.some(row => row.key === job.key)) {
    const result = union(ctx, job); // replays receipt validation including shared seed windows
    assert.equal(digest(result), hash, job.key);
    assert.deepEqual(complete.verified[job.key], index.get(job.key));
    assert.equal(digest(read(path.join(ctx.dir, job.key+'-union.json'))), hash);
    bucket = {...result.combined, combatOnly:'roam'};
  } else {
    assert(!state.rh.candidates.has(job.key), 'Old route-dependent raid cannot be published');
    const branches = {...ext.branches(job), history:partialHistory(job, h, checkpoint)};
    bucket = json(buildBucket(job, branches, primary));
    verifyUnion(job, bucket, branches);
  }
  assert.deepEqual(bucket.union, expected, job.key+' diverged from verified evidence');
  return bucket;
}

export function summarize(state, data, partial = false) {
  const summary = {targets:0, branches:0, history:{ordinary:0, raid:0}};
  const jobs = state.current.jobs.filter(job => !partial || !state.rh.candidates.has(job.key));
  for (const mode of ['normal','shiny']) {
    const stats = summary[mode] = {targets:0, teams:0, variants:0, displayVariants:0, battles:0, empty:[]};
    const group = jobs.filter(j => j.mode === mode);
    assert.deepEqual(Object.keys(data[mode]).sort(), group.map(j => String(j.spec.foeId)).sort());
    for (const job of group) {
      const bucket = data[mode][job.spec.foeId], u = bucket.union;
      assert.equal(u.key, job.key);
      assert.equal(bucket.gameVersion, data.version);
      assert.equal(bucket.foeId, job.spec.foeId);
      assert.equal(bucket.trials, 100);
      assert.equal(bucket.captureUnion, true);
      assert.equal(bucket.squads.length, u.teams);
      assert.ok(bucket.bossHp > 0, job.key+' invalid HP');
      const raid = state.rh.candidates.has(job.key);
      const historical = (raid ? state.rh : state.h).candidates.get(job.key).length;
      assert.equal(u.history.tested, historical, job.key+' incomplete history');
      assert.equal(u.history.battles, historical * 100);
      summary.history[raid ? 'raid' : 'ordinary'] += historical;
      stats.battles += u.history.battles;
      for (const source of ['regular','preferred']) {
        const b = u[source];
        assert.ok(Number.isSafeInteger(b.battles) && b.battles > 0, job.key+' '+source);
        stats.battles += b.battles;
        summary.branches++;
      }
      stats.targets++; summary.targets++;
      for (const k of ['teams','variants','displayVariants']) stats[k] += u[k];
      if (!u.teams) stats.empty.push({id:job.spec.foeId, peak:u.peak});
    }
  }
  assert.equal(summary.targets, partial ? 130 : 138);
  assert.equal(summary.branches, 2 * summary.targets);
  assert.deepEqual(summary.history, {ordinary:1762, raid:partial ? 0 : 97});
  return summary;
}

export function auditedBase(state) {
  const {ctx, current, primary, h, patch, rh, index} = state;
  const {version, build} = primary.manifest;
  const data = {version,build,revision:primary.revision,solverRevision:current.revision,
    captureHistoryRevision:h.revision,raidRevision:patch.revision,historyRevision:rh.revision,
    roaming:{scope:'offline-combat-only',revision:ctx.revision,targets:keys(ctx.jobs)},
    catchRate:primary.g.CONFIG.ELITE.CHROMA.CATCH,normal:{},shiny:{}};
  // The six older raid records describe their route team's regional Dex bonuses.
  // Use them only as controls. Re-evaluate every shiny raid at its listed training.
  for (const job of h.jobs) {
    assert(index.has(job.key));
    data[job.mode][job.spec.foeId] = existingBucket(job, state);
  }
  return {data, summary:summarize(state, data, true)};
}

export function certifyCalibration(state, fixed) {
  assert.match(fixed.revision, /^[a-f0-9]{64}$/);
  assert.equal(state.patch.jobs.length, 8);
  assert.deepEqual(Object.keys(fixed.branches).sort(), keys(state.patch.jobs));
  const refs = keys(state.patch.jobs).filter(key => !remaining.includes(key));
  const {trials, matched, wins, byKey} = fixed.calibration;
  assert.equal(refs.length, 6);
  assert.equal(fixed.calibration.bosses, refs.length);
  assert.deepEqual(Object.keys(byKey).sort(), refs);
  let total = 0, successes = 0;
  for (const key of refs) {
    const r = byKey[key];
    assert.ok(Number.isInteger(r.trials) && r.trials === state.rh.candidates.get(key).length * 100, key+' insufficient calibration');
    assert.equal(r.matched, r.trials, key+' replay mismatch');
    assert.ok(Number.isInteger(r.wins) && r.wins >= 0 && r.wins <= r.trials);
    total += r.trials; successes += r.wins;
  }
  assert.equal(total, 7200);
  assert.equal(matched, total);
  assert.equal(trials, total);
  assert.equal(wins, successes);
  assert.ok(wins > 0 && wins < trials, 'Expected both wins and defeats');
}

export function assemble(state, fixed) {
  certifyCalibration(state, fixed);
  const plan = read(path.join(fixed.dir,'plan.json'));
  assert.equal(digest(plan), fixed.revision);
  assert.equal(plan.dexSource,'candidate-lineup');
  assert.equal(plan.controlDexSource,'route-lineup');
  assert.equal(plan.history,state.rh.revision);
  const {data} = auditedBase(state);
  data.fixedRaids = {scope:'offline-combat-only', targets:keys(state.patch.jobs), revision:fixed.revision,
    dexSource:plan.dexSource, controlDexSource:plan.controlDexSource, calibration:fixed.calibration};
  for (const job of state.patch.jobs) {
    const branches = fixed.branches[job.key];
    assert.equal(branches.history.testedBuilds, state.rh.candidates.get(job.key).length);
    for (const source of ['regular','preferred']) {
      assert.equal(branches[source].bossHp, branches.history.bossHp, job.key+' inconsistent starting HP');
    }
    const bucket = buildBucket(job, branches, state.primary);
    assert(!data.shiny[job.spec.foeId]);
    data.shiny[job.spec.foeId] = {...bucket, combatOnly:'raid'};
  }
  const body = JSON.stringify(data)+'\n', decoded = JSON.parse(body);
  const summary = summarize(state, decoded);
  const results = state.current.jobs.map(job => {
    const bucket = decoded[job.mode][job.spec.foeId];
    const simulated = data.fixedRaids.targets.includes(job.key) ? 'raid' : data.roaming.targets.includes(job.key) ? 'roam' : undefined;
    assert.equal(bucket.combatOnly, simulated);
    if (simulated === 'raid') verifyUnion(job, bucket, fixed.branches[job.key]);
    return {hash:digest(bucket), ...bucket.union};
  });
  const report = {version:data.version, build:data.build, verified:summary.targets,
    revision:digest(decoded), partial:false, blocked:[], summary, roaming:data.roaming, fixedRaids:data.fixedRaids, results};
  return {body, report};
}

function replace(file, body, original) {
  const tmp = file+'.'+process.pid+'.part';
  fs.writeFileSync(tmp, body, {flag:'wx'});
  try {
    assert.equal(fs.existsSync(file) ? fs.readFileSync(file,'utf8') : null, original, 'Concurrent change: '+file);
    fs.renameSync(tmp,file);
  } finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
}

async function publish(check) {
  const output = path.join(serialDir, 'capture-release-0247.json');
  const before = fs.existsSync(target) ? fs.readFileSync(target,'utf8') : null;
  const previous = fs.existsSync(output) ? fs.readFileSync(output,'utf8') : null;
  const state = await inputs();
  const {readFixedRaids} = await import('./solve-fixed-raids.mjs');
  const {body,report} = assemble(state, readFixedRaids(state));
  const evidence = JSON.stringify(report)+'\n';
  if (check) {
    assert.ok(before === body, 'Capture data differs from the recomputed release');
    assert.ok(previous === evidence, 'Capture audit differs from the recomputed release');
  } else {
    replace(output, evidence, previous);
    replace(target, body, before);
  }
  console.log(JSON.stringify({check, revision:report.revision, bytes:Buffer.byteLength(body), ...report.summary}));
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const args = process.argv.slice(2);
  assert(args.length === 1 && ['--audit-base','--write','--check'].includes(args[0]),
    'Specify --audit-base, --write or --check');
  if (args[0] === '--audit-base') console.log(JSON.stringify(auditedBase(await inputs()).summary));
  else await publish(args[0] === '--check');
}
