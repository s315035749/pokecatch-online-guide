import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { buildTradeMarket } from './build-trade-market.mjs';
import published32 from '../shared/trade-market-032.json' with { type: 'json' };
import current from '../shared/trade-market-data.json' with { type: 'json' };
import {
  TRADE_MARKET_VERSION, TRADE_MARKET_BUILD, TRADE_MARKET_TIERS, TRADE_SPECIES,
  getTradeMarket, getTradeDemand, getTradeOfferStages
} from '../shared/trade-market.mjs';

const minute = 60_000;
const golden = Date.parse('2026-12-19T15:00:00Z');
const start = golden - minute;
const offer = (giveId, wantId, postedAtMs = start, jitterRoll) =>
  getTradeOfferStages({ giveId, wantId, postedAtMs, jitterRoll });

test('0.6.32 市场快照与 0.6.313、0.6.311 历史快照分开验证', async () => {
  const { marketSnapshot, tradeInfoFor } = await import('./reference-special.mjs');
  const old = marketSnapshot('3d4b31f6fd'), prior = marketSnapshot('9e78ef7b17'), latest = published32;
  assert.equal(prior.version, '0.6.313');
  assert.notEqual(latest.sha256, prior.sha256);
  assert.deepEqual(latest.rules, prior.rules);
  assert.equal(old.version, '0.6.311');
  assert.equal(old.rules.SHINY_NEW, undefined);
  assert.deepEqual(old.rules.SHINY_TICK_FIRST, [0, .07, .17, .8]);
  assert.deepEqual(old.rules.SHINY_TICK_P, [0, .012, .012, .12]);
  assert.equal(latest.version, '0.6.32');
  assert.equal(latest.build, 'd26d21e3d6');
  assert.deepEqual(latest.rules.SHINY_TICK_FIRST, [0, .06, .13, .8]);
  assert.deepEqual(latest.rules.SHINY_TICK_P, [0, .009, .009, .12]);
  assert.deepEqual(latest.rules.SHINY_NEW, [[.15, 1], [.3, .45], [.5, .23], [.7, .16], [.9, .23]]);
  for (const id of ['921f27e475', '34d9d7d808', '3414d6b575', '3d4b31f6fd', '9e78ef7b17', 'd26d21e3d6']) {
    const data = id === published32.build ? published32 : marketSnapshot(id);
    assert.equal(tradeInfoFor(data.version, id).worldTrade.sha256, data.sha256);
  }
  assert.equal(marketSnapshot('unknown'), undefined);
  for (const [VERSION, BUILD] of [['0.6.247', 'c3fc96bd86'], ['0.6.311', 'unknown'], ['0.6.311', '3d4b31f6fd']]) {
    assert.throws(() => buildTradeMarket({ CONFIG: { VERSION }, BUILD }), /Unknown reference|Unsupported trade/);
  }
});

test('0.6.33 分开验证普通和异色评分，以及分档的首次等待和保底', async () => {
  const { marketSnapshot, tradeInfoFor } = await import('./reference-special.mjs');
  const { shinyPosting033 } = await import('./reference-trade.mjs');
  const next = marketSnapshot('85caf67db8');
  const { worldTrade } = tradeInfoFor('0.6.33', next.build, next.sha256);
  assert.deepEqual(next.species, published32.species);
  assert.equal(next.shinyScores.length, 769);
  assert.deepEqual(next.shinyScores.map(([id]) => id), next.species.map(([id]) => id));
  assert.equal(next.lastRegion, 'kalos');
  assert.deepEqual([worldTrade.offers, worldTrade.shinyOffers], [3, 1]);
  assert.deepEqual(next.rules.SHINY_NEW, [[0, .05]]);
  assert.equal(next.rules.SHINY_DAILY, 0);
  assert.equal(next.rules.SHINY_LAST, 2);
  assert.deepEqual(next.rules.SHINY_DEMAND, [.45, .8, 1.5]);
  assert.deepEqual(next.rules.SHINY_SLOW, [3, 3, 3, 12]);
  assert.deepEqual(next.rules.SHINY_MIN, [3, 3, 3, 12]);
  assert.deepEqual(next.rules.SHINY_TICK, [0, 20, 8, 12]);
  assert.deepEqual(next.rules.SHINY_TARGET, [180, 180, 90, 120]);
  const post = giveFactor => shinyPosting033(next, { giveId: 1, wantId: 1, giveFactor, wantFactor: 1, jitterRoll: .5 });
  for (const [rank, floor] of next.rules.SHINY_DEMAND.entries()) {
    assert.equal(post(floor).rank, rank + 1);
    assert.equal(post(floor - 1e-9).rank, rank);
  }
  assert.equal(post(.44).delayMin, null);
  assert.equal(post(4).firstMinutes, 12);
  assert.throws(() => post(NaN), /Invalid Shiny/);
});

test('0.6.342 历史快照与新版分开核对，当前市场必须逐字段匹配登记版本', async () => {
  const { marketSnapshot } = await import('./reference-special.mjs');
  const old = marketSnapshot('89eb0ac82c');
  assert.deepEqual([old.version, old.build], ['0.6.342', '89eb0ac82c']);
  assert.equal(createHash('sha256').update(JSON.stringify(old)).digest('hex'),
    'f861bede428904e00efff76425b365fc169657d922a2d3ea6b7b66c0f276ebd8');
  assert.deepEqual([TRADE_MARKET_VERSION, TRADE_MARKET_BUILD], [current.version, current.build]);
  assert.deepEqual(current, marketSnapshot(current.build, current.sha256));
  for (const build of ['4683d5b759', 'ab134b0fa7']) {
    const next = marketSnapshot(build);
    assert.deepEqual(next, {
      ...old, version: next.version, build, sha256: next.sha256,
      rules: { ...old.rules, SHINY_MYST: { ...old.rules.SHINY_MYST, POP: 2 / 3 } }
    });
  }
});

test('按独立异色价格分档，三笔共用总上限，不能误用 .33 估算', async () => {
  const { shinyPosting033 } = await import('./reference-trade.mjs');
  const { marketSnapshot } = await import('./reference-special.mjs');
  const snapshot = marketSnapshot('89eb0ac82c');
  const { rules, sha256, lastRegion, lastRegionSince } = snapshot;
  assert.equal(sha256, '9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b');
  assert.equal(rules.SHINY_OFFERS, 3);
  assert.deepEqual(snapshot.species, published32.species);
  assert.deepEqual(rules.SHINY_DEMAND, [.45, .8, 2.5]);
  assert.deepEqual([rules.SHINY_WAIT, rules.SHINY_LAST, rules.SHINY_LAST_HALF], [1.5, 3, 18]);
  assert.deepEqual([lastRegion, lastRegionSince], ['kalos', '2026-12-07']);
  assert.deepEqual(rules.SHINY_NEW, [[0, .15]]);
  assert.equal(rules.SHINY_DAILY, 0);
  assert.throws(() => shinyPosting033(snapshot, {}), /0\.6\.33 only/);
  assert.equal(offer(2, 3).demand.rank, 1);
  assert(offer(2, 3).demand.delayMin > 60);
  assert.equal(offer(2, 3, golden).stages[0].threshold, .06);
});

test('卡洛斯以 UTC 整天衰减，按挂单时点锁价，普通交换不加成', () => {
  const epoch = Date.parse('2026-12-07T00:00Z');
  const day = 86400000;
  const demand = (postedAtMs, shiny = true) => getTradeDemand({ giveId: 1, wantId: 653, postedAtMs, shiny });
  assert.deepEqual(demand(epoch - 1), demand(epoch + day - 1));
  assert.notEqual(demand(epoch).wantScore, demand(epoch + day).wantScore);
  const half = demand(epoch + 18 * day);
  assert(Math.abs(half.wantScore / demand(epoch).wantScore - 2 / 3) < 1e-12);
  assert.equal(half.giveScore, demand(epoch).giveScore);
  assert.deepEqual(demand(epoch, false), demand(epoch + 18 * day, false));
  assert.equal(offer(1, 653, epoch + 40 * day).demand.rank, 2);
  assert.throws(() => demand(NaN), RangeError);
});

test('同一 Build 的第二份原版脚本沿用市场规则，保留各自的来源', async () => {
  const { marketSnapshot, tradeInfoFor, checkTradeSource } = await import('./reference-special.mjs');
  for (const [build, sha256] of [
    ['9e78ef7b17', 'a96e0042545ac8c59bfdeeff892e53608acd6b16f5d583c1a91e30823ef021b5'],
    ['d26d21e3d6', '84d26a2ecc717f1928f64b7470f8b66652a7e8346cae6fb7f8c07fb768cbfe40']
  ]) {
    const snapshot = build === published32.build ? published32 : marketSnapshot(build);
    const verified = tradeInfoFor(snapshot.version, build, sha256).worldTrade;
    const published = tradeInfoFor(snapshot.version, build).worldTrade;
    assert.notEqual(snapshot.sha256, sha256);
    assert.equal(snapshot.sha256, published.sha256);
    assert.deepEqual(verified, { ...published, sha256 });
    for (const invalid of [{ build: '3d4b31f6fd' }, { sourceVersion: '0.6.311' }, { sha256: sha256.slice(0, 10) }]) {
      assert.throws(() => checkTradeSource({ ...verified, ...invalid }), /指纹/);
    }
  }
});

test('原版小时样本与四档配置：相同时间不受本地时区影响', () => {
  assert.deepEqual(TRADE_MARKET_TIERS.map(t => [t.key, t.weight, t.acceptMultiplier, t.speedMultiplier]), [
    ['quiet', .15, .3, .6], ['normal', .6, 1, 1], ['busy', .2, 2, 1.6], ['rush', .05, 3, 2.5]
  ]);
  assert.equal(getTradeMarket(start).key, 'normal');
  assert.equal(getTradeMarket(golden + 60 * minute).key, 'quiet');
  assert.equal(getTradeMarket(golden + 180 * minute).key, 'busy');
  assert.deepEqual(getTradeMarket(Date.parse('2026-12-19T23:00:00+08:00')), getTradeMarket(golden));
  assert.equal(getTradeMarket(0).startsAtMs, 0);
  assert(Object.isFrozen(TRADE_MARKET_TIERS[0]));
});

test('黄金时段只覆盖指定 UTC 小时；普通火爆和次日同一时段均不标记', () => {
  const before = getTradeMarket(golden - 1);
  assert.equal(before.remainingMs, 1);
  assert.equal(before.isGolden, false);
  assert.deepEqual(getTradeMarket(golden), {
    index: 3, key: 'rush', speedMultiplier: 2.5, acceptMultiplier: 3, weight: .05,
    startsAtMs: golden, endsAtMs: golden + 60 * minute, remainingMs: 60 * minute,
    version: TRADE_MARKET_VERSION, build: TRADE_MARKET_BUILD, isGolden: true
  });
  assert.equal(getTradeMarket(golden + 60 * minute - 1).isGolden, true);
  assert.equal(getTradeMarket(golden + 60 * minute).isGolden, false);
  assert.equal(getTradeMarket(golden + 1440 * minute).isGolden, false);
  const ordinary = Array.from({ length: 168 }, (_, i) => getTradeMarket(golden + (i + 1) * 60 * minute));
  assert(ordinary.some(t => t.key === 'rush' && !t.isGolden));
});

test('时间参数必须显式传入，拒绝越界、隐式转换和无效时间', () => {
  for (const value of [null, undefined, new Date(), '0', true]) assert.throws(() => getTradeMarket(value), TypeError);
  for (const value of [-1, 1.5, Infinity, NaN, 8640000000000000]) assert.throws(() => getTradeMarket(value), RangeError);
  assert.throws(() => getTradeOfferStages({ giveId: 6, wantId: 1 }), TypeError);
  assert.throws(() => offer(6, 1, 0), RangeError);
  assert.throws(() => offer(6, 1, 8640000000000000 - 1), RangeError);
  for (const roll of [-.1, 1, NaN, Infinity]) assert.throws(() => offer(6, 1, start, roll), RangeError);
});

test('同档四种需求，目标方向与送出方 IV 均影响估值', () => {
  for (const [giveId, wantId, key] of [[2, 1, 'none'], [2, 3, 'low'], [1, 7, 'medium'], [1, 4, 'high']]) {
    const d = getTradeDemand({ giveId, wantId });
    assert.equal(d.key, key);
    assert.equal(d.delayMin === null, d.rank === 0);
  }
  assert.equal(getTradeDemand({ giveId: 1, wantId: 4 }).rank, 3);
  const pair = { giveId: 1, wantId: 7, level: 50 };
  const neutral = getTradeDemand(pair);
  const max = getTradeDemand({ ...pair, ivs: Array(6).fill(31) });
  assert(Math.abs(neutral.delayMin - 16.19724884723666) < 1e-12);
  const regular = getTradeDemand({ giveId: 6, wantId: 1, shiny: false, level: 50 });
  assert(Math.abs(regular.delayMin - 3.38292466599796) < 1e-12);
  assert(max.delayMin < neutral.delayMin);
  assert.equal(max.wantScore, neutral.wantScore);
});

test('形态按 baseOf 计分，保留指定形态；未知图腾 B 不按编号合并', () => {
  const form = id => TRADE_SPECIES.find(s => s.id === id);
  assert.equal(form(47901).baseId, 479);
  assert.equal(form(47901).quest, true);
  assert.equal(form(20101).baseId, 20101);
  assert.notEqual(form(20101).tier, form(201).tier);
  assert.equal(getTradeDemand({ giveId: 479, wantId: 47901 }).delayMin, 8 * 1.25 ** 2.5);
  assert.equal(getTradeDemand({ giveId: 666, wantId: 66601 }).wantId, 66601);
  assert.equal(form(66604).canRequest, false);
  assert.throws(() => getTradeDemand({ giveId: 666, wantId: 66613 }), RangeError);
  assert(Object.isFrozen(TRADE_SPECIES) && Object.isFrozen(form(1)));
});

test('拒绝异色百变怪、传说、跨档、未知 ID 和非法个体值；普通交换不走异色判定', () => {
  const pair = { giveId: 6, wantId: 1 };
  for (const giveId of [0, 10, 132, 150, 17201, 999999, 1.5]) assert.throws(() => getTradeDemand({ ...pair, giveId }), RangeError);
  for (const giveId of [true, '6', null]) assert.throws(() => getTradeDemand({ ...pair, giveId }), TypeError);
  for (const options of [{ level: 0 }, { level: 101 }, { ivs: [] }, { ivs: Array(6).fill(32) }]) {
    assert.throws(() => getTradeDemand({ ...pair, ...options }), RangeError);
  }
  assert.throws(() => getTradeDemand({ ...pair, shiny: 1 }), TypeError);
  assert.throws(() => getTradeDemand({ ...pair, ivs: Array(6) }), TypeError);
  assert.equal(getTradeDemand({ ...pair, giveId: 132, shiny: false }).shiny, false);
  assert.throws(() => getTradeOfferStages({ ...pair, shiny: false, postedAtMs: start }), RangeError);
});

test('高需求首次等待先取最少 12 分钟，再浮动和计速；跨小时从下一段换速', () => {
  const plan = offer(1, 4);
  assert.deepEqual(plan.firstWindowMs, [start + 576000, start + 864000]);
  assert.equal(offer(1, 4, start, 0).stages[0].atMs, start + 576000);
  assert.equal(offer(1, 4, golden, 0).stages[0].atMs, golden + 230400);
  assert.deepEqual(plan.stages.slice(0, 2).map(s => [s.atMs - start, s.marketKey, s.threshold]), [
    [720000, 'normal', .8], [1008000, 'rush', .656]
  ]);
});

test('高需求在 120 分钟兜底；正好达标时先按原阈值判定，再保底', () => {
  const t = golden + 60 * minute;
  const plan = offer(1, 4, t);
  assert.equal(plan.guaranteedByMs, t + 120 * minute);
  assert.equal(plan.stages.at(-1).atMs, plan.guaranteedByMs);
  assert.equal(plan.stages.at(-1).guaranteed, true);
  assert.equal(plan.stages.at(-2).atMs, plan.guaranteedByMs);
  assert.equal(plan.stages.at(-2).guaranteed, false);
});

test('中需求超过 90 分钟后降低阈值；最后 5 分钟不再判定', () => {
  const plan = offer(1, 7);
  assert.equal(plan.guaranteedByMs, null);
  assert.equal(plan.targetAtMs, start + 90 * minute);
  assert.equal(plan.stages[0].threshold, .13);
  assert.equal(plan.stages.at(-1).threshold, .009 * .25);
  assert(plan.stages.at(-1).afterTarget);
  assert.equal(plan.expiresAtMs, start + 180 * minute);
  assert.equal(plan.cutoffAtMs, start + 175 * minute);
  assert(plan.stages.every(s => s.atMs <= plan.cutoffAtMs));
  assert.deepEqual(JSON.parse(JSON.stringify(plan)), plan);
});

test('拒绝与延期不同：低需求首次等待可能超过截止时间', () => {
  const rejected = offer(2, 1);
  assert.equal(rejected.firstWindowMs, null);
  assert.deepEqual(rejected.stages, []);
  const quiet = golden + 60 * minute;
  const delayed = offer(2, 123, quiet, .93);
  assert.equal(delayed.demand.key, 'low');
  assert(delayed.firstWindowMs[1] > delayed.cutoffAtMs);
  assert.deepEqual(delayed.stages, []);
  assert.equal(offer(2, 123, quiet, 0).stages[0].threshold, .06);
});
