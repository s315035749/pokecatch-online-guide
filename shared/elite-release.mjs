// The v1 snapshot is independent of Normal, Chroma, leagues and Mega Raid results.
// A preset describes one member; its position is always the measured battle position.
export function eliteBucket(release, foeId, tier) {
  const raw = release.buckets[foeId + '-' + tier];
  if (!raw) throw new Error('Missing Elite results: ' + foeId + '/' + tier);
  const squads = raw.squads.map(squad => ({ ...squad, variants: squad.variants.map((v, index) => {
    const { preset, ...result } = v;
    const { members, ...details } = release.presets[preset];
    return { ...details, ...result, variantIdx: index + 1, monBuilds: members.map(id => release.members[id]) };
  }) }));
  const top10 = raw.frontier.map(([i,j], rank) => {
    const squad = squads[i], v = squad.variants[j];
    const ids = v.orderIds ?? squad.ids;
    return { ...v, rank: rank + 1, ids, namesZh: ids.map(id => squad.namesZh[squad.ids.indexOf(id)]),
      legendCount: squad.legendCount, isZeroLegend: squad.isZeroLegend };
  });
  const first = top10[0];
  return { elite: Number(tier), trials: release.trials, release: release.version, squads, top10,
    minCostScore: first.costScore, minCostSummary: first.costSummary, minTierLabel: first.tierLabel,
    minTierKey: first.tierKey, bossHp: first.bossHp, quotaGroups: raw.quotaGroups };
}

export function withEliteRelease(bosses, release) {
  if (!release?.buckets) return bosses;
  return bosses.map(boss => {
    // The archive is keyed by actual opponent. Normal-mode metadata may still
    // describe the older, shared Deoxys rotation rather than the available guides.
    if (!Object.hasOwn(release.buckets, boss.foeId + '-1')) return boss;
    const elites = {};
    for (let tier = 1; tier <= 5; tier++) {
      let cached;
      Object.defineProperty(elites, tier, { enumerable: true, get() {
        return cached ??= eliteBucket(release, boss.foeId, tier);
      }});
    }
    return { ...boss, hasElite: true, noEliteReason: null, elites };
  });
}

// Keep the archive ordered. In the view, two permutations are one training
// choice only when all per-member requirements and battle metrics agree.
export function distinctCaptureVariants(ids, variants) {
  const seen = new Map();
  for (const v of variants) {
    const order = v.orderIds ?? ids;
    const members = order.map((id,i) => {
      const b = v.monBuilds[i];
      return [id, b.r, Boolean(b.s), b.sd ?? 0, b.t, b.k, b.pct, b.fixed ?? null];
    }).sort(([a],[b]) => a-b);
    const dex = Object.entries(v.shinyDexReqs ?? {}).sort(([a],[b]) => a.localeCompare(b));
    const key = JSON.stringify([members, dex, v.costScore, v.winRate, v.avgKo, v.avgSteps, v.avgTurns, v.bossHp,
      v.dexCheck ? [v.dexCheck.wins, v.dexCheck.trials] : null]);
    const previous = seen.get(key);
    if (!previous) seen.set(key, { ...v });
    else previous.sources = ['regular','preferred','history','special'].filter(name =>
      previous.sources?.includes(name) || v.sources?.includes(name));
  }
  return [...seen.values()];
}
