// node site/scripts/audit-raid-union.mjs kyogre-0247-research [foeId]
// Read-only: compare published results with the saved search and measurement records.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createEngine } from '../../sim/core/engine.mjs';
import { prepareLegendCandidates } from './prune-worker.mjs';
import { readCorePool } from './elite-core-preference.mjs';
import { displayRows } from './solve-raid-stages.mjs';
import { readData, signature, targets } from './raid-repeat.mjs';
import { byCost, digest, read, variants, windows } from './solve-raid-stages-samples.mjs';
import { rosterKey, sourceStats } from './union-raid-repeat.mjs';
import { validateEvidence, validateMegaRaids } from './validate-mega-raid-challenges.mjs';

const sources = ['regular', 'preferred', 'special'];

// Recompute the published metrics from the raw worker totals, not the summary.
export function auditBlocks(load, plan, key, rows) {
  const { phase, n, starts } = plan;
  const size = n === 10000 ? 6 : 100;
  const chunk = Math.min(n, 500);
  for (let offset = 0; offset < rows.length; offset += size) {
    const group = rows.slice(offset, offset + size);
    const parts = group.map(() => []);
    function append(label, indices, count) {
      if (!indices.length) return;
      const file = phase + '-' + offset + '-' + label;
      const raw = load(file);
      assert.equal(raw.key, key, file + ' plan');
      assert.equal(raw.parts.length, indices.length * count / chunk, file + ' block count');
      let pos = 0;
      for (const i of indices) for (let k = 0; k < count; k += chunk) {
        const p = raw.parts[pos++];
        assert.equal(p.start, starts[offset + i] + parts[i].length * chunk, file + ' block start');
        assert.equal(p.n, chunk, file + ' block size');
        assert.ok(Number.isInteger(p.wins) && p.wins >= 0 && p.wins <= chunk, file + ' block wins');
        assert.equal(p.bossHp, group[i].bossHp, file + ' boss HP');
        parts[i].push(p);
      }
    }
    const indices = [...group.keys()];
    const total = (i, field) => parts[i].reduce((sum, part) => sum + part[field], 0);
    append('initial', indices, n);
    if (n === 10000) {
      const extra = indices.filter(i => group[i].evidence.n === 40000);
      for (const i of extra) assert.equal(group[i].evidence.initialWins, total(i, 'wins'), phase + ' initial wins');
      append('extra', extra, 30000);
    }
    for (const [i, row] of group.entries()) {
      const ref = phase + ' sample ' + (offset + i);
      const count = total(i, 'n');
      assert.equal(row.evidence.n, count, ref + ' trials');
      assert.equal(row.evidence.wins, total(i, 'wins'), ref + ' raw wins');
      for (const [field, mean] of [['turns','avgTurns'], ['steps','avgSteps'], ['ko','avgKo']]) {
        assert.equal(row[mean], +(total(i, field) / count).toFixed(2), ref + ' ' + mean);
      }
    }
  }
}

// A search score, the publication itself, and the solver's summary are not independent samples.
export function auditSamples(load, bosses, foeId, phase) {
  const label = `#${foeId}/${phase}`;
  const { build, version } = targets[foeId];
  const { key, ...plan } = load(`${phase}-plan`);
  const samples = load(`${phase}-samples`);
  assert.equal(key, digest(plan), `${label} plan digest`);
  for (const record of [plan, samples]) {
    assert.equal(record.build, build, `${label} build`);
    assert.equal(record.foeId, foeId, `${label} foeId`);
    assert.equal(record.phase, phase, `${label} phase`);
  }
  assert.equal(plan.version, version, `${label} version`);
  assert.equal(samples.key, key, `${label} sample plan`);
  const { spec, starts, rows, n } = plan;
  assert.ok(spec.foeId === foeId && spec.zoneId === foeId && spec.elite === 1 && !spec.chroma, `${label} spec`);
  if (phase === 'elite1') assert.ok(!Object.hasOwn(spec, 'mcap'), `${label} unexpected mcap`);
  else assert.equal(spec.mcap, true, `${label} missing mcap`);
  const holdout = phase === 'history' || phase === 'capture';
  assert.equal(n, holdout ? 10000 : 100, `${label} trials`);
  assert.deepEqual(starts, windows(bosses, foeId)(phase, holdout ? 40000 : n, rows.length), `${label} seed windows`);
  assert.equal(rows.length, samples.rows.length, `${label} sample count`);
  for (const [i, row] of samples.rows.entries()) {
    const ref = `${label} sample ${i}`;
    assert.equal(signature(row), signature(rows[i]), `${ref} lineup`);
    assert.equal(row.evidence?.start, starts[i], `${ref} start`);
    validateEvidence(row, holdout ? targets[foeId].minRate : undefined, ref);
  }
  auditBlocks(load, plan, key, samples.rows);
  return samples.rows;
}

export function auditStage({ foeId, stage, bucket, archive, samples, origins, core, keep = new Set() }) {
  const label = `#${foeId}/${stage}`;
  const capture = stage === 'capture';
  const rows = archive[stage];
  const measured = new Map(samples.map(r => [signature(r), r]));
  assert.equal(measured.size, samples.length, `${label} duplicate samples`);
  assert.equal(rows.length, measured.size, `${label} evidence count`);
  assert.equal(origins.size, measured.size, `${label} missing source measurements`);
  const eligible = [];
  for (const { sources: claimed, ...row } of rows) {
    const sig = signature(row);
    assert.ok(measured.has(sig), `${label} missing independent sample: ${sig}`);
    assert.deepEqual(row, measured.get(sig), `${label} sample mismatch: ${sig}`);
    measured.delete(sig);
    const actual = sources.filter(name => origins.get(sig)?.has(name));
    assert.ok(actual.length, `${label} unknown source: ${sig}`);
    assert.deepEqual(claimed, actual, `${label} sources: ${sig}`);
    if (validateEvidence(row, capture ? targets[foeId].minRate : undefined, label)) {
      eligible.push({ ...row, sources: actual });
    }
  }
  // Apply the display limit only after independently checking the complete holdout set.
  const displayed = displayRows(eligible.sort(byCost), keep);
  const expected = [...Map.groupBy(displayed, rosterKey).values()].flat();
  const published = variants(bucket);
  const posted = new Set(published.map(signature));
  for (const row of eligible) if (keep.has(signature(row))) {
    assert.ok(posted.has(signature(row)), `${label} missing requalified historical build: ${signature(row)}`);
  }
  assert.equal(published.length, expected.length, `${label} published count`);
  for (const [index, row] of published.entries()) {
    const ref = `${label} published variant ${index + 1}`;
    assert.equal(signature(row), signature(expected[index]), `${ref} lineup`);
    for (const field of ['costScore', 'winRate', 'evidence', 'sources', 'avgTurns', 'avgSteps', 'avgKo', 'bossHp']) {
      assert.deepEqual(row[field], expected[index][field], `${ref} ${field}`);
    }
  }
  const union = sourceStats(expected, core);
  assert.deepEqual(archive[`${stage}Union`], union, `${label} archived statistics`);
  if (capture) assert.deepEqual(bucket.repeat.union, union, `${label} published statistics`);
  return { union, samples: rows.length, trials: rows.reduce((sum, row) => sum + row.evidence.n, 0),
    expanded: rows.filter(row => row.evidence.n === 40000).length };
}

export function auditBoss(root, boss, g, core) {
  const { foeId } = boss;
  const { build, version } = targets[foeId];
  const load = name => {
    const file = path.join(root, String(foeId), `${name}.json`);
    assert.ok(fs.existsSync(file), `#${foeId} missing research record: ${file}`);
    return read(file);
  };
  const archive = load('evidence');
  assert.ok(archive.foeId === foeId && archive.build === build && archive.version === version, `#${foeId} stale evidence`);
  const report = { foeId, build };
  const sample = phase => auditSamples(load, [...g.MegaRaid.BOSSES], foeId, phase);
  for (const [stage, bucket] of [['capture', boss.capture], ['elite1', boss.elites[1]]]) {
    const origins = new Map(), keep = new Set();
    const add = (row, source) => {
      const sig = signature(row);
      if (!origins.has(sig)) origins.set(sig, new Set());
      origins.get(sig).add(source);
    };
    for (const source of ['regular', 'preferred']) {
      const branch = load(`${stage}-${source}`);
      assert.ok(branch.build === build && branch.stage === stage && branch.source === source &&
        branch.result.foeId === foeId && branch.result.elite === 1, `#${foeId}/${stage} invalid ${source} archive`);
      for (const row of branch.result.bucket.qualifiedArchive) add(row, source);
    }
    const samples = sample(stage);
    if (stage === 'capture') {
      const specialists = load('special');
      assert.ok(specialists.build === build && specialists.foeId === foeId, `#${foeId} invalid specialist archive`);
      for (const lane of specialists.results) for (const row of lane.finalists) add(row, 'special');
      const cheap = sample('probe').filter(row => row.winRate >= 80).sort(byCost);
      const fairy = cheap.filter(row => row.ids.some(id => g.FORMS.baseOf(id) !== id && g.Game.DEX[id].types.includes('fairy')));
      for (const row of [...cheap.slice(0, 12), ...fairy.slice(0, 3)]) add(row, 'special');
      if (foeId === 73821) {
        const history = sample('history');
        const previous = load('history-origins');
        assert.equal(history.length, previous.length, `#${foeId} missing history`);
        for (const [i, item] of previous.entries()) {
          assert.equal(signature(item.row), signature(history[i]), `#${foeId} history ${i}`);
          if (item.published) keep.add(signature(item.row));
          for (const source of item.sources) add(item.row, source);
        }
        samples.push(...history);
      }
    } else {
      const original = name => read(path.join(root, '0245-original', `${name}.json`));
      const old = foeId === 73821 ? original('baseline').old :
        original('mega-raid-challenges').bosses.find(b => b.foeId === foeId).elites[1];
      const { eligible } = prepareLegendCandidates({ spec: { foeId, zoneId: foeId, elite: 1, chroma: 0 } });
      for (const row of [...variants(old), ...old.top10]) if (eligible(row.ids, row.monBuilds)) add(row, 'special');
    }
    report[stage] = auditStage({ foeId, stage, bucket, archive, samples, origins, core, keep });
  }
  return report;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const dir = path.resolve(process.argv[2] ?? 'kyogre-0247-research');
  const nested = Object.hasOwn(targets, path.basename(dir));
  const root = nested ? path.dirname(dir) : dir;
  const id = process.argv[3] ?? (nested ? path.basename(dir) : undefined);
  if (id !== undefined) assert.ok(Object.hasOwn(targets, id), `Unknown raid boss #${id}`);
  const engine = await createEngine({ autoUpdate: false });
  engine.g.Game.load();
  const data = readData();
  assert.equal(data.build, engine.manifest.build, 'The published raid data does not match the local engine');
  validateMegaRaids(data, engine.g);
  const core = readCorePool();
  const selected = data.bosses.filter(b => id === undefined || b.foeId === Number(id));
  const reports = selected.map(b => auditBoss(root, b, engine.g, core));
  console.log(JSON.stringify(reports));
}
