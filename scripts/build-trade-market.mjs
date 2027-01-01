// 调用方先用 verifyReferenceBuild 核对原始字节；此处不读写缓存或玩家状态。
import { referenceFeatures } from './reference-build.mjs';

import { marketSource } from './reference-special.mjs';
const fields = [
  'BASE', 'K', 'MIN', 'MAX', 'JITTER', 'SHINY_MOOD', 'SHINY_GOLDEN', 'SHINY_MIN',
  'SHINY_SLOW', 'SHINY_LIFE', 'SHINY_TICK', 'SHINY_TICK_P', 'SHINY_TICK_FIRST',
  'SHINY_TICK_DECAY', 'SHINY_TARGET', 'SHINY_AFTER', 'SHINY_SURE'
];

export function buildTradeMarket(g, sha256) {
  const version = g?.CONFIG?.VERSION, build = g?.BUILD;
  if (!g?.CONFIG?.WORLD_TRADE?.ON) throw new Error('Unsupported trade market rules');
  if (['facbf5cb7b', '8d943327fc'].includes(build) && sha256 === undefined) throw new Error(version + ' market requires the verified app SHA-256');
  const source = { version, build, sha256: marketSource(version, build, sha256).sha256 };
  const world = g?.CONFIG?.WORLD_TRADE;
  if (!referenceFeatures(source).tradeMarket || !world.SHINY_ONLINE ||
      !world.SHINY_MOOD || !world.SHINY_TICK || 'SHINY_ASK' in world ||
      !['moodLevel', 'mood', 'speed', 'score', 'monScore', 'delayMin'].every(k => typeof g.WorldTrade?.[k] === 'function')) {
    throw new Error('Unsupported trade market rules');
  }
  const mystery = ['2211e63b0a', '89eb0ac82c', '4683d5b759', 'ab134b0fa7', 'facbf5cb7b', '8d943327fc'].includes(build);
  const decaying = mystery || ['3590dc75ba', 'e2057e16bb'].includes(build);
  const separateScores = decaying || build === '85caf67db8';
  const keys = separateScores ? [...fields, 'SHINY_NEW', 'SHINY_DAILY', 'SHINY_DEMAND', 'SHINY_LAST', 'SHINY_OFFERS']
    : ['9e78ef7b17', 'd26d21e3d6'].includes(build) ? [...fields, 'SHINY_NEW'] : fields;
  if (decaying) keys.push('SHINY_WAIT', 'SHINY_LAST_HALF');
  if (mystery) keys.push('SHINY_MORE', 'SHINY_MYST');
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
  // shinyScore includes today's bonus. Keep the original unboosted prices so
  // builds on different days produce the same snapshot.
  const lastRegion = separateScores && WorldTrade.lastReg();
  const since = decaying && g.STORY.REGIONS.find(r => r.key === lastRegion)?.since;
  if (decaying && (!Number.isFinite(Date.parse(since)) || !g.WORLD_SHINY)) {
    throw new Error('Missing Shiny prices or region date');
  }
  return {
    ...source, rules, species,
    ...separateScores && {
      lastRegion,
      ...decaying && {
        lastRegionSince: since,
        lastRegionIds: species.filter(([id]) => WorldTrade.isLast(id)).map(([id]) => id)
      },
      shinyScores: species.map(([id, , , base]) => {
        if (decaying) {
          const i = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'.indexOf(g.WORLD_SHINY[base - 1] ?? '-');
          const price = i < 0 ? 1 : Math.exp(i / 61 * 3.6 - 1.8);
          if (price * (WorldTrade.isLast(id) ? WorldTrade.shinyLast() : 1) !== WorldTrade.shinyScore(id)) {
            throw new Error('Shiny price mismatch: ' + id);
          }
          return [id, price];
        }
        const score = WorldTrade.shinyScore(id);
        if (!Number.isFinite(score) || score <= 0) throw new Error('Invalid WorldTrade.shinyScore: ' + id);
        return [id, score];
      })
    },
    noShiny: [...CONFIG.ONLINE_TRADE.NO_SHINY], quest: [...CONFIG.ONLINE_TRADE.QUEST],
    noRequest: species.filter(([id, , , base]) => base === 666 && id !== 666 && !patterns.has(id)).map(([id]) => id)
  };
}
