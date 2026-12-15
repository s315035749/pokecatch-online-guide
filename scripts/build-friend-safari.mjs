import { routeAxes } from './pokedex-habitats.mjs';

function safariRoute(g) {
  const found = [];
  for (const [ch, chapter] of g.STORY.CHAPTERS.entries()) {
    const routes = chapter.steps.filter(step => step.kind === 'route');
    for (const [i, step] of routes.entries()) {
      if (!step.wild || !g.Adventure.isSafari(step)) continue;
      found.push({ ...step, ch, lv: step.lv || g.STORY.routeBand(ch, i, routes.length) });
    }
  }
  if (found.length !== 1) throw new Error('Expected one Friend Safari route, got ' + found.length);
  return found[0];
}

// Schema 1 is the banner's direct pool. Its single when label is not the full
// encounter predicate; use createWildDirectory for quests and evolved forms.
export function buildFriendSafari(g) {
  const { Adventure, CONFIG, DAYTIME, Game, FORMS } = g;
  const safari = CONFIG.SAFARI_DAYS;
  const node = safariRoute(g);
  const habitat = g.HABITATS[Adventure.habitatKey(node)];
  const [rotations, , phases, skies] = routeAxes(g, node, habitat, safari);
  const gifts = Object.fromEntries(Object.keys(habitat).filter(key => key.startsWith('quest:'))
    .map(key => [key.slice(6), true]));
  const state = { ...Game.S, adv: { ...Game.S.adv, gifts } };
  const pools = {};
  const originalPhase = DAYTIME.forced;
  try {
    Game.sandbox(state, () => {
      for (const rotation of rotations.values) {
        CONFIG.SAFARI_DAYS = { ...safari, types: [rotation] };
        const entries = new Map();
        for (const phase of phases.values) {
          DAYTIME.force(phase);
          for (const weather of phase === 'night' ? skies.nightValues : skies.values) {
            const scene = { ...node, weather: weather === 'clear' ? null : weather };
            for (const entry of Adventure.zonePool(scene, node.ch, false, null, false)) {
              if (!entry.on || !(entry.pct > 0)) continue;
              const id = FORMS.baseOf(entry.id) === 666 ? 666 : entry.id;
              const conds = [...(entry.when || [])];
              if (conds.some(k => !['day', 'night', 'rain', 'sun', 'storm'].includes(k)) ||
                  (entries.has(id) && entries.get(id).conds.join() !== conds.join())) {
                throw new Error('Unsupported Friend Safari conditions: ' + rotation + '/' + id);
              }
              // Preserve the banner's category, raw-weight and species ordering.
              const group = !conds.length ? 0 : conds[0] === 'day' ? 1 : conds[0] === 'night' ? 2 : 3;
              const weight = habitat[conds[0]]?.[id] || habitat.base[id];
              if (!(weight > 0)) throw new Error('Missing Friend Safari weight: ' + id);
              entries.set(id, { id, conds, group, weight });
            }
          }
        }
        pools[rotation] = [...entries.values()]
          .sort((a, b) => a.group - b.group || b.weight - a.weight || a.id - b.id)
          .map(({ id, conds }) => conds.length ? { id, conds } : { id });
      }
    });
  } finally {
    CONFIG.SAFARI_DAYS = safari;
    DAYTIME.force(originalPhase);
  }
  return { schemaVersion: 1, zone: safari.zone, cycle: [...safari.types], pools };
}
