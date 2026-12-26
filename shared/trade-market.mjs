import data from './trade-market-data.json' with { type: 'json' };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const MAX_TIME = 8_640_000_000_000_000;
const { version, build, rules } = data;
export const TRADE_MARKET_VERSION = version;
export const TRADE_MARKET_BUILD = build;

const marketKeys = ['quiet', 'normal', 'busy', 'rush'];
const demandKeys = ['none', 'low', 'medium', 'high'];
const goldenHours = new Set(rules.SHINY_GOLDEN.map(iso => Date.parse(`${iso}:00:00Z`)));
export const TRADE_MARKET_TIERS = Object.freeze(rules.SHINY_MOOD.map(
  ([weight, acceptMultiplier, speedMultiplier], index) => Object.freeze({
    index, key: marketKeys[index], weight, acceptMultiplier, speedMultiplier
  })
));

function numberIn(value, name, min, max, integer = true) {
  if (typeof value !== 'number') throw new TypeError(`${name}: expected a number`);
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isSafeInteger(value))) {
    throw new RangeError(`${name}: out of range`);
  }
  return value;
}

// WorldTrade 只取以 mood:小时序号 为种子的首个随机数；不读取本地时区或玩家状态。
function hourlyRoll(hour) {
  let hash = 2166136261;
  for (const ch of `mood:${hour}`) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
  const seed = (hash + 1831565813) | 0;
  const a = Math.imul(seed ^ (seed >>> 15), seed | 1);
  const b = a ^ (a + Math.imul(a ^ (a >>> 7), a | 61));
  return ((b ^ (b >>> 14)) >>> 0) / 4294967296;
}

function tierAt(hour) {
  if (goldenHours.has(hour * HOUR)) return TRADE_MARKET_TIERS[3];
  let roll = hourlyRoll(hour);
  for (const tier of TRADE_MARKET_TIERS) {
    if (roll < tier.weight) return tier;
    roll -= tier.weight;
  }
  return TRADE_MARKET_TIERS[1];
}

export function getTradeMarket(nowMs) {
  numberIn(nowMs, 'nowMs', 0, MAX_TIME - 1);
  const hour = Math.floor(nowMs / HOUR);
  const startsAtMs = hour * HOUR;
  const endsAtMs = startsAtMs + HOUR;
  return {
    ...tierAt(hour), startsAtMs, endsAtMs, remainingMs: endsAtMs - nowMs,
    isGolden: goldenHours.has(startsAtMs), version, build
  };
}

export const TRADE_SPECIES = Object.freeze(data.species.map(([id, tier, , baseId]) => Object.freeze({
  id, baseId, tier, shinyAllowed: !data.noShiny.includes(id),
  canRequest: !data.noRequest.includes(id), quest: data.quest.includes(id)
})));
const byId = new Map(TRADE_SPECIES.map(mon => [mon.id, mon]));
const scores = new Map(data.species.map(([id, , score]) => [id, score]));
const shinyPrices = new Map(data.shinyScores);
const latest = new Set(data.lastRegionIds);
const since = Date.parse(data.lastRegionSince);

function shinyPrice(id, postedAtMs) {
  const price = shinyPrices.get(id);
  if (!latest.has(id)) return price;
  const days = Math.max(0, Math.floor((postedAtMs - since) / (24 * HOUR)));
  return price * (1 + (rules.SHINY_LAST - 1) * .5 ** (days / rules.SHINY_LAST_HALF));
}

function select(id, name, shiny) {
  const mon = byId.get(numberIn(id, name, 1, Number.MAX_SAFE_INTEGER));
  if (!mon || (shiny && !mon.shinyAllowed) || (name === 'wantId' && !mon.canRequest)) {
    throw new RangeError(`${name}: unavailable species or form`);
  }
  return mon;
}

function ivFactor(ivs) {
  if (ivs === null) return 1;
  if (!Array.isArray(ivs)) throw new TypeError('ivs: expected an array');
  if (ivs.length !== 6) throw new RangeError('ivs: expected six values');
  let sum = 0;
  for (const iv of ivs) sum += numberIn(iv, 'iv', 0, 31);
  return 0.9 + 0.2 * (sum / (31 * ivs.length));
}

export function getTradeDemand(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Expected trade options');
  const { giveId, wantId, shiny = true, level = 1, ivs = null } = input;
  if (typeof shiny !== 'boolean') throw new TypeError('shiny: expected a boolean');
  const give = select(giveId, 'giveId', shiny);
  const want = select(wantId, 'wantId', shiny);
  if (give.tier !== want.tier) throw new RangeError('Trade requires the same tier');

  // 两边同等级。保留原版乘法顺序，以免临界值因浮点舍入而换档。
  const levelFactor = 0.9 + 0.2 * numberIn(level, 'level', 1, 100) / 100;
  const giveBase = scores.get(give.baseId), wantBase = scores.get(want.baseId);
  const giveScore = giveBase * levelFactor * ivFactor(ivs);
  const wantScore = wantBase * levelFactor;
  if (shiny) {
    const { postedAtMs = Date.now() } = input;
    numberIn(postedAtMs, 'postedAtMs', 0, MAX_TIME - 1);
    const offered = shinyPrice(giveId, postedAtMs), requested = shinyPrice(wantId, postedAtMs);
    const giveFactor = giveScore / giveBase, wantFactor = wantScore / wantBase;
    const ratio = offered / requested * giveFactor / wantFactor;
    const rank = rules.SHINY_DEMAND.filter(floor => ratio >= floor).length;
    const delayMin = rank ? Math.max(rules.MIN, rules.BASE * (rules.SHINY_WAIT / 1.2 / ratio) ** rules.K) : null;
    return {
      giveId, wantId, shiny, level, tier: give.tier, giveScore: offered * giveFactor, wantScore: requested * wantFactor,
      delayMin, rank, key: demandKeys[rank], version, build
    };
  }
  const minutes = Math.max(rules.MIN, rules.BASE * Math.pow(wantScore / giveScore, rules.K));
  const delayMin = minutes > rules.MAX ? null : minutes;
  const rank = delayMin === null ? 0 : delayMin <= 5 ? 3 : delayMin <= 20 ? 2 : 1;
  return {
    giveId, wantId, shiny, level, tier: give.tier, giveScore, wantScore, delayMin,
    rank, key: demandKeys[rank], version, build
  };
}

// 返回前面各次都落空时的时间表。原版按挂单 ID 和序号取值，各次不能按独立事件累乘。
export function getTradeOfferStages(input) {
  const demand = getTradeDemand(input);
  if (!demand.shiny) throw new RangeError('Only shiny player offers use stages');
  const { postedAtMs, jitterRoll = 0.5 } = input;
  const lifeMs = rules.SHINY_LIFE * MINUTE;
  numberIn(postedAtMs, 'postedAtMs', 1, MAX_TIME - lifeMs);
  numberIn(jitterRoll, 'jitterRoll', 0, 1, false);
  if (jitterRoll === 1) throw new RangeError('jitterRoll must be below 1');
  const { rank, delayMin } = demand;
  const expiresAtMs = postedAtMs + lifeMs;
  const cutoffAtMs = expiresAtMs - 5 * MINUTE;
  const targetAtMs = rank ? postedAtMs + rules.SHINY_TARGET[rank] * MINUTE : null;
  const guaranteedByMs = rules.SHINY_SURE[rank] ? Math.min(targetAtMs, cutoffAtMs) : null;
  const stages = [];
  const result = {
    demand, postedAtMs, expiresAtMs, cutoffAtMs, targetAtMs, guaranteedByMs,
    jitterRoll, firstWindowMs: null, stages
  };
  if (delayMin === null) return result;

  const first = Math.max(rules.SHINY_MIN[rank], delayMin * rules.SHINY_SLOW[rank]);
  const firstSpeed = tierAt(Math.floor(postedAtMs / HOUR)).speedMultiplier;
  const firstAt = roll => postedAtMs + first * (1 + (roll * 2 - 1) * rules.JITTER) * MINUTE / firstSpeed;
  // 上界可能晚于截止时间，表示部分浮动下整单没有判定机会。
  result.firstWindowMs = [firstAt(0), firstAt(1)].map(ms => Math.round(Math.min(ms, guaranteedByMs ?? Infinity)));

  let at = postedAtMs;
  for (let index = 0; index < 1000; index++) {
    // 跨整点不重计本段。下一段从未取整的判定时间起算。
    const { key: marketKey, speedMultiplier } = tierAt(Math.floor(at / HOUR));
    at = index === 0 ? firstAt(jitterRoll) : at + rules.SHINY_TICK[rank] * MINUTE / speedMultiplier;
    if (guaranteedByMs !== null && at > guaranteedByMs) {
      stages.push({ index, atMs: guaranteedByMs, marketKey, speedMultiplier, threshold: 1, guaranteed: true, afterTarget: false });
      break;
    }
    if (at > cutoffAtMs) break;
    const afterTarget = at > targetAtMs;
    const threshold = Math.max(rules.SHINY_TICK_P[rank], rules.SHINY_TICK_FIRST[rank] * rules.SHINY_TICK_DECAY ** index)
      * (afterTarget ? rules.SHINY_AFTER : 1);
    stages.push({ index, atMs: Math.round(at), marketKey, speedMultiplier, threshold, guaranteed: false, afterTarget });
  }
  return result;
}
