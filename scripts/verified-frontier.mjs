import { compareRecommendation } from '../shared/challenge-recommendations.mjs';
import { MAX_VARIANTS_PER_SQUAD, qualifiesForRecommendation, selectRecommendationPoints } from './elite-frontier.mjs';
import { select8AxisVariants } from './elite-cost-model.mjs';

// The fastest peak may be dominated on cost; keep the cheapest peak on the strict frontier.
export function selectVerifiedFrontier(entries) {
  const qualified = entries.filter(entry => qualifiesForRecommendation(entry))
    .sort((a, b) => compareRecommendation(a, b, 'cost'));
  const priority = selectRecommendationPoints(qualified, { normal: false });
  const frontier = [];
  for (const entry of qualified) {
    if (entry.winRate > (frontier.at(-1)?.winRate ?? 0)) frontier.push(entry);
  }
  const limit = 10;
  let picked = frontier;
  if (frontier.length > limit) {
    const keep = new Set(frontier.filter(entry => priority.includes(entry)));
    keep.add(frontier.at(-1));
    for (let i = 1; keep.size < limit && i < limit - 1; i++) {
      keep.add(frontier[Math.round(i * (frontier.length - 1) / (limit - 1))]);
    }
    picked = frontier.filter(entry => keep.has(entry));
  }
  const top10 = picked.map(({ _wins, ...entry }, i) => ({ ...entry, rank: i + 1 }));
  return { top10, priority };
}

// Callers choose the order first. Never assign a result to another order.
export function buildVerifiedSquad(mode, compKey, entries, priority = []) {
  const selected = select8AxisVariants(entries, MAX_VARIANTS_PER_SQUAD, { normal: false, priority });
  const sample = selected[0];
  if (!sample) throw new Error(`No verified variants for ${compKey}`);
  const order = sample.ids.join(',');
  if (entries.some(entry => entry.ids.join(',') !== order)) throw new Error(`Mixed orders for ${compKey}`);
  const variants = selected.map((entry, i) => {
    const { ids, namesZh, isZeroLegend, legendCount, rank, _wins, ...variant } = entry;
    return {
      ...variant,
      variantIdx: i + 1,
      isZeroShiny: entry.monBuilds.every(b => !b.s),
      isZeroTaste: entry.monBuilds.every(b => b.t === 0),
      isZeroRank: entry.monBuilds.every(b => b.r === 0)
    };
  });
  const noShiny = variants.find(v => v.isZeroShiny);
  return {
    rank: 1,
    compKey,
    ids: sample.ids,
    namesZh: sample.namesZh,
    isZeroLegend: sample.isZeroLegend,
    ...(mode === 'league' ? { legendCount: sample.legendCount } : {}),
    hasZeroShiny: Boolean(noShiny),
    hasZeroTaste: variants.some(v => v.isZeroTaste),
    hasZeroRank: variants.some(v => v.isZeroRank),
    maxWinRate: Math.max(...variants.map(v => v.winRate)),
    minCostScore: sample.costScore,
    minCostSummary: sample.costSummary,
    ...(noShiny ? { minNoShinyCostScore: noShiny.costScore } : {}),
    variants
  };
}
