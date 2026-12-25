import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTradeMarket } from './build-trade-market.mjs';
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
  const old = marketSnapshot('3d4b31f6fd'), prior = marketSnapshot('9e78ef7b17'), latest = marketSnapshot('d26d21e3d6');
  assert.equal(prior.version, '0.6.313');
  assert.notEqual(latest.sha256, prior.sha256);
  assert.deepEqual(latest.rules, prior.rules);
  assert.equal(old.version, '0.6.311');
  assert.equal(old.rules.SHINY_NEW, undefined);
  assert.deepEqual(old.rules.SHINY_TICK_FIRST, [0, .07, .17, .8]);
  assert.deepEqual(old.rules.SHINY_TICK_P, [0, .012, .012, .12]);
  assert.equal(TRADE_MARKET_VERSION, '0.6.32');
  assert.equal(TRADE_MARKET_BUILD, 'd26d21e3d6');
  assert.deepEqual(latest.rules.SHINY_TICK_FIRST, [0, .06, .13, .8]);
  assert.deepEqual(latest.rules.SHINY_TICK_P, [0, .009, .009, .12]);
  assert.deepEqual(latest.rules.SHINY_NEW, [[.15, 1], [.3, .45], [.5, .23], [.7, .16], [.9, .23]]);
  for (const id of ['921f27e475', '34d9d7d808', '3414d6b575', '3d4b31f6fd', '9e78ef7b17', 'd26d21e3d6']) {
    const data = marketSnapshot(id);
    assert.equal(tradeInfoFor(data.version, id).worldTrade.sha256, data.sha256);
  }
  assert.equal(marketSnapshot('unknown'), undefined);
  for (const [VERSION, BUILD] of [['0.6.247', 'c3fc96bd86'], ['0.6.311', 'unknown'], ['0.6.311', '3d4b31f6fd']]) {
    assert.throws(() => buildTradeMarket({ CONFIG: { VERSION }, BUILD }), /Unknown reference|Unsupported trade/);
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
    version: '0.6.32', build: 'd26d21e3d6', isGolden: true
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
  for (const [giveId, wantId, key] of [[4, 3, 'none'], [4, 1, 'low'], [5, 1, 'medium'], [6, 1, 'high']]) {
    const d = getTradeDemand({ giveId, wantId });
    assert.equal(d.key, key);
    assert.equal(d.delayMin === null, d.rank === 0);
  }
  assert.equal(getTradeDemand({ giveId: 1, wantId: 4 }).rank, 3);
  const pair = { giveId: 6, wantId: 1, level: 50 };
  const neutral = getTradeDemand(pair);
  const max = getTradeDemand({ ...pair, ivs: Array(6).fill(31) });
  assert(Math.abs(neutral.delayMin - 3.38292466599796) < 1e-12);
  assert(max.delayMin < neutral.delayMin);
  assert.equal(max.wantScore, neutral.wantScore);
});

test('形态按 baseOf 计分，保留指定形态；未知图腾 B 不按编号合并', () => {
  const form = id => TRADE_SPECIES.find(s => s.id === id);
  assert.equal(form(47901).baseId, 479);
  assert.equal(form(47901).quest, true);
  assert.equal(form(20101).baseId, 20101);
  assert.notEqual(form(20101).tier, form(201).tier);
  assert.equal(getTradeDemand({ giveId: 479, wantId: 47901 }).delayMin, 8);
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

test('首次等待先取最少 3 分钟，再浮动和计速；跨小时从下一段换速', () => {
  const plan = offer(25, 10);
  assert.deepEqual(plan.firstWindowMs, [start + 144000, start + 216000]);
  assert.equal(offer(25, 10, start, 0).stages[0].atMs, start + 144000);
  assert.equal(offer(25, 10, golden, 0).stages[0].atMs, golden + 57600);
  assert.deepEqual(plan.stages.slice(0, 2).map(s => [s.atMs - start, s.marketKey, s.threshold]), [
    [180000, 'normal', .8], [252000, 'rush', .656]
  ]);
});

test('高需求在 30 分钟兜底；正好达标时先按原阈值判定，再保底', () => {
  const t = Date.parse('2026-12-20T02:00:00Z');
  const plan = offer(25, 10, t);
  assert.equal(plan.guaranteedByMs, t + 30 * minute);
  assert.equal(plan.stages.at(-1).atMs, plan.guaranteedByMs);
  assert.equal(plan.stages.at(-1).guaranteed, true);
  assert.equal(plan.stages.at(-2).atMs, plan.guaranteedByMs);
  assert.equal(plan.stages.at(-2).guaranteed, false);
});

test('中需求超过 90 分钟后降低阈值；最后 5 分钟不再判定', () => {
  const plan = offer(5, 1);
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
  const rejected = offer(4, 3);
  assert.equal(rejected.firstWindowMs, null);
  assert.deepEqual(rejected.stages, []);
  const quiet = golden + 60 * minute;
  const delayed = offer(4, 1, quiet, .93);
  assert.equal(delayed.demand.key, 'low');
  assert(delayed.firstWindowMs[1] > delayed.cutoffAtMs);
  assert.deepEqual(delayed.stages, []);
  assert.equal(offer(4, 1, quiet, 0).stages[0].threshold, .06);
});
