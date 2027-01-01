import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { raidPosters } from '../docs/.vitepress/theme/utils/legendaryRaidSchedule.ts';
import { createEngine } from '../../sim/core/engine.mjs';
import { chapterOffset, extractDropPity } from './mega-pity.mjs';
import { buildMegaGuide } from './build-mega-guide.mjs';
import { referenceFeatures, verifyReferenceBuild } from './reference-build.mjs';
import { buildMegaRules, readMegaApp, extractCoinPusher, extractSpotPity, extractNormalCapture,
  advanceCoinPusher, chapterDry, stoneColor, megaPityCost } from './mega-rules.mjs';

const cacheDir = process.env.MEGA_TEST_CACHE;
const app = cacheDir ? readFileSync(resolve(cacheDir, 'app.js'), 'utf8') : readMegaApp();
if (cacheDir) verifyReferenceBuild(app, JSON.parse(readFileSync(resolve(cacheDir, 'manifest.json'), 'utf8')));
const { g } = await createEngine({ autoUpdate: false, cacheDir });
g.Game.load();
const rules = buildMegaRules(g, { appSrc: app });
const target = typeof g.Mega.dropChance === 'function';
const separate = referenceFeatures(verifyReferenceBuild(app)).separateNormalCapture;
const johtoIndoor = ['e2057e16bb', '2211e63b0a', '89eb0ac82c', 'ab134b0fa7', 'facbf5cb7b', '8d943327fc'].includes(g.BUILD);
const sources = key => rules.sourcesByKey[key];
const plain = obj => JSON.parse(JSON.stringify(obj));

test('主包必须命中完整 SHA-256，版本号和构建号分别核对', () => {
  const old = { version: '0.6.245', build: '293b5bb7e4', sha256: 'c9ec8e40412167bd6f3612986f3a731c07fc3675cab1ab9c7845dbc0a9d51258' };
  const latest = { version: '0.6.247', build: 'c3fc96bd86', sha256: 'f62bce8f3018c1f487ab814b31eec93289ce42dfe7df10678ab6a69c46b8dcaf' };
  const v26 = { version: '0.6.26', build: '289ea66b06', sha256: 'c2ff35abc47c852f00fb3233e79e9e4648ee45a4e54d2f880c50e55350f5a1b8' };
  const v26b = { version: '0.6.26', build: 'b1a1792659', sha256: 'a81aa0cb634356f4add01c70aa1139d6d1aab2d91e9c1815d44a2a0dcea20dca' };
  const v27 = { version: '0.6.27', build: '725f2cd2bb', sha256: '2c1dc664ea5a03eb7875d83550df07f863f7fe07e615b18d72360868198d68d8' };
  const v29 = { version: '0.6.29', build: '921f27e475', sha256: '3e8639af06550ec5b03af6c80d4e9af0a927f6b4a508e0dd8b318085b6e6d713' };
  const v292 = { version: '0.6.292', build: '34d9d7d808', sha256: '34dfb8a4eba87dd27d7867a9cc76f1f2ac8f91eb69828ced0bff134444d98919' };
  const v31 = { version: '0.6.31', build: '3414d6b575', sha256: 'b82d7dc96753ce27c48ac7cf2aa835ca52eeb3adaf22f505b231b7c0f81ebb4a' };
  const v311 = { version: '0.6.311', build: '3d4b31f6fd', sha256: '6a18c941ea91839108b61f8265e666a5a07daf7dd65d783c345e4c0da5f42d57' };
  const v313 = { version: '0.6.313', build: '9e78ef7b17', sha256: 'ed54d3cde596c9e0a5de48061fb86935bd22705a10fcb1f356622d1901241d35' };
  const v313b = { ...v313, sha256: 'a96e0042545ac8c59bfdeeff892e53608acd6b16f5d583c1a91e30823ef021b5' };
  const v32 = { version: '0.6.32', build: 'd26d21e3d6', sha256: 'a209244c0ee7265284ae49e44d7bfd1a301a923fc2432ec23890ff89291ccbf5' };
  const v32b = { ...v32, sha256: '84d26a2ecc717f1928f64b7470f8b66652a7e8346cae6fb7f8c07fb768cbfe40' };
  const v33 = { version: '0.6.33', build: '85caf67db8', sha256: 'b88fc5fa8a885616082db9fe458ee8b8216ec60a9ee9bbd3775764d9929c3dad' };
  const v332 = { version: '0.6.332', build: 'e2057e16bb', sha256: '6c8ff59690b3d37b59ad5ceb15d233ccaf3992e8e46c1346df2325d122954367' };
  const v332b = { ...v332, sha256: 'c66a5bfb2905558a9461b7262ca97c0689b6693031aa5c8d346c11de140b5734' };
  const v341 = { version: '0.6.341', build: '2211e63b0a', sha256: '69ed3ef6022f3442df2b899b8e1384fe3d2a2f35f79162f29a229f4ecad91bb2' };
  const v342 = { version: '0.6.342', build: '89eb0ac82c', sha256: '9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b' };
  const v351 = { version: '0.6.351', build: 'ab134b0fa7', sha256: 'a01ad7ce1a7f443b350689f72798802ebdee72b76c618d8e12c45731b1923ee4' };
  const v401 = { version: '0.6.401', build: 'facbf5cb7b', sha256: '95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336' };
  const v41 = { version: '0.6.41', build: '8d943327fc', sha256: 'b24eef46296f786b553799317c35bab96ca95d9cb3f69efde312d363ecf2bde9' };
  const modern = [v26, v26b, v27, v29, v292, v31, v311, v313, v313b, v32, v32b, v33, v332, v332b, v341, v342, v351, v401, v41];
  const digest = verifyReferenceBuild(app).sha256;
  const current = [old, latest, ...modern].find(ref => ref.build === g.BUILD && ref.sha256 === digest);
  assert.ok(current, 'Missing verified Mega rule fixture for ' + g.BUILD + ' / ' + digest);
  // Recorded in trade history, but this actual older revision has no verified Mega reference.
  const unsupported = { version: '0.6.241', build: 'f2c4ba62a1', sha256: '0f1c482e35197abe0cb1c630a6d5632dd1fa3feb19394e2be1d9802e7da5d40b' };
  assert.throws(() => referenceFeatures(unsupported), /Unknown reference build/);
  assert.throws(() => verifyReferenceBuild(app, { sha256: unsupported.sha256 }), /SHA-256 mismatch/);
  assert.throws(() => buildMegaRules({ CONFIG: { VERSION: unsupported.version }, BUILD: unsupported.build }, { appSrc: app }), /engine version/);
  const other = current === latest ? old : latest;
  assert.equal(target, modern.includes(current));
  assert.equal(separate, current !== old);
  const { version, build } = current;
  assert.deepEqual(verifyReferenceBuild(app), current);
  for (const conditions of [{ version }, { build }, { version, build }]) {
    assert.deepEqual(verifyReferenceBuild(app, conditions), current);
  }
  assert.throws(() => verifyReferenceBuild(app, { version: other.version, build }), /version mismatch/);
  assert.throws(() => verifyReferenceBuild(app, { version, build: other.build }), /build mismatch/);
  assert.throws(() => verifyReferenceBuild(app, { build: '' }), /build mismatch/);
  assert.throws(() => verifyReferenceBuild(app + ' ', { version, build }), /SHA-256/);
  assert.throws(() => buildMegaRules(g, { appSrc: app + ' ' }), /SHA-256/);
  assert.throws(() => buildMegaRules({ CONFIG: { VERSION: other.version } }, { appSrc: app }), /engine version/);
  const stale = current === v26 ? v26b : v26;
  assert.throws(() => buildMegaRules({ CONFIG: g.CONFIG, BUILD: stale.build }, { appSrc: app }), /engine build/);
});

test('胡地石：普通天降优先，只有有效投币达到阈值才入盘', () => {
  const p = rules.coinPusher;
  assert.deepEqual([p.cost, p.skyEvery, p.eligibleThreshold, p.awardOn], [10, target ? 50 : 100, 3300, 'prizeSlot']);
  assert.deepEqual(advanceCoinPusher(p, 3298), { count: 3299, display: false });
  for (const flag of ['sky', 'bothOwned', 'board', 'air', 'queued', 'awarding']) {
    assert.deepEqual(advanceCoinPusher(p, 3299, { [flag]: true }), { count: 3299, display: false });
  }
  assert.deepEqual(advanceCoinPusher(p, 3299), { count: 0, display: true });
  assert.throws(() => extractCoinPusher(app.replace('.mc=(', '.changed=(')));
  assert.throws(() => extractCoinPusher(app.replace(/=3300,(?=.{1,10}=1400)/, '=3301,')));
  for (const [n,s,roll,color] of [[false,false,.099,'shiny'],[false,false,.1,'normal'],[true,false,.8,'shiny'],[false,true,.01,'normal'],[true,true,.01,null]]) {
    assert.equal(stoneColor(p.colorPolicy,n,s,roll), color);
  }
});

test('定点递增和普通形态投球分支缺失、重复或改变时停止提取', () => {
  const changed = app.replace(target ? '{FROM:35,STEP:.005}' : '{FROM:30,STEP:.005}', '{FROM:30,STEP:.01}');
  assert.throws(() => extractSpotPity(changed, g.Mega), /spot pity/);
  assert.throws(() => extractSpotPity(app + app, g.Mega), /spot pity/);
  assert.throws(() => extractNormalCapture(app + app, g.CONFIG), /Elite capture/);
  assert.throws(() => extractNormalCapture(app.replaceAll('.stats.throws++', '.stats.throws+=2'), g.CONFIG), /Elite capture/);
  const elite = g.CONFIG.ELITE;
  const changedRate = { ...elite, CHROMA: { ...elite.CHROMA, CATCH: .02 } };
  assert.throws(() => extractNormalCapture(app, { ...g.CONFIG, ELITE: changedRate }), /Elite capture/);
  const rewards = { ...g.CONFIG.MEGA_RAID.REWARDS, 1: separate ? 'capture' : 'gem' };
  assert.throws(() => extractNormalCapture(app, { ...g.CONFIG, MEGA_RAID: { REWARDS: rewards } }), /Elite capture/);
  for (const tier of [2,3,4,5]) {
    const changed = { ...g.CONFIG.MEGA_RAID.REWARDS, [tier]: tier === 3 ? 'gem' : 'frame' };
    assert.throws(() => extractNormalCapture(app, { ...g.CONFIG, MEGA_RAID: { REWARDS: changed } }), /Elite capture/);
  }
  if (separate) {
    const threeShakes = app.replace(/===4,(?=[\w$]+=\{type:"capture",ball:)/, '===3,');
    assert.throws(() => extractNormalCapture(threeShakes, g.CONFIG), /Elite capture/);
    for (const token of ['{mcap:!0}', '.zone?.mcap){const', '?.mc?.caught||', '.25);let']) {
      assert.throws(() => extractNormalCapture(app.replaceAll(token, 'changed'), g.CONFIG), /Elite capture/, token);
    }
  }
});

test('章节保底起点、野生与晶洞计数公式变化时拒绝生成', () => {
  const config = g.CONFIG.MEGA_CHAPTER;
  const changed = app.replace(/(\.SHINY_STEP:[\w$]+\.STEP;return Math\.min\(1,[\w$]+\+Math\.max\(0,[\w$]+-[\w$]+)(?:\+1)?\)/,
    (_, prefix) => prefix + (target ? ')' : '+1)'));
  assert.notEqual(changed, app);
  assert.throws(() => chapterOffset(changed, config, target), /chapter pity/);
  if (target) {
    const wild = app.replace(/(\.rate\+Math\.max\(0,[\w$]+\([\w$]+\)\+2-)[\w$]+(?=\([\w$]+\)\)\*[\w$]+\.STEP)/, '$1wrongThreshold');
    assert.notEqual(wild, app);
    assert.throws(() => extractDropPity(wild, g, true), /wild pity/);
    const geode = app.replace(/\+2-(?=[\w$]+\.PITY\.FROM\)\*[\w$]+\.PITY\.STEP\)\)return [\w$]+\.stoneDry)/, '+1-');
    assert.notEqual(geode, app);
    assert.throws(() => extractDropPity(geode, g, true), /geode pity/);
  }
});

test('周二分组和每个形态两种颜色的投球保底与引擎一致', () => {
  if (!g.CONFIG.MEGA_RAID.PITY) return assert.equal(rules.normalCapture.pity, undefined);
  assert.deepEqual(plain(g.MegaRaid.POSTERS), raidPosters);
  assert.deepEqual(rules.normalCapture.pity, { firstBoostThrow: 251, increment: .001, separateColors: true });
  for (const id of g.MegaRaid.BOSSES) for (const shiny of [false, true]) {
    for (const [tries, chance] of [[0, .01], [249, .01], [250, .011], [251, .012], [1238, .999], [1239, 1]]) {
      const state = { ...g.Game.S, elite: { [id]: { [shiny ? 'cx' : 'mc']: { tries } } } };
      g.Game.sandbox(state, () => {
        assert.ok(Math.abs(g.MegaRaid.odds(id, shiny) - chance) < 1e-12);
        assert.equal(g.MegaRaid.odds(id, !shiny), .01);
        for (const other of g.MegaRaid.BOSSES) if (other !== id) assert.equal(g.MegaRaid.odds(other, shiny), .01);
      });
    }
  }
});

test('传说超级团体战的捕获进度与引擎一致', () => {
  for (const id of g.MegaRaid.BOSSES) {
    assert.equal(g.LegendZones.eliteReward(1, id), separate ? 'gem' : 'capture');
    if (!separate) continue;
    for (const [progress, done, next] of [
      [{}, false, 7],
      [{ mc: { tries: 2 } }, false, 7],
      [{ mc: { tries: 3, caught: 1 } }, true, 1],
      [{ got: { 1: 'capture' }, r: { t: 1, ats: {} } }, true, 2]
    ]) {
      g.Game.sandbox({ ...g.Game.S, elite: { [id]: progress } }, () => {
        assert.equal(g.MegaRaid.capDone(id), done);
        assert.equal(g.MegaRaid.nextStep(id), next);
      });
    }
  }
});

function verifyCurve(curve, field, after, step, cap, mean, points) {
  const { rows } = curve;
  assert.deepEqual([curve.after, curve.step, curve.guarantee, rows.length], [after, step, cap, cap]);
  assert.equal(curve.firstBoost, after + 1);
  const expected = curve[{ check:'expectedChecks', win:'expectedWins', defeat:'expectedDefeats', open:'expectedOpens' }[field]];
  assert.equal(expected.toFixed(2), mean);
  for (const [n, rate] of points) assert.ok(Math.abs(rows[n - 1].rate - rate) < 1e-12, `${field} ${n}`);
  let cumulative = 0, weighted = 0;
  for (const [i, row] of rows.entries()) {
    const probability = (1 - cumulative) * row.rate;
    weighted += probability * (i + 1);
    cumulative += probability;
    assert.equal(row[field], i + 1);
    assert.ok(Math.abs(row.cumulative - cumulative) < 1e-12);
    assert.equal(row.cumulative === 1, i + 1 === cap);
    assert.equal(row.rate === 1, i + 1 === cap);
  }
  assert.ok(Math.abs(weighted - expected) < 1e-10);
  for (const dry of [0, after - 1, after, cap - 2, cap - 1, cap + 3]) {
    const cost = megaPityCost(curve, dry, 2);
    const first = rows[Math.min(dry, cap - 1)].rate;
    const next = rows[Math.min(dry + 1, cap - 1)].rate;
    assert.equal(cost.rate, first);
    assert.ok(Math.abs(cost.cumulative - (first + (1 - first) * next)) < 1e-12);
    assert.equal(cost.guarantee, Math.max(1, cap - dry));
    if (!dry) assert.equal(cost.expected, expected);
    if (dry >= cap - 1) assert.equal(cost.expected, 1);
  }
}

test('六颗定点石按石计数，共用逐次概率表', () => {
  const { rows, ...pity } = rules.spotPity;
  if (target) verifyCurve(rules.spotPity, 'check', 34, .005, 232, '40.06',
    [[30,.01],[34,.01],[35,.015],[36,.02],[230,.99],[231,.995],[232,1]]);
  else verifyCurve(rules.spotPity, 'check', 30, .005, 228, '37.60',
    [[30,.01],[31,.015],[32,.02],[226,.99],[227,.995],[228,1]]);
  assert.equal(rows[0].rate, .01);
  for (const [key, chapter, team, when] of [
    ['gengarite',5,[94],null], ['ampharosite',20,[181],null], ['medichamite',39,[308],'fog'],
    ['cameruptite',35,[323],'sun'], ['banettite',39,[354],'night'], ['galladite',52,[475,282],null]
  ]) {
    const spot = sources(key).find(s => s.channel === 'spot');
    assert.deepEqual(spot.locations.map(l => l.chapter), [chapter]);
    assert.deepEqual(spot.team, team);
    assert.deepEqual(spot.conditions, { afterLeague: 'kalos', when });
    assert.deepEqual([spot.rate, spot.gap, spot.rollUnit, spot.blocksPending], [.01, 15, 'discoveryCheck', true]);
    assert.deepEqual([spot.counterKey, spot.resetOn, spot.pity], [key, 'spawn', pity]);
    assert.deepEqual(spot.migration, { missingOnly: true, from: 'q', to: 'qd', zeroIfOwned: true, pendingTo: 'wait' });
  }
});

test('九场天气团战与引擎逐胜对照，旧档分色只继承一次', () => {
  assert.equal(rules.chapterRaids.filter(r => r.pity).length, 9);
  for (const raid of rules.chapterRaids) {
    const { key, pity } = raid;
    if (key === 'lucarionite') {
      assert.equal(raid.dropPolicy, 'fixed');
      assert.equal(raid.dropRate, 1);
      assert.equal(pity, null);
      assert.equal(raid.weather, null);
      assert.deepEqual(sources(key).map(s => s.color), ['normal', 'shiny']);
      continue;
    }
    if (target) {
      verifyCurve(pity.normal, 'win', 29, .005, 223, '24.87', [[29,.03],[30,.035],[31,.04],[222,.995],[223,1]]);
      verifyCurve(pity.shiny, 'win', 9, .01, 106, '15.46', [[9,.03],[10,.04],[11,.05],[105,.99],[106,1]]);
    } else {
      verifyCurve(pity.normal, 'win', 30, .01, 127, '23.91', [[30,.03],[31,.04],[32,.05],[79,.52],[126,.99],[127,1]]);
      verifyCurve(pity.shiny, 'win', 5, .01, 102, '13.15', [[5,.03],[6,.04],[7,.05],[15,.13],[101,.99],[102,1]]);
    }
    for (const [color, field] of [['normal', 'n'], ['shiny', 's']]) {
      for (const { win, rate } of pity[color].rows) {
        g.Game.S.mega = { g: {}, s: {}, r: {}, dry: { [key]: { n: 0, s: 0, [field]: win - 1 } } };
        assert.equal(rate, g.MegaChapters.gemChance(key, color === 'shiny'));
      }
    }
    for (const [r, n, s] of target ?
      [[0,.03,.03], [9,.03,.03], [10,.03,.03], [30,.04,.03], [50,.14,.03], [89,.335,.03], [90,.34,.04], [1200,1,1]] :
      [[0,.03,.03], [9,.03,.03], [10,.03,.03], [30,.04,.03], [50,.24,.04], [1200,1,1]]) {
      g.Game.S.mega = { g: {}, s: {}, r: { [key]: r } };
      const dry = chapterDry(raid, r);
      for (const [shiny, value] of [[false, n], [true, s]]) {
        assert.ok(Math.abs(g.MegaChapters.gemChance(key, shiny) - value) < 1e-10);
      }
      assert.deepEqual(plain(g.Game.S.mega.dry[key]), dry);
      assert.deepEqual(dry, { n: r, s: Math.floor(r / 10) });
      assert.deepEqual(chapterDry(raid, 99, dry), dry);
    }
    for (const dry of [{ n: 0, s: target ? 9 : 5 }, { n: 30, s: 0 }]) {
      g.Game.S.mega = { g: {}, s: {}, r: { [key]: 1200 }, dry: { [key]: { ...dry } } };
      for (const shiny of [false, true]) assert.equal(g.MegaChapters.gemChance(key, shiny), (shiny ? dry.s : dry.n) ? .04 : .03);
      assert.deepEqual(g.Game.S.mega.dry[key], dry);
      assert.equal(chapterDry(raid, 1200, dry), dry);
    }
  }
});

test('野生、定点和首领地点不能按本体家族扩大', () => {
  const [h] = sources('heracronite');
  assert.deepEqual(plain(h.familyIds), [214]);
  assert.deepEqual(h.locations.map(l => l.chapter), [16, 21]);
  assert.equal(h.conditions.when, 'day');
  assert.equal(h.rate, .03);
  assert.equal(h.conditions.afterLeague, 'kalos');
  assert.deepEqual(plain(sources('galladite')[0].team), [475, 282]);
  assert.equal(sources('charizardite-y')[0].flag, 'gem-kanto-kalos');
  assert.deepEqual(plain(sources('charizardite-x')[1].candidates), ['charizardite-x', 'charizardite-y']);
  assert.deepEqual(plain(rules.chapterRaids.map(r => r.chapter)), [1,5,21,34,36,38,39,40,56,90]);
  assert.deepEqual(plain(rules.chapterRaids.filter(r => r.offWindowWeather).map(r => [r.chapter, r.offWindowWeather])), [[21,'rain'],[34,'rain'],[38,'rain'],[56,'snow']]);
  assert.deepEqual(plain(rules.chapterRaids.flatMap(r => r.weatherOnlyAt)), ['Route 2', 'Route 217']);
});

test('使用中的石头也算持有，旧档清理只补缺失的异色石', () => {
  const key = 'heracronite';
  for (const [normal, shiny, ready, shinyReady] of [
    [[0,1],[0,0],0,0], [[3,0],[0,0],1,1], [[1,1],[0,0],0,1],
    [[2,0],[0,1],1,0], [[2,0],[2,0],1,1]
  ]) {
    const state = { ...g.Game.S, mega: { g: { [key]: [...normal] }, s: { [key]: [...shiny] } } };
    g.Game.sandbox(state, () => {
      assert.equal(g.Mega.found(key, false), true);
      g.Mega.oneEach();
      g.Mega.oneEach();
      assert.equal(g.Mega.ready(key, false), ready);
      assert.equal(g.Mega.ready(key, true), shinyReady);
      assert.equal(g.Mega.used(key, false), normal[1]);
      assert.equal(g.Mega.used(key, true), shiny[1]);
    });
  }
  const state = { ...g.Game.S, mega: { g: { [key]: [0, 1] }, s: {} } };
  g.Game.sandbox(state, () => {
    assert.equal(g.Mega.refund({ id: 71501 }), null);
    assert.equal(g.Mega.refund({ id: 72141, shiny: true }), null);
    assert.equal(g.Mega.refund({ id: 72141 }), key);
    assert.equal(g.Mega.ready(key, false), 1);
    assert.equal(g.Mega.refund({ id: 72141 }), null);
  });
});

// Compare the published HP cells with actual battle starts, independently of
// the generator's HP formula. Seed only the completed prerequisites.
function checkRaidHp(boss) {
  const { Game, Adventure, MegaRaid, STORY } = g;
  const id = boss.foeId;
  MegaRaid.force(id);
  try {
    for (const stage of [1, 2, 3, 4, 5, 6]) {
      const save = Game.freshState();
      Game.sandbox(save, () => {
        Game.receive(Game.makeMon(boss.baseId, 100), { home: 'kalos' });
        Adventure.ensure();
        save.adv.unlocked = STORY.CHAPTERS.length - 1;
        save.elite = { [id]: { t: stage - 1, mc: { caught: true } } };
        assert.ok(Adventure.startZone(id, stage));
        assert.ok(Adventure.step().some(e => e.type === 'battleStart'));
        const [foe] = save.adv.battle.enemies;
        assert.deepEqual([foe.id, foe.elite, foe.shiny], [id, Math.min(stage, 5), stage === 6]);
        assert.equal(boss.hps[stage === 6 ? 'chroma' : stage], foe.hp, 'Mega HP #' + id + ' stage ' + stage);
      });
    }
  } finally {
    MegaRaid.force(null);
  }
}

test('仅内存生成：42 石、84 色槽、50 形态、7 组同图、8 位传说首领与官方推荐', async () => {
  const data = await buildMegaGuide({ write: false, inputRoot: cacheDir && resolve(cacheDir, '..') });
  assert.equal(data.stones.length, 42);
  assert.equal(data.counts.stoneSlots, 84);
  for (const [channel, count] of Object.entries({ story: 7, wild: 16, spot: 6, chapter_raid: 10, geode: 3, casino: 1, milestone: 6 })) {
    assert.equal(data.stones.filter(s => s.categories.includes(channel)).length, count, channel);
  }
  for (const s of data.stones) {
    assert.deepEqual(plain(s.sources), plain(sources(s.key)));
    for (const field of ['normalSourcesZh', 'normalSourcesEn', 'shinySourcesZh', 'shinySourcesEn']) {
      assert.ok(s[field].length, s.key);
      assert.doesNotMatch(s[field].join(' '), /2,000|2\.7%|0\.3%|取回|revert/i);
    }
  }
  assert.deepEqual(data.multiStoneRoutes.map(r => r.chapter).sort((a,b) => a-b), [1,2,5,18,32,33,39]);
  const xy = data.multiStoneRoutes.find(r => r.chapter === 2).windows.find(w => w.stoneCount === 2);
  assert.ok(Math.abs(xy.stones.reduce((s, row) => s + row.expDropPct, 0) - xy.baseTotalDropPct) < .011);
  assert.deepEqual(plain(data.legendRaids.map(r => r.foeId)), plain(g.MegaRaid.BOSSES));
  assert.equal(data.mechanics.firstRaidDate, '');
  assert.equal(data.legendRaids.length, 8);
  for (const boss of data.legendRaids.filter(b => b.weather === 'psyche')) {
    assert.deepEqual([boss.weatherZh, boss.weatherEn], ['精神场地', 'Psychic Terrain']);
    assert.deepEqual(boss.weatherDamage, plain(g.LegendZones.get(boss.foeId).weatherDamage));
  }
  if (johtoIndoor) {
    assert.deepEqual(data.chapterRaids.filter(r => r.naturalWeather).map(r => r.chapter), [5,39,40]);
    const hound = data.stones.find(s => s.key === 'houndoominite');
    assert.deepEqual(hound.wildLocations.filter(p => p.chapter === 23).map(p => p.en),
      ['Ch.23 Johto · Basement (Night)', 'Ch.23 Johto · Radio Tower (Night)']);
    const { farmRoutes } = await import('./mega-lookup.mjs');
    const routes = phase => farmRoutes(hound, { category: 'wild', chapter: 23, phase, weather: 'all' });
    assert.equal(routes('night')[0].places.length, 2);
    for (const phase of ['day', 'morning']) assert.equal(routes(phase).length, 0);
  }
  const { official, wildPity, geodePity } = data.mechanics;
  // The two Charizard stones share eligible defeats. Check them as a group
  // against an independent mean and against the legacy fixed-rate prediction.
  const [x, y] = xy.stones;
  assert.equal(x.shared && y.shared, true);
  assert.equal(x.expDropPct, y.expDropPct);
  assert.equal(x.berryExpDropPct, y.berryExpDropPct);
  const defeatsPerDrop = target ? new Map([[.01, 68.80858], [.015, 49.73633], [.03, 28.73207]]).get(x.rate) : 1 / x.rate;
  const perHundred = x.encPct * x.wildSlots / defeatsPerDrop;
  // The saved encounter percentage and the output are both rounded to two decimals.
  assert.ok(Math.abs(xy.baseTotalDropPct - perHundred) <= .0051 * (1 + x.wildSlots / defeatsPerDrop),
    JSON.stringify({ xy, perHundred }));
  if (target) assert.ok(xy.baseTotalDropPct > x.encPct * x.wildSlots * x.rate);
  assert.equal(official.version, data.gameVersion);
  assert.equal(official.build, data.build);
  assert.equal(official.perBoss, target ? 12 : 7);
  for (const boss of data.legendRaids) {
    if (['89eb0ac82c', 'ab134b0fa7'].includes(g.BUILD)) checkRaidHp(boss);
    assert.ok(!('previewDate' in boss) && !('rotationOrder' in boss));
    assert.equal(boss.officialTips.length, official.perBoss);
    assert.deepEqual(boss.officialTips.map(mon => mon.id), plain(g.MegaRaid.tips(boss.foeId)));
    assert.ok(boss.officialTips.every(mon => mon.nameZh && mon.nameEn));
  }
  assert.deepEqual(wildPity, rules.wildPity);
  assert.deepEqual(geodePity, rules.geodePity);
  for (const stone of data.stones) {
    for (const source of stone.sources.filter(s => ['wild', 'geode'].includes(s.channel))) {
      const curve = source.channel === 'wild' ? wildPity?.[source.rate] : geodePity;
      assert.equal(Boolean(curve), target);
      if (!curve) continue;
      for (const field of ['normalSourcesZh', 'normalSourcesEn', 'shinySourcesZh', 'shinySourcesEn']) {
        const mean = curve.expectedDefeats ?? curve.expectedOpens;
        assert.ok(stone[field].some(text => [curve.firstBoost, curve.guarantee, mean.toFixed(2)].every(n => text.includes(n))), stone.key);
      }
    }
  }
  const { legendRewards, normalCapture, normalCaptureZh, normalCaptureEn } = data.mechanics;
  assert.deepEqual(legendRewards, plain(g.CONFIG.MEGA_RAID.REWARDS));
  assert.deepEqual(Object.values(legendRewards), [separate ? 'gem' : 'capture','gem','frame','gem','gem']);
  if (['facbf5cb7b', '8d943327fc'].includes(g.BUILD)) {
    assert.deepEqual(normalCapture, { stage: 7, battleTier: 1, ballsPerWin: 1, rate: .01, unlocksTier: 1,
      pity: { firstBoostThrow: 251, increment: .001, separateColors: true } });
    assert.match(normalCaptureZh, /捕获战.*精英 I.*1 球.*1%.*失败.*重打.*成功.*开放正式精英 I.*分开累计.*251.*0\.1.*100%/);
    assert.match(normalCaptureEn, /capture battle.*Elite I.*1 throw.*1%.*Retry.*unlocks Elite I.*separately.*251.*0\.1.*100%/);
  } else if (separate) {
    assert.deepEqual(normalCapture, { stage: 7, battleTier: 1, ballsPerWin: 1, rate: .01, unlocksTier: 1 });
    assert.match(normalCaptureZh, /独立捕获战.*1 球.*1%.*失败.*重打独立捕获战.*成功.*开放精英 I/);
    assert.match(normalCaptureEn, /separate capture battle.*1 throw.*1%.*miss.*capture battle again.*successful catch unlocks Elite I/);
    assert.doesNotMatch(normalCaptureZh, /再胜精英|精英 II/);
    assert.doesNotMatch(normalCaptureEn, /Elite I win|Elite I again|Elite II/);
  } else {
    assert.deepEqual(normalCapture, { tier: 1, ballsPerWin: 1, rate: .01, retryTier: 1 });
    assert.match(normalCaptureZh, /精英 I 可投 1 球.*1%.*再胜精英 I.*成功捕获.*解锁精英 II/);
    assert.match(normalCaptureEn, /Elite I win.*1 throw.*1%.*Elite I again.*successful catch.*Elite II/);
  }
  assert.match(data.mechanics.migrationZh, /10%.*向下取整.*使用中.*原色/);
  assert.match(data.mechanics.migrationEn, /10%.*rounded down.*in use.*keep their color/);
  assert.deepEqual(data.mechanics.spotPity, rules.spotPity);
  for (const s of data.stones.filter(s => s.categories.includes('spot'))) {
    for (const color of ['normal', 'shiny']) {
      assert.match(s[`${color}SourcesZh`].join(' '), target ? /15 场战斗.*34 次.*1%.*35 次.*0\.5 个百分点.*40\.06 次.*232 次.*出现时清零/ :
        /15 场战斗.*30 次.*1%.*31 次.*0\.5 个百分点.*37\.60 次.*228 次.*出现时清零/);
      assert.match(s[`${color}SourcesEn`].join(' '), target ? /15 battles.*34 checks.*1%.*0\.5 percentage points.*35.*40\.06 checks.*232.*resets on spawn/ :
        /15 battles.*30 checks.*1%.*0\.5 percentage points.*31.*37\.60 checks.*228.*resets on spawn/);
    }
  }
  for (const raid of data.chapterRaids.filter(r => r.pity)) {
    const stone = data.stones.find(s => s.key === raid.key);
    for (const lang of ['Zh', 'En']) {
      assert.match(stone[`normalSources${lang}`].join(' '), target ? /24\.87.*223/ : /23\.91.*127/);
      assert.match(stone[`shinySources${lang}`].join(' '), target ? /15\.46.*106/ : /13\.15.*102/);
    }
  }
  assert.equal(data.forms.length, 50);
  for (const f of data.forms) {
    assert.equal(f.shinyRegion, g.Game.shinyRegion(f.baseId));
    assert.equal(g.Game.candyFamily(f.id) === g.Game.candyFamily(f.baseId), separate);
    assert.equal(f.rankGemTier, f.rarity === 'supreme' ? 4 : f.rarity === 'rare' ? 2 : 1);
    if (f.kind === 'legend') {
      assert.equal(f.rarityIndex, 5);
      assert.equal(f.familySlots.extra, 0);
    }
    if (f.baseId === 6) {
      assert.equal(f.familySlots.extra, 2);
      assert.deepEqual(f.family.map(x => x.id), [4,5,6]);
    }
    if (f.baseId === 475) assert.ok(f.family.some(m => m.id === 282));
  }
  assert.equal(data.forms.find(f => f.id === 72141).shinyRegion, 'johto');
  assert.equal(data.mechanics.supremeGemTypes.length, 9);
  assert.deepEqual(data.mechanics.partyRules, {
    candy: { baseRuns: 1, extraAfter: ['kalos'], partySize: 6 },
    bloc: { baseRuns: 1, extraAfter: ['kalos'], partySize: 10 }
  });
});

test('六家游戏城 32 项商品与原版一致', () => {
  const { casinos } = JSON.parse(readFileSync(new URL('../docs/.vitepress/data/casino.json', import.meta.url), 'utf8'));
  assert.deepEqual(casinos.map(c => c.prizes.length), [6,7,6,5,4,4]);
  const prizes = c => c.prizes.map(({ id, level, price }) => ({ id, level, price }));
  assert.deepEqual(casinos.map(prizes), plain(g.CONFIG.CASINOS.map(prizes)));
});

test('双语攻略按当前构建展示保底、捕获和官方推荐，不推算首领日期', async () => {
  const { parse, compileScript } = await import('vue/compiler-sfc');
  const { createSSRApp, ref, h } = await import('vue');
  const { renderToString } = await import('vue/server-renderer');
  const { transformSync } = await import('esbuild');
  const { createRequire } = await import('node:module');
  const file = new URL('../docs/.vitepress/theme/components/MegaGuideView.vue', import.meta.url);
  const require = createRequire(file);
  const guide = plain(await buildMegaGuide({ write: false, inputRoot: cacheDir && resolve(cacheDir, '..') }));
  const components = ['MegaAttemptCost', 'MegaFormResult', 'SupremeGeodeGuide', 'MegaGuideView', 'CasinoGuideView'].map(name => {
    const source = new URL('./' + name + '.vue', file);
    const { descriptor, errors } = parse(readFileSync(source, 'utf8'), { filename: source.pathname });
    assert.deepEqual(errors, []);
    const script = compileScript(descriptor, { id: name, inlineTemplate: true });
    return [name, transformSync(script.content, {
      loader: 'ts', format: 'cjs', define: { 'import.meta.env.BASE_URL': JSON.stringify('/site/') }
    }).code];
  });
  const { farmRoutes } = await import('./mega-lookup.mjs');
  async function render(tab, en, detail = '', component = 'MegaGuideView') {
    const t = (zh, english) => en ? english : zh;
    const stubs = {
      vitepress: { withBase: url => '/site' + url },
      '../../data/mega-guide.json': guide,
      '../utils/quickDex': { openQuickDex() {} },
      '../utils/pageContext': { megaTab: ref(tab), megaDetail: ref(detail), casinoTab: ref('pachi') },
      '../utils/chapterRaidSchedule': { isChapterRaidOpen: () => false },
      '../utils/legendaryRaidSchedule': await import('../docs/.vitepress/theme/utils/legendaryRaidSchedule.ts'),
      '../utils/ja-guide.locale.mjs': { guideJa: s => s, kana: s => s },
      '../utils/typeColor': { getTypeTextColor: () => 'black' },
      '../utils/sprite': { pokemonSpriteUrl: id => '/' + id, shinySpriteUrl: id => '/shiny/' + id },
      '../utils/i18n': { useLocale: () => ({ t, isEn: ref(en), localePath: path => en ? '/en' + path : path,
        typeName: key => key, tf: (zh, english, data) => t(zh, english).replace(/\{(\w+)\}/g, (_, k) => data[k]) }) },
      './PokemonSlot.vue': { props: ['id', 'name'], render() { return h('span', { 'data-mon': this.id }, this.name); } }
    };
    for (const [name, code] of components) {
      const mod = { exports: {} };
      new Function('require', 'module', code)(id => stubs[id] ?? require(id), mod);
      stubs['./' + name + '.vue'] = mod.exports.default;
    }
    if (tab === 'lookup' && !detail) {
      for (const form of guide.forms) {
        const stone = guide.stones.find(s => s.megaId === form.id);
        const raid = guide.legendRaids.find(r => r.foeId === form.id);
        for (const shiny of [false, true]) {
          const html = await renderToString(createSSRApp(stubs['./MegaFormResult.vue'], {
            form, stone, raid, shiny, openNow: false, accent: 'blue',
            routes: stone ? farmRoutes(stone, { category: 'all', phase: 'all', weather: 'all', shiny }) : []
          }));
          const name = t(form.nameZh, form.nameEn);
          assert.ok(html.includes(name), name);
          assert.ok(html.includes('src="' + (shiny ? '/shiny/' : '/') + form.id + '"'), name);
          assert.doesNotMatch(html, /undefined|NaN/);
          assert.match(html, /aria-haspopup="dialog"/);
          assert.doesNotMatch(html, /<details|<select|[0-9]%|概率|保底|[Pp]ity|[Cc]hance/);
          if (stone) {
            if (stone.categories.includes('story')) assert.equal(html.includes(t(stone.normalSourcesZh[0], stone.normalSourcesEn[0])), !shiny);
            assert.ok(html.includes(t(stone.stoneZh, stone.stoneEn)), name);
            for (const location of stone.wildLocations) assert.ok(html.includes(t(location.zh, location.en)), name);
          } else {
            assert.ok(html.includes(t(raid.zoneZh, raid.zoneEn)) && html.includes(t('无需超级石', 'No stone needed')), name);
          }
        }
      }
    }
    return renderToString(createSSRApp(stubs['./' + component + '.vue']));
  }
  for (const en of [false, true]) {
    const raids = await render('raids', en);
    const rulesPage = await render('rules', en);
    const lookup = await render('lookup', en);
    assert.equal(lookup.match(/id="mega-pick-/g).length, 50);
    for (const form of guide.forms) assert.ok(lookup.includes('id="mega-pick-' + form.id + '"'));
    assert.doesNotMatch(lookup, /<details|[0-9]%|概率|保底|[Pp]ity|[Cc]hance|sec-form-diffs|sec-stone-cost/);
    assert.equal(lookup.match(/aria-haspopup="dialog"/g).length, 50);
    for (const id of ['sec-lookup', 'sec-stone-finder', 'sec-stone-list']) assert.ok(lookup.includes('id="' + id + '"'));
    assert.ok(lookup.includes('id="sec-stone-hints"'));
    assert.ok(lookup.includes(en ? 'Open Supreme Geodes · Floors' : '开启至尊晶洞 · 查看楼层'));
    assert.ok(!(lookup + rulesPage).includes('/guide/underground#sec-geode-shop'));
    assert.ok(lookup.includes('/reference/casino#sec-coin-pusher'));
    const casino = await render('rules', en, '', 'CasinoGuideView');
    const geodes = await render('rules', en, 'sec-geode-shop');
    assert.ok(casino.includes('id="sec-coin-pusher"'));
    assert.ok(casino.includes((target ? 33670 : 33330).toLocaleString('en-US')));
    assert.ok(geodes.includes('id="sec-geode-shop"'));
    for (const { band } of guide.mechanics.geode4Bands) assert.ok(geodes.includes(band));
    assert.equal(lookup.match(/data-stone="/g).length, 42);
    for (const stone of guide.stones) {
      assert.ok(lookup.includes('data-stone="' + stone.key + '"'));
      if (stone.pickup) {
        assert.ok(lookup.includes(en ? stone.pickup.placeEn : stone.pickup.placeZh));
        assert.ok(!lookup.includes((en ? stone.normalSourcesEn : stone.normalSourcesZh)[0]));
      }
    }
    assert.equal(rulesPage.match(/<section /g).length, 4);
    for (const id of ['sec-unlock', 'sec-lifecycle', 'sec-modes', 'sec-rank-table', 'sec-gem-sources']) {
      assert.ok(rulesPage.includes('id="' + id + '"'));
    }
    assert.ok(rulesPage.includes(en ? 'Release is permanent' : '放生不可撤销'));
    assert.equal(rulesPage.match(/<table /g).length, 1);
    const pages = {};
    for (const id of ['sec-stone-cost', 'sec-form-diffs', 'sec-frames', 'sec-changelog', 'sec-mode-list',
      'sec-multi-farm', 'sec-chapter-raids']) {
      const tab = ['sec-multi-farm', 'sec-chapter-raids'].includes(id) ? 'lookup' : 'rules';
      const html = await render(tab, en, id);
      assert.ok(html.includes('id="' + id + '"'), id);
      assert.ok(!(rulesPage + lookup + raids).includes('id="' + id + '"'), id);
      assert.doesNotMatch(html, /id="sec-unlock"|id="sec-stone-list"/);
      pages[id] = html;
    }
    for (const id of ['sec-looks', 'sec-cutscenes', 'sec-dex']) {
      assert.ok(pages['sec-frames'].includes('id="' + id + '"'));
    }
    const costs = pages['sec-stone-cost'];
    const all = raids + lookup + rulesPage + Object.values(pages).join('');
    assert.ok(rulesPage.includes(en ? 'share 1 Mega slot' : '共用 1 个 Mega 名额'));
    assert.ok(pages['sec-mode-list'].includes(en ? 'borrow up to 4' : '最多借 4 只'));
    assert.ok(pages['sec-mode-list'].includes(en ? 'Daily trainers fill' : '由当日训练家补齐'));
    assert.ok(pages['sec-chapter-raids'].includes(en ? 'up to 1 loan' : '最多借 1 只'));
    assert.ok(pages['sec-chapter-raids'].includes(en ? 'Rowap Berry' : '雾莲果'));
    assert.match(pages['sec-multi-farm'], en ? /Hordes roll once per foe.*first stone/ : /群战胜利后按敌人数逐次判定，首次出石即停止/);
    if (johtoIndoor) {
      for (const [id, types] of [[71501, ['flying', 'fairy']], [71502, ['bug', 'ghost']]]) {
        const row = raids.split('id="legend-' + id + '"')[1].split('</tr>')[0];
        assert.ok(row.includes(en ? 'Psychic Terrain' : '精神场地'));
        assert.match(row, /psychic ×1\.1/);
        for (const type of types) assert.ok(row.includes(type + ' ×0.75'));
        assert.equal(row.match(/×0\.75/g).length, 2);
      }
    }
    assert.doesNotMatch(all, /不占己方名额|uses a separate slot|do not count against your limit/);
    assert.doesNotMatch(all, /八周|8 周轮换|预测日期|eight-week|predicted date|2026-12-15|undefined/i);
    assert.doesNotMatch(all, /NaN/);
    assert.ok(pages['sec-mode-list'].includes(en ? (separate ? 'Megas share' : 'separate candy family') : (separate ? '按本体归入家族' : '糖果家族与基础种分离')));
    assert.ok(raids.includes(en ? 'in-game event page' : '游戏内活动页'));
    assert.ok(raids.includes(en ? (separate ? 'separate capture battle' : 'beat Elite I again') : (separate ? '独立捕获战' : '重新击败精英 I')));
    const lists = raids.split('class="mega-official-list"').slice(1);
    assert.equal(lists.length, 8);
    for (const [i, boss] of guide.legendRaids.entries()) {
      assert.ok(raids.includes('id="legend-' + boss.foeId + '"'));
      const list = lists[i].split('</div>')[0];
      assert.deepEqual(Array.from(list.matchAll(/data-mon="(\d+)"/g), m => +m[1]), plain(g.MegaRaid.tips(boss.foeId)));
      for (const mon of boss.officialTips) assert.ok(list.includes(en ? mon.nameEn : mon.nameZh));
    }
    assert.ok(costs.includes(target ? '40.06' : '37.60'));
    assert.ok(costs.includes(target ? '24.87' : '23.91'));
    // The two chapter raid curves now live with the wild, geode and pickup tables.
    assert.equal(costs.split('class="pc-table-wrap mega-curve"').length - 1, target ? 7 : 3);
    for (const mean of ['28.73', '49.74', '68.81', '8.06']) assert.equal(costs.includes(mean), target, mean);
    assert.equal(costs.includes(en ? 'rolls independently, with no pity' : '野生击败独立判定，没有保底'), !target);
  }
});

test('两页组件离线编译，旧团战和推币文案不再出现', async () => {
  const { parse, compileScript, compileTemplate } = await import('vue/compiler-sfc');
  for (const filename of ['MegaGuideView.vue', 'CasinoGuideView.vue', 'SupremeGeodeGuide.vue']) {
    const source = readFileSync(new URL(`../docs/.vitepress/theme/components/${filename}`, import.meta.url), 'utf8');
    const { descriptor, errors } = parse(source, { filename });
    assert.deepEqual(errors, []);
    const script = compileScript(descriptor, { id: filename });
    const result = compileTemplate({ source: descriptor.template.content, filename, id: filename,
      compilerOptions: { bindingMetadata: script.bindings } });
    assert.deepEqual(result.errors, []);
    assert.doesNotMatch(source, /2,000(?:th eligible| 次合资格)|取回超级石|2\.7%|0\.3%|b\.previewDate/);
  }
});

function scenario(unlocked, run) {
  const state = { ...g.Game.S, adv: { unlocked }, stats: { battles: 30 }, mega: { g: {}, s: {}, r: {} } };
  g.Game.sandbox(state, () => run(state));
}

test('六处定点检查队伍、间隔、待拾取及补色', t => {
  t.mock.method(g.Game, 'fixedRoll', () => 0);
  for (const spot of g.Mega.SPOTS) scenario(g.STORY.CHAPTERS.length, state => {
    const key = spot.gem;
    const [region, name] = spot.at.split(':');
    const check = (team = spot.team) => g.Mega.spot(name, region, new Set([spot.when]), team);
    assert.equal(g.Game.regionDone('kalos'), true);
    for (const id of spot.team) assert.equal(check(spot.team.filter(x => x !== id)), null);
    assert.equal(state.mega.q?.[key], undefined);
    state.mega.g[key] = [0,1];
    state.mega.qb = { [key]: 16 };
    assert.equal(check(), null);
    assert.equal(state.mega.q?.[key], undefined);
    state.stats.battles++;
    const index = 30;
    state.mega.q = { [key]: index };
    assert.deepEqual(plain(check()), { key, shiny: true });
    state.stats.battles += 15;
    assert.equal(check(), null);
    assert.equal(state.mega.q[key], index + 1);
    assert.deepEqual(plain(g.Mega.take(key)), { key, shiny: true });
    assert.equal(check(), null);
    assert.equal(state.mega.q[key], index + 1);
  });
});

test('赫拉克罗斯：未通关、非指定地点和夜间不触发掉石判定', () => {
  const defeat = (name, phase) => g.Mega.drop(214, name, 'johto', new Set([phase]));
  scenario(0, state => {
    defeat('Route 33', 'day');
    assert.equal(state.mega.n?.heracronite, undefined);
  });
  scenario(g.STORY.CHAPTERS.length, state => {
    defeat('Route 42', 'night');
    defeat('Safari des Amis', 'day');
    assert.equal(state.mega.n?.heracronite, undefined);
    defeat('Route 33', 'day');
    defeat('Route 42', 'day');
    assert.equal(state.mega.n.heracronite, 2);
  });
});

test('已解锁的章节仅在指定节点同步小时天气', async () => {
  const { isChapterRaidOpen } = await import('../docs/.vitepress/theme/utils/chapterRaidSchedule.ts');
  for (const raid of rules.chapterRaids.filter(r => r.weather)) {
    const node = { ch: raid.chapter - 1, name: raid.battleAt };
    scenario(0, () => {
      assert.equal(g.MegaChapters.calm(node, raid.weather), raid.weather);
      assert.equal(g.MegaChapters.weatherAt(node, 500000), null);
    });
    scenario(g.STORY.CHAPTERS.length, () => {
      const other = { ...node, name: 'other' };
      assert.equal(g.MegaChapters.calm(other, raid.weather), raid.weather);
      for (let slot = 500000; slot < 500168; slot++) {
        const expected = isChapterRaidOpen(raid.key, slot, raid.threshold, raid.naturalWeather) ? raid.weather : null;
        assert.equal(g.MegaChapters.weatherAt(other, slot), null);
        for (const name of [raid.battleAt, ...raid.weatherOnlyAt]) {
          assert.equal(g.MegaChapters.weatherAt({ ...node, name }, slot), expected, `${raid.key}/${name}/${slot}`);
        }
      }
    });
  }
});

test('Wild and Supreme geode curves use eligible rolls, never a specific candidate or color', () => {
  const sources = Object.values(rules.sourcesByKey).flat();
  const wild = sources.filter(s => s.channel === 'wild');
  const geodes = sources.filter(s => s.channel === 'geode');
  assert.equal(wild.length, 16);
  assert.equal(geodes.length, 3);
  if (!target) {
    assert.equal(rules.wildPity, null);
    assert.equal(rules.geodePity, null);
    for (const source of [...wild, ...geodes]) assert.equal(source.pity, undefined);
    return;
  }
  for (const [base, after, cap, mean] of [[.03,49,243,'28.73'], [.015,74,271,'49.74'], [.01,99,297,'68.81']]) {
    verifyCurve(rules.wildPity[base], 'defeat', after, .005, cap, mean,
      [[after,base], [after+1,base+.005], [cap-1,.995], [cap,1]]);
  }
  verifyCurve(rules.geodePity, 'open', 9, .025, 45, '8.06', [[9,.1],[10,.125],[11,.15],[44,.975],[45,1]]);
  for (const source of [...wild, ...geodes]) {
    const isWild = source.channel === 'wild';
    const { rows, ...summary } = isWild ? rules.wildPity[source.rate] : rules.geodePity;
    assert.deepEqual(source.pity, summary);
    assert.equal(source.counterKey, isWild ? source.tag : 'stoneDry');
    assert.equal(source.resetOn, 'drop');
    assert.equal(source.migration.zeroIfAnyCandidateOwned, true);
  }
  assert.deepEqual(wild.filter(s => s.counterKey === 'charizardite').map(s => s.stoneKey).sort(),
    ['charizardite-x','charizardite-y']);
  for (const drop of g.Mega.DROPS) {
    const key = drop.tag || drop.gem;
    scenario(g.STORY.CHAPTERS.length, ({ mega }) => {
      mega.nd = {};
      for (const { defeat, rate } of rules.wildPity[drop.rate].rows) {
        mega.nd[key] = defeat - 1;
        assert.equal(g.Mega.dropChance(drop), rate, `${key} ${defeat}`);
      }
    });
  }
});

test('Spot checks are separated by battles, not multiplied by the first cooldown', () => {
  const p = rules.spotPity;
  assert.deepEqual(extractSpotPity(app, g.Mega), p);
  assert.equal(p.guaranteedAdditionalBattles, target ? 3465 : 3405);
  assert.equal(p.expectedAdditionalBattles, (p.expectedChecks - 1) * 15);
  assert.equal(megaPityCost(p, p.guarantee - 1).guaranteedAdditionalBattles, 0);
  assert.throws(() => megaPityCost(p, -1), RangeError);
  assert.throws(() => megaPityCost(p, 1, 0), RangeError);
  if (target) for (const { gem } of g.Mega.SPOTS) scenario(g.STORY.CHAPTERS.length, ({ mega }) => {
    mega.qd = {};
    for (const { check, rate } of p.rows) {
      mega.qd[gem] = check - 1;
      assert.equal(g.Mega.spotChance(gem), rate);
    }
  });
});

test('Paris Tuesday boundary follows the engine in winter and summer', () => {
  for (const [time, date] of [['2026-12-14T23:00:00Z','2026-12-15'], ['2026-07-13T22:00:00Z','2026-07-14']]) {
    const start = Date.parse(time);
    assert.equal(g.MegaRaid.today(start - 1), false);
    assert.equal(g.MegaRaid.today(start), true);
    assert.equal(g.MegaRaid.weekKey(start), date);
    assert.equal(g.MegaRaid.today(start + 86400000), false);
  }
});
