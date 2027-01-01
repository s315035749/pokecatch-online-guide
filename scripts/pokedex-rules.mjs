import { referenceFeatures } from './reference-build.mjs';

// Text for the 0.6.401 mechanics. Keep Game.movePower's numeric projection
// intact for the existing ordering. Only the displayed power is conditional.
const effects = {
  hex: ['对手有异常状态时威力翻倍', 'Double power if the target has a status condition', '相手が状態異常なら威力が2倍'],
  venoshock: ['对手中毒时威力翻倍', 'Double power against a poisoned target', '相手がどく状態なら威力が2倍'],
  facade: ['自身灼伤、中毒或麻痹时威力翻倍，忽略灼伤的攻击衰减', 'Double power when burned, poisoned or paralyzed. Ignores the burn Attack penalty', '自分がやけど・どく・まひなら威力が2倍。やけどによる攻撃低下を無視'],
  brine: ['对手 HP 不超过一半时威力翻倍', 'Double power if the target has half HP or less', '相手のHPが半分以下なら威力が2倍'],
  'wake-up-slap': ['对手睡眠时威力翻倍，造成伤害后唤醒存活的对手', 'Double power against a sleeping target. Damage wakes a surviving target', '眠っている相手には威力が2倍。ダメージを与えると、倒れなかった相手は目を覚ます'],
  'smelling-salts': ['对手麻痹时威力翻倍，造成伤害后解除存活对手的麻痹', 'Double power against a paralyzed target. Damage cures a surviving target of paralysis', 'まひした相手には威力が2倍。ダメージを与えると、倒れなかった相手のまひが治る'],
  'crush-grip': ['对手 HP 越少，威力越低', 'Power falls as the target loses HP', '相手の残りHPが少ないほど弱くなる'],
  eruption: ['自身 HP 越少，威力越低', 'Less power at lower user HP', '自分の残りHPが少ないほど弱くなる'],
  flail: ['自身 HP 越少，威力越高', 'Power rises as the user loses HP', '自分の残りHPが少ないほど強くなる']
};
effects.reversal = effects.flail;
effects['water-spout'] = effects.eruption;

export function dexPowerNotes(g, moveMap) {
  const notes = {};
  const { POWER_HP, POWER_IF } = g.CONFIG;
  for (const key of [...Object.keys(POWER_IF), ...Object.keys(POWER_HP)]) {
    const name = moveMap[key].nameZh;
    if (!effects[key] || notes[name]) throw new Error('Review variable move power for ' + key);
    const [zh, en, ja] = effects[key];
    const rule = POWER_HP[key];
    const label = rule?.low ? g.Game.powerLabel(key) : rule ? '≤' + g.Game.movePower(key) : undefined;
    notes[name] = { key, zh, en, ja, label };
  }
  return notes;
}

// Call with the result of verifyReferenceBuild, never a version from the page.
const families = [421, 521, 666, 668, 669, 670, 671];

// Project eligible forms, not the raw support roster (it includes #765,
// which has no Dex entry). Badge gates are shown separately from the effect.
export function dexDayCare(g) {
  const { PENSION, WISH } = g.CONFIG;
  const roles = {}, hold = {}, forest = [];
  const state = g.Game.freshState();
  state.adv = { badges: ['Forêt'] };
  g.Game.sandbox(state, () => {
    for (const { id } of g.POKEDEX) {
      const key = g.Game.supportKey(id);
      if (key) roles[id] = key;
    }
  });
  for (const [key, rule] of Object.entries(PENSION.SUPPORTS)) {
    if (rule.hold) hold[key] = rule.hold;
    if (rule.badge === 'Forêt') forest.push(key);
  }
  return { roles, hold, forest, wish: WISH.mon, shinyEgg: PENSION.SUPPORTS.eggs.v.slice(0, 6) };
}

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
