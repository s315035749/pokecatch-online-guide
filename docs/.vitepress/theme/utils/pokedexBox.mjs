import layout from '../../data/pokedex-grid.json' with { type: 'json' };
import rules from '../../data/box-rules.json' with { type: 'json' };
import { bonusProgress } from './shinyTrade.mjs';
import pokedex from '../../data/pokedex-full.json' with { type: 'json' };

// Only registered form mappings count. Seasonal entries can share a number
// without being forms, and older builds only credit Unown A.
const unown = new Set(pokedex.dexRules?.unownSpeciesIds ?? [201]);
const baseFor = new Map();
for (const { id, megaTag } of pokedex.list) {
  const base = layout.baseById[id];
  if (base !== undefined && !megaTag && (base !== 201 || unown.has(id))) baseFor.set(id, base);
}

function expand(ids) {
  const result = new Set(ids);
  for (const id of ids) {
    const base = baseFor.get(id);
    if (base !== undefined) result.add(base);
  }
  return result;
}

// Ordinary collection counts currently held species. Shiny progress uses
// historical registrations, including Mega forms, in the game's bonus pools.
export function dexCounts(marked, shiny) {
  const species = shiny ? new Set(Array.from(marked, id => rules.forms[id] ?? id)) : expand(marked);
  return Object.fromEntries(layout.regions.map(region => {
    const ids = shiny ? rules.pools[region.key] : region.baseIds;
    const base = ids.filter(id => species.has(id)).length;
    return [region.key, { base, total: ids.length, ...shiny && bonusProgress(base, ids.length) }];
  }));
}

export function boxDex(box, shiny) {
  const display = shiny ? box?.dexDisplay?.shiny : box?.dexDisplay;
  const marks = display ? expand(display.caught) : new Set();
  const registrations = shiny ? box?.shinyDex : display?.caught;
  return { marks, imageState: dexImageState(display), hasDisplay: !!display,
    counts: registrations ? dexCounts(registrations, shiny) : null };
}

/** @returns {(id: number) => 'caught' | 'seen' | 'unknown' | undefined} */
export function dexImageState(display) {
  if (!display) return () => undefined;
  const caught = expand(display.caught);
  const seen = expand(display.seen);
  return id => caught.has(id) ? 'caught' : seen.has(id) ? 'seen' : 'unknown';
}
