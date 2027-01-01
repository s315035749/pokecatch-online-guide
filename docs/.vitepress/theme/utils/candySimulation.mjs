import finalGuide from '../../data/candy-guide-f43.json' with { type: 'json' };
import meta from '../../data/meta.json' with { type: 'json' };
import targets from '../../data/win-targets.json' with { type: 'json' };
import { sameBuild, tastePenalty } from './winModes.mjs';
import { editMoves } from './boxTeam/party.mjs';
import { teamSimulation } from './teamSimulation.mjs';

// Only the historical table encodes its members as parallel id/flavor arrays.
// The penalty depends on the battle form. Mega Rayquaza differs from #384.
function historicalTeam({ ids, flavors }) {
  if (flavors?.length !== 6 || !flavors.every(f => f === '辣' || f === '涩')) return null;
  return ids.map((id, i) => {
    const taste = flavors[i] === '辣' ? 'atk' : 'spa';
    const penalty = [384, 487, 48701].includes(id) ? 'spd' : tastePenalty[taste];
    return { id, level: 100, rank: 5, shiny: true, shinyBonus: 20, taste, penalty, tastePct: 20, penaltyPct: 20, ban: [] };
  });
}

const amount = n => Number.isFinite(n) && n >= 0;
const payout = p => ['rare', 'xl', 'big', 'xp'].every(k => amount(p?.[k]));
const count = n => Number.isInteger(n) && n > 0;

function completeMember(m, id) {
  if (!m || m.id !== id || !count(id) || !count(m.level) || !Number.isInteger(m.rank) ||
      typeof m.shiny !== 'boolean' || !amount(m.shinyBonus) || typeof m.taste !== 'string' ||
      typeof m.penalty !== 'string' || !amount(m.tastePct) || !amount(m.penaltyPct) ||
      !Array.isArray(m.ban) || !m.ban.every(key => typeof key === 'string')) return false;
  if (m.up === undefined) return !m.h;
  // An empty point profile overrides percentage bonuses in the simulator.
  return m.up && Object.keys(m.up).length > 0 && typeof m.h === 'string' && m.sw && count(m.n);
}

export const historicalGuide = data => data.method === 'historical-5F-projection';

// The importer and entry tests pin the whole export by SHA-256. Only its unchanged
// rows have been checked for an editable estimate on these exact models.
const reviewedExport = JSON.stringify(finalGuide);
const reviewedRows = new WeakMap();
const factory401 = targets.version === '0.6.401' && targets.build === 'facbf5cb7b' &&
  targets.sha256 === '95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336';
const reviewedModel = factory401 || (targets.version === '0.6.342' && targets.build === '89eb0ac82c' &&
  targets.sha256 === '9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b');

// Keep the full type picker for partial deliveries. Never fill a missing result
// with a different build's team, a reward inferred from mean floors, or zeros.
export function candyGuide(data) {
  const historical = historicalGuide(data);
  const reviewed = reviewedModel && data.gameVersion === '0.6.35' && data.build === '4683d5b759' &&
    data.appSha === '443c0fff1a1908f1772dc05aaa6326f829a222e74a880a937e21078b7fc48682' &&
    JSON.stringify(data) === reviewedExport;
  const rows = new Map(data.types.map(row => [row.type, row.r5]));
  const results = {};
  for (const type of Object.keys(meta.types)) {
    const r = rows.get(type);
    if (r?.ids?.length !== 6 || !payout(r.daily2) || !payout(r.perRun) ||
        ![r.avg, r.min, r.max].every(amount) || !r.reach ||
        !Object.values(r.reach).every(p => amount(p) && p <= 1)) continue;
    const sample = r.sample ?? (historical && { version: data.sampleVersion, build: data.sampleBuild, trials: data.trials });
    if (!count(sample?.trials) || !sample.version || !sample.build) continue;
    const team = historical ? historicalTeam(r) : r.team;
    if (!historical && (!data.method || !/^[a-f0-9]{64}$/.test(data.appSha) || !r.source ||
        data.gameVersion !== sample.version || data.build !== sample.build || !count(sample.days) ||
        typeof r.night !== 'boolean' || typeof r.autoSwitch !== 'boolean')) continue;
    if (!Array.isArray(team) || team.length !== 6 || !team.every((m, i) => completeMember(m, r.ids[i]))) continue;
    results[type] = { ...r, type, team, sample, historical, appSha: data.appSha,
      rewardVersion: historical && !r.sample ? data.rewardVersion : sample.version,
      night: historical ? false : r.night, autoSwitch: historical ? true : r.autoSwitch };
    if (reviewed) reviewedRows.set(results[type], JSON.stringify(results[type]));
  }
  return results;
}

export const candyModelVersion = targets.version;
export function validCandyDate(date) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date;
}

// Materialize the source settings before the simulator compatibility check.
export function candyBattleInput(row, { date, autoSwitch = row.autoSwitch }) {
  return {
    mode: 'candy', target: row.type, date, fromFloor: row.fromFloor ?? 1, night: row.night, autoSwitch,
    runs: 1000, seed: 23001, team: structuredClone(row.team)
  };
}

export function candySimulationRequest(row, { date, autoSwitch = row.autoSwitch }) {
  if (!sameBuild || !validCandyDate(date) || (row.fromFloor ?? 1) !== 1 || (row.weather ?? 'clear') !== 'clear') return null;
  const nativeModel = targets.version === row.sample.version && targets.build === row.sample.build && targets.sha256 === row.appSha;
  if (!row.historical && !nativeModel && reviewedRows.get(row) !== JSON.stringify(row)) return null;
  const request = candyBattleInput(row, { date, autoSwitch });
  try {
    // Use the receiver's actual form, party and taste checks. Its plan is lazy.
    const { request: accepted, plan } = teamSimulation({ version: 1, request });
    if ((plan.night ?? request.night) !== request.night || accepted.team.some(m =>
      m.ban.length && !editMoves({ ...m, ban: [] }, { disable: m.ban }))) return null;
    // sw and n describe feeding history. Only up and h affect battle stats.
    return accepted;
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}
