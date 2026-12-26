export const tiers = ['common', 'uncommon', 'rare'];
export const shinyKey = 'pc-shiny-trade-dex';
export const shinySourceKey = 'pc-shiny-trade-source';

// 0.6.247 CONFIG.TIME_EVOLUTIONS: the published item labels omit the time gate.
const dayItems = new Set([113, 196, 315, 448]);
const nightItems = new Set([197, 358, 461, 472]);

function condition(edge, arrival) {
  if (arrival) return { zh: '换入即进化', en: 'On arrival', extra: 0, level: 0 };
  const day = dayItems.has(edge.id);
  const night = nightItems.has(edge.id);
  const level = /^Lv\.(\d+)/.exec(edge.cond);
  const zh = edge.cond.replace(/^道具：/, '').replace(/ · (白天|夜晚)$/, '') + (day ? ' · 白天' : night ? ' · 夜晚' : '');
  const en = edge.condEn.replace(/^Item: /, '').replace(/ · (Daytime|Nighttime)$/, '') + (day ? ' · Day' : night ? ' · Night' : '');
  return { zh, en, extra: Number(!level) + Number(zh.includes(' · ')), level: level ? Number(level[1]) : 0 };
}

function compare(a, b) {
  return b.gain - a.gain || a.extra - b.extra || a.steps.length - b.steps.length ||
    a.level - b.level || a.id - b.id;
}

export function createTradeDex(list, grid) {
  const byId = new Map(list.map(m => [m.id, m]));
  const baseId = id => grid.baseById[id] ?? id;
  // Shiny Dex excludes quest species, even when unlocked for trade (v0.6.0).
  const regions = grid.regions.map(({ key, baseIds, shinyCount }) => {
    const ids = baseIds.filter(id => {
      const mon = byId.get(id);
      return tiers.includes(mon.rarity) && !mon.tradeInfo?.questKey;
    });
    if (ids.length !== shinyCount) throw new Error(`Shiny Dex size mismatch: ${key}`);
    return { key, ids, total: shinyCount };
  });
  const species = new Set(regions.flatMap(r => r.ids));

  function registeredSpecies(ids) {
    return new Set(ids.filter(Number.isInteger).map(baseId).filter(id => species.has(id)));
  }

  function readShinies(text) {
    if (!text) return new Set();
    let ids;
    try { ids = JSON.parse(text); } catch { return new Set(); }
    if (!Array.isArray(ids)) return new Set();
    return registeredSpecies(ids);
  }

  // Keep prefixes: stopping early can be best when the next stage is already registered.
  function routes(mon, steps, extra, level) {
    const result = [];
    const arrival = steps.length === 1 && mon.evoTo.some(e => e.itemSource?.id === 'link-cable');
    if (!arrival) result.push({ id: steps[0].id, steps, extra, level });
    for (const edge of mon.evoTo) {
      const id = baseId(edge.id);
      // The base edge represents all equivalent form outcomes (e.g. Vivillon patterns).
      if (edge.id !== id || !species.has(id)) continue;
      const via = condition(edge, arrival);
      result.push(...routes(byId.get(id), [...steps, { id, via, arrival }], extra + via.extra, level + via.level));
    }
    return result;
  }

  // The Dex merges all Unown. The request picker separates A from B–Z, ! and ? by tier.
  // Represent the latter once and keep the actual request ID for the rarity and portrait.
  const targets = [...species].filter(id => id !== 132).map(id => {
    const mon = byId.get(id);
    return { tier: mon.rarity, paths: routes(mon, [{ id }], 0, 0) };
  });
  const letter = list.find(m => m.cat === 'unown' && m.rarity !== byId.get(201).rarity);
  if (letter) targets.push({ tier: letter.rarity, paths: routes(letter, [{ id: letter.id }], 0, 0) });

  function rank(region, tier, known) {
    const picks = [];
    for (const target of targets) {
      if (target.tier !== tier) continue;
      let best;
      for (const path of target.paths) {
        // Game.putInMon registers the requested Shiny before evolving it on arrival.
        // Only the evolved individual is kept. A previous registration still counts.
        const added = path.steps.map(s => baseId(s.id))
          .filter(id => byId.get(id).region === region && !known.has(id));
        if (!added.length) continue;
        const option = { ...path, added, gain: added.length };
        if (!best || compare(option, best) < 0) best = option;
      }
      if (best) picks.push(best);
    }
    return picks.sort(compare);
  }
  return { regions, byId, baseId, readShinies, registeredSpecies, rank };
}

export function bonusProgress(count, total) {
  const step = Math.floor(count * 10 / total);
  return { bonus: step * 2, next: step === 10 ? null : Math.ceil((step + 1) * total / 10) };
}
