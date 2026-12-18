export const WIN_RATE_TARGETS = Object.freeze([20, 50, 80, 90, 95, 100]);

// A Normal variant can keep its measured order, never a different roster.
// Legacy inline ids must still agree exactly with the parent squad.
export function variantLineup(ids, variant, normal = false) {
  if (!variant || !Array.isArray(ids) || ids.length !== 6) return null;
  const { ids: inline, orderIds } = variant;
  if (inline != null && (!Array.isArray(inline) || inline.length !== ids.length ||
      ids.some((id, i) => id !== inline[i]))) return null;
  if (orderIds === undefined) return ids;
  if (!normal || inline != null || !Array.isArray(orderIds) || orderIds.length !== ids.length) return null;
  const sorted = values => [...values].sort((a, b) => a - b);
  const expected = sorted(ids);
  return sorted(orderIds).every((id, i) => Number.isInteger(id) && id === expected[i]) ? orderIds : null;
}

function turns(entry) {
  return Number.isFinite(entry.avgTurns) && entry.avgTurns > 0 ? entry.avgTurns : Infinity;
}

// Used by the solver and the view. Only Normal requests the fast ranking.
export function compareRecommendation(a, b, mode = 'cost') {
  const cost = a.costScore - b.costScore;
  const wins = b.winRate - a.winRate;
  const duration = turns(a) - turns(b) || 0;
  if (mode === 'cost') return cost || wins || duration;
  if (mode === 'fast' && a.winRate >= 95 && b.winRate >= 95) {
    return duration || wins || cost;
  }
  // With one entry below 95%, stable puts the qualifying entry first.
  return wins || duration || cost;
}
