import { challengeFormKey, getCausalLegendPool, isChallengeMember } from '../../sim/core/pools.mjs';

// 首捕只阻断当前形态的捕获。其他成员只要有一条不依赖它的获取途径即可入队。
export function getChallengeLegendPool(g, ids, spec = {}) {
  const elite = Number(spec.effectiveElite ?? spec.elite ?? 0);
  const chroma = Number(spec.chroma ?? 0);
  const foeId = Number(spec.foeId ?? spec.zoneId);
  if (elite === 0 && chroma === 0 && Number.isFinite(foeId)) {
    const zoneId = Number(spec.zoneId ?? foeId);
    return getCausalLegendPool(g, ids, { zoneId, foeId, elite, chroma });
  }
  return getUnlockedLegendPool(g, ids, spec);
}

// 精英、异色及历史 v6 榜均已拥有普通本体。传说 Mega 的首通不能用本次奖励。
export function getUnlockedLegendPool(g, ids, spec) {
  const firstClear = Number(spec.effectiveElite ?? spec.elite) === 1 && !Number(spec.chroma ?? 0);
  const zone = Number(spec.zoneId ?? spec.foeId);
  const reward = firstClear && g.FORMS.isMega(zone) && g.Game.isLegend(zone) ? zone : null;
  return ids.filter(id => id !== reward && isChallengeMember(g, id));
}

export function distinctBases(g, ids) {
  return new Set(ids.map(id => g.FORMS.baseOf(id))).size === ids.length;
}

// One member can only be matched once, including when a Mega shares its base.
export function familyOverlap(g, ids, others) {
  const remaining = others.map(id => g.FORMS.baseOf(id));
  for (const id of ids) {
    const i = remaining.indexOf(g.FORMS.baseOf(id));
    if (i >= 0) remaining.splice(i, 1);
  }
  return others.length - remaining.length;
}

// Order squad cards only. The cheapest result and strict Pareto frontier stay intact.
export function rankDiverseSquads(g, squads, bestCompKey, limit = Infinity) {
  const picked = [];
  const remaining = new Set(squads);
  while (remaining.size && picked.length < limit) {
    let best, bestScore = Infinity;
    for (const s of remaining) {
      const shared = picked.map(p => familyOverlap(g, s.ids, p.ids));
      const reuse = 0.07 * Math.max(0, Math.max(0, ...shared) - 3) +
        0.02 * shared.reduce((sum, n) => sum + n, 0) / Math.max(1, picked.length);
      const cheapDex = s.variants.some(v => v.monBuilds.every(b => !b.s || b.sd <= 5));
      const score = s.compKey === bestCompKey ? -Infinity :
        (s.minCostScore + 10000) * (1 + reuse + (distinctBases(g, s.ids) ? 0 : 0.08) +
          (s.hasZeroShiny ? 0 : cheapDex ? 0.06 : 0.18));
      if (score < bestScore || (score === bestScore && s.maxWinRate > best.maxWinRate)) {
        best = s;
        bestScore = score;
      }
    }
    remaining.delete(best);
    picked.push({ ...best, rank: picked.length + 1 });
  }
  return picked;
}

// Match the game's two team keys: species in Elite, individual color in Normal.
export function canUseLegendLineup(g, ids, { elite = true, builds, recommendation = true, legendLimit = elite ? g.CONFIG.ELITE.LEGENDS : Infinity } = {}) {
  if (ids.length > g.CONFIG.TEAM_SIZE) return false;
  const panels = new Set();
  const keys = new Map();
  let legends = 0;
  return ids.every((id, i) => {
    if (!g.Game.DEX[id]) return false;
    if (recommendation) {
      if (!isChallengeMember(g, id)) return false;
      const panel = challengeFormKey(g, id);
      if (panels.has(panel)) return false;
      panels.add(panel);
    }
    if ((g.Game.DEX[id].unique || g.CONFIG.PENSION.ONE_ONLY.includes(id)) && ids.indexOf(id) !== i) return false;
    const legend = g.Game.isLegend(id);
    if (legend && ++legends > legendLimit) return false;
    if (ids.slice(0, i).some(other => g.Game.teamApart({ id }, { id: other }))) return false;
    const fixed = g.FORMS.isMega(id) || g.Game.singleOf(id);
    const mon = { id, shiny: Boolean(builds?.[i]?.s && builds[i].sd > 0) };
    const key = elite ? g.Game.speciesOf(mon) : g.Game.beingOf(mon);
    const count = keys.get(key) ?? 0;
    keys.set(key, count + 1);
    // Before builds are assigned, reserve both colors for an ordinary species.
    return count === 0 || (!elite && !builds && !fixed && !legend && count === 1);
  });
}

export function colorAssignments(g, ids, builds) {
  const duplicateIds = [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))];
  if (!duplicateIds.length) return [builds];
  let options = [builds];
  for (const id of duplicateIds) {
    const slots = ids.flatMap((candidate, i) => candidate === id ? [i] : []);
    if (!slots.some(i => builds[i].s && builds[i].sd > 0)) return [];
    options = options.flatMap(build => slots.map(keep => build.map((slot, i) =>
      ids[i] === id && i !== keep ? { ...slot, s: false, sd: 0 } : slot)));
  }
  return options.filter(build => canUseLegendLineup(g, ids, { elite: false, builds: build, recommendation: false }));
}
