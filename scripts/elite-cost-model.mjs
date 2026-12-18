/**
 * v0.6.21 精英挑战共享成本模型与 8 轴（进阶 × 口味 × 异色）配置工具
 *
 * 权重经全站 370 桶、#643/#644 和超级大比鸟实验标定。成本口径适配 v0.6.21（Build f4cf2d402b）。
 * 1. 升阶实耗为 r(r+1)/2 颗同稀有度、匹配自身属性的宝石。默认按柜台等价 × 10 评分，不另加合成费。
 *    非传说 Mega 可切换形态并保留阶数，按 min(base, mega) 选择普通、少见或稀有宝石。
 *    v0.6.21 中 9 只非传说 Mega 的基础种已升档至对应 Mega 的稀有度，原有价差已消失。
 *    3 只 R5 里程碑 Mega 的解锁成本已含 R5 基础种。8 只传说 Mega（含原始形态）按实验标定至尊宝石权重 15000 计。
 * 2. Mega 入手：10 类分途径分色 1.0× 实机标尺（固定剧情普通 0、Ch.86 选定御三家普通 0、野外 1%/3%/1.5%、R5 里程碑 51000、对战塔 10000/16500、推币机 12000/24000、Audinite 25 蛋 5000、章节 3% 3704/33333、至尊晶洞 10%×1/3 权重 29700/51300、周二传说 Mega 50000 等）；
 * 3. 口味：20 × max(0, t - 1)（16 颗满口味 = 320/只，天然味 = 0）；
 * 4. 异色：槽位按底层稀有度 3000/6000/12000；各区共享二次成本，超过 50% 另计立方成本，超过 60% 的地区两两叠加；
 * 5. 同阵容 2^3 = 8 轴正交留档（进阶 × 口味 × 异色），边际成本联合剥离，不强求每队必达 80%。
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAX_VARIANTS_PER_SQUAD, qualifiesForRecommendation, selectRecommendationPoints } from './elite-frontier.mjs';
import { compareRecommendation } from '../shared/challenge-recommendations.mjs';
import { matchesQuota, protectQuotaVariants, QUOTA_KEYS } from '../shared/challenge-quotas.mjs';
import { REGION_ORDER, REGION_ZH, normalizeBuildsShiny } from './shiny-dex-helper.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MEGA_GUIDE_PATH = path.resolve(__dirname, '../docs/.vitepress/data/mega-guide.json');
const megaGuide = JSON.parse(fs.readFileSync(MEGA_GUIDE_PATH, 'utf8'));

export const MEGA_CATEGORY_BY_ID = new Map();
for (const s of megaGuide.stones || []) {
  MEGA_CATEGORY_BY_ID.set(s.megaId, s.primaryCategory);
}
export const LEGEND_MEGA_IDS = new Set([71501, 71502, 73801, 73811, 73821, 73831, 73841, 77191]);
for (const id of LEGEND_MEGA_IDS) MEGA_CATEGORY_BY_ID.set(id, 'legend_raid');

export const FIXED_STORY_GIFT_MEGAS = new Set([72481, 73031, 74481]); // 超级班基拉斯 / 大嘴娃 / 路卡利欧
export const STARTER_CHOICE_MEGAS = new Set([70031, 70061, 70062, 70091]); // Ch.86 关都御三家四选一
export const R5_MILESTONE_MEGA_IDS = new Set([72821, 73731, 74451]); // R5 沙奈朵 / 暴飞龙 / 烈咬陆鲨
export const TOWER_MILESTONE_MEGA_IDS = new Set([73761]); // 对战塔 165F / 200F 巨金怪
export const KANGASKHAN_MEGA_ID = 71151;
export const AUDINO_MEGA_ID = 75311;
export const GUARANTEED_MEGA_IDS = new Set([
  70031, 70061, 70062, 70091, 72481, 73031, 74481,
  71151, ...R5_MILESTONE_MEGA_IDS, 73761, 75311
]);

// Game.tierIndex 是图鉴档位：特殊个体 (4) 用传说宝石，至尊 (5) 才用至尊宝石 (4)。
const GEM_TIER_BY_DEX_TIER = [0, 1, 2, 3, 3, 4];
const COUNTER_PRICES = megaGuide.mechanics.gemPrices.slice(0, 4);
// v0.6.21 的 Underground.offer() 过滤 tier === 4，地下柜台暂撤至尊宝石（CONFIG.UNDERGROUND.GEM_PRICE[4] 仍留 5000）。
// 至尊宝石仅由地下 150F+ 至尊晶洞（geode4 相对 geode3 权重差 8~24 倍）与周二传说超级团体战产出。
// 经多档实跑敏感性实验标定取 15000（对齐普通传说 R5 的 150,000 锚点，位于 5000->10000 与 15000->20000 两处相变带之间）。
export const SUPREME_GEM_UNIT_PRICE = 15000; // 保留原评分参数，不是柜台价。
const RANK_UNITS = [...COUNTER_PRICES, SUPREME_GEM_UNIT_PRICE];
export const GEM_UNIT_BY_TIER = GEM_TIER_BY_DEX_TIER.map(tier => RANK_UNITS[tier]);

const WILD_RATE_BY_MEGA = {
  70031: 0.01, 70061: 0.01, 70062: 0.01, 70091: 0.01,
  70151: 0.01, 71271: 0.03, 72121: 0.03, 72141: 0.03, 72291: 0.015,
  72481: 0.03, 73031: 0.03,
  72541: 0.01, 72571: 0.01, 72601: 0.01, 73061: 0.01, 74281: 0.01
};

// v0.6.21 校准：按各区 Game.shinyDex 真实基础分母与 [普通:罕见:稀有=1:2:3] 加权，锚定关都 336 等比校准。
export const REGION_SHINY_WEIGHT = {
  kanto: 336,
  johto: 218,
  hoenn: 284,
  sinnoh: 222,
  unova: 326,
  kalos: 191
};

export const AXIS_DEFS = [
  { code: '000', label: '纯裸面板', allowRank: false, allowTaste: false, allowShiny: false },
  { code: '010', label: '纯口味(R0)', allowRank: false, allowTaste: true, allowShiny: false },
  { code: '001', label: '纯异色(R0)', allowRank: false, allowTaste: false, allowShiny: true },
  { code: '011', label: '0阶混合(闪+味)', allowRank: false, allowTaste: true, allowShiny: true },
  { code: '100', label: '纯进阶(0闪0味)', allowRank: true, allowTaste: false, allowShiny: false },
  { code: '110', label: '0异色混合(阶+味)', allowRank: true, allowTaste: true, allowShiny: false },
  { code: '101', label: '0口味混合(阶+闪)', allowRank: true, allowTaste: false, allowShiny: true },
  { code: '111', label: '三开全混合', allowRank: true, allowTaste: true, allowShiny: true }
];
export const AXIS_LABEL_BY_CODE = Object.fromEntries(AXIS_DEFS.map((a) => [a.code, a.label]));

export function axisCodeOf(builds) {
  const hasR = builds.some((b) => (b.r || 0) > 0) ? '1' : '0';
  const hasT = builds.some((b) => (b.t || 0) > 0) ? '1' : '0';
  const hasS = builds.some((b) => Boolean(b.s) && (b.sd || 0) > 0) ? '1' : '0';
  return `${hasR}${hasT}${hasS}`;
}

function rankGemSource(g, id) {
  const tier = g.Game.tierIndex?.(id);
  if (tier === 5 || LEGEND_MEGA_IDS.has(id)) return { id, tier: 4 };
  if (g.FORMS?.isMega?.(id)) {
    const baseId = g.FORMS.baseOf?.(id) ?? id;
    const baseTier = g.Game.tierIndex?.(baseId);
    if (Number.isInteger(baseTier) && baseTier >= 0 && baseTier < tier) {
      return { id: baseId, tier: GEM_TIER_BY_DEX_TIER[baseTier] };
    }
  }
  const gemTier = GEM_TIER_BY_DEX_TIER[tier];
  if (gemTier != null) return { id, tier: gemTier };
  const dex = g.Game.DEX?.[id];
  const isLegend = g.Game.isLegend?.(id) ?? (dex?.legendary || dex?.mythical);
  return { id, tier: isLegend ? 3 : 2 };
}

export function actualGemUnitOf(g, id) {
  return RANK_UNITS[rankGemSource(g, id).tier];
}

function rankGemCount(r) {
  return r > 0 ? (r * (r + 1)) / 2 : 0;
}

// 双属性可混用两种宝石，数量由两者共同满足，不按属性各收一份。
export function rankGemRequirementOf(g, id, r) {
  const source = rankGemSource(g, id);
  const types = [...new Set(g.Game.DEX[source.id].types)];
  return { types, tier: source.tier, count: rankGemCount(r) };
}

export function baseRarityTierOf(g, id) {
  const baseId = g.FORMS?.baseOf?.(id) ?? id;
  const ti = g.Game.tierIndex?.(baseId) ?? 2;
  return Math.max(0, Math.min(2, ti));
}

function rankUnit(meta) {
  if (LEGEND_MEGA_IDS.has(meta.id)) return SUPREME_GEM_UNIT_PRICE;
  if (meta.isLegend) return COUNTER_PRICES[3];
  return meta.actualGemCost ?? meta.gemCost ?? COUNTER_PRICES[meta.baseRarityTier ?? 2];
}

export function rankCost(meta, r) {
  if (!r || r <= 0 || R5_MILESTONE_MEGA_IDS.has(meta.id)) return 0;
  return rankGemCount(r) * rankUnit(meta) * 10;
}

export function marginalRankSave(meta, r) {
  if (!r || r <= 0) return 0;
  return rankCost(meta, r) - rankCost(meta, r - 1);
}

export function megaStoneCost(meta, isShiny, chosenStarter = 70031) {
  if (!meta?.isMega) return 0;
  const id = meta.id;
  if (LEGEND_MEGA_IDS.has(id)) return 50000;
  if (FIXED_STORY_GIFT_MEGAS.has(id)) {
    if (!isShiny) return 0;
    if (id === 74481) return 3000;
    return Math.round((30 * 1.9) / (WILD_RATE_BY_MEGA[id] || 0.03));
  }
  if (STARTER_CHOICE_MEGAS.has(id)) {
    if (!isShiny && id === chosenStarter) return 0;
    const p = WILD_RATE_BY_MEGA[id] || 0.01;
    const mult = id === 70061 || id === 70062 ? 2 : 1;
    return Math.round(((30 * (isShiny ? 1.9 : 1.1)) / p) * mult);
  }
  if (R5_MILESTONE_MEGA_IDS.has(id)) return 51000;
  if (TOWER_MILESTONE_MEGA_IDS.has(id)) return isShiny ? 16500 : 10000;
  if (id === KANGASKHAN_MEGA_ID) return 2000;
  if (id === AUDINO_MEGA_ID) return 5000;
  const cat = MEGA_CATEGORY_BY_ID.get(id) || 'wild';
  if (cat === 'casino') return isShiny ? 24000 : 12000;
  if (cat === 'spot') return isShiny ? 8550 : 4950;
  if (cat === 'chapter_raid') return isShiny ? 33333 : 3704;
  if (cat === 'geode') return isShiny ? 51300 : 29700;
  const p = WILD_RATE_BY_MEGA[id] || 0.01;
  return Math.round((30 * (isShiny ? 1.9 : 1.1)) / p);
}

export function tasteCost(t) {
  return (t || 0) <= 1 ? 0 : 20 * (t - 1);
}

export function shinySlotCost(meta, isShiny) {
  if (meta.isLegend || !isShiny) return 0;
  const tier = Math.max(0, Math.min(2, meta.baseRarityTier ?? 2));
  return [3000, 6000, 12000][tier];
}

export function shinyDexRegCost(reg, step) {
  if (!step || step <= 0) return 0;
  const w = REGION_SHINY_WEIGHT[reg] || 286;
  const completion = 1000 * Math.max(0, step - 5) ** 3;
  return Math.round(((1000 * step + 1500 * step * step + completion) * w) / 336);
}

export function evalTeamCostV2(metas, rawBuilds, chosenStarter = 70031) {
  const builds = normalizeBuildsShiny(metas, rawBuilds);
  let sum = 0;
  const regStep = {};
  for (let i = 0; i < builds.length; i++) {
    const b = builds[i];
    const m = metas[i];
    const isShiny = !m.isLegend && Boolean(b.s) && (b.sd || 0) > 0;
    sum += rankCost(m, b.r);
    sum += megaStoneCost(m, isShiny, chosenStarter);
    sum += tasteCost(b.t);
    sum += shinySlotCost(m, isShiny);
    if (isShiny && m.sreg) {
      regStep[m.sreg] = Math.max(regStep[m.sreg] || 0, b.sd);
    }
  }
  // Charge each pair of high-progress regions once; slots in the same region share progress.
  let previousHighSteps = 0;
  for (const [reg, step] of Object.entries(regStep)) {
    sum += shinyDexRegCost(reg, step);
    const highSteps = Math.max(0, step - 6);
    sum += 2000 * previousHighSteps * highSteps;
    previousHighSteps += highSteps;
  }
  return sum;
}

// 旧调用方把返回值直接写入字符串字段。需要明细时传 { includeRankMaterials: true }，
// 取回 { costSummary, rankMaterials }，两项可以分别保存。
export function formatTeamCostSummaryV2(metas, rawBuilds, { includeRankMaterials = false } = {}) {
  const counts = includeRankMaterials ? [0, 0, 0, 0, 0] : null;
  function result(costSummary) {
    if (!counts) return costSummary;
    // 普通 → 少见 → 稀有每次只合同属性的 3 颗。折算量不是额外的升阶消耗。
    const fusedCommon = counts[0] + 3 * counts[1] + 9 * counts[2];
    const counterValue = COUNTER_PRICES.reduce((sum, price, tier) => sum + price * counts[tier], 0);
    return { costSummary, rankMaterials: { counts, fusedCommon, counterValue } };
  }
  const builds = normalizeBuildsShiny(metas, rawBuilds);
  let shinies = 0;
  let openedTastes = 0;
  let totalBlocs = 0;
  let totalRanks = 0;
  let totalGems = 0;
  let legRanks = 0;
  let megas = 0;
  let naked = 0;
  const regStep = {};
  for (let i = 0; i < builds.length; i++) {
    const b = builds[i];
    const m = metas[i];
    const isShiny = !m.isLegend && Boolean(b.s) && (b.sd || 0) > 0;
    if (m.isMega) megas++;
    if (!isShiny && !b.t && !b.r) naked++;
    if (isShiny) {
      shinies++;
      if (m.sreg) regStep[m.sreg] = Math.max(regStep[m.sreg] || 0, b.sd);
    }
    if (b.t > 0) {
      openedTastes++;
      totalBlocs += Math.max(0, b.t - 1);
    }
    // 里程碑 Mega 解锁时已把基础种升到 R5。低阶上场只影响战斗阶数，不减少解锁实耗。
    const materialRank = R5_MILESTONE_MEGA_IDS.has(m.id) ? 5 : b.r;
    if (materialRank > 0) {
      totalRanks += b.r || 0;
      const gems = rankGemCount(materialRank);
      totalGems += gems;
      if (counts) {
        const tier = RANK_UNITS.indexOf(rankUnit(m));
        if (tier < 0) throw new RangeError(`无法确定 #${m.id} 的升阶宝石档位`);
        counts[tier] += gems;
      }
      if (m.isLegend) legRanks += b.r;
    }
  }
  if (!totalGems && naked === builds.length) return result(megas > 0 ? `${megas} Mega · 全员裸面板 R0` : '全员裸面板 R0');
  const segs = [];
  if (megas > 0) segs.push(`${megas} Mega`);
  if (totalGems > 0) {
    segs.push(
      legRanks > 0
        ? `共 ${totalRanks} 阶/${totalGems} 颗宝石(含传说${legRanks}阶)`
        : `共 ${totalRanks} 阶/${totalGems} 颗宝石(0传说阶)`
    );
  } else {
    segs.push('0 宝石');
  }
  if (shinies > 0) {
    const reqStr = REGION_ORDER.filter((r) => regStep[r] > 0)
      .map((r) => `${REGION_ZH[r]}闪图${regStep[r] * 10}%`)
      .join('/');
    segs.push(reqStr ? `${shinies} 闪(${reqStr})` : `${shinies} 闪`);
  } else {
    segs.push('0 闪');
  }
  if (openedTastes === 0) segs.push('0 口味');
  else if (totalBlocs === 0) segs.push(`${openedTastes} 天然味(0颗)`);
  else segs.push(`${openedTastes} 口味(共${totalBlocs}颗)`);
  if (naked > 0) segs.push(`${naked} 裸R0`);
  return result(segs.join(' · '));
}

/**
 * 边际成本全局降序联合剥离器：
 * 同时在合法维度（r / 地区 sd / 闪槽 / 口味）上按真实成本节省降序尝试剥离，
 * 避免“101/111 轴中先剥光便宜宝石却留着高价 100% 闪图”的顺序陷阱。
 */
export function jointPeelBuilds(metas, startBuilds, evalPassFn, opts = {}) {
  const {
    allowRank = true,
    allowTaste = true,
    allowShiny = true,
    eliteCap = null, // 非 null 时（精英挑战）先优先剥离超阶 r > eliteCap
    maxSteps = 48
  } = opts;

  let cur = normalizeBuildsShiny(metas, startBuilds);
  const tryCommit = (nb) => {
    const norm = normalizeBuildsShiny(metas, nb);
    if (evalPassFn(norm)) {
      cur = norm;
      return true;
    }
    return false;
  };

  // 若为精英挑战（有 eliteCap），优先尝试剥离超阶 r > eliteCap
  if (allowRank && eliteCap != null) {
    for (let guard = 0; guard < 18; guard++) {
      const overs = cur
        .map((b, i) => ({ i, r: b.r, save: marginalRankSave(metas[i], b.r) }))
        .filter((x) => x.r > eliteCap)
        .sort((a, b) => b.save - a.save || b.r - a.r);
      if (!overs.length) break;
      let ch = false;
      for (const { i } of overs) {
        if (tryCommit(cur.map((b, idx) => (idx === i ? { ...b, r: eliteCap } : b)))) { ch = true; break; }
        if (cur[i].r > eliteCap + 1 && tryCommit(cur.map((b, idx) => (idx === i ? { ...b, r: b.r - 1 } : b)))) { ch = true; break; }
      }
      if (!ch) break;
    }
  }

  // 主循环：生成所有合法降配动作，按真实边际节省降序尝试
  const failedMoveKeys = new Set();
  for (let step = 0; step < maxSteps; step++) {
    const curCost = evalTeamCostV2(metas, cur);
    const moves = [];
    const pushMove = (key, nextBuilds, tiePriority = 0) => {
      if (failedMoveKeys.has(key)) return;
      const norm = normalizeBuildsShiny(metas, nextBuilds);
      const save = curCost - evalTeamCostV2(metas, norm);
      if (save > 0) moves.push({ key, next: norm, save, tiePriority });
    };

    // 1. 阶数降配（直降 0 或 -1）
    if (allowRank) {
      for (let i = 0; i < cur.length; i++) {
        if (cur[i].r <= 0) continue;
        if (cur[i].r > 1) {
          pushMove(`r0:${i}:${cur[i].r}`, cur.map((b, idx) => (idx === i ? { ...b, r: 0 } : b)), 2);
        }
        pushMove(`r-:${i}:${cur[i].r}`, cur.map((b, idx) => (idx === i ? { ...b, r: b.r - 1 } : b)), 1);
      }
    }

    // 2. 异色与地区闪图降配（去整区闪 / 去单槽闪 / 地区 sd 降半或 -1）
    if (allowShiny && cur.some((b) => b.s)) {
      const activeRegs = REGION_ORDER.filter((reg) => cur.some((b, i) => b.s && metas[i].sreg === reg));
      for (const reg of activeRegs) {
        const curSd = Math.max(...cur.filter((b, i) => b.s && metas[i].sreg === reg).map((b) => b.sd));
        pushMove(`reg0:${reg}:${curSd}`, cur.map((b, i) => (metas[i].sreg === reg ? { ...b, s: false, sd: 0 } : b)), 3);
        if (curSd > 1) {
          const halfSd = Math.max(1, curSd >> 1);
          if (halfSd < curSd - 1) {
            pushMove(`sdh:${reg}:${curSd}->${halfSd}`, cur.map((b, i) => (b.s && metas[i].sreg === reg ? { ...b, sd: halfSd } : b)), 2);
          }
          pushMove(`sd-:${reg}:${curSd}`, cur.map((b, i) => (b.s && metas[i].sreg === reg ? { ...b, sd: curSd - 1 } : b)), 2);
        }
      }
      for (let i = 0; i < cur.length; i++) {
        if (cur[i].s) {
          pushMove(`s0:${i}:${cur[i].sd}`, cur.map((b, idx) => (idx === i ? { ...b, s: false, sd: 0 } : b)), 1);
        }
      }
    }

    // 3. 口味降配（全关 / 单槽关 / 降天然味 / 中间档位）
    if (allowTaste && cur.some((b) => b.t > 0)) {
      pushMove('t_all0', cur.map((b) => ({ ...b, t: 0 })), 0);
      for (let i = 0; i < cur.length; i++) {
        const t = cur[i].t;
        if (t <= 0) continue;
        pushMove(`t0:${i}:${t}`, cur.map((b, idx) => (idx === i ? { ...b, t: 0 } : b)), 0);
        if (t > 1) pushMove(`t1:${i}:${t}`, cur.map((b, idx) => (idx === i ? { ...b, t: 1 } : b)), 0);
        for (const mid of [5, 9, 13]) {
          if (t > mid) pushMove(`tm:${i}:${t}->${mid}`, cur.map((b, idx) => (idx === i ? { ...b, t: mid } : b)), 0);
        }
      }
    }

    if (!moves.length) break;
    moves.sort((a, b) => b.save - a.save || b.tiePriority - a.tiePriority);

    let accepted = false;
    const capMoves = opts.maxMovesPerStep ?? 14;
    for (const mv of moves.slice(0, capMoves)) {
      if (evalPassFn(mv.next)) {
        cur = mv.next;
        failedMoveKeys.clear();
        accepted = true;
        break;
      } else {
        failedMoveKeys.add(mv.key);
      }
    }
    if (!accepted) break;
  }

  return cur;
}

function variantKey(entry) {
  const slots = entry.monBuilds.map(b => `${b.s ? 1 : 0}:${b.s ? b.sd || 0 : 0}:${b.t || 0}:${b.r || 0}`);
  return `${entry.ids.join(',')}|${slots.join(',')}`;
}

// 只筛选已终验的同站位配置。短测队列仍用原抽样规则，不能因新增档位而追加终验。
export function select8AxisVariants(entries, maxVariants = MAX_VARIANTS_PER_SQUAD, { normal = false, priority = [] } = {}) {
  if (entries.length && entries.every(entry => entry.finalist)) return selectProbeVariants(entries, maxVariants);
  const sorted = entries.filter(entry => !entry.finalist && qualifiesForRecommendation(entry, normal))
    .sort((a, b) => compareRecommendation(a, b, 'cost'));
  if (!sorted.length || maxVariants <= 0) return [];

  const unique = new Map();
  for (const entry of sorted) {
    const key = variantKey(entry);
    if (!unique.has(key)) unique.set(key, entry);
  }
  const variants = [...unique.values()];
  const available = new Set(variants);
  // 从完整终验池取六组最低成本代表。全桶优先项必须来自这一站位，不能移植其他队的战绩。
  const keep = new Set(protectQuotaVariants(variants, maxVariants));
  function reserve(points) {
    for (const point of points) {
      if (keep.size >= maxVariants) break;
      if (available.has(point)) keep.add(point);
    }
  }
  reserve(priority);
  reserve(selectRecommendationPoints(variants, { normal }));

  // 同一配置可同时满足几组。按真实槽位匹配，不能用两个单零配置拼出双零。
  // 先比较每组的最低成本、峰值和各档，再补齐各轴上其他有效代表。
  const groups = QUOTA_KEYS.map(key => variants.filter(entry => matchesQuota(key, entry)));
  const groupPoints = groups.map(group => selectRecommendationPoints(group, { normal }));
  for (let i = 1; keep.size < maxVariants && groupPoints.some(points => i < points.length); i++) {
    reserve(groupPoints.map(points => points[i]));
  }
  if (keep.size < maxVariants) {
    const extras = selectProbeVariants(variants, Infinity);
    reserve(extras.map(entry => unique.get(variantKey(entry))));
  }

  // 原代表优先。按成本升序、同价胜率降序，只用空位补六组和不限组的胜率新高。
  if (keep.size < maxVariants) {
    for (const group of [...groups, variants]) {
      let peak = -1;
      for (const entry of group) {
        if (keep.size >= maxVariants) break;
        if (entry.winRate <= peak) continue;
        peak = entry.winRate;
        keep.add(entry);
      }
    }
  }

  return variants.filter(entry => keep.has(entry)).map(entry => {
    if (entry.axisCode) return entry;
    const axisCode = axisCodeOf(entry.monBuilds);
    return { ...entry, axisCode, axisLabel: AXIS_LABEL_BY_CODE[axisCode] };
  });
}

// 短测沿用原来的八轴抽样，保持终验候选与预算不变。
function selectProbeVariants(entries, maxVariants) {
  const valid = entries.filter((e) => (e._wins ?? (e.winRate >= 2 ? 2 : 0)) >= 2);
  if (!valid.length) return [];

  const byAxis = new Map();
  for (const e of valid) {
    const code = e.axisCode || axisCodeOf(e.monBuilds);
    const enriched = e.axisCode ? e : { ...e, axisCode: code, axisLabel: AXIS_LABEL_BY_CODE[code] };
    if (!byAxis.has(code)) byAxis.set(code, []);
    byAxis.get(code).push(enriched);
  }

  const kept = [];
  const seenSig = new Set();

  for (const ax of AXIS_DEFS) {
    const list = byAxis.get(ax.code);
    if (!list?.length) continue;
    const sorted = list.slice().sort((a, b) => a.costScore - b.costScore || b.winRate - a.winRate || a.avgKo - b.avgKo);
    const front = [];
    for (const item of sorted) {
      if (item.winRate > (front.at(-1)?.winRate ?? 0)) front.push(item);
    }
    const picks = [front[0]];
    const steady = front.find((x) => x.winRate >= 80);
    if (steady && steady !== front[0]) picks.push(steady);
    const peak = front.at(-1);
    if (peak && peak !== picks.at(-1) && peak.winRate >= picks.at(-1).winRate + 5) picks.push(peak);
    for (const p of picks) {
      const k = variantKey(p);
      if (!seenSig.has(k)) { seenSig.add(k); kept.push(p); }
    }
  }

  const isSubsetAxis = (sub, sup) =>
    sub !== sup &&
    Number(sub[0]) <= Number(sup[0]) &&
    Number(sub[1]) <= Number(sup[1]) &&
    Number(sub[2]) <= Number(sup[2]);

  const pruned = kept.filter(
    (v) => !kept.some((u) => isSubsetAxis(u.axisCode, v.axisCode) && u.winRate >= v.winRate && u.costScore <= v.costScore)
  );

  // 若总数超过 maxVariants，优先保每轴最优（最低成本），再按成本/胜率补齐
  let finalList = pruned;
  if (finalList.length > maxVariants) {
    const must = [];
    const mustSet = new Set();
    for (const ax of AXIS_DEFS) {
      const firstOfAx = finalList.filter((x) => x.axisCode === ax.code).sort((a, b) => a.costScore - b.costScore)[0];
      if (firstOfAx && !mustSet.has(firstOfAx)) { mustSet.add(firstOfAx); must.push(firstOfAx); }
    }
    const rest = finalList.filter((x) => !mustSet.has(x)).sort((a, b) => (b.winRate >= 80 ? 1 : 0) - (a.winRate >= 80 ? 1 : 0) || a.costScore - b.costScore || b.winRate - a.winRate);
    finalList = [...must, ...rest].slice(0, maxVariants);
  }

  return finalList.sort((a, b) => a.costScore - b.costScore || b.winRate - a.winRate || a.avgKo - b.avgKo);
}
