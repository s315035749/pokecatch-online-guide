// Legacy posting parameters for pre-market builds. Never spread these into a market snapshot.
export const playerOfferRules = {
  shinyAsk: [0.4, 0.1], shinySlow: 3, shinyMin: 20, shinyHintAt: 0.3,
  playerWait: { base: 8, exponent: 2.5, min: 1, max: 60, jitter: 0.2 },
  playerFee: { byTier: [30000, 120000, 450000], shiny: 5 }
};

function interpolate(ends, registered, total) {
  if (!Array.isArray(ends) || ends.length !== 2) throw new Error('此构建没有这项异色报价判定。');
  if (!Number.isInteger(total) || !Number.isInteger(registered) || registered < 0 || registered > total) {
    throw new RangeError('请核对同档物种数和异色登记数。');
  }
  return ends[0] + (ends[1] - ends[0]) * (total ? registered / total : 0);
}

// Board roll only. A matchable request or an “any Shiny” roll is also required.
export function shinySystemRate(rules, registered, total) {
  return interpolate(rules.shinyAccept, registered, total);
}

// The posting roll uses all open dex regions, not the side-specific board or the target picker.
export function shinyAskPool({ Game, STORY, FORMS }, offeredId) {
  const regions = new Set(STORY.REGIONS.filter(r => r.open && r.dex).map(r => Game.regionOfDex(r.dex[0])));
  const tier = Game.tierIndex(offeredId);
  const ids = Object.keys(Game.DEX).map(Number).filter(id => {
    const d = Game.DEX[id];
    return id < 10000 && (FORMS?.baseOf(id) ?? id) === id && Game.tierIndex(id) === tier &&
      regions.has(Game.regionOfDex(id)) && !d.legendary && !d.mythical && Game.questTrade(id, true) && !d.unique && !d.mega;
  });
  return { tier, ids, registered: ids.filter(id => Game.shinyGot(id)).length, total: ids.length };
}

// baseMinutes is WorldTrade.delayMin(outgoing, targetId); null means no demand.
// Keep the client's order: scale and floor, then jitter, then strict expiry.
export function shinyPlayerEstimate(rules, { registered, total, baseMinutes }) {
  if (rules.shinyTick || rules.shinyLife || rules.SHINY_TICK || rules.SHINY_LIFE || typeof rules.shinyAccept === 'number') throw new Error('此构建使用分阶段判定，请改用 getTradeOfferStages。');
  const chance = interpolate(rules.shinyAsk, registered, total);
  const { playerWait, shinyMin, shinySlow, shinyHintAt } = rules;
  if (baseMinutes !== null && (!Number.isFinite(baseMinutes) || baseMinutes < playerWait.min)) {
    throw new RangeError('基础等待时间须为有效分钟数或 null。');
  }
  const expires = playerWait.max * shinySlow;
  if (baseMinutes === null || baseMinutes > playerWait.max) {
    return { chance, hint: null, demand: 0, minutes: null, expires, readyShare: 0 };
  }
  const minutes = Math.max(shinyMin, baseMinutes * shinySlow);
  const demand = minutes <= 5 * shinySlow ? 3 : minutes <= 20 * shinySlow ? 2 : 1;
  const hint = chance >= shinyHintAt ? 'sometimes' : 'rarely';
  // Continuous share of jitter draws finishing before expiry, not a completion rate.
  const readyShare = minutes * (1 + playerWait.jitter) <= expires
    ? 1 : (1 + (expires / minutes - 1) / playerWait.jitter) / 2;
  return { chance, hint, demand, minutes, expires, readyShare };
}

const text = (zh, en) => ({ zh, en });
const pct = p => `${Number((p * 100).toFixed(2))}%`;

// 0.6.33 uses a separate Shiny price list. Supply the actual same-level
// monScore / score factors to preserve the original rounding at boundaries.
export function shinyPosting033(snapshot, { giveId, wantId, giveFactor, wantFactor, jitterRoll }) {
  if (snapshot.build !== '85caf67db8') throw new Error('0.6.33 only. Use getTradeOfferStages for current listings.');
  const { rules, shinyScores } = snapshot;
  const scores = new Map(shinyScores);
  const ratio = scores.get(giveId) / scores.get(wantId) * giveFactor / wantFactor;
  if (!Number.isFinite(ratio) || ratio <= 0 || !(jitterRoll >= 0 && jitterRoll < 1)) {
    throw new RangeError('Invalid Shiny price or jitter');
  }
  const rank = rules.SHINY_DEMAND.filter(floor => ratio >= floor).length;
  const delayMin = rank ? Math.max(rules.MIN, rules.BASE * (rules.SHINY_DEMAND[2] / 1.2 / ratio) ** rules.K) : null;
  const initial = rank ? Math.max(rules.SHINY_MIN[rank], delayMin * rules.SHINY_SLOW[rank]) : 0;
  return {
    ratio, rank, delayMin, firstMinutes: initial * (1 + (jitterRoll * 2 - 1) * rules.JITTER),
    interval: rules.SHINY_TICK[rank], target: rules.SHINY_TARGET[rank], sure: !!rules.SHINY_SURE[rank],
    first: rules.SHINY_TICK_FIRST[rank], floor: rules.SHINY_TICK_P[rank]
  };
}

export function shinyPlayerSteps(rules) {
  if (!Array.isArray(rules.shinyAsk) || typeof rules.shinyAccept === 'number' || rules.shinyTick || rules.shinyLife) {
    throw new Error('此构建不适用旧版挂单说明。');
  }
  const { shinyAsk: [empty, full], shinyHintAt, shinyMin, shinySlow, playerWait: w, playerFee } = rules;
  const expires = w.max * shinySlow;
  const fees = playerFee.byTier.map(fee => Math.round(fee * playerFee.shiny / 2).toLocaleString('en-US'));
  return [
    text('发布异色挂单时，指定的目标须与送出的宝可梦同档，并已登记该形态或本体的普通个体。地区尚未联通时，目标还须符合当前侧的交换条件。神秘异色另选目标。',
      'When posting a Shiny, a specific target must match its tier and have a regular registration for that form or its base species. Before regions are linked, the target must also qualify on the selected side. Mystery Shinies use a separate draw.'),
    text('接受概率按送出宝可梦的稀有度档计算，统计所有已开放图鉴地区的同档本体。传说、幻之、独有、超级进化和不符合异色交换条件的物种不计入。任一形态有异色登记就算 1 种，无需仍然持有。统计范围不限于当前侧或可选目标。',
      'The acceptance roll uses the outgoing tier across all open Pokédex regions. Legendary, Mythical, Unique, Mega and Shiny-ineligible entries are excluded. Each eligible base species counts once. A Shiny registration for any form counts, even if you no longer own it. The pool is not limited to the selected side or target list.'),
    text(`异色登记比例从 0 增至 100% 时，接受概率从 ${pct(empty)} 线性降至 ${pct(full)}，登记一半时为 ${pct((empty + full) / 2)}。有需求时，概率达到 ${pct(shinyHintAt)} 显示“有时被接受”，否则显示“很少被接受”。发布时只判定一次，接受不保证成交。`,
      `As Shiny coverage rises from 0 to 100%, acceptance falls linearly from ${pct(empty)} to ${pct(full)}, reaching ${pct((empty + full) / 2)} halfway. With demand, ${pct(shinyHintAt)} or higher shows “Sometimes accepted”; otherwise “Rarely accepted”. The game rolls once when you post. Acceptance does not guarantee completion.`),
    text(`基础等待为 ${w.base} ×（目标评分 ÷ 送出评分）的 ${w.exponent} 次方，最少 ${w.min} 分钟。超过 ${w.max} 分钟则“没人想要”。否则将基础等待乘以 ${shinySlow}，至少取 ${shinyMin} 分钟，再随机浮动 ±${pct(w.jitter)}。浮动前超过 ${20 * shinySlow} 分钟显示“需求低”。`,
      `Base wait is ${w.base} × (target score ÷ outgoing score)^${w.exponent} minutes, with a ${w.min}-minute minimum. Above ${w.max} minutes nobody wants the trade. Otherwise multiply by ${shinySlow}, apply a ${shinyMin}-minute floor, then vary by ±${pct(w.jitter)}. A pre-variation wait above ${20 * shinySlow} minutes shows “Low demand”.`),
    text(`异色挂单在 ${expires} 分钟后过期。没人想要，或浮动后等待达到 ${expires} 分钟，都会到期退回，不计当日次数。例如，浮动前等待达到 ${expires} 分钟时，只有浮动后缩短了等待时间，才可能成交。`,
      `Shiny offers expire after ${expires} minutes. With no demand or a randomized wait of at least ${expires} minutes, the original returns at expiry without using a daily trade. For example, a ${expires}-minute wait before variation can only complete if the variation shortens it.`),
    text('有接单时间时，先核对目标和当天剩余额度。目标失效或额度用完时退回，不计次数。否则，成交和被拒绝都计 1 次，被拒绝时退回原宝可梦。挂单预留的额度不会再扣一次。',
      'At the scheduled time the game checks the target and daily limit first. An invalid target or exhausted limit returns the original without counting a trade. Otherwise completion and rejection each count once. Rejection returns the original. The reservation is not charged twice.'),
    text(`发布挂单或接受系统报价时，手续费按送出的宝可梦计算。地区经济倍率为 1 时，三档异色手续费分别为 ${fees.join('、')} ₽。已发布的挂单即使撤回、被拒绝或过期，也不退手续费。`,
      `Posting or accepting a board offer costs a fee based on the outgoing Pokémon. At a region multiplier of 1 the three Shiny fees are ${fees.join(' / ')} ₽. Withdrawing a posted offer, rejection and expiry do not refund it.`)
  ];
}

// Generation parameters are independent of the shared hourly market and
// the player-listing schedule. Values are checked against CONFIG.WORLD_TRADE.
export const marketBoardRules = Object.freeze({
  PER_SPECIES: 5, PER_MAX: 10, HELD: .1, LIFE: 90, LIFE_MAX: 240,
  BOARD_SHINY: .2, SHINY_ONLINE: true, HOT: Object.freeze([.1, 7, 14]), SHINY_DUP: .08,
  OFFERS: 3, WISH_MAX: 5, WISH_RATE: .032, ANY_SHARE: .3, MYSTERY_SHARE: .02,
  FORM_SWAP: .5, SHINY_ACCEPT: .1, SHINY_FLOOR: .15, SHINY_BAND: 1.8, NORMAL_BAND: 1.8
});

// These are conditional board-generation thresholds, not success rates. The
// secondary roll is only attempted after the first branch fails.
export function shinyBoardThresholds({ registered, total, mood, eligibleDuplicates, wish = false, formSwap = false }) {
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(registered) || registered < 0 || registered > total ||
      !Number.isSafeInteger(eligibleDuplicates) || eligibleDuplicates < 0 || eligibleDuplicates > registered ||
      !Number.isFinite(mood) || mood <= 0 || mood > 3 || typeof wish !== 'boolean' || typeof formSwap !== 'boolean') {
    throw new RangeError('请核对同档登记数、普通登记条件和行情倍率。');
  }
  const { SHINY_ACCEPT, SHINY_FLOOR, SHINY_DUP } = marketBoardRules;
  return {
    primary: SHINY_ACCEPT * Math.max(SHINY_FLOOR, total ? registered / total : 0) * mood,
    duplicate: !wish && !formSwap && eligibleDuplicates > 1 ? SHINY_DUP * mood : 0
  };
}
