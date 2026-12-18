import { evalTeamCostV2, R5_MILESTONE_MEGA_IDS } from './elite-cost-model.mjs';
import { normalizeBuildsShiny } from './shiny-dex-helper.mjs';

// Keep measured slot order. A region's dex level is shared by all its shiny members.
export function cheaperNeighbors(source, ctx, substitutes) {
  const { ids, monBuilds } = source;
  const metas = ctx.metasFor(ids);
  const base = normalizeBuildsShiny(metas, monBuilds);
  const pool = [];
  function offer(kind, next, lineup = ids) {
    const nextMeta = lineup === ids ? metas : ctx.metasFor(lineup);
    const builds = normalizeBuildsShiny(nextMeta, next);
    if (!ctx.eligible(lineup, builds)) return;
    const costScore = evalTeamCostV2(nextMeta, builds);
    if (costScore < source.costScore) pool.push({ kind, ids: lineup, monBuilds: builds, costScore });
  }
  const change = (index, patch) => base.map((b, i) => i === index ? { ...b, ...patch } : b);
  for (const region of new Set(metas.filter((_, i) => base[i].s).map(m => m.sreg))) {
    offer('dex', base.map((b, i) => b.s && metas[i].sreg === region ? { ...b, sd: b.sd - 1 } : b));
  }
  for (const [i, b] of base.entries()) {
    if (b.s) offer('shiny', change(i, { s: false, sd: 0 }));
    if (b.r > 0 && !R5_MILESTONE_MEGA_IDS.has(ids[i])) {
      offer('rank', change(i, { r: b.r - 1 }));
      if (b.r >= 2) {
        for (const [j, other] of base.entries()) {
          if (other.r >= 2 || i === j || R5_MILESTONE_MEGA_IDS.has(ids[j])) continue;
          const next = change(i, { r: b.r - 1 });
          next[j] = { ...other, r: other.r + 1 };
          offer('split', next);
        }
      }
    }
    if (b.t > 1) offer('taste', change(i, { t: 1 }));
    for (const id of substitutes) {
      if (ids.includes(id)) continue;
      const lineup = ids.with(i, id);
      // Replacements inherit the slot's investment. Never convert a shiny slot to a legendary.
      const meta = ctx.metasFor(lineup)[i];
      if (meta.isLegend && b.s) continue;
      if (meta.isMega && R5_MILESTONE_MEGA_IDS.has(id) && b.r !== 5) continue;
      offer('replace', base, lineup);
    }
  }
  offer('tasteAll', base.map(b => ({ ...b, t: Math.min(b.t, 1) })));
  return pool;
}

// Rotate between challenges' representatives and move types, so many substitutions
// cannot exhaust the budget before a cheaper rank or taste setting is tried.
export function interleave(lists, limit, seen, keyOf) {
  const out = [];
  for (let i = 0; lists.some(list => i < list.length); i++) {
    for (const list of lists) {
      if (out.length >= limit) return out;
      if (i >= list.length) continue;
      const point = list[i], key = keyOf(point);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(point);
    }
  }
  return out;
}
