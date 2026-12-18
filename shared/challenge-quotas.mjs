import { compareRecommendation, WIN_RATE_TARGETS } from './challenge-recommendations.mjs';

// A set bit means the corresponding axis is disabled (the inverse of axisCode).
const RANK = 4;
const TASTE = 2;
const SHINY = 1;
const ALL = RANK | TASTE | SHINY;
const REQUIRED = {
  zeroShiny: SHINY,
  zeroRank: RANK,
  zeroTaste: TASTE,
  zeroShinyRank: SHINY | RANK,
  zeroShinyTaste: SHINY | TASTE,
  zeroRankTaste: RANK | TASTE,
  zeroAll: ALL
};

export const QUOTA_KEYS = Object.freeze(Object.keys(REQUIRED).filter((key) => key !== 'zeroAll'));
export const QUOTA_LIMIT = 10;
const NON_RANK_SEARCH_KEYS = Object.freeze(QUOTA_KEYS.filter(key => !(REQUIRED[key] & RANK)));

// Only dedicated probes use this subset. Natural hits still count in all six groups.
export function searchQuotaKeys({ elite = 0, chroma = false, mode = 'legend' } = {}) {
  const skipRank = (mode === 'legend' && (elite >= 4 || Number(chroma) > 0)) ||
    (mode === 'league' && elite >= 5);
  return skipRank ? NON_RANK_SEARCH_KEYS : QUOTA_KEYS;
}

export function quotaKeyFor({ zeroShiny, zeroRank, zeroTaste } = {}) {
  const mask = (zeroShiny ? SHINY : 0) | (zeroRank ? RANK : 0) | (zeroTaste ? TASTE : 0);
  return Object.keys(REQUIRED).find((key) => REQUIRED[key] === mask) ?? null;
}

function zeroMask(build) {
  if (!build) return 0;
  const { monBuilds, axisCode } = build;
  if (monBuilds !== undefined) {
    if (!Array.isArray(monBuilds) || !monBuilds.length) return 0;
    // Summary flags cannot supply missing member fields.
    let mask = ALL;
    for (const mon of monBuilds) {
      if (mon?.s !== 0 && mon?.s !== false) mask &= ~SHINY;
      if (mon?.r !== 0) mask &= ~RANK;
      if (mon?.t !== 0) mask &= ~TASTE;
      if (!mask) break;
    }
    return mask;
  }

  const code = typeof axisCode === 'string' && /^[01]{3}$/.test(axisCode) ? axisCode : '';
  let mask = 0;
  if ((build.isZeroRank ?? (code[0] === '0')) === true) mask |= RANK;
  if ((build.isZeroTaste ?? (code[1] === '0')) === true) mask |= TASTE;
  if ((build.isZeroShiny ?? (code[2] === '0')) === true) mask |= SHINY;
  return mask;
}

function covers(mask, key) {
  const required = REQUIRED[key];
  return (mask & required) === required;
}

export function matchesQuota(key, build) {
  return covers(zeroMask(build), key);
}

// Reserve the first entry and each group's first hit before sampling other variants.
export function protectQuotaVariants(sortedEntries, limit = Infinity) {
  const remaining = new Set(QUOTA_KEYS);
  const kept = [];
  for (const entry of sortedEntries) {
    if (kept.length >= limit || !remaining.size) break;
    const mask = zeroMask(entry);
    let protect = !kept.length;
    for (const key of remaining) {
      if (!covers(mask, key)) continue;
      remaining.delete(key);
      protect = true;
    }
    if (protect) kept.push(entry);
  }
  return kept;
}

function compositionKey({ ids, compKey }) {
  if (Array.isArray(ids)) {
    return ids.length === 6 ? [...ids].sort((a, b) => a - b).join(',') : null;
  }
  if (typeof compKey !== 'string') return null;
  const parts = compKey.split(',');
  return parts.length === 6 ? parts.sort((a, b) => a - b).join(',') : compKey;
}

function compare(a, b) {
  return a.costScore - b.costScore || b.winRate - a.winRate ||
    (a.compKey < b.compKey ? -1 : a.compKey > b.compKey ? 1 : 0);
}

// 页面传入已按成员去重、按实测档位筛选的队伍。存档中的成本前十只用于历史校验。
export function selectQuotaSquads(squads, { normal = false } = {}) {
  if (squads.length <= QUOTA_LIMIT) return squads;
  const candidates = squads.flatMap(squad => squad.variants.map(build => ({ squad, build })));
  candidates.sort((a, b) => compareRecommendation(a.build, b.build, 'cost') ||
    (a.squad.compKey < b.squad.compKey ? -1 : a.squad.compKey > b.squad.compKey ? 1 : 0));
  const selected = new Set();
  const reserve = point => {
    if (point && selected.size < QUOTA_LIMIT) selected.add(point.squad);
  };
  const best = mode => candidates.reduce((winner, point) =>
    !winner || compareRecommendation(point.build, winner.build, mode) < 0 ? point : winner, null);

  // 一支队伍可覆盖多个目标，入选后仍可切换所有符合条件的档位。
  reserve(candidates[0]);
  for (const target of WIN_RATE_TARGETS) reserve(candidates.find(p => p.build.winRate >= target));
  reserve(best('stable'));
  if (normal) reserve(best('fast'));
  // 已按成本升序、同价胜率降序排列。先用空位保留两档门槛之间的最低成本解。
  let peak = -Infinity;
  for (const point of candidates) {
    if (selected.size >= QUOTA_LIMIT) break;
    if (point.build.winRate <= peak) continue;
    peak = point.build.winRate;
    reserve(point);
  }
  for (const point of candidates) {
    if (selected.size >= QUOTA_LIMIT) break;
    reserve(point);
  }
  return [...selected];
}

// 存档沿用原有的六组成本前十，不能按页面临时筛选结果重写。
export function quotaGroups(squads) {
  const best = Object.fromEntries(QUOTA_KEYS.map((key) => [key, new Map()]));
  for (const squad of squads) {
    const compKey = compositionKey(squad);
    if (!compKey) continue;
    for (const variant of squad.variants ?? []) {
      const mask = zeroMask(variant);
      if (!mask) continue;
      // Cost and win rate must come from the same matching variant, even across directions.
      const candidate = {
        compKey,
        costScore: Number.isFinite(variant.costScore) ? variant.costScore : Infinity,
        winRate: Number.isFinite(variant.winRate) ? variant.winRate : -Infinity
      };
      for (const key of QUOTA_KEYS) {
        if (!covers(mask, key)) continue;
        const previous = best[key].get(compKey);
        if (!previous || compare(candidate, previous) < 0) best[key].set(compKey, candidate);
      }
    }
  }
  return Object.fromEntries(QUOTA_KEYS.map((key) => [key,
    [...best[key].values()].sort(compare).slice(0, QUOTA_LIMIT).map((item) => item.compKey)
  ]));
}
