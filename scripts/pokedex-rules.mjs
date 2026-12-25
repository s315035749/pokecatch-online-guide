import { referenceFeatures } from './reference-build.mjs';

// Call with the result of verifyReferenceBuild, never a version from the page.
const families = [421, 521, 666, 668, 669, 670, 671];

export function buildDexRules(g, reference, raw) {
  const { version, build } = reference;
  // Validate the version, build and digest together, including both 0.6.26 clients.
  referenceFeatures(reference);
  if (version !== g.CONFIG.VERSION || build !== g.BUILD) {
    throw new Error(`Unsupported Pokédex engine ${version}/${build}`);
  }
  // Vivillon patterns used to share Bug Buzz at Lv.38. The split learnsets
  // give these two patterns different levels; reject a partial migration.
  const [first, second] = [66601, 66616].map(id =>
    g.Game.learnAllOf({ id }).find(([, key]) => key === 'bug-buzz')?.[0]);
  const target = first === 47 && second === 48;
  if (!target && !(first === 38 && second === 38)) {
    throw new Error(`Unknown Vivillon learnsets (${build})`);
  }
  const byId = new Map(raw.map(p => [p.id, p]));
  const learnsets = new Map();
  for (const { id } of g.POKEDEX) {
    // The extractor calls the flattened [level, key] projection 'learn'. The
    // species' own learn array misses moves inherited from earlier evolutions.
    const moves = g.Game.learnAllOf({ id });
    const data = byId.get(id)?.learn;
    if (!data || data.length !== moves.length || moves.some(([lv, key], i) =>
      data[i]?.[0] !== lv || data[i]?.[1] !== key)) {
      throw new Error(`Pokédex learnset mismatch: #${id} (${build})`);
    }
    if (target && (families.includes(g.FORMS.baseOf(id)) || id === 90125)) learnsets.set(id, moves);
  }
  const winterEggs = new Map();
  if (target) {
    // 0.6.251 names the two families. The server chooses the actual reward.
    for (const familyId of [698, 712]) {
      for (const id of g.Game.familyOf(familyId)) {
        if (g.Game.regionOfDex(id) !== 'kalos' || g.Game.candyFamily(id) !== familyId) {
          throw new Error(`Unexpected winter egg family: #${id}`);
        }
        winterEggs.set(id, { familyId, region: 'kalos' });
      }
    }
  }
  return { target, learnsets, winterEggs, ...(target && { rules: {
    version, build, unownSpeciesIds: [...g.UNOWN.ids]
  } }) };
}

export function dexLearnset(rows, moveMap, en) {
  return Array.from(rows, ([lv, key, sourceId]) => {
    const move = moveMap[key];
    const nameEn = en[key] || move?.nameEn;
    if (!move?.nameZh || !nameEn || !Number.isInteger(lv) || !Number.isInteger(sourceId)) {
      throw new Error(`Invalid Pokédex move: ${key} at Lv.${lv} from #${sourceId}`);
    }
    return { lv, key, sourceId, nameZh: move.nameZh, nameEn };
  });
}

export function validateBasculin(windowsById, target) {
  for (const id of [550, 55001]) {
    const rows = windowsById.get(id) || [];
    if (!rows.some(w => w.indoor)) throw new Error(`Missing indoor encounters for #${id}`);
    for (const row of rows) {
      const expected = row.indoor && !target ? ['morning', 'day', 'night']
        : id === 550 ? ['night'] : ['morning', 'day'];
      if (row.phase.join() !== expected.join() || (row.indoor && row.weather.join() !== 'clear')) {
        throw new Error(`Unexpected Basculin window for #${id} at ${row.location}`);
      }
    }
  }
}
