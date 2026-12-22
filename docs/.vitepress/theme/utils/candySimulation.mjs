import { defaultMember, tastePenalty } from './winModes.mjs';

// solve-candy-core and the Dark R5 retest use the candy taste profile of
// the exact battle form. In particular, Mega Rayquaza does not share #384's penalty.
function member(id, flavor) {
  const base = { ...defaultMember(id, 100), ban: [] };
  if (flavor === undefined) return base;
  const taste = flavor === '辣' ? 'atk' : 'spa';
  const penalty = [384, 487, 48701].includes(id) ? 'spd' : tastePenalty[taste];
  return { ...base, rank: 5, shiny: true, shinyBonus: 20, taste, penalty, tastePct: 20, penaltyPct: 20 };
}

export function validCandyDate(date) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0, 10) === date;
}

export function candySimulationRequest(row, tier, { date, night, autoSwitch }) {
  const { ids, flavors } = row[tier];
  if (tier === 'r5' && (flavors?.length !== ids.length || !flavors.every(f => f === '辣' || f === '涩'))) return null;
  if (!validCandyDate(date)) return null;
  return {
    mode: 'candy', target: row.type, date, fromFloor: 1, night, autoSwitch, runs: 1000, seed: 23001,
    team: ids.map((id, i) => member(id, tier === 'r5' ? flavors[i] : undefined))
  };
}
