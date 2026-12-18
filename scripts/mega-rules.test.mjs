import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEngine } from '../../sim/core/engine.mjs';
import { buildMegaGuide } from './build-mega-guide.mjs';
import { buildMegaRules, readMegaApp, extractCoinPusher, extractSpotPity, extractNormalCapture,
  advanceCoinPusher, chapterDry, stoneColor } from './mega-rules.mjs';

const app = readMegaApp();
const { g } = await createEngine({ autoUpdate: false });
g.Game.load();
const rules = buildMegaRules(g, { appSrc: app });
const sources = key => rules.sourcesByKey[key];
const plain = obj => JSON.parse(JSON.stringify(obj));

test('胡地石：普通天降优先，只有有效投币达到阈值才入盘', () => {
  const p = rules.coinPusher;
  assert.deepEqual([p.cost, p.skyEvery, p.eligibleThreshold, p.awardOn], [10, 100, 3300, 'prizeSlot']);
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

test('定点递增和精英 I 投球分支缺失、重复或改变时停止提取', () => {
  const changed = app.replace('{FROM:30,STEP:.005}', '{FROM:30,STEP:.01}');
  assert.throws(() => extractSpotPity(changed, g.Mega), /spot pity/);
  assert.throws(() => extractSpotPity(app + app, g.Mega), /spot pity/);
  assert.throws(() => extractNormalCapture(app.replaceAll('.stats.throws++', '.stats.throws+=2'), g.CONFIG), /Elite capture/);
  assert.throws(() => extractNormalCapture(app, { ...g.CONFIG, MEGA_RAID: { REWARDS: { 1: 'gem' } } }), /Elite capture/);
});

function verifyCurve(curve, field, after, step, cap, mean, points) {
  const { rows } = curve;
  assert.deepEqual([curve.after, curve.step, curve.guarantee, rows.length], [after, step, cap, cap]);
  const expected = field === 'check' ? curve.expectedChecks : curve.expectedWins;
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
}

test('六颗定点石按石计数，共用逐次概率表', () => {
  const { rows, ...pity } = rules.spotPity;
  verifyCurve(rules.spotPity, 'check', 30, .005, 228, '37.60',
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
    verifyCurve(pity.normal, 'win', 30, .01, 127, '23.91', [[30,.03],[31,.04],[32,.05],[79,.52],[126,.99],[127,1]]);
    verifyCurve(pity.shiny, 'win', 5, .01, 102, '13.15', [[5,.03],[6,.04],[7,.05],[15,.13],[101,.99],[102,1]]);
    for (const [color, field] of [['normal', 'n'], ['shiny', 's']]) {
      for (const { win, rate } of pity[color].rows) {
        g.Game.S.mega = { g: {}, s: {}, r: {}, dry: { [key]: { n: 0, s: 0, [field]: win - 1 } } };
        assert.equal(rate, g.MegaChapters.gemChance(key, color === 'shiny'));
      }
    }
    for (const [r, n, s] of [[0,.03,.03], [9,.03,.03], [10,.03,.03], [30,.04,.03], [50,.24,.04], [1200,1,1]]) {
      g.Game.S.mega = { g: {}, s: {}, r: { [key]: r } };
      const dry = chapterDry(raid, r);
      for (const [shiny, value] of [[false, n], [true, s]]) {
        assert.ok(Math.abs(g.MegaChapters.gemChance(key, shiny) - value) < 1e-10);
      }
      assert.deepEqual(plain(g.Game.S.mega.dry[key]), dry);
      assert.deepEqual(dry, { n: r, s: Math.floor(r / 10) });
      assert.deepEqual(chapterDry(raid, 99, dry), dry);
    }
    for (const dry of [{ n: 0, s: 5 }, { n: 30, s: 0 }]) {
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

test('仅内存生成：42 石、84 色槽、50 形态、7 组同图、8 只传说首领', async () => {
  const data = await buildMegaGuide({ write: false });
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
  assert.ok(data.legendRaids.every(raid => !Object.hasOwn(raid, 'previewDate')));
  assert.ok(!Object.hasOwn(data.mechanics, 'firstRaidDate'));
  assert.deepEqual(Object.values(data.mechanics.legendRewards), ['capture','gem','frame','gem','gem']);
  assert.deepEqual(data.mechanics.normalCapture, { tier: 1, ballsPerWin: 1, rate: .01, retryTier: 1 });
  assert.match(data.mechanics.normalCaptureZh, /精英 I 可投 1 球.*1%.*再胜精英 I.*成功捕获.*解锁精英 II/);
  assert.match(data.mechanics.normalCaptureEn, /Elite I win.*1 throw.*1%.*Elite I again.*successful catch.*Elite II/);
  assert.match(data.mechanics.migrationZh, /10%.*向下取整.*使用中.*原色/);
  assert.match(data.mechanics.migrationEn, /10%.*rounded down.*in use.*keep their color/);
  assert.deepEqual(data.mechanics.spotPity, rules.spotPity);
  for (const s of data.stones.filter(s => s.categories.includes('spot'))) {
    for (const color of ['normal', 'shiny']) {
      assert.match(s[`${color}SourcesZh`].join(' '), /15 场战斗.*30 次.*1%.*31 次.*0\.5 个百分点.*37\.60 次.*228 次.*出现时清零/);
      assert.match(s[`${color}SourcesEn`].join(' '), /15 battles.*30 checks.*1%.*0\.5 percentage points.*31.*37\.60 checks.*228.*resets on spawn/);
    }
  }
  for (const raid of data.chapterRaids.filter(r => r.pity)) {
    const stone = data.stones.find(s => s.key === raid.key);
    for (const lang of ['Zh', 'En']) {
      assert.match(stone[`normalSources${lang}`].join(' '), /23\.91.*127/);
      assert.match(stone[`shinySources${lang}`].join(' '), /13\.15.*102/);
    }
  }
  assert.equal(data.forms.length, 50);
  for (const f of data.forms) {
    assert.equal(f.shinyRegion, g.Game.shinyRegion(f.baseId));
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

test('两页组件离线编译，旧团战和推币文案不再出现', async () => {
  const { parse, compileScript, compileTemplate } = await import('vue/compiler-sfc');
  for (const filename of ['MegaGuideView.vue', 'CasinoGuideView.vue']) {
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
        const expected = isChapterRaidOpen(raid.key, slot, raid.threshold) ? raid.weather : null;
        assert.equal(g.MegaChapters.weatherAt(other, slot), null);
        for (const name of [raid.battleAt, ...raid.weatherOnlyAt]) {
          assert.equal(g.MegaChapters.weatherAt({ ...node, name }, slot), expected, `${raid.key}/${name}/${slot}`);
        }
      }
    });
  }
});
