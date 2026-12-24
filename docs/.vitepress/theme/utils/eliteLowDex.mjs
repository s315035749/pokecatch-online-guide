import points from '../../data/elite-low-dex.json' with { type: 'json' };
import dex from '../../data/pokemon-index.json' with { type: 'json' };
import { elitePublicRequest } from './elitePublicSimulation.mjs';

export function lowDexMemberMatch(id, query, pokeName) {
  return points[id]?.some(({ orderIds }) => orderIds.some(mon =>
    dex[mon].nameZh.includes(query) || pokeName(mon).toLowerCase().includes(query)));
}

// Merge only after the archive's minimum-per-roster pass. The same six members
// can have different leads, training, or a different clock (notably Slowbro).
export function withLowDex(squads, id) {
  if (!points[id]) return squads;
  const result = [...squads];
  for (const { dex: registered, wins, n, seed, ...build } of points[id]) {
    const ids = build.orderIds;
    const compKey = [...ids].sort((a, b) => a - b).join(',');
    const index = result.findIndex(s => s.compKey === compKey);
    const legendCount = ids.filter(mon => dex[mon].legendary || dex[mon].mythical).length;
    const squad = result[index] ?? {
      compKey, ids, namesZh: ids.map(mon => dex[mon].nameZh), rank: result.length + 1,
      legendCount, isZeroLegend: !legendCount, hasZeroShiny: false, hasZeroTaste: false, hasZeroRank: false,
      variants: [], maxWinRate: 0, minCostScore: Infinity
    };
    const request = elitePublicRequest({ id, tier: 0, encounter: 'chroma' }, ids, build.monBuilds);
    if (!request) throw new Error('Invalid low-dex team ' + compKey);
    Object.assign(request, { night: false, seed, runs: n });
    if (squad.variants.some(v => v.lowDex && JSON.stringify(v.lowDex.request.team) === JSON.stringify(request.team))) continue;
    const winRate = 100 * wins / n;
    const variant = {
      ...build, winRate, variantIdx: Math.max(0, ...squad.variants.map(v => v.variantIdx)) + 1,
      isZeroShiny: false, isZeroRank: false, isZeroTaste: false,
      lowDex: { request, registered }
    };
    // Older builds can inherit their order from the card. Bind it before a
    // cheaper lead changes the card's display order and the member filters.
    const original = squad.variants.map(v => v.orderIds ? v : { ...v, orderIds: squad.ids });
    result[index < 0 ? result.length : index] = {
      ...squad, variants: [...original, variant], maxWinRate: Math.max(squad.maxWinRate, winRate),
      ...build.costScore < squad.minCostScore && { minCostScore: build.costScore, minCostSummary: build.costSummary }
    };
  }
  return result;
}
