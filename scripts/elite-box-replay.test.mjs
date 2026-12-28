import test from 'node:test';
import assert from 'node:assert/strict';
import targets from '../docs/.vitepress/data/win-targets.json' with { type: 'json' };
import { createHash } from 'node:crypto';
import { applyReplaySeed, approvedSeed, replayProof, replaySchema, replayImplementation, mergeReplayProofs } from './elite-box-replay.mjs';

const sim = { version: targets.version, build: targets.build, sha256: targets.sha256 };
const team = [435,589,55501,289,376,248].map((id,i) => ({
  id, level: 100, rank: 5, shiny: true, shinyBonus: i ? 20 : 14, ban: [], taste: '',
  ...i ? {} : { eliteGuest: true, source: 'loan' }
}));
const settings = { mode: 'elite', target: 638, tier: 1, night: false, autoSwitch: true, team };
const row = {
  key: 'positive', stage: 'elite/638/1', night: false, team, n: 200, wins: 175, turns: 1600,
  evidence: { first: 730000002, signature: 'a'.repeat(64) },
  check: { order: team.map(m => 'test-' + m.id), at: '2027-01-05T12:00:00.000Z', prereq: ['normal/638'], weather: 'clear' }
};
const pass = {
  ...row.evidence, ...replayProof(row,settings), status: 'pass', stage: row.stage,
  n: row.n, wins: row.wins, winTurns: row.turns
};
const index = { schema: replaySchema, sim, impl: replayImplementation, byKey: { positive: pass } };
const build = () => ({ night: false, n: row.n, wins: row.wins, turns: row.turns, replaySeed: 123 });

test('only a matching verified card can acquire a replay seed', () => {
  const card = build();
  applyReplaySeed(card,index,row,settings);
  assert.equal(card.replaySeed,row.evidence.first);
  assert.deepEqual(Object.keys(card).sort(),Object.keys(build()).sort());
  card.turns++;
  applyReplaySeed(card,index,row,settings);
  assert.ok(!Object.hasOwn(card,'replaySeed'));
});

test('remove stale Cobalion replay seeds on first clear and rematch even with matching proof', () => {
  for (const [first,tier,suffix] of [[1002012001,1,''],[669010001,5,''],[670003001,5,'/repeat']]) {
    const key = 'tf21-' + first;
    const copy = { ...row, key, stage: 'elite/638/' + tier + suffix, evidence: { ...row.evidence, first } };
    const q = { ...settings, tier };
    const entry = { ...pass, ...replayProof(copy,q), stage: copy.stage, first, status: 'locked', reason: 'timing' };
    const card = { ...build(), replaySeed: first };
    applyReplaySeed(card,{ ...index, byKey: { [key]: entry } },copy,q);
    assert.ok(!Object.hasOwn(card,'replaySeed'));
  }
});

test('source, configuration, model and original key are independently bound', () => {
  const reject = (idx,r = row,q = settings) => assert.equal(approvedSeed(idx,r,q),null);
  reject({ ...index, schema: 'elite-replay-f25/1' });
  reject({ ...index, sim: { ...sim, sha256: 'b'.repeat(64) } });
  reject({ ...index, impl: 'different' });
  reject(index,{ ...row, key: 'missing' });
  reject({ ...index, byKey: { alias: pass } },{ ...row, key: 'alias' });
  for (const field of ['request','config']) reject({ ...index, byKey: { positive: { ...pass, [field]: undefined } } });
  for (const change of [{ order: row.check.order.toReversed() }, { at: '2027-01-06T12:00:00.000Z' },
    { prereq: [] }, { weather: 'rain' }, { weatherDamage: { fire: 2 } }]) {
    reject(index,{ ...row, check: { ...row.check, ...change } });
  }
  reject(index,{ ...row, evidence: { ...row.evidence, signature: 'c'.repeat(64) } });
  reject(index,{ ...row, wins: 174 });
  reject(index,row,{ ...settings, tier: 2 });
  for (const change of [{ shinyBonus: 8 }, { rank: 3 }, { level: 99 }, { ban: ['zap-cannon'] }]) {
    const altered = team.with(3,{ ...team[3], ...change });
    reject(index,{ ...row, team: altered },{ ...settings, team: altered });
  }
  const swapped = [team[1],team[0],...team.slice(2)];
  reject(index,{ ...row, team: swapped },{ ...settings, team: swapped });
});

test('an illegal guest still triggers the transfer validator after the stale seed is removed', () => {
  for (const change of [{ eliteGuest: false }, { ban: ['tackle'] }]) {
    const altered = team.with(0,{ ...team[0], ...change });
    const card = build();
    assert.throws(() => applyReplaySeed(card,index,{ ...row, team: altered },{ ...settings, team: altered }),RangeError);
    assert.ok(!Object.hasOwn(card,'replaySeed'));
  }
});

test('incremental evidence is pinned, versioned and matched per trial, including late batches', () => {
  const measured = sim.version;
  const record = { ...pass, key: row.key, measured, ordered: true, attempted: row.n, matched: row.n, trace: 'c'.repeat(64) };
  const checked = { ...row, version: measured };
  const bindings = new Map([[row.key, { row: checked, settings }]]);
  function packet(byKey, overrides = {}) {
    const bytes = Buffer.from(JSON.stringify({ ...index, incremental: true, byKey, ...overrides }));
    return { bytes, sha256: createHash('sha256').update(bytes).digest('hex') };
  }
  const good = packet({ positive: record });
  const old = packet({ retired: { key: 'retired', status: 'locked', reason: 'different-capture-uid' } });
  const merged = mergeReplayProofs([old, good, good], bindings);
  assert.equal(approvedSeed(merged,checked,settings),record.first);
  assert.equal(approvedSeed(merged,{ ...checked, version: '0.6.341' },settings),null);
  assert.equal(approvedSeed(merged,{ ...checked, key: 'retired' },settings),null);
  assert.equal(approvedSeed(merged,{ ...checked, key: 'missing' },settings),null);
  assert.throws(() => mergeReplayProofs([{ ...good, bytes: old.bytes }], bindings), /digest/);
  assert.throws(() => mergeReplayProofs([good], new Map()), /Unverified/);
  for (const change of [{ impl: 'old' }, { incremental: false }, { sim: { ...sim, build: 'old' } }]) {
    assert.throws(() => mergeReplayProofs([packet({ positive: record },change)],bindings), /implementation/);
  }
  for (const change of [{ status: 'pending' }, { matched: 199 }, { ordered: false }, { measured: '0.6.341' },
    { attempted: 0 }, { trace: null }, { first: record.first+1 }, { config: pass.request }]) {
    assert.throws(() => mergeReplayProofs([packet({ positive: { ...record, ...change } })], bindings), /Unverified/);
  }
  for (const change of [{ order: [...row.check.order.slice(0,-1),'unearned-uid'] }, { at: '2027-01-01' }]) {
    const r = { ...checked, check: { ...checked.check, ...change } };
    assert.throws(() => mergeReplayProofs([good], new Map([[row.key, { row: r, settings }]])), /Unverified/);
  }
  const retired = packet({ positive: { key: row.key, status: 'locked', reason: 'no-paired-gain' } });
  for (const list of [[good,retired],[retired,good]]) assert.throws(() => mergeReplayProofs(list, bindings), /Conflicting/);
});
