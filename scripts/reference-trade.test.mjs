import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { createEngine } from '../../sim/core/engine.mjs';
import { referenceFeatures, verifyReferenceBuild } from './reference-build.mjs';
import {
  checkTradeSource, tradeInfoFor, validateTradeEngine, worldTrade, marketSnapshot,
  shinySystemRate, shinyAskPool, shinyPlayerEstimate
} from './reference-special.mjs';

const cacheDir = process.env.REFERENCE_TRADE_CACHE || fileURLToPath(new URL('../../cache/', import.meta.url));
const files = await Promise.allSettled(['app.js', 'manifest.json'].map(name => readFile(join(cacheDir, name), 'utf8')));
const errors = files.filter(f => f.status === 'rejected');
if (errors.length) throw new AggregateError(errors.map(f => f.reason));
const src = files[0].value;
const ref = verifyReferenceBuild(src, JSON.parse(files[1].value));
const features = referenceFeatures(ref);
const { g } = await createEngine({ autoUpdate: false, cacheDir });
const legacyAsk = features.shinyPlayerOffers && !features.tradeMarket;
const legacy27 = tradeInfoFor('0.6.27', '725f2cd2bb').worldTrade;
const near = (n, expected) => assert.ok(Math.abs(n - expected) < 1e-10, `${n} ≠ ${expected}`);

if (features.tradeMarket) {
  test('正式 .32 到 .41 的市场来源分开登记，保留历史挂单限制', async () => {
    const { default: archived } = await import('../shared/trade-market-032.json', { with: { type: 'json' } });
    assert.deepEqual(marketSnapshot('d26d21e3d6'), archived);
    for (const [build, limit] of [['85caf67db8', 1], ['e2057e16bb', 3], ['2211e63b0a', 3], ['89eb0ac82c', 3],
      ['4683d5b759', 3], ['ab134b0fa7', 3], ['facbf5cb7b', 3], ['8d943327fc', 3]]) {
      const snapshot = marketSnapshot(build);
      const { worldTrade } = tradeInfoFor(snapshot.version, build, snapshot.sha256);
      assert.deepEqual([worldTrade.offers, worldTrade.shinyOffers, snapshot.rules.SHINY_OFFERS], [3, limit, limit]);
    }
  });

  test('省略构建时按版本选择市场快照，显式未知构建仍拒绝', () => {
    validateTradeEngine(g);
    assert.throws(() => validateTradeEngine(g, 'unknown'), /构建/);
    assert.throws(() => validateTradeEngine({ CONFIG: g.CONFIG, FORMS: { vivillonAll: () => [] }, Raids: g.Raids }), /18 种/);
    const WORLD_TRADE = { ...g.CONFIG.WORLD_TRADE, SHINY_TICK_FIRST: [] };
    assert.throws(() => validateTradeEngine({ CONFIG: { ...g.CONFIG, WORLD_TRADE } }), /WORLD_TRADE.SHINY_TICK_FIRST/);
  });

  test('市场构建：核对原版行情、判定配置和系统报价，禁用旧版插值', async () => {
    const { marketBoardRules, shinyPlayerSteps } = await import('./reference-trade.mjs');
    const data = marketSnapshot(ref.build);
    validateTradeEngine(g, ref.build);
    const { buildTradeMarket } = await import('./build-trade-market.mjs');
    if (['facbf5cb7b', '8d943327fc'].includes(ref.build)) {
      assert.throws(() => buildTradeMarket(g), /SHA-256/);
      assert.throws(() => buildTradeMarket(g, ref.sha256.slice(0, 10)), /指纹/);
      assert.throws(() => buildTradeMarket(g, marketSnapshot('ab134b0fa7').sha256), /指纹/);
    } else assert.deepEqual(buildTradeMarket(g), data);
    assert.deepEqual(buildTradeMarket(g, ref.sha256), marketSnapshot(ref.build, ref.sha256));
    assert.equal(data.version, ref.version);
    assert.equal(data.build, ref.build);
    const published = tradeInfoFor(ref.version, ref.build).worldTrade;
    const verified = tradeInfoFor(ref.version, ref.build, ref.sha256).worldTrade;
    assert.equal(data.sha256, published.sha256);
    assert.deepEqual(verified, { ...published, sha256: ref.sha256 });
    assert.deepEqual(JSON.parse(JSON.stringify(g.CONFIG.WORLD_TRADE)), { ON: true, ...data.rules, ...marketBoardRules });
    const market = { ...legacy27, shinyAccept: marketBoardRules.SHINY_ACCEPT, shinyLife: data.rules.SHINY_LIFE };
    assert.throws(() => shinySystemRate(market, 0, 1), /构建/);
    assert.throws(() => shinyPlayerEstimate(market, { registered: 0, total: 1, baseMinutes: 1 }), /构建/);
    assert.throws(() => shinyPlayerSteps(market), /构建/);
  });
} else {
  const info = tradeInfoFor(ref.version, ref.build);
  const rules = info.worldTrade;
  test(`世界交换：核对 ${ref.version}/${ref.build} 的指纹、配置和两个报价入口`, () => {
    assert.equal(tradeInfoFor('0.6.245').worldTrade, worldTrade);
    assert.equal(tradeInfoFor('0.6.26').worldTrade.build, '289ea66b06');
    checkTradeSource({ sourceVersion: ref.version, build: ref.build, sha256: ref.sha256 });
    validateTradeEngine(g, ref.build);
    const a = tradeInfoFor('0.6.26', '289ea66b06').worldTrade;
    const b = tradeInfoFor('0.6.26', 'b1a1792659').worldTrade;
    assert.throws(() => checkTradeSource({ ...a, build: b.build }), /指纹/);
    assert.throws(() => tradeInfoFor('0.6.27', a.build), /构建/);
    assert.throws(() => validateTradeEngine(g, 'unknown'), /构建/);
    assert.equal(!!rules.shinyAccept, features.shinySystemOffers);
    assert.equal(!!rules.shinyAsk, legacyAsk);
    assert.equal(info.systemOfferSteps.length > 0, features.shinySystemOffers);
    assert.equal(info.playerOfferSteps.length > 0, features.shinyPlayerOffers);
    for (const step of [...info.systemOfferSteps, ...info.playerOfferSteps]) {
      assert.ok(step.zh && step.en && info.tradeSteps.includes(step));
    }
    for (const lang of ['zh', 'en']) {
      const copy = info.tradeSteps.map(step => step[lang]).join(' ');
      assert.equal(copy.includes('67%') && copy.includes('33%'), features.shinySystemOffers);
      assert.equal(/被拒绝|rejection/i.test(copy), legacyAsk);
      if (legacyAsk) assert.doesNotMatch(copy, /成交时才计入|Only completed trades/);
    }
    for (const key of ['SHINY_ASK', 'SHINY_SLOW', 'SHINY_MIN']) {
      const CONFIG = { ...g.CONFIG, WORLD_TRADE: { ...g.CONFIG.WORLD_TRADE, [key]: 99 } };
      assert.throws(() => validateTradeEngine({ CONFIG }), new RegExp(`WORLD_TRADE\\.${key}`));
    }
  });
}

test('条件概率使用各自的分母；拒绝用旧规则计算新挂单', () => {
  const old = tradeInfoFor('0.6.26', 'b1a1792659').worldTrade;
  const args = { registered: 1, total: 2, baseMinutes: 8 };
  assert.throws(() => shinyPlayerEstimate(old, args), /构建/);
  assert.throws(() => shinySystemRate(worldTrade, 0, 1), /构建/);
  assert.throws(() => shinySystemRate(old, 2, 1), RangeError);
  for (const [n, total, post, board] of [[0, 0, .4, .03], [1, 2, .25, .02], [2, 2, .1, .01]]) {
    near(shinyPlayerEstimate(legacy27, { ...args, registered: n, total }).chance, post);
    near(shinySystemRate(old, n, total), board);
    near(shinySystemRate(legacy27, n, total), board);
  }
});

test('需求低仍可能接单，浮动后达到过期时间则没有接单时间', () => {
  const estimate = baseMinutes => shinyPlayerEstimate(legacy27, { registered: 1, total: 3, baseMinutes });
  assert.equal(estimate(1).hint, 'sometimes');
  assert.equal(estimate(1).minutes, 20);
  assert.equal(estimate(20).demand, 2);
  assert.equal(estimate(21).demand, 1);
  near(estimate(50).readyShare, 1);
  near(estimate(60).readyShare, .5);
  assert.deepEqual(estimate(61), estimate(null));
  assert.equal(estimate(null).hint, null);
  assert.equal(estimate(null).readyShare, 0);
});

// These fragments are private UI helpers in the verified 027 bundle. Exercise them
// in isolation with synthetic state; there are no storage, account or network calls.
function fragment(start, end) {
  const left = src.indexOf(start);
  const right = src.indexOf(end, left + start.length);
  assert.ok(left >= 0 && right > left, `交换逻辑已变化：${start} … ${end}`);
  return src.slice(left, right);
}

if (legacyAsk) {
  const rules = tradeInfoFor(ref.version, ref.build).worldTrade;
  const player = new Script(`
    const ${fragment('r=n=>n?.shiny&&ha.WORLD_TRADE?.SHINY_SLOW', ',Ze=()=>Array.isArray(E.S.worldOuts)')};
    const ${fragment('Ze=()=>Array.isArray(E.S.worldOuts)', ',Ee=()=>Array.isArray(E.S.tradeWish)')};
    const ${fragment('R=n=>E.regionOfDex(n),D=()=>', ',We=n=>!!a.CONFIG.SOLO')};
    const ${fragment('b=[5,20],le=()=>', ',ee=(n,k)=>')};
    const ${fragment('Ha=n=>Math.round(E.tradeFee(n)/2)', ',Aa=(n,k)=>')};
    ${fragment('function Ut(n){n.want===tt', 'let La=null;function Ta()')}
    ${fragment('function Bt(n){p(n);const k=E.putInMon', 'function ss(n)')}
    ({ chance:Ce, hint:ue, fee:Ha, available:K, post:Ut, settle:ze })`);

  function fixture(delay = g.WorldTrade.delayMin, rolls = []) {
    const state = g.Game.reset();
    const now = { ms: 1000000000 };
    const events = [], returned = [];
    const game = {
      ...g.Game, S: state, save() {}, makeMon: id => ({ id }),
      putInMon(mon) { returned.push(mon.id); return mon; }
    };
    const trades = { ...g.WorldTrade, delayMin: delay, trainerFor: () => ({ name: 'test' }) };
    const api = player.runInNewContext({
      a: { STORY: g.STORY, FORMS: g.FORMS }, E: game, ha: g.CONFIG, tt: 0, Ie: () => trades, Sa: () => null,
      e: key => key, Date: { now: () => now.ms }, Math: Object.assign(Object.create(Math), {
        random() { assert.ok(rolls.length); return rolls.shift(); }
      }),
      vn: event => events.push(event), ge() {}, ss: () => true, _n() {}, Et() {}
    }, { timeout: 1000 });
    return { ...api, now, state, events, returned };
  }

  test('原版挂单：按本体统计，异色形态去重，地区与可指定目标的筛选不同', () => {
    const { state, chance, hint, fee } = fixture();
    assert.equal(hint(.3), 'Parfois acceptée');
    assert.equal(hint(.29999), 'Rarement acceptée');
    assert.equal(chance({ id: 1 }), 1);
    const tierIds = [25, 11, 1];
    const pools = tierIds.map(id => shinyAskPool(g, id));
    assert.deepEqual(pools.map(p => p.total), [48, 62, 35]);
    assert.deepEqual(tierIds.map(id => fee({ id, shiny: true })), [75000, 300000, 1125000]);
    assert.ok(!pools[2].ids.includes(132));
    assert.ok(pools[2].ids.includes(1) && !g.Game.normalCaught(1));
    const region = g.STORY.REGIONS.find(r => r.key === 'kalos');
    const wasOpen = region.open;
    try {
      region.open = true;
      state.dex = { 66603: { shiny: true }, 66615: { shiny: true } };
      const pool = shinyAskPool(g, 66603);
      assert.ok(pool.ids.includes(666) && !pool.ids.includes(66603));
      assert.equal(pool.registered, 1);
      for (const n of [0, 1, Math.floor(pool.total / 2), pool.total]) {
        state.dex = Object.fromEntries(pool.ids.slice(0, n).map(id => [id, { shiny: true }]));
        const stats = shinyAskPool(g, 66603);
        assert.equal(stats.registered, n);
        near(chance({ id: 66603, shiny: true }), shinyPlayerEstimate(rules, { ...stats, baseMinutes: 8 }).chance);
      }
    } finally { region.open = wasOpen; }
  });

  test('原版神秘异色：优先缺少的物种，候选为空时玩家和系统的处理不同', () => {
    const state = g.Game.reset();
    const picker = new Script(`
      const ${fragment('R=n=>E.regionOfDex(n),D=()=>', ',We=n=>!!a.CONFIG.SOLO')};
      ${fragment('function za(n){const k=new Set([...E.S.mons', 'const et=()=>')}
      ${fragment('function Lt(n,k){const pe=new Set(za(n))', 'function Ut(n){n.want===tt')}
      [Lt(mon,'test'),Ht({tier:2,id:'test',reg:'kanto'},mon)?.id]`);
    const pick = () => Array.from(picker.runInNewContext({
      a: { STORY: g.STORY, FORMS: g.FORMS, POKEDEX: g.POKEDEX },
      E: { ...g.Game, S: state, makeMon: id => ({ id }) },
      Ye: () => [], Xa: () => false, Ie: () => g.WorldTrade, mon: { id: 1, shiny: true, level: 30 }
    }, { timeout: 1000 }));
    const [fallback, missing] = pick();
    assert.ok(shinyAskPool(g, 1).ids.includes(fallback) && fallback !== 1);
    assert.equal(missing, undefined);
    state.dex = { 4: { n: 1 } };
    assert.deepEqual(pick(), [4, 4]);
  });

  test('原版评分：同级目标按中性个体值计分；先判基础等待上限', () => {
    const wt = g.WorldTrade;
    for (const [id, target] of [[1, 4], [4, 1], [11, 12], [12, 11]]) {
      const mon = { id, level: 50, shiny: true, ivs: { hp: 31, atk: 21 } };
      const targetScore = wt.monScore({ id: target, level: mon.level, ivs: null });
      const base = Math.max(1, 8 * (targetScore / wt.monScore(mon)) ** 2.5);
      assert.equal(wt.delayMin(mon, target), base > 60 ? null : base);
    }
  });

  test('原版发布与结算：浮动、拒绝、无需求、延迟结算、额度和失效目标', async () => {
    for (const [base, jitter, roll, ready, event, cost, received] of [
      [1, 0, .39, 16, 'world-done', 1, 4],
      [20, .5, .4, 60, 'world-no', 1, 1],
      [21, .5, .1, 63, 'world-done', 1, 4],
      [60, 0, .2, 144, 'world-done', 1, 4],
      [60, .5, 0, 0, 'world-back', 0, 1],
      [59, .99, .9, 0, 'world-back', 0, 1],
      [null, .5, .9, 0, 'world-back', 0, 1],
      [8, .5, .9, 24, 'world-cap', 0, 1],
      [8, .5, .9, 24, 'world-none', 0, 1]
    ]) {
      const f = fixture(() => base, [jitter, roll]);
      const order = { mon: { id: 1, shiny: true, level: 50 }, want: 4 };
      f.state.worldOuts = [order];
      assert.equal(f.available(1), 0);
      assert.equal(f.available(25), 2);
      f.post(order);
      assert.equal(order.ready, ready ? f.now.ms + ready * 60000 : 0);
      assert.equal(order.expires, f.now.ms + 180 * 60000);
      assert.equal(order.dem, shinyPlayerEstimate(rules, { registered: 0, total: 1, baseMinutes: base }).demand);
      assert.equal(!!order.no, roll >= .4);
      if (event === 'world-cap' || event === 'world-none') g.WorldTrade.countShiny(1);
      if (event === 'world-none') order.want = -1;
      const before = g.WorldTrade.shinyLeft(1);
      f.now.ms = (order.ready || order.expires) - 1;
      await f.settle(order);
      assert.deepEqual(f.events, []);
      f.now.ms = order.expires + 1;
      await f.settle(order);
      assert.deepEqual(f.events, [event]);
      assert.deepEqual(f.returned, [received]);
      assert.equal(before - g.WorldTrade.shinyLeft(1), cost);
      assert.equal(f.state.worldOuts, undefined);
    }
  });

  test('原版系统报价：可满足请求、缺失优先、任意异色、神秘异色和愿望分支', () => {
    const board = new Script(`
      const ${fragment('Ge=(f,U)=>{const C=new Float64Array', ';function K(f,U,C)')};
      ${fragment('const _=3e4;let V=null;function Re(f)', 'function fe(f,U,C)')}
      const pool=[1,4,7,10], byTier=[[],[],pool], out=[];
      const st={pool,byTier,wantCum:byTier.map(ids=>Ge(ids,W)),tierSet:byTier.map(ids=>new Set(ids)),online:W,forms:new Map()};
      let initial = true;
      ae(1, st, [], () => initial ? (initial = false, .4) : .1, out)(1, 1, wish);
      [Re(st).shinyAcc[2],out[0]?.give_id,out[0]?.want_id]`);
    function draw({ sacc = 0, lack = 1, any = 1, myst = 1, wish, mine = [4] } = {}) {
      const game = { tierIndex: () => 2, shinyGot: id => [1,4].includes(id), shinyTradeOk: () => true, regionOfDex: () => 'kanto' };
      const [rate, give, want] = board.runInNewContext({
        a: {}, i: () => game, t: () => g.CONFIG.WORLD_TRADE, W: () => 1, Z: id => id, ce: () => ({}),
        le: mine, In: Date, wish, w: key => key.split(':')[0], ha: key => {
          const draws = [{ sacc, lack, any, myst }[key]];
          return () => draws.length ? draws.shift() : key === 'lack' ? .9 : 0;
        }
      }, { timeout: 1000 });
      near(rate, shinySystemRate(rules, 2, 4));
      return [give, want];
    }
    const shiny = { id: 1, shiny: true };
    // A non-wish needs the 20% board roll; the initial selector uses a different draw.
    assert.deepEqual(draw({ wish: shiny }), [1, 4]);
    assert.deepEqual(draw({ wish: shiny, sacc: .021, any: 0 }), [1, 7]);
    assert.deepEqual(draw({ wish: shiny, mine: [] }), [1, 7]);
    assert.deepEqual(draw({ wish: shiny, any: 0, mine: [] }), [1, 0]);
    assert.deepEqual(draw({ wish: shiny, myst: 0, lack: 0 }), [1, 4]);
    assert.deepEqual(draw({ lack: .32 }), [10, 4]);
    assert.deepEqual(draw({ lack: .34 }), [1, 4]);
    assert.deepEqual(draw({ sacc: .021, lack: .66 }), [10, 7]);
    assert.deepEqual(draw({ sacc: .021, lack: .68 }), [1, 7]);
    assert.deepEqual(draw({ myst: .01, lack: 0 }), [0, 4]);
  });
}
