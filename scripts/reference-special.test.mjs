import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createEngine } from '../../sim/core/engine.mjs';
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

const { worldTrade, tradeHistory, specialNotes, questTrades, patternRegions, worldForms, worldTradePatterns, wantedPatterns, raidOnly } = special;
const bytes = readFileSync(new URL('../../cache/app.js', import.meta.url));
const sha256 = createHash('sha256').update(bytes).digest('hex');
assert.equal(sha256, worldTrade.sha256, '目标包指纹已变更，停止引擎核查');
const { g, manifest } = await createEngine({ autoUpdate: false });
const allIds = [...special.deoxysForms, ...special.genesectDrives, ...questTrades].map(row => row.id).concat([649, 490, 716, 717, 718]);

test('交换规则只接受目标构建，逐项核对 WORLD_TRADE 和历史版本', () => {
  assert.equal(g.CONFIG.VERSION, '0.6.245');
  assert.equal(manifest.build, '293b5bb7e4');
  special.checkTradeSource({ sourceVersion: g.CONFIG.VERSION, build: manifest.build, sha256 });
  special.validateTradeEngine(g);
  const c = g.CONFIG.WORLD_TRADE;
  const keys = ['PER_SPECIES', 'PER_MAX', 'LIFE', 'LIFE_MAX', 'HELD', 'BOARD_SHINY', 'MYSTERY_SHARE', 'OFFERS', 'WISH_MAX', 'WISH_RATE'];
  assert.deepEqual(keys.map(k => c[k]), [2, 8, 30, 90, 0.1, 0.2, 0.02, 3, 5, 0.032]);
  for (const key of keys) {
    const CONFIG = { VERSION: g.CONFIG.VERSION, WORLD_TRADE: { ...c, [key]: -1 } };
    assert.throws(() => special.validateTradeEngine({ CONFIG }), new RegExp(`WORLD_TRADE\\.${key}`));
  }
  assert.deepEqual(tradeHistory.map(r => r.sourceVersion), ['0.6.241', '0.6.24']);
  for (const stale of [null, ...tradeHistory, { ...worldTrade, sha256: 'bad' }, { ...worldTrade, build: 'other' }]) {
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
  assert.deepEqual([...zone.forms].map(id => g.LegendZones.chromaStage(386, id)), [1, 2, 3, 1]);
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
    for (const [curve, after, guarantee, mean] of [[pity.normal, 30, 127, '23.91'], [pity.shiny, 5, 102, '13.15']]) {
      assert.deepEqual([curve.after, curve.step, curve.guarantee, curve.expectedWins.toFixed(2)], [after, 0.01, guarantee, mean]);
    }
  }
  const spots = spotSources(megaGuide);
  assert.equal(spots.length, 6);
  for (const { rate, gap, pity } of spots) {
    assert.ok(pity, '定点来源缺少 pity');
    assert.deepEqual([rate, gap, pity.after, pity.step, pity.guarantee, pity.expectedChecks.toFixed(2)], [0.01, 15, 30, 0.005, 228, '37.60']);
  }
  assert.equal(megaGuide.legendRaids.length, 8);
  assert.equal(g.CONFIG.MEGA_RAID.REWARDS[1], 'capture');
  assert.deepEqual(megaGuide.mechanics.normalCapture, { tier: 1, ballsPerWin: 1, rate: g.CONFIG.ELITE.CHROMA.CATCH, retryTier: 1 });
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
      [718, 'col-kalos-zygarde-cells', '5%'], [490, 'col-manaphy', '70%'],
      [612, 'col-axew', '10%'], [637, 'col-larvesta', '637'], [47903, 'col-rotom', '47903'],
      [378, 'riddle-regice', '120'], [703, 'col-kalos-horde-carbink', '2.5%'],
      [74481, 'col-kalos-mega-encounters', '23.91'],
      ...megaGuide.legendRaids.map(raid => [raid.foeId, 'col-kalos-mega-encounters', '13.15'])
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
    for (const record of [worldTrade, ...tradeHistory]) assert.ok(html.includes(record.sha256));
    const steps = html.split('class="sc-steps"')[1].split('</ol>')[0];
    for (const marker of ['3.2%', '25%', '0.2', '10%', '2%', '0.6.245', en ? 'Paris' : '巴黎']) assert.ok(steps.includes(marker), marker);
    assert.doesNotMatch(steps, /0\.6\.241|0\.6\.24(?!5)|0\.64%/);
    assert.match(steps, en ? /successful roll may still yield no valid offer/ : /通过后也可能无法生成有效报价/);
    assert.match(steps, en ? /Regular offers can also include/ : /普通报价也可能包含/);
    location.href = 'https://example.invalid/reference/secrets?id=66604#col-kalos-vivillon-goodra';
    const patterns = await renderToString(createSSRApp(component));
    for (const marker of ['#66604', '#66613', en ? '18 regular patterns' : '18 种常规花纹', en ? 'Wanted Species' : '想要的物种', en ? 'even after registration' : '登记后也不能点选']) {
      assert.ok(patterns.includes(marker), marker);
    }
    location.href = 'https://example.invalid/reference/secrets?id=718#col-kalos-zygarde-cells';
    const cells = await renderToString(createSSRApp(component));
    assert.ok(cells.includes(en ? 'Local simulation (0.6.24)' : '0.6.24 本地模拟'));
  }
});

test('中英文区分章节胜场、定点判定、野生击败、传说胜利与捕获', async () => {
  const location = { href: 'https://example.invalid/reference/secrets#col-kalos-mega-encounters' };
  // Keep the render fixture independent of the on-disk contract checked above.
  const guide = structuredClone(megaGuide);
  const src = bytes.toString('utf8');
  guide.mechanics.normalCapture = extractNormalCapture(src, g.CONFIG);
  const { after, step, guarantee, expectedChecks } = extractSpotPity(src, g.Mega);
  for (const spot of spotSources(guide)) spot.pity = { after, step, guarantee, expectedChecks };
  for (const en of [false, true]) {
    const html = await renderToString(createSSRApp(compileView(en, location, guide)));
    const steps = html.split('class="sc-steps"')[1].split('</ol>')[0];
    const markers = en
      ? ['23.91 wins', 'win 127', '13.15 wins', 'win 102', '15 battles', '0.5 percentage points', '37.60 eligible checks', 'check 228', 'when the pickup appears', 'each eligible defeat', 'client prediction', '1 throw with a 1% chance', 'Defeat Elite I again', 'unlocks Elite II', 'separate Shiny capture battle']
      : ['23.91 胜', '第 127 胜', '13.15 胜', '第 102 胜', '15 场战斗', '0.5 个百分点', '37.60 次有效判定', '第 228 次', '出现时立即清零', '符合条件的击败', '客户端预测', '可投 1 球', '捕获率为 1%', '重新击败精英 I', '解锁精英 II', '独立的异色捕获战'];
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
    assert.ok(html.includes(en ? 'Mystery Shinies' : '神秘异色'));
  }
});
