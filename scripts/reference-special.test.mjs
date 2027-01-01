import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { Script } from 'node:vm';
import { createEngine } from '../../sim/core/engine.mjs';
import { referenceFeatures, verifyReferenceBuild } from './reference-build.mjs';
import { extractNormalCapture, extractSpotPity } from './mega-rules.mjs';

const view = readFileSync(new URL('../docs/.vitepress/theme/components/SecretsGuideView.vue', import.meta.url), 'utf8');

test('旧的断牙、天气团战和主动退回说明不再展示', () => {
  for (const stale of ['每次前进有 10%', '取回超级石', '双向切换', '2.7%', '0.3%', 'retrieve the Mega Stone', 'every step has a 10%']) {
    assert.equal(view.includes(stale), false, stale);
  }
});

import { createRequire } from 'node:module';
import { parse, compileScript } from 'vue/compiler-sfc';
import { createSSRApp, ref } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { transformSync } from 'esbuild';
import * as special from './reference-special.mjs';

const { tradeInfoFor, tradeHistory, specialNotes, questTrades, patternRegions, worldForms, worldTradePatterns, wantedPatterns, raidOnly } = special;
const cacheDir = process.env.REFERENCE_TRADE_CACHE || fileURLToPath(new URL('../../cache/', import.meta.url));
const src = readFileSync(join(cacheDir, 'app.js'), 'utf8');
const reference = verifyReferenceBuild(src);
const { version, build, sha256 } = reference;
const { shinySystemOffers, shinyPlayerOffers, tradeMarket, separateNormalCapture } = referenceFeatures(reference);
const scalarPop = ['4683d5b759', 'ab134b0fa7', 'facbf5cb7b', '8d943327fc'].includes(build);
const hasMystery = scalarPop || ['2211e63b0a', '89eb0ac82c'].includes(build);
const decaying = hasMystery || ['3590dc75ba', 'e2057e16bb'].includes(build);
const series33 = decaying || build === '85caf67db8';
const correctedHelp = ['725f2cd2bb', '921f27e475', '34d9d7d808', '3414d6b575', '3d4b31f6fd', '9e78ef7b17', 'd26d21e3d6'].includes(build) || series33;
const legacyBoard = shinySystemOffers && !tradeMarket;
const legacyListing = shinyPlayerOffers && !tradeMarket;
const source = { sourceVersion: version, build, sha256 };
special.checkTradeSource(source);
const { worldTrade } = tradeInfoFor(version, build, sha256);
// Both 0.6.26 builds introduced the extended pity tables. Keep the expected
// generation independent of the generated guide and the trade mechanics.
const modern = !['293b5bb7e4', 'c3fc96bd86'].includes(build);
const perColor = worldTrade.wishLimitScope === 'perColor';
const { g, manifest } = await createEngine({ autoUpdate: false, cacheDir });
const allIds = [...special.deoxysForms, ...special.genesectDrives, ...questTrades].map(row => row.id).concat([649, 490, 716, 717, 718]);

function assertTradeSteps(steps, rules, en) {
  const { sourceVersion: version, formWishes, shinyAsk } = rules;
  assert.deepEqual(steps.match(/0\.6\.\d+/g), [version]);
  assert.doesNotMatch(steps, /0\.64%|undefined|NaN/);
  const shared = en
    ? ['3 offers', 'same species', '18 regular patterns', 'Fancy and Poké Ball', 'successful roll may still yield no valid offer',
      'Regular offers can also include', 'Of eligible Shiny offers, 2%', 'Paris']
    : ['3 条报价', formWishes ? '同一形态每种颜色可加一次' : '同一物种的普通和异色可各加一次', '18 种常规花纹', '幻彩和球球花纹', '通过后也可能无法生成有效报价',
      '普通报价也可能包含', '符合条件的异色报价中有 2%', '巴黎'];
  for (const marker of ['3.2%', '25%', '0.2', '10%', ...shared]) assert.ok(steps.includes(marker), marker);
  const quotaMarkers = en
    ? ['5 regular wishes and 5 Shiny wishes', formWishes ? 'each form once per color' : 'same species once in each color', 'Old wishes',
      'immediately reserves', 'Other tiers are unaffected',
      ...(shinyAsk ? ['reservation is not charged twice', 'Rejection returns the original', 'rejection each count once']
        : ['does not use a second slot', 'original Pokémon is returned'])]
    : ['普通 5 个、异色 5 个', '一种颜色已满', '旧愿望',
      '立即占用同一稀有度档', '不影响其他档',
      ...(shinyAsk ? ['挂单预留的额度不会再扣一次', '被拒绝时退回原宝可梦', '成交和被拒绝都计 1 次']
        : ['不会重复扣减额度', '原宝可梦会退回'])];
  for (const marker of quotaMarkers) assert.equal(steps.includes(marker), version !== '0.6.245', marker);
  const latest = en
    ? ['by form and color', 'base #666', 'each side generates its own offers', 'conditional rolls', 'trade success rates']
    : ['按形态和颜色', '本体 #666', '两侧各自生成报价', '条件概率', '最终出现率或成交率'];
  for (const marker of ['67%', '33%', ...latest]) assert.equal(steps.includes(marker), !!formWishes, marker);
  for (const marker of ['40%', '±20%', en ? '180 minutes' : '180 分钟']) {
    assert.equal(steps.includes(marker), !!shinyAsk, marker);
  }
  assert.equal(steps.includes(en ? 'not a specific Vivillon pattern' : '不能指定彩粉蝶的花纹'), !formWishes);
  assert.equal(steps.includes(en ? '5 wishes in total' : '合计最多 5 个'), version === '0.6.245');
}

test('交换说明按版本选择，旧导出保留 245，五个历史构建的中英文和构建信息不混用', () => {
  const legacy = tradeInfoFor('0.6.245');
  assert.equal(legacy.worldTrade, special.worldTrade);
  assert.equal(legacy.tradeSteps, special.tradeSteps);
  assert.throws(() => tradeInfoFor('0.6.246'), /版本/);
  for (const [v, expectedBuild, scope, reserve] of [
    ['0.6.245', '293b5bb7e4', 'total', false], ['0.6.247', 'c3fc96bd86', 'perColor', true],
    ['0.6.26', '289ea66b06', 'perColor', true], ['0.6.26', 'b1a1792659', 'perColor', true],
    ['0.6.27', '725f2cd2bb', 'perColor', true]
  ]) {
    const { worldTrade: rules, tradeSteps } = tradeInfoFor(v, expectedBuild);
    assert.throws(() => tradeInfoFor(v, 'other'), /构建/);
    assert.equal(!!rules.formWishes, v === '0.6.26' || v === '0.6.27');
    assert.equal(!!rules.separateBoards, v === '0.6.26' || v === '0.6.27');
    assert.deepEqual([rules.sourceVersion, rules.build, rules.wishLimitScope, rules.reserveShinyOnPost],
      [v, expectedBuild, scope, reserve]);
    assert.deepEqual([rules.offers, rules.wishes, rules.wishRate, rules.shiny, rules.mystery], [3, 5, 0.032, 0.2, 0.02]);
    for (const lang of ['zh', 'en']) {
      assert.ok(tradeSteps.every(step => step[lang]));
      assertTradeSteps(tradeSteps.map(step => step[lang]).join('\n'), rules, lang === 'en');
    }
  }
});

test('市场构建不沿用旧挂单参数、系统报价和图鉴插值说明', () => {
  const info = tradeInfoFor('0.6.29', '921f27e475');
  const rules = info.worldTrade;
  for (const key of ['shinyAsk', 'shinyHintAt', 'shinyLack', 'shinyNet']) assert.ok(!(key in rules), key);
  assert.deepEqual([rules.tradeMarket, rules.formWishes, rules.separateBoards], [true, true, true]);
  assert.deepEqual([rules.shinyAccept, rules.shinyMin, rules.shinyLife], [0.1, 3, 180]);
  assert.deepEqual([info.tradeSteps, info.systemOfferSteps, info.playerOfferSteps], [[], [], []]);
  assert.throws(() => special.shinyPlayerEstimate(rules, { registered: 1, total: 2, baseMinutes: 8 }), /构建/);
  assert.throws(() => tradeInfoFor('0.6.29', '725f2cd2bb'), /构建/);
});

test('市场快照按构建隔离，省略构建也不能接受其他版本的摘要', () => {
  for (const [version, build, offers] of [
    ['0.6.32', 'd26d21e3d6', undefined], ['0.6.33', '85caf67db8', 1],
    ['0.6.331', '3590dc75ba', 3], ['0.6.332', 'e2057e16bb', 3], ['0.6.341', '2211e63b0a', 3], ['0.6.342', '89eb0ac82c', 3],
    ['0.6.35', '4683d5b759', 3], ['0.6.351', 'ab134b0fa7', 3], ['0.6.401', 'facbf5cb7b', 3], ['0.6.41', '8d943327fc', 3]
  ]) {
    const snap = special.marketSnapshot(build);
    assert.deepEqual([snap.version, snap.build, snap.rules.SHINY_OFFERS], [version, build, offers]);
    assert.ok(referenceFeatures(snap).tradeMarket);
    const { worldTrade } = tradeInfoFor(version, undefined, snap.sha256);
    assert.deepEqual([worldTrade.build, worldTrade.sha256, worldTrade.shinyOffers], [build, snap.sha256, offers]);
    assert.throws(() => tradeInfoFor(version, undefined, snap.sha256.slice(0, 10)), /指纹/);
    assert.throws(() => tradeInfoFor(version, build, special.marketSnapshot('9e78ef7b17').sha256), /指纹/);
  }
  const alternate = '84d26a2ecc717f1928f64b7470f8b66652a7e8346cae6fb7f8c07fb768cbfe40';
  assert.equal(tradeInfoFor('0.6.32', 'd26d21e3d6', alternate).worldTrade.sha256, alternate);
  assert.notEqual(special.marketSnapshot('d26d21e3d6').sha256, alternate);
  assert.throws(() => tradeInfoFor('0.6.332', 'e2057e16bb', alternate), /指纹/);
  const original = '6c8ff59690b3d37b59ad5ceb15d233ccaf3992e8e46c1346df2325d122954367';
  const prior = special.marketSnapshot('e2057e16bb', original);
  const current = special.marketSnapshot('e2057e16bb');
  assert.equal(tradeInfoFor('0.6.332', prior.build, original).worldTrade.sha256, prior.sha256);
  assert.deepEqual(prior.rules.SHINY_NEW, [[0, .05]]);
  assert.deepEqual(current.rules.SHINY_NEW, [[0, .15]]);
  assert.deepEqual({ ...prior, sha256: current.sha256, rules: { ...prior.rules, SHINY_NEW: [[0, .15]] } }, current);
});

test('神秘异色需求显示在 0.6.35 改为单阈值，旧版保留双阈值', () => {
  if (scalarPop || build === '89eb0ac82c') {
    const mon = { id: 25, shiny: true, level: 100 };
    const pools = [[10, 23, 32], [13, 23, 32], [13, 16, 32], [13, 16, 19]];
    assert.deepEqual(pools.map(ids => g.WorldTrade.mystPop(mon, ids)), [0, 1 / 3, 2 / 3, 1]);
    assert.deepEqual(pools.map(ids => g.WorldTrade.mystDemand(mon, ids)), scalarPop ? [2, 2, 3, 3] : [1, 2, 3, 3]);
  }
  const prior = special.marketSnapshot('89eb0ac82c');
  const newer = ['4683d5b759', 'ab134b0fa7', 'facbf5cb7b', '8d943327fc'].map(key => special.marketSnapshot(key));
  assert.deepEqual(prior.rules.SHINY_MYST.POP, [1 / 3, 2 / 3]);
  for (const snapshot of newer) {
    assert.equal(snapshot.rules.SHINY_MYST.POP, 2 / 3);
    assert.equal(snapshot.species.length, 769);
    assert.deepEqual(snapshot.shinyScores, prior.shinyScores);
    assert.throws(() => tradeInfoFor(snapshot.version, snapshot.build, prior.sha256), /指纹/);
  }
  assert.throws(() => tradeInfoFor(newer[0].version, newer[0].build, newer[1].sha256), /指纹/);
});

test('交换规则只接受目标构建，逐项核对 WORLD_TRADE 和历史版本', () => {
  assert.equal(g.CONFIG.VERSION, version);
  for (const [key, value] of Object.entries(source)) assert.equal(worldTrade[key], value, key);
  assert.equal(manifest.build, build);
  assert.throws(() => special.validateTradeEngine({ CONFIG: { VERSION: '0.6.246' } }), /版本/);
  special.validateTradeEngine(g, build);
  special.validateTradeEngine(g);
  assert.throws(() => special.validateTradeEngine(g, 'other'), /构建/);
  const c = g.CONFIG.WORLD_TRADE;
  if (decaying) {
    if (hasMystery) {
      assert.equal(c.SHINY_MORE, 3);
      assert.deepEqual(structuredClone(c.SHINY_MYST), {
        EVERY: [7.5, 15, 10], FIRST: [2, 8], P: [.02, .108],
        BANDS: [[.8, 1.25], [.5, 1], [0, .8]], POP: scalarPop ? 2 / 3 : [1 / 3, 2 / 3]
      });
      assert.equal(special.marketSnapshot('e2057e16bb').rules.SHINY_MYST, undefined);
      const altered = structuredClone(c);
      altered.SHINY_MYST.BANDS[2][1] += .01;
      assert.throws(() => special.validateTradeEngine({ CONFIG: { ...g.CONFIG, WORLD_TRADE: altered } }, build), /SHINY_MYST/);
    }
    assert.deepEqual([c.SHINY_WAIT, c.SHINY_LAST_HALF, c.SHINY_OFFERS], [1.5, 18, 3]);
    for (const key of ['SHINY_WAIT', 'SHINY_LAST_HALF', 'SHINY_OFFERS']) {
      const CONFIG = { ...g.CONFIG, WORLD_TRADE: { ...c, [key]: c[key] + 1 } };
      assert.throws(() => special.validateTradeEngine({ CONFIG }, build), new RegExp(key));
    }
  }
  if (tradeMarket) {
    assert.equal('SHINY_ASK' in c, false);
    assert.deepEqual([c.PER_SPECIES, c.PER_MAX, c.LIFE, c.LIFE_MAX], [5, 10, 90, 240]);
    assert.deepEqual([structuredClone(c.SHINY_MIN), c.SHINY_LIFE, c.SHINY_ACCEPT], [series33 ? [3, 3, 3, 12] : 3, 180, 0.1]);
    const mood = structuredClone(c.SHINY_MOOD);
    mood[1][2] += 1;
    for (const [key, value] of [['SHINY_ASK', [0.4, 0.1]], ['SHINY_MOOD', mood]]) {
      const CONFIG = { ...g.CONFIG, WORLD_TRADE: { ...c, [key]: value } };
      assert.throws(() => special.validateTradeEngine({ CONFIG }, build), new RegExp(key));
    }
  } else {
    assert.deepEqual(structuredClone(c), {
      ON: true, BASE: 8, K: 2.5, MIN: 1, MAX: 60, JITTER: 0.2, PER_SPECIES: 2, PER_MAX: 8,
      HELD: 0.1, LIFE: 30, LIFE_MAX: 90, BOARD_SHINY: 0.2, SHINY_ONLINE: true, OFFERS: 3,
      WISH_MAX: 5, WISH_RATE: 0.032, ANY_SHARE: 0.3, MYSTERY_SHARE: 0.02, FORM_SWAP: 0.5,
      ...(legacyBoard ? { SHINY_ACCEPT: [0.03, 0.01], SHINY_LACK: 0.67, SHINY_NET: 0.33 } : {}),
      ...(legacyListing ? { SHINY_ASK: [0.4, 0.1], SHINY_SLOW: 3, SHINY_MIN: 20 } : {})
    });
  }
  for (const key of Object.keys(c)) {
    const CONFIG = { VERSION: version, ONLINE_TRADE: g.CONFIG.ONLINE_TRADE, WORLD_TRADE: { ...c, [key]: -1 } };
    assert.throws(() => special.validateTradeEngine({ CONFIG }, build), new RegExp(`WORLD_TRADE\\.${key}`));
  }
  assert.deepEqual(tradeHistory.map(r => r.sourceVersion), ['0.6.241', '0.6.24']);
  for (const SHINY_ACCEPT of [[], [0.03], [0.01, 0.03], [0.03, 0.01, 0], ['0.03', 0.01]]) {
    const CONFIG = { VERSION: version, ONLINE_TRADE: g.CONFIG.ONLINE_TRADE, WORLD_TRADE: { ...c, SHINY_ACCEPT } };
    assert.throws(() => special.validateTradeEngine({ CONFIG }, build), /WORLD_TRADE\.SHINY_ACCEPT/);
  }
  const otherVersion = perColor ? '0.6.245' : '0.6.247';
  for (const stale of [null, ...tradeHistory, { ...source, sha256: 'bad' }, { ...source, build: 'other' }, { ...source, sourceVersion: otherVersion }]) {
    assert.throws(() => special.checkTradeSource(stale), /重新核验/);
  }
  const state = g.Game.reset();
  state.adv = { badges: [] };
  assert.deepEqual([...g.WorldTrade.caps()], worldTrade.dailyCaps);
  for (const [i, league] of ['Johto', 'Sinnoh', 'Kalos'].entries()) {
    state.adv.badges.push(`Maître ${league}`);
    assert.deepEqual([...g.WorldTrade.caps()], [i + 3, 2, 1]);
  }
});

// 只在已核验的离线主包中定位唯一片段。压缩变量名随构建变化，行为断言共用。
function fragment(pattern, label) {
  const matches = [...src.matchAll(pattern)];
  assert.equal(matches.length, 1, `${build} ${label} 片段数量`);
  return matches[0];
}

test('愿望上限：245 两色合计 5 个，后续构建普通和异色各 5 个', () => {
  const game = { S: g.Game.reset(), save() {} };
  const [body, store, config, toggleName, notify] = fragment(
    /[\w$]+=\(\)=>Array\.isArray\(([\w$]+)\.S\.tradeWish\).{1,180}?([\w$]+)\.WORLD_TRADE\?\.WISH_MAX\|\|5;function ([\w$]+)\(.{1,350}?[at]\.Sfx\.error\?\.\(\),([\w$]+)\(e\(.{1,250}?return \1\.save\(\),!0\}/g, '愿望');
  const toggle = new Script(`const ${body}; ${toggleName}(id, shiny)`);
  const wish = (id, shiny) => toggle.runInNewContext({
    id, shiny, [store]: game, [config]: g.CONFIG, a: { Sfx: {} }, t: { Sfx: {} }, e() {}, [notify]() {}
  }, { timeout: 1000 });
  if (worldTrade.formWishes) {
    for (const id of [666, 66603, 66615]) assert.equal(wish(id, false), true);
    assert.equal(wish(66603, true), true);
    assert.equal(wish(66603, false), true);
    assert.deepEqual(Array.from(game.S.tradeWish, w => [w.id, w.shiny]), [[666, false], [66615, false], [66603, true]]);
    delete game.S.tradeWish;
  }
  assert.equal(wish(1, false), true);
  assert.equal(wish(1, true), true);
  assert.deepEqual(Array.from(game.S.tradeWish, w => [w.id, w.shiny]), [[1, false], [1, true]]);
  assert.equal(wish(1, false), true);
  assert.deepEqual(Array.from(game.S.tradeWish, w => [w.id, w.shiny]), [[1, true]]);
  assert.equal(wish(1, true), true);
  for (let id = 1; id <= 5; id++) assert.equal(wish(id, false), true);
  assert.equal(wish(6, false), false);
  for (let id = 1; id <= 5; id++) assert.equal(wish(id, true), perColor);
  assert.equal(wish(6, true), false);
  assert.equal(game.S.tradeWish.length, perColor ? 10 : 5);
  assert.equal(wish(1, false), true);
  assert.equal(game.S.tradeWish.some(w => w.id === 1 && w.shiny), perColor);
  assert.equal(wish(6, true), !perColor);
  assert.equal(wish(6, false), perColor);
});

// Market settlement (including Paris midnight and refunds) runs in trade-settlement.test.mjs.
if (!tradeMarket) test('异色发布占额：分色构建只预占同档额度，成交只计一次，旧超额单退回原个体', async () => {
  if (!perColor) {
    assert.ok(src.includes('aa?.shiny&&i()&&i().shinyLeft(aa.id)<=0'));
    assert.ok(src.includes('c.world&&c.give_shiny&&i().shinyLeft(Ra(c))<=0'));
    return;
  }
  const state = g.Game.reset();
  const [outgoing, store, availableName, provider] = fragment(
    /[\w$]+=\(\)=>Array\.isArray\(([\w$]+)\.S\.worldOuts\).{1,265}?,([\w$]+)=\w+?=>([\w$]+)\(\)\.shinyLeft\(.{1,285}?delete \1\.S\.worldOuts\)\}/g, '已发布和预占额度');
  const available = new Script(`const ${outgoing}; ${availableName}(id)`);
  const left = id => available.runInNewContext({ id, [store]: { S: state }, [provider]: () => g.WorldTrade }, { timeout: 1000 });
  assert.deepEqual([1, 4, 12].map(left), [1, 1, 2]);
  state.worldOuts = [{ mon: { id: 1, shiny: true } }, { mon: { id: 12, shiny: false } }];
  assert.deepEqual([1, 4, 12].map(left), [0, 0, 2]);
  assert.equal(g.WorldTrade.shinyLeft(4), 1);
  state.worldOuts = [{ mon: { id: 12, shiny: true } }];
  assert.deepEqual([1, 4, 12].map(left), [1, 1, 1]);
  const [, checkProvider, postCheck] = fragment(/[\w$]+\?\.shiny&&([\w$]+)\(\)&&([\w$]+)\([\w$]+\.id\)<=0/g, '发布前检查');
  const [, , boardCheck] = fragment(/([\w$]+)\.world&&\1\.give_shiny&&([\w$]+)\([\w$]+\(\1\)\)<=0/g, '系统报价检查');
  assert.equal(checkProvider, provider);
  assert.equal(postCheck, availableName);
  assert.equal(boardCheck, availableName);

  // Execute the verified settlement and return paths with in-memory inventory and no UI.
  const [giveBack, refresh, duplicate] = fragment(
    /function [\w$]+\(\w+\)\{[\w$]+\(\w+\);const \w+=[\w$]+\.putInMon\(\w+\.mon,\{slot:\w+\.slot\?\?-1\}\);return ([\w$]+)\(\),([\w$]+)\(\w+\)\}/g, '退回');
  const [settlement, settleName, any, eventName, onCap] = fragment(
    /async function ([\w$]+)\(\w+\)\{const \w+=Date\.now\(\),\w+=\w+\.want===([\w$]+)\?.{1,450}?return ([\w$]+)\("world-cap",\w+\),[\w$]+\(\w+\),([\w$]+)\(\w+\.mon\).{1,1350}?"world-back".{1,260}?a\.App\?\.refresh\(\)\}/g, '结算');
  const settle = new Script(`const ${outgoing}; ${giveBack} ${settlement}; ${settleName}(offer)`);
  const counted = [], received = [], outcomes = [];
  const trades = { ...g.WorldTrade, countShiny(id) { counted.push(id); g.WorldTrade.countShiny(id); } };
  const game = {
    S: state, DEX: { 4: { id: 4 } }, save() {},
    makeMon: (id, level, options) => ({ id, level, ...options }),
    putInMon(mon) { received.push(mon); }
  };
  const run = offer => settle.runInNewContext({
    offer, a: {}, [store]: game, [provider]: () => trades, [any]: null,
    [eventName]: event => outcomes.push(event), [refresh]() {}, [duplicate]() {}, [onCap]() {}
  }, { timeout: 1000 });
  const first = { id: 'a', mon: { id: 1, uid: 11, shiny: true, level: 5 }, want: 4, ready: 1, npc: { name: 'A' } };
  state.worldOuts = [first];
  assert.equal(left(4), 0);
  await run(first);
  assert.equal(state.worldOuts, undefined);
  assert.deepEqual(counted, [1]);
  assert.equal(received[0].id, 4);
  assert.deepEqual([1, 4, 12].map(left), [0, 0, 2]);
  const old = { ...first, id: 'b', mon: { ...first.mon, uid: 12 } };
  state.worldOuts = [old];
  await run(old);
  assert.equal(state.worldOuts, undefined);
  assert.deepEqual(outcomes, ['world-done', 'world-cap']);
  assert.deepEqual(counted, [1]);
  assert.equal(received.length, 2);
  assert.equal(received[1], old.mon);
  assert.deepEqual([1, 4, 12].map(left), [0, 0, 2]);
});

test('固定分钟核对普通和异色愿望的尝试门槛、候选过滤和构造失败', () => {
  g.Game.reset();
  const board = (minute, wish, regs = ['kanto'], ok = () => true) => g.WorldTrade.board({
    now: minute * 60000 + 59999, regs, ok, mine: [], wish
  });
  // No trainer ID. The two minute pairs straddle 0.032 and 0.032 × 0.2 respectively.
  for (const [shiny, below, above] of [[false, 29960014, 29972144], [true, 29941148, 29968463]]) {
    const wish = [{ id: 1, shiny }];
    const key = minute => `world-${minute}-w1${shiny ? 's' : ''}`;
    const offer = board(below, wish).find(row => row.id === key(below));
    assert.equal(offer?.give_id, 1);
    assert.equal(offer.give_shiny, shiny);
    assert.ok(!board(above, wish).some(row => row.id === key(above)));
  }
  // Change regions between pools: the engine caches candidates by region list.
  const wish = [{ id: 1, shiny: false }];
  assert.equal(board(29960014, wish, ['johto'], () => false).length, 0);
  assert.equal(board(29960014, wish, ['kanto'], id => id === 1).length, 0);
  const regular = board(29934768, [], ['kanto', 'johto'], id => [1, 4, 7].includes(id));
  assert.ok(regular.some(row => row.give_id === 4 && !row.id.includes('-w')));
  assert.ok(board(29934768, [{ id: 4 }], ['kanto', 'johto']).some(row => row.give_id === 4 && !row.id.includes('-w')));
});

if (worldTrade.separateBoards) test('同一分钟两侧报价独立，联通后合并候选，愿望保留具体形态但本体随机', () => {
  g.Game.reset();
  const wish = [66603, 666, 47903, ...raidOnly].map(id => ({ id, shiny: false }));
  const board = (view, minute) => g.WorldTrade.board({
    view, now: minute * 60000 + 59999, regs: ['sinnoh', 'kalos'], mine: [], mineShiny: [], wish,
    ok: id => view === 'all' || g.Game.regionOfDex(id) === (view === 'to' ? 'kalos' : 'sinnoh')
  });
  const to = board('to', 29960014);
  assert.equal(to.find(row => row.id === 'world-to-29960014-w66603')?.give_id, 66603);
  assert.equal(board('to', 29959996).find(row => row.id === 'world-to-29959996-w666')?.give_id, 66615);
  const from = board('from', 29960016);
  assert.equal(from.find(row => row.id === 'world-from-29960016-w47903')?.give_id, 47903);
  assert.ok(from.every(row => row.id.startsWith('world-from-') && row.reg === 'sinnoh'));
  assert.ok(board('to', 29960016).every(row => row.id.startsWith('world-to-') && row.reg === 'kalos'));
  const linked = board('all', 29960016);
  assert.equal(linked.find(row => row.id === 'world-29960016-w47903')?.give_id, 47903);
  assert.ok(linked.some(row => row.reg === 'kalos'));
  assert.ok([...to, ...from, ...linked].every(row => !raidOnly.includes(row.give_id) && !raidOnly.includes(row.want_id)));
  const [exclude, pickerName] = fragment(/([\w$]+)=\w+=>[at]\.FORMS\?\.baseOf\?\.\(\w+\)===666.{1,150}?\.vivillonAll\(\)\.includes\(\w+\)/g, '团战花纹');
  const picker = new Script(`const ${exclude}; ids.filter(${pickerName})`);
  assert.deepEqual([...picker.runInNewContext({ a: g, t: g, ids: [...worldForms, ...raidOnly] }, { timeout: 1000 })], raidOnly);
  const [, filter] = fragment(hasMystery
    ? /!([\w$]+)\((\w+)\.id\)&&\(!\w+\|\|[\w$]+\.shinyTradeOk\(\2\.id\)\)/g
    : /!([\w$]+)\((\w+)\.id\)&&\(!\w+\|\|([\w$]+)\.normalCaught\(\2\.id\)&&\3\.shinyTradeOk\(\2\.id\)\)/g, '愿望筛选');
  assert.equal(filter, pickerName);
  fragment(/board\(\{regs:[\w$]+\(\),view:[\w$]+\(\),ok:(\w+)=>.{1,120}?&&[\w$]+\(\1\),mine:/g, '分侧报价');
});

if (legacyBoard) test('按同档异色登记率计算请求门槛，分别验证两条缺失异色分支及排除条件', () => {
  // Supply only the external bindings used by each minified constructor.
  const bindings = {
    '289ea66b06': ['l', 'In', 'G', 'Y', 'K', 'ce', 'M', 'ya'],
    'b1a1792659': ['l', 'Dn', 'ie', 'K', 'J', 'de', 'w', 'ya'],
    '725f2cd2bb': ['i', 'In', 'le', 'W', 'Z', 'ce', 'w', 'ha']
  };
  const [gameKey, clock, owned, online, base, trainer, seed, rng] = bindings[build];
  const [sampling, weights] = fragment(/const ([\w$]+)=\((\w+),\w+\)=>\{const \w+=new Float64Array\(\2\.length\).{1,350}?\.tot;let .{1,210}?return \w+\.ids\[\w+\]\}/g, '加权选择');
  const [board, snapshot, construct] = fragment(/const [\w$]+=3e4;let [\w$]+=null;function ([\w$]+)\(\w+\)\{if\(.{1,650}?shinyAcc:.{1,550}?\}\}function ([\w$]+)\(.{1,4200}?\}\}(?=function [\w$]+\([\w$]+,[\w$]+,[\w$]+\)\{const\{batches:)/g, '系统报价');
  const script = new Script(`
    ${sampling}; ${board}
    const pool = [1,4,7,152], byTier = [[],[],pool], tierSet = byTier.map(ids=>new Set(ids));
    const st = {pool,byTier,tierSet,online:${online},forms:new Map(),wantCum:byTier.map(ids=>${weights}(ids,${online}))};
    const out = []; let firstDraw = true;
    ${construct}(1, st, [], () => firstDraw ? (firstDraw = false, initialWant) : 0.1, out)(1, 1, wish);
    ({ rate: ${snapshot}(st).shinyAcc[2], give:out[0]?.give_id, want:out[0]?.want_id, streams })`);
  const roll = ({ got = [1, 4], accept = 0, lack = 0, any = 1, mystery = 1, wish, mineShiny = [4], initialWant = 0.4, replacement = 0 } = {}) => {
    const streams = [];
    const game = { tierIndex: () => 2, shinyTradeOk: () => true, shinyGot: id => got.includes(id), regionOfDex: () => 'kanto' };
    return script.runInNewContext({
      a: {}, [gameKey]: () => game, t: () => g.CONFIG.WORLD_TRADE, [clock]: { now: () => 0 },
      [base]: id => id, [online]: () => 1, [trainer]: () => ({}), [seed]: key => key.split(':')[0],
      streams, wish, [owned]: mineShiny, initialWant,
      [rng]: key => {
        streams.push(key);
        const first = { sacc: accept, lack, any, myst: mystery }[key];
        let initial = true;
        return () => { if (!initial) return key === 'lack' ? replacement : 0; initial = false; return first; };
      }
    }, { timeout: 1000 });
  };
  for (const [got, rate] of [[[], 0.03], [[1, 4], 0.02], [[1, 4, 7, 152], 0.01]]) {
    assert.ok(Math.abs(roll({ got }).rate - rate) < 1e-12);
  }
  assert.equal(roll({ initialWant: 0.1 }).give, undefined);
  const threshold = roll().rate;
  assert.equal(roll({ accept: threshold - 1e-8, lack: 0.33 }).want, 4);
  assert.equal(roll({ accept: threshold, lack: 0.67 }).want, 7);
  assert.equal(roll({ mineShiny: [], lack: 0.67 }).want, 7);
  assert.equal(roll({ lack: 0.3299 }).give, 7);
  assert.equal(roll({ lack: 0.33 }).give, 1);
  assert.equal(roll({ accept: 1, lack: 0.67 }).give, 1);
  assert.equal(roll({ accept: 1, lack: 0.6699, replacement: 0.9 }).give, 152);
  assert.equal(roll({ accept: 1, lack: 0.6699 }).give, 1); // Six retries still hit the requested species.
  assert.equal(roll({ any: 0 }).want, 0);
  assert.notEqual(roll({ any: 0, accept: 1 }).want, 0);
  assert.equal(roll({ mystery: 0 }).give, 0);
  assert.ok(!roll({ mystery: 0 }).streams.includes('lack'));
  assert.ok(!roll({ wish: { id: 1, shiny: true } }).streams.includes('lack'));
  assert.ok(!roll({ got: [1, 4, 7, 152] }).streams.includes('lack'));
});

test('神秘异色排除非异色、愿望、任意异色和同种换形态', () => {
  for (const rules of [worldTrade, ...tradeHistory]) {
    const cases = [{ shiny: false }, { shiny: true, wish: true }, { shiny: true, anyShiny: true }, { shiny: true, formSwap: true }, { shiny: true }];
    assert.deepEqual(cases.map(input => special.mysteryRate(input, rules)), [0, 0, 0, 0, rules.mystery]);
  }
});

test('13 个任务 ID 逐一验证普通登记、异色送出和排除条件', () => {
  const state = g.Game.reset();
  assert.deepEqual(questTrades.map(q => q.id), [...g.CONFIG.ONLINE_TRADE.QUEST]);
  const keys = new Set(Object.values(g.HABITATS).flatMap(pool => Object.keys(pool)));
  for (const q of questTrades) {
    state.adv = { gifts: {} };
    state.dex = {};
    assert.equal(q.oneOnly, g.CONFIG.PENSION.ONE_ONLY.includes(q.id));
    assert.equal(g.Game.questTrade(q.id, false), false);
    assert.equal(g.Game.questTrade(q.id, true), false);
    if (q.questKey) {
      assert.ok(keys.has(`quest:${q.questKey}`));
      state.adv.gifts[q.questKey] = true;
      assert.equal(g.Game.questTrade(q.id, true), true, q.questKey);
      assert.equal(g.Game.questTrade(q.id, false), false);
      if (q.id === 47902) assert.equal(g.Game.questTrade(47903, true), false);
    }
    state.adv.gifts = {};
    state.dex[q.id] = { n: 1 };
    assert.equal(g.Game.questTrade(q.id, false), !q.oneOnly);
    assert.equal(g.Game.questTrade(q.id, true), !q.oneOnly);
  }
  assert.equal(g.Game.questTrade(132, true), false);
  assert.equal(g.Game.questTrade(132, false), true);
});

test('彩粉蝶本地分区、第 29/30 天、同区不续期、团战和世界交换互斥', () => {
  const state = g.Game.reset();
  assert.equal(special.zoneChangeDays, 30);
  assert.deepEqual(worldForms, worldTradePatterns);
  assert.deepEqual(worldTradePatterns, [...g.FORMS.vivillonAll()]);
  assert.equal(new Set(worldForms).size, 18);
  assert.deepEqual(raidOnly, [...g.Raids.RAID_FORMS[666]]);
  assert.deepEqual(raidOnly, [66604, 66613]);
  const all = [...g.FORMS.formsOf(666)];
  assert.deepEqual(wantedPatterns, all.filter(id => id === 666 || g.FORMS.vivillonAll().includes(id)));
  assert.equal(new Set(wantedPatterns).size, 18);
  state.dex = Object.fromEntries(all.map(id => [id, { n: 1 }]));
  assert.ok(raidOnly.every(id => !worldTradePatterns.includes(id) && !wantedPatterns.includes(id)));
  for (const replacement of [66604, 66613, worldForms[1]]) {
    const FORMS = { vivillonAll: () => [replacement, ...worldForms.slice(1)] };
    assert.throws(() => special.validateTradeEngine({ CONFIG: g.CONFIG, FORMS, Raids: g.Raids }), /18 种/);
  }
  for (const region of patternRegions) {
    state.vivz = { z: region.key, at: g.Game.time() };
    assert.deepEqual([...g.FORMS.vivillonPool()], region.tiers.flat());
    const elsewhere = worldForms.find(id => !g.FORMS.vivillonPool().includes(id));
    assert.ok(wantedPatterns.includes(666) && wantedPatterns.includes(elsewhere));
  }
  delete state.vivz;
  const current = g.FORMS.vivillonZone(true);
  const other = patternRegions.find(row => row.key !== current).key;
  const now = g.Game.time();
  state.vivz = { z: other, at: now - 29 * 86400000 };
  assert.equal(g.FORMS.vivillonZone(true), other);
  state.vivz.at = now - 30 * 86400000;
  assert.equal(g.FORMS.vivillonZone(true), current);
  state.vivz.at = now - 31 * 86400000;
  assert.equal(g.FORMS.vivillonZone(true), current);
  assert.equal(state.vivz.at, now - 31 * 86400000);
});

test('未知图腾：旧档单一形态的城都图鉴判定与 28 种收集分开', () => {
  const state = g.Game.reset();
  const ids = [201, ...Array.from({ length: 27 }, (_, i) => 20101 + i)];
  state.dex = {};
  assert.equal(!!g.Game.dexAny(201), false);
  for (const id of ids) {
    state.dex = { [id]: { n: 1 } };
    assert.equal(!!g.Game.dexAny(201), id === 201 || modern, String(id));
    assert.equal(!!state.dex[201], id === 201);
  }
  assert.match(src, /unown:\{region:"johto",hint:"Capture les 28 formes de Zarbi\.",prog:\(\)=>\w+\([at]\.UNOWN\.ids\)/);
});

test('冬日异色蛋：日历开放上限和卡洛斯家族归属', () => {
  const { FIRST, LAST, UPTO, TO } = g.CONFIG.NOEL;
  assert.deepEqual([FIRST, LAST, UPTO, TO], [6, 25, build === 'd26d21e3d6' || series33 ? 25 : 24, '2027-01-01T00:00:00+01:00']);
  for (const [base, evo] of [[698, 699], [712, 713]]) {
    assert.equal(g.Game.regionOfDex(base), 'kalos');
    assert.equal(g.Game.candyFamily(evo), base);
  }
  assert.equal(src.includes('winter eggs can give the ||Amaura and Bergmite|| families'), modern && !series33);
});

if (modern) test('冬日蛋：未联通时排除卡洛斯，按已送出和已持有的家族筛选', async () => {
  // Use a synthetic day file, never request a gift or access a real save.
  const [families, regionsKey, scope, provider, haveKey] = fragment(/([\w$]+)=\(\)=>([at])\.STORY\.REGIONS\.filter\(.{1,140}?([\w$]+)\(\)\.groupOf\(.{1,60}?,([\w$]+)=\(\)=>\[\.\.\.new Set\(.{1,220}?candyFamily\(.{1,80}?filter\(Number\.isFinite\)\)\]/g, '冬日蛋地区与家族');
  const eligible = new Script(`const ${families}; [${regionsKey}(),${haveKey}()]`);
  const story = { REGIONS: [{ key: 'kalos', dex: [650, 721] }], regionUnlocked: () => true };
  const game = { S: {}, groupOf: () => 'to', ownedMons: () => [], tradingMons: () => [{ id: 699, shiny: true }], candyFamily: g.Game.candyFamily };
  const regions = () => eligible.runInNewContext({ [scope]: { STORY: story, FORMS: g.FORMS }, [provider]: () => game }, { timeout: 1000 });
  assert.deepEqual([...regions()[0]], []);
  game.groupOf = () => 'all';
  const [regs, have] = regions();
  assert.deepEqual([...regs], ['kalos']);
  assert.deepEqual([...have], [698]);
  const [box, drawKey, loadKey, gameKey] = fragment(/async function ([\w$]+)\(\w+,\w+,[\w$]+\)\{const \w+=await ([\w$]+)\(\);if\(.{1,140}?\.noel\)return.{1,90}?=([\w$]+)\(\)\.S\.noel\?\.got.{1,3800}?(?=return\{on:[\w$]+,get:\2,fresh:)/g, '冬日蛋抽取');
  const draw = new Script(`${box}; ${drawKey}(regs,have,'test')`);
  const pick = async (regs, got = {}) => {
    const noel = { boxes: { '2026-12-12': { k: 'mon' } }, ice: { kalos: [698, 712] } };
    const result = await draw.runInNewContext({ regs, have, [gameKey]: () => ({ S: { noel: { got } } }), [loadKey]: async () => ({ noel }) }, { timeout: 1000 });
    return result.data;
  };
  assert.equal((await pick([])).error, 'closed');
  assert.equal((await pick(regs)).box.id, 712);
  assert.equal((await pick(regs, { 6: { id: 712 } })).box.id, 698);
});

test('代欧奇希斯普通优先、UTC 周一轮换、分形态捕获记录', () => {
  const state = g.Game.reset();
  const zone = g.LegendZones.zoneOf(386);
  assert.deepEqual(special.deoxysForms.map(f => f.id), [...zone.forms]);
  assert.equal(g.LegendZones.foe(zone), 386);
  const start = Date.UTC(2026, 11, 21);
  for (let week = 0; week < 5; week++) {
    for (const delta of [-1, 0, 86400000]) {
      const time = start + week * 604800000 + delta;
      const i = Math.floor(Date.parse(g.Tower.weekKey(time)) / 604800000) % 4;
      assert.equal(special.deoxysWeek(time).id, zone.forms[i]);
    }
  }
  assert.equal(special.deoxysWeek(g.Game.time()).id, g.LegendZones.eliteFoe(zone));
  state.elite = { 386: { t: 5, cxf: { 38601: { won: true }, 38602: { won: true, caught: true } } } };
  assert.deepEqual([...zone.forms].map(id => g.LegendZones.chromaStage(386, id)), ['34d9d7d808', '3414d6b575', '3d4b31f6fd', '9e78ef7b17', 'd26d21e3d6'].includes(build) || series33 ? [2, 2, 3, 2] : [1, 2, 3, 1]);
});

test('盖诺赛克特卡带对应阶数，缺任一捕获条件不能挑战', () => {
  const state = g.Game.reset();
  for (const drive of special.genesectDrives) {
    const zone = g.LegendZones.zoneOf(drive.id);
    assert.equal(zone.chromaOf, 649);
    assert.ok(zone.noElite);
    const item = zone.cond.list.find(c => c.kind === 'item');
    assert.equal(item.item, drive.key);
    assert.ok(item.text.endsWith(` ${drive.tier}`));
    state.elite = { 649: { t: 5, cx: { won: true } } };
    state.dex = { [drive.id]: { n: 1 } };
    state.mons = [{ id: drive.id, uid: 1 }];
    assert.equal(g.LegendZones.chromaStage(drive.id), 0);
    state.elite[649].cx.caught = true;
    state.dex = {};
    assert.equal(g.LegendZones.chromaStage(drive.id), 0);
    state.dex = { [drive.id]: { n: 1 } };
    state.mons = [];
    assert.equal(g.LegendZones.chromaStage(drive.id), 0);
    state.mons = [{ id: drive.id, uid: 1 }];
    assert.equal(g.LegendZones.chromaStage(drive.id), 2);
  }
});

test('孵蛋以联盟为起点，击败数累计，群战和细胞按战斗判定', () => {
  for (const [id, badge, count] of [[490, 'Maître Sinnoh', 20], [716, 'Maître Kalos', 50]]) {
    const state = g.Game.reset();
    state.adv = { badges: [] };
    state.stats.hatched = 100;
    assert.equal(g.Game.questEggs(`legend:${id}`, badge), 0);
    state.adv.badges.push(badge);
    assert.equal(g.Game.questEggs(`legend:${id}`, badge), 0);
    state.stats.hatched += count;
    assert.equal(g.Game.questEggs(`legend:${id}`, badge), count);
    assert.ok(specialNotes(id).zh.includes(`${count} 颗`));
  }
  const ko = g.LegendZones.zoneOf(717).cond.list[1];
  assert.equal(ko.field, 'ko');
  assert.equal(ko.need, 30000);
  assert.deepEqual([...g.CONFIG.CELLS.owns], [716, 717]);
  assert.equal(g.CONFIG.CELLS.rate, 0.05);
  assert.equal(g.CONFIG.CELLS.need, 100);
  assert.equal(g.CONFIG.HORDE.CHANCE, 0.025);
  assert.deepEqual([...g.CONFIG.HORDE.ONLY], [703]);
  assert.match(specialNotes(718).zh, /5%.*群战整场只判一次/);
  const find = g.STORY.CHAPTERS[72].steps.find(s => s.questFind)?.questFind;
  assert.equal(find.item, 'axew-fang');
  assert.equal(find.p, 0.1);
  assert.equal(find.upTo, 10);
  assert.equal(g.CONFIG.SOULS.rate, 0.2);
  assert.equal(g.CONFIG.ITEM_EVENT_CHANCE, 0.7);
  assert.match(view, /70% 概率触发道具事件/);
  assert.match(view, /70% chance of an item event/);
  assert.equal(g.CONFIG.SOULS.need, 108);
});

test('图鉴接口只返回指定的 26 条双语说明', () => {
  assert.equal(new Set(allIds).size, 26);
  for (const id of allIds) {
    const note = specialNotes(id);
    assert.ok(note.zh && note.en, String(id));
    assert.doesNotMatch(note.en, /[\u4e00-\u9fff]|undefined/);
    assert.deepEqual(note, specialNotes(String(id)));
  }
  for (const id of [0, 1, 132, 666, 64905, 38604, 'unknown']) assert.equal(specialNotes(id), null);
});

// Compile only this component. Stub site routing and sprites; do not start Vite or a browser.
const filename = new URL('../docs/.vitepress/theme/components/SecretsGuideView.vue', import.meta.url);
const require = createRequire(filename);
const megaGuide = JSON.parse(readFileSync(new URL('../../data/mega-guide.json', filename), 'utf8'));
const spotSources = guide => guide.stones.flatMap(stone => stone.sources).filter(source => source.channel === 'spot');

test('解密摘要与 9 个天气首领、6 颗定点石、8 场传说团体战使用同一份数据', () => {
  assert.equal(megaGuide.gameVersion, g.CONFIG.VERSION);
  assert.equal(megaGuide.build, manifest.build);
  const chapters = megaGuide.chapterRaids.filter(raid => raid.dropPolicy === 'perColor');
  assert.equal(chapters.length, 9);
  assert.equal(megaGuide.chapterRaids.filter(raid => raid.dropPolicy === 'fixed').length, 1);
  for (const { dropRate, pity } of chapters) {
    assert.equal(dropRate, 0.03);
    const expected = modern
      ? [[pity.normal, 29, 0.005, 223, '24.87'], [pity.shiny, 9, 0.01, 106, '15.46']]
      : [[pity.normal, 30, 0.01, 127, '23.91'], [pity.shiny, 5, 0.01, 102, '13.15']];
    for (const [curve, after, step, guarantee, mean] of expected) {
      assert.deepEqual([curve.after, curve.step, curve.guarantee, curve.expectedWins.toFixed(2)], [after, step, guarantee, mean]);
      if (modern) {
        assert.equal(curve.firstBoost, after + 1);
        assert.equal(curve.rows[after - 1].rate, dropRate);
        assert.equal(curve.rows[after].rate, dropRate + step);
        assert.equal(curve.rows[guarantee - 1].rate, 1);
      }
    }
  }
  const spots = spotSources(megaGuide);
  assert.equal(spots.length, 6);
  for (const { rate, gap, pity } of spots) {
    assert.ok(pity, '定点来源缺少 pity');
    assert.deepEqual([rate, gap, pity.after, pity.step, pity.guarantee, pity.expectedChecks.toFixed(2)],
      modern ? [0.01, 15, 34, 0.005, 232, '40.06'] : [0.01, 15, 30, 0.005, 228, '37.60']);
  }
  assert.equal(megaGuide.legendRaids.length, 8);
  const separateCapture = separateNormalCapture;
  assert.equal(g.CONFIG.MEGA_RAID.REWARDS[1], separateCapture ? 'gem' : 'capture');
  assert.equal(g.CONFIG.ELITE.CHROMA.CATCH, 0.01);
  const capture = separateCapture
    ? { stage: 7, battleTier: 1, ballsPerWin: 1, rate: 0.01, unlocksTier: 1 }
    : { tier: 1, ballsPerWin: 1, rate: 0.01, retryTier: 1 };
  if (['facbf5cb7b', '8d943327fc'].includes(build)) capture.pity = { firstBoostThrow: 251, increment: 0.001, separateColors: true };
  assert.deepEqual(megaGuide.mechanics.normalCapture, capture);
  assert.deepEqual(extractNormalCapture(src, g.CONFIG), capture);
});

function compileView(en, location, guide = megaGuide) {
  const { descriptor, errors } = parse(view, { filename: filename.pathname });
  assert.deepEqual(errors, []);
  const script = compileScript(descriptor, { id: 'secrets', inlineTemplate: true });
  const code = transformSync(script.content, { loader: 'ts', format: 'cjs' }).code;
  const t = (zh, english) => en ? english : zh;
  const stubs = {
    ...(location ? { vue: { ...require('vue'), onMounted: callback => callback() } } : {}),
    vitepress: { withBase: url => `/site${url}`, useRoute: () => ({ hash: '' }) },
    './PokemonSlot.vue': { render: () => null },
    '../utils/pageContext': { secretCategory: ref('all') },
    '../utils/i18n': { useLocale: () => ({ t, isEn: ref(en), localePath: path => en ? '/en' + path : path,
      tf: (zh, english, data) => t(zh, english).replace(/\{(\w+)\}/g, (_, k) => data[k]) }) },
    '../../data/mega-guide.json': guide,
    '../../../../scripts/reference-special.mjs': special
  };
  const mod = { exports: {} };
  const win = { location, addEventListener() {} };
  const doc = { getElementById: () => null };
  new Function('require', 'module', 'window', 'document', code)(id => stubs[id] ?? require(id), mod, win, doc);
  return mod.exports.default;
}

test('模拟图鉴深链：只展开目标卡片，并返回原形态 ID', async () => {
  for (const en of [false, true]) {
    const location = { href: '' };
    const component = compileView(en, location);
    for (const [id, key, marker] of [
      [38602, 'col-deoxys', '00:00 UTC'], [64901, 'col-genesect', '64901'],
      [66613, 'col-kalos-vivillon-goodra', '66613'], [49316, 'col-arceus', en ? 'Iron Plate' : '钢铁石板'],
      ...(version !== '0.6.245' ? [[49317, 'col-arceus', en ? 'Pixie Plate' : '妖精石板']] : []),
      [718, 'col-kalos-zygarde-cells', '5%'], [490, 'col-manaphy', '70%'],
      [612, 'col-axew', '10%'], [637, 'col-larvesta', '637'], [47903, 'col-rotom', '47903'],
      [378, 'riddle-regice', '120'], [703, 'col-kalos-horde-carbink', '2.5%'],
      [74481, 'col-kalos-mega-encounters', modern ? '24.87' : '23.91'],
      ...megaGuide.legendRaids.map(raid => [raid.foeId, 'col-kalos-mega-encounters', modern ? '15.46' : '13.15'])
    ]) {
      location.href = `https://example.invalid/reference/secrets?id=${id}#${key}`;
      const html = await renderToString(createSSRApp(component));
      const card = html.split(`aria-labelledby="${key}"`)[1];
      assert.ok(card?.includes(marker), key);
      assert.equal(html.match(/class="sc-steps"/g)?.length, 1);
      assert.ok(html.includes(`/reference/pokedex?id=${id}"`), `${key} ${id}`);
      assert.doesNotMatch(html, /undefined|\[object Object\]/);
    }
    location.href = 'https://example.invalid/reference/secrets#world-trade';
    const html = await renderToString(createSSRApp(component));
    if (tradeMarket) {
      const card = html.split('id="world-trade"')[1]?.split('</article>')[0];
      assert.ok(card?.includes(`href="/site${en ? '/en' : ''}/reference/trade-market"`));
      assert.ok(card.includes(en ? 'Check market conditions and trade demand' : '查看行情和交换需求'));
      assert.doesNotMatch(card, /<button|offer-rates|67%|33%|0\.6\.27|插值|acceptance|Rarely accepted|很少被接受/);
    } else {
      for (const record of [worldTrade, ...tradeHistory]) assert.ok(html.includes(record.sha256));
      const steps = [...html.matchAll(/<ol class="sc-steps"[^>]*>([\s\S]*?)<\/ol>/g)].map(m => m[1]).join(' ');
      assertTradeSteps(steps, worldTrade, en);
    }
    location.href = 'https://example.invalid/reference/secrets?id=66604#col-kalos-vivillon-goodra';
    const patterns = await renderToString(createSSRApp(component));
    for (const marker of ['#66604', '#66613', en ? '18 regular patterns' : '18 种常规花纹', en ? 'Wanted Species' : '想要的物种', en ? 'even after registration' : '登记后也不能点选']) {
      assert.ok(patterns.includes(marker), marker);
    }
    assert.equal(patterns.includes('#66603') && patterns.includes(en ? 'at random' : '随机选一种'), modern);
    location.href = 'https://example.invalid/reference/secrets#col-unown';
    const unown = await renderToString(createSSRApp(component));
    assert.ok(unown.includes(modern ? (en ? 'Owning any form' : '持有任一形态') : (en ? 'Only Unown A' : '按 A 形态')));
    if (modern) {
      assert.ok(unown.includes(en ? 'once across all letters' : '多个字母只计 1 种'));
      assert.ok(patterns.includes(en ? 'one Kalos Shiny Dex entry' : '卡洛斯异色图鉴增加 1 种'));
    }
    assert.ok(unown.includes(en ? 'all 28 forms' : '集齐全部 28 种形态'));
    location.href = 'https://example.invalid/reference/secrets#east-christmas-gifts';
    const gifts = await renderToString(createSSRApp(component));
    for (const marker of en ? ['Once Kalos is linked', 'Amaura (#698)', 'Bergmite (#712)'] : ['联通卡洛斯后', '冰雪龙（#698）', '冰宝（#712）']) {
      assert.equal(gifts.includes(marker), modern, marker);
    }
    location.href = 'https://example.invalid/reference/secrets?id=718#col-kalos-zygarde-cells';
    const cells = await renderToString(createSSRApp(component));
    assert.ok(cells.includes(en ? 'Local simulation (0.6.24)' : '0.6.24 本地模拟'));
  }
});

test('解密页按构建分开系统报价与玩家挂单，七档接受提示和费用与原版一致', async () => {
  const info = tradeInfoFor(version, build);
  const labels = [
    ['没人想要', '有时被接受', '很少被接受', '没有训练家接受你的交换'],
    ['Nobody will want it', 'Sometimes accepted', 'Rarely accepted', 'No trainer accepted your offer']
  ];
  if (legacyListing) {
    // Confirmation shows the acceptance hint only for a Shiny with demand.
    assert.match(src, /\.\.\.[\w$]+\(\)&&[\w$]+\.shiny&&[\w$]+\?\[\[e\("Acceptation"\),[\w$]+\([\w$]+\([\w$]+\)\)\]\]:\[\]/);
    const languages = await Promise.allSettled(['zh-Hans', 'en'].map(lang =>
      readFile(join(cacheDir, `lang-${lang}.js`), 'utf8')));
    const errors = languages.filter(result => result.status === 'rejected');
    if (errors.length) throw new AggregateError(errors.map(result => result.reason));
    for (const [i, result] of languages.entries()) {
      for (const label of labels[i]) assert.ok(result.value.includes(label), label);
    }
  }
  const location = { href: 'https://example.invalid/reference/secrets#world-trade' };
  for (const en of [false, true]) {
    const component = compileView(en, location);
    location.href = 'https://example.invalid/reference/secrets#world-trade';
    const html = await renderToString(createSSRApp(component));
    const sections = html.split(/<h4[^>]*class="offer-title"[^>]*>/).slice(1);
    assert.equal(sections.length, Number(legacyBoard) + 2 * Number(legacyListing));
    assert.equal(html.includes('class="offer-rates"'), legacyListing);
    assert.equal(html.includes(en ? 'No trainer accepted your offer' : '没有训练家接受你的交换'), legacyListing);
    assert.doesNotMatch(html, /undefined|NaN|\[object Object\]/);
    if (legacyBoard) {
      const board = sections[legacyListing ? 1 : 0].split('</ol>')[0];
      assert.match(board, /0\.6\.26/);
      for (const value of ['3%', '2%', '1%', '67%', '33%']) assert.ok(board.includes(value), value);
      assert.doesNotMatch(board, /40%|Sometimes accepted|有时被接受|0\.6\.27/);
    }
    for (const step of [...info.systemOfferSteps, ...info.playerOfferSteps]) {
      assert.equal(html.split(en ? step.en : step.zh).length, 2, '每条说明只展示一次');
    }
    if (legacyListing) {
      const body = sections.at(-1).split('</ol>')[0];
      assert.match(body, /0\.6\.27/);
      assert.doesNotMatch(body, /67%|33%|0\.6\.26|Only completed trades|成交时才计入/);
      const rows = [...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].slice(1).map(row =>
        [...row[1].matchAll(/<t[dh][^>]*>([^<]+)<\/t[dh]>/g)].map(cell => cell[1].trim()));
      const sometimes = en ? 'Sometimes accepted' : '有时被接受';
      const rarely = en ? 'Rarely accepted' : '很少被接受';
      assert.deepEqual(rows, [
        ['0%', '40%', sometimes], ['10%', '37%', sometimes], ['25%', '32.5%', sometimes],
        ['50%', '25%', rarely], ['75%', '17.5%', rarely], ['90%', '13%', rarely], ['100%', '10%', rarely]
      ]);
      const words = en
        ? ['all open Pokédex regions', 'Each eligible base species counts once', '30% or higher', 'Nobody will want it',
          '20-minute floor', '3 hours instead of 1 hour', '16 minutes', 'at least 180 minutes', 'without using a daily trade',
          'costs one trade', 'saves the trade but not the fee', 'may change', 'not the completion rate', 'can still be a duplicate']
        : ['所有已开放图鉴地区', '任一形态有异色登记就算 1 种', '达到 30%', '没人想要',
          '至少取 20 分钟', '从 1 小时延长至 3 小时', '16 分钟', '达到 180 分钟', '不计当日次数',
          '仍计 1 次', '不退手续费', '仍可能调整', '接受不保证成交', '仍可能抽到重复的异色'];
      for (const marker of [...labels[Number(en)], ...words, '40% − 30% ×', '±20%', '75,000', '300,000', '1,125,000']) {
        assert.ok(body.includes(marker), marker);
      }
      assert.doesNotMatch(body, en ? /[\u4e00-\u9fff]/ : /Rarely accepted|Sometimes accepted|Mystery Shiny/);
    }
    if (tradeMarket) {
      const link = en ? '/en/reference/trade-market' : '/reference/trade-market';
      assert.ok(html.includes('href="/site' + link + '"'));
      assert.ok(html.includes('v' + megaGuide.gameVersion));
    }
  }
});

// The nursery uses a separate configuration and is not part of exchange acceptance.
test('解密页的刺刺耳皮丘与培育屋栏位价格对应原版', async () => {
  for (const en of [false, true]) {
    const location = { href: 'https://example.invalid/reference/secrets#col-spiky-pichu' };
    const component = compileView(en, location);
    const nursery = await renderToString(createSSRApp(component));
    location.href = 'https://example.invalid/reference/secrets#day-care-prices';
    const prices = await renderToString(createSSRApp(component));
    assert.equal(prices.includes('id="day-care-prices"'), correctedHelp);
    const oldPrices = en ? '50,000, 500,000 and 2,500,000' : '5 万、50 万、250 万';
    const pension = g.CONFIG.PENSION;
    if (['facbf5cb7b', '8d943327fc'].includes(build)) {
      assert.equal(pension.SLOT_SHOP, undefined);
      assert.deepEqual(Array.from(pension.SPIKY_PICHU.parents), [25, 26]);
      assert.equal(pension.SPIKY_PICHU.rate, 0.01);
      assert.deepEqual(Array.from(pension.SUPPORTS.eggs.mons), [132]);
      assert.deepEqual(megaGuide.mechanics.dayCare, {
        slots: [{ level: 2, points: 60 }, { level: 5, points: 6000 }, { level: 7, points: 25000 }],
        eggs: [{ level: 3, points: 800 }, { level: 6, points: 13000 }, { level: 8, points: 44000 }],
        support: [{ level: 4, points: 2500 }], xpMinutes: 5, points: { xp: 1, berry: 4, egg: 250, past: 500 }
      });
      for (const html of [nursery, prices]) {
        assert.ok(!html.includes(oldPrices));
        if (build === '8d943327fc') {
          assert.match(html, en ? /Ditto.*(?:own|dedicated|separate|special)(?: laying)? slot/is : /百变怪.*专属/s);
          assert.match(html, en ? /Shiny Ditto/i : /异色百变怪/);
        } else assert.ok(html.includes(en ? 'Ditto in a support slot' : '百变怪放在辅助位'));
        for (const word of en ? ['60, 6,000 and 25,000', '250 per egg', 'purchased slots stay open']
          : ['60、6,000、25,000', '每颗 250 点', '旧档已购买的栏位保留']) assert.ok(html.includes(word), word);
      }
    } else {
      assert.deepEqual(Array.from(pension.SLOT_SHOP, slot => slot.price), [50000, 500000, 2500000]);
      for (const html of [nursery, prices]) assert.equal(html.includes(oldPrices), correctedHelp);
    }
  }
});

test('中英文区分章节胜场、定点判定、野生击败、传说胜利与捕获', async () => {
  const location = { href: 'https://example.invalid/reference/secrets#col-kalos-mega-encounters' };
  // Keep the render fixture independent of the on-disk contract checked above.
  const guide = structuredClone(megaGuide);
  guide.mechanics.normalCapture = extractNormalCapture(src, g.CONFIG);
  const { after, step, guarantee, expectedChecks } = extractSpotPity(src, g.Mega);
  for (const spot of spotSources(guide)) spot.pity = { after, step, guarantee, expectedChecks };
  for (const en of [false, true]) {
    const html = await renderToString(createSSRApp(compileView(en, location, guide)));
    const steps = html.split('class="sc-steps"')[1].split('</ol>')[0];
    const markers = en
      ? [...(modern ? ['24.87 wins', 'win 223', '15.46 wins', 'win 106', '40.06 eligible checks', 'check 232']
        : ['23.91 wins', 'win 127', '13.15 wins', 'win 102', '37.60 eligible checks', 'check 228']),
        '15 battles', '0.5 percentage points', 'when the pickup appears', 'each eligible defeat', 'in-game event page', 'separate Shiny capture battle']
      : [...(modern ? ['24.87 胜', '第 223 胜', '15.46 胜', '第 106 胜', '40.06 次有效判定', '第 232 次']
        : ['23.91 胜', '第 127 胜', '13.15 胜', '第 102 胜', '37.60 次有效判定', '第 228 次']),
        '15 场战斗', '0.5 个百分点', '出现时立即清零', '符合条件的击败', '游戏内活动页', '独立的异色捕获战'];
    if (['facbf5cb7b', '8d943327fc'].includes(build)) {
      markers.push(...(en ? ['1 throw at a base rate of 1%', 'throw 251', '0.1 percentage points', 'separately across weeks']
        : ['每胜投 1 球', '基础捕获率 1%', '第 251 球', '0.1 个百分点', '分开累计，跨周保留']));
      assert.doesNotMatch(steps, /重打捕获战，没有保底|There is no guaranteed catch/);
    } else markers.push(...(en ? ['1 throw with a 1% chance'] : ['可投 1 球', '捕获率为 1%']));
    assert.doesNotMatch(steps, /周轮换|客户端预测|week rotation|client prediction|2026-12-15/i);
    if (modern) {
      markers.push(...(en ? ['28.73 defeats', 'defeat 243', '49.74 defeats', 'defeat 271', '68.81 defeats', 'defeat 297', '8.06 openings', 'geode 45', '12 official suggestions']
        : ['28.73 只', '第 243 只', '49.74 只', '第 271 只', '68.81 只', '第 297 只', '8.06 个', '第 45 个', '12 只官方推荐']));
      assert.doesNotMatch(steps, /独立判定，没有保底|rolls independently, without pity/);
    } else {
      markers.push(en ? 'rolls independently, without pity' : '独立判定，没有保底');
      assert.doesNotMatch(steps, /28\.73|68\.81|8\.06|12 只官方推荐|12 official suggestions/);
    }
    if (separateNormalCapture) {
      const current = ['facbf5cb7b', '8d943327fc'].includes(build);
      markers.push(...(en
        ? [current ? 'separate normal-form capture battle (Elite I battle stats)' : 'separate capture battle using Elite I battle stats',
          'Retry the capture battle', 'unlocks Elite I.', 'Elite I, II and IV']
        : [current ? '普通形态捕获战使用精英 I 的战斗参数' : '独立的普通形态捕获战，战斗参数与精英 I 相同',
          '失败须重打捕获战', current ? '成功后开放正式精英 I' : '捕获成功才解锁精英 I，', '精英 I、II、IV']));
      assert.doesNotMatch(steps, /重新击败精英 I|解锁精英 II|Defeat Elite I again|unlocks Elite II/);
    } else {
      markers.push(...(en ? ['Defeat Elite I again', 'unlocks Elite II'] : ['重新击败精英 I', '解锁精英 II']));
      assert.doesNotMatch(steps, /独立的普通形态捕获战|separate capture battle using/);
    }
    assert.equal(steps.includes(en ? 'never open the frame page' : '无需在活动当天打开头像框页'), correctedHelp);
    assert.equal(steps.includes(en ? 'Elite II and IV each award' : '精英 II、IV 各给'), !separateNormalCapture);
    for (const marker of markers) assert.ok(steps.includes(marker), marker);
    assert.doesNotMatch(steps, /22\.90|7\.65|第 (79|15) 胜|win (79|15)\b|I 阶直接获得|clear Elite I for the normal form|undefined|NaN/);
  }
});

test('双语 Vue 渲染保留六个谜题锚点和带站点前缀的返回链接', async () => {
  assert.equal(Object.keys(g.LegendZones.RIDDLES).length, 6);
  for (const en of [false, true]) {
    const html = await renderToString(createSSRApp(compileView(en)));
    for (const [key, riddle] of Object.entries(g.LegendZones.RIDDLES)) {
      assert.ok(html.includes(`id="riddle-${key}"`), key);
      assert.ok(html.includes(`href="/site${en ? '/en' : ''}/reference/pokedex?id=${riddle.legend}"`), key);
    }
    for (const anchor of ['world-trade', 'quest-trade', 'col-deoxys', 'col-genesect', 'col-kalos-zygarde-cells', ...questTrades.map(t => t.anchor)]) {
      assert.ok(html.includes(`id="${anchor}"`), anchor);
    }
    assert.doesNotMatch(html, /undefined|\[object Object\]/);
    if (tradeMarket) assert.ok(html.includes(en ? 'Trade Market: regular trades' : '交易市场：普通交换'));
    else assert.ok(html.includes(en ? 'Mystery Shinies' : '神秘异色'));
  }
});
