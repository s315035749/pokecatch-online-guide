// Build-time gate for signed elite replay records. Never send source UIDs to the browser.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual as same } from 'node:util';
import { teamSimulation } from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import targets from '../docs/.vitepress/data/win-targets.json' with { type: 'json' };

export const replaySchema = 'elite-replay-f26/1';
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const simulator = { version: targets.version, build: targets.build, sha256: targets.sha256 };
// Keep the original seven-file byte contract. Bind the two new inputs in
// Git LF form, including on Windows after an autocrlf checkout.
const routeHash = path => sha(readFileSync(new URL('../docs/.vitepress/' + path, import.meta.url), 'utf8').replaceAll('\r\n', '\n'));
export const replayImplementation = digest([
  'teamSimulation', 'winRate', 'winCombat', 'winModes', 'winStats', 'winFloors', 'boxTeam/party'
].map(name => sha(readFileSync(new URL('../docs/.vitepress/theme/utils/' + name + '.mjs', import.meta.url))))
  .concat(routeHash('theme/utils/eliteWild.mjs'), routeHash('data/elite-wild.json')));

export function replayProof(row, settings) {
  const { key, stage, n, wins, turns, evidence: e, check } = row;
  const { request } = teamSimulation({ version: 1, request: { ...settings, runs: n, seed: e.first } });
  const hash = digest(request);
  const config = digest([key, stage, e.signature, e.first, n, wins, turns, hash,
    check.order, check.at, check.prereq, check.weather, check.weatherDamage ?? null]);
  return { request: hash, config };
}

export function approvedSeed(index, row, settings, sim = simulator) {
  const entry = index.byKey[row.key];
  const e = row.evidence;
  if (index.incremental && (entry?.ordered !== true || entry.measured !== row.version ||
      entry.measured !== simulator.version || entry.matched !== row.n || entry.attempted !== row.n ||
      entry.key !== row.key || !/^[a-f0-9]{64}$/.test(entry.trace))) return null;
  if (index.schema !== replaySchema || index.impl !== replayImplementation ||
      !same(simulator, sim) || !same(index.sim, sim) ||
      entry?.status !== 'pass' || entry.stage !== row.stage || entry.signature !== e.signature ||
      entry.first !== e.first || entry.n !== row.n || entry.wins !== row.wins ||
      entry.winTurns !== row.turns || settings.mode !== 'elite' ||
      settings.night !== row.night || !same(settings.team, row.team)) return null;
  const { request, config } = replayProof(row, settings);
  return entry.request === request && entry.config === config ? entry.first : null;
}

// Build time only. Pins come from the reviewed handoff, never from inside the packet.
// Keep historical approvals on their own engine. A retirement is a lock, not an alias.
export function mergeReplayProofs(packets, bindings) {
  const byKey = Object.create(null);
  const index = { schema: replaySchema, impl: replayImplementation, sim: simulator, incremental: true, byKey };
  for (const { bytes, sha256 } of packets) {
    if (sha(bytes) !== sha256) throw Error('Replay packet digest mismatch');
    const delta = JSON.parse(bytes);
    if (delta.incremental !== true || delta.schema !== index.schema ||
        delta.impl !== index.impl || !same(delta.sim, simulator)) throw Error('Replay implementation mismatch');
    for (const [key, entry] of Object.entries(delta.byKey)) {
      if (key !== entry.key || (Object.hasOwn(byKey, key) && !same(byKey[key], entry))) {
        throw Error('Conflicting replay key ' + key);
      }
      byKey[key] = entry;
      if (entry.status === 'locked' && entry.reason) continue;
      const binding = bindings.get(key);
      if (!binding || binding.row.key !== key || approvedSeed(index, binding.row, binding.settings) === null) {
        throw Error('Unverified replay key ' + key);
      }
    }
  }
  return index;
}

// The settings must come from the assembled card, not a regenerated reference formation.
export function applyReplaySeed(build, index, row, settings) {
  delete build.replaySeed;
  if (build.n !== row.n || build.wins !== row.wins || build.turns !== row.turns ||
      build.night !== settings.night) return;
  const seed = approvedSeed(index, row, settings);
  if (seed !== null) build.replaySeed = seed;
}
