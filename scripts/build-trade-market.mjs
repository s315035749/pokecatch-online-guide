// 调用方先用 verifyReferenceBuild 核对原始字节；此处不读写缓存或玩家状态。
import { referenceFeatures } from './reference-build.mjs';

import { tradeInfoFor } from './reference-special.mjs';
const fields = [
  'BASE', 'K', 'MIN', 'MAX', 'JITTER', 'SHINY_MOOD', 'SHINY_GOLDEN', 'SHINY_MIN',
  'SHINY_SLOW', 'SHINY_LIFE', 'SHINY_TICK', 'SHINY_TICK_P', 'SHINY_TICK_FIRST',
  'SHINY_TICK_DECAY', 'SHINY_TARGET', 'SHINY_AFTER', 'SHINY_SURE'
];

export function buildTradeMarket(g) {
  const version = g?.CONFIG?.VERSION, build = g?.BUILD;
  if (!g?.CONFIG?.WORLD_TRADE?.ON) throw new Error('Unsupported trade market rules');
  const source = { version, build, sha256: tradeInfoFor(version, build).worldTrade.sha256 };
  const world = g?.CONFIG?.WORLD_TRADE;
  if (!referenceFeatures(source).tradeMarket || !world.SHINY_ONLINE ||
      !world.SHINY_MOOD || !world.SHINY_TICK || 'SHINY_ASK' in world ||
      !['moodLevel', 'mood', 'speed', 'score', 'monScore', 'delayMin'].every(k => typeof g.WorldTrade?.[k] === 'function')) {
    throw new Error('Unsupported trade market rules');
  }
  const keys = ['9e78ef7b17', 'd26d21e3d6'].includes(build) ? [...fields, 'SHINY_NEW'] : fields;
  const rules = Object.fromEntries(keys.map(k => {
    if (world[k] == null) throw new Error(`Missing WORLD_TRADE.${k}`);
    return [k, structuredClone(world[k])];
  }));
  const { Game, FORMS, WorldTrade, CONFIG } = g;
  const patterns = new Set(FORMS.vivillonAll());
  const species = [];
  for (const { id } of g.POKEDEX) {
    const dex = Game.DEX[id];
    const tier = Game.tierIndex(id);
    if (dex.legendary || dex.mythical || dex.unique || dex.mega || tier > 2) continue;
    const baseId = FORMS.baseOf(id);
    const score = WorldTrade.score(id);
    if (!Number.isFinite(score) || score <= 0 || score !== WorldTrade.score(baseId)) {
      throw new Error(`Invalid WorldTrade.score: ${id}`);
    }
    // 形态保留独立图鉴 ID。省略与本体重复的分数，避免把所有五位 ID 当成形态。
    species.push([id, tier, baseId === id ? score : null, baseId]);
  }
  const ids = new Set(species.map(([id]) => id));
  if (!ids.size || ids.size !== species.length || species.some(([, , , base]) => !ids.has(base))) {
    throw new Error('Incomplete trade species');
  }
  return {
    ...source, rules, species,
    noShiny: [...CONFIG.ONLINE_TRADE.NO_SHINY], quest: [...CONFIG.ONLINE_TRADE.QUEST],
    noRequest: species.filter(([id, , , base]) => base === 666 && id !== 666 && !patterns.has(id)).map(([id]) => id)
  };
}
