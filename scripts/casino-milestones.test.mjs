import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { createEngine } from '../../sim/core/engine.mjs';
import { buildCasinoMilestones } from './casino-milestones.mjs';
import { verifyReferenceBuild } from './reference-build.mjs';

const appSrc = readFileSync(new URL('../../cache/app.js', import.meta.url), 'utf8');
const { version, build } = verifyReferenceBuild(appSrc);
const { g, manifest } = await createEngine({ autoUpdate: false });
assert.equal(manifest.build, build);
assert.equal(g.BUILD, build);
assert.equal(g.CONFIG.VERSION, version);
const rate = 123.45678;
const tiers = buildCasinoMilestones(g, appSrc, rate);

test('five per-tier costs, bilingual rewards and region gates', () => {
  assert.deepEqual(tiers, [
    [25000, 137, '多边兽', 'Porygon', 'kanto', 'league', '通关关都联盟后解锁', 'Clear the Kanto League'],
    [50000, 233, '多边兽２型', 'Porygon2', 'kanto', 'league', '通关关都联盟后解锁', 'Clear the Kanto League'],
    [100000, 474, '多边兽乙型', 'Porygon-Z', 'sinnoh', 'reach', '到达神奥后解锁', 'Reach Sinnoh'],
    [150000, 556, '沙铃仙人掌', 'Maractus', 'unova', 'reach', '到达合众后解锁', 'Reach Unova'],
    [200000, 707, '钥圈儿', 'Klefki', 'kalos', 'reach', '到达卡洛斯后解锁', 'Reach Kalos']
  ].map(([at, id, nameZh, nameEn, unlockRegion, unlockKind, unlock, unlockEn]) => ({
    at, id, nameZh, nameEn, unlock, unlockEn, unlockRegion, unlockKind, estGold: Math.round(at * rate)
  })));
  const [, gate, owner] = unique(/,([\w$]+)=\(\)=>([\w$]+)\.regionDone\("kanto"\);function /g);
  assert.equal(owner, game);
  const [, checked, cost, stake] = unique(/\.unlock\(\),!([\w$]+)\(\)\)return!1;[\w$]+\(\);const ([\w$]+)=[\w$]+\[([\w$]+)\];if\([\w$]+\(\)-[\w$]+<\2\)return /g);
  assert.deepEqual([checked, cost, stake], [gate, arg, balls]);
  const [, maker, id] = unique(/([\w$]+)\.makeMon\(([\w$]+),Math\.max\(\.\.\.[\w$]+\.prizes\.map\(([\w$]+)=>\3\.level\)\),\{shiny:!0\}\)/g);
  assert.deepEqual([maker, id], [game, arg]);
});

test('rejects a different build, missing translations and invalid estimates', () => {
  const changed = appSrc.replace('2e5,id:707', '2e5,id:708');
  assert.throws(() => buildCasinoMilestones(g, changed, rate), /Unknown reference build: SHA-256/);
  const other = { CONFIG: { VERSION: version === '0.6.247' ? '0.6.245' : '0.6.247' } };
  assert.throws(() => buildCasinoMilestones(other, appSrc, rate), /Reference version mismatch/);
  assert.throws(() => buildCasinoMilestones({ CONFIG: {} }, appSrc, rate), /missing engine version/);
  assert.throws(() => buildCasinoMilestones({ CONFIG: g.CONFIG }, appSrc, rate), /missing engine build/);
  assert.throws(() => buildCasinoMilestones({ CONFIG: g.CONFIG, BUILD: 'other' }, appSrc, rate), /Reference build mismatch/);
  const { CONFIG, BUILD, STORY, I18N, I18N_DATA, POKEDEX } = g;
  const data = { CONFIG, BUILD, STORY, I18N, I18N_DATA, POKEDEX };
  const untranslated = { 'zh-Hans': I18N_DATA['zh-Hans'], en: { pokemon: {} } };
  assert.throws(() => buildCasinoMilestones({ ...data, I18N_DATA: untranslated }, appSrc, rate), /reward: #137/);
  assert.throws(() => buildCasinoMilestones({ ...data, I18N: { 'zh-Hans': I18N['zh-Hans'], en: {} } }, appSrc, rate), /region: kanto/);
  assert.throws(() => buildCasinoMilestones(g, appSrc, NaN), /goldPerCoin/);
});

// 只运行上面已验过指纹的原版档位、旧存档换算和发奖判定，不运行投球或界面代码。
function unique(pattern) {
  const matches = [...appSrc.matchAll(pattern)];
  assert.equal(matches.length, 1, 'Missing or ambiguous Pachinko fragment: ' + pattern);
  return matches[0];
}

// 按调用关系提取变量，保留原版地区判断、存档迁移、累计消费和发奖循环。
const [table, progress, story, game] = unique(/[\w$]+=\[\{at:25e3,id:137\}[^\]]+\],([\w$]+)=[\w$]+=>[\w$]+\.kFrom!=null\?5:[^;]+?([\w$]+)\.STORY\.firstChapterOf\([^;]+;return [\w$]+>=0&&\(([\w$]+)\.S\.adv\?\.unlocked\?\?0\)>=[\w$]+\}[^;]+?(?=,[\w$]+=\(\)=>!!\3\.regionDone\("kalos"\))/g);
const [migration, open] = unique(/const ([\w$]+)=[\w$]+=>[\w$]+\.kFrom!=null\|\|.{1,1000}?\.filter\(([\w$]+)=>![\w$]+\.has\(\2\)\)\}(?=;function )/g);
const [, arg, markers, , getStats, store, balls, paid] = unique(/\.coinOut\(([\w$]+)\);(const ([\w$]+)=([\w$]+)\(\);([\w$]+)\(\)\.zFrom==null[^;]+?,)\3\.balls\+=([\w$]+),(\3\.paid\+=\1;)/g);
const [payout, , wallet, rewards, count, remainingFn] = unique(/const ([\w$]+)=([\w$]+)\(\),([\w$]+)=\[\],[\w$]+=([\w$]+)\(\1\),[\w$]+=([\w$]+)\(\1,[\w$]+\),.{1,600}?return [\w$]+\.length\|\|\(\1\.gauge=0\),(?=\3\.forEach\(\()/g);
assert.equal(wallet, store);
assert.equal(count, progress);
const settlement = new Script(`
  const ${store} = () => save, ${getStats} = () => save.n;
  const ${table};
  ${migration};
  function spend(${arg}) {
    ${markers}${paid}
    ${payout}${rewards}.map(r => r.id);
  }
  const count = ${open}(save);
  const remaining = ${remainingFn}(save, count);
  const rewards = coins ? spend(coins) : [];
  ({ count, remaining, rewards })
`);

function check(save, unlocked, coins = 0) {
  const result = settlement.runInNewContext({
    save, coins, [story]: { STORY: g.STORY }, [game]: { S: { adv: { unlocked } } }
  }, { timeout: 1000 });
  return structuredClone(result);
}

const chapter = region => g.STORY.firstChapterOf(region);

test('first chapters open tiers 3, 4 and 5; zero is a valid region marker', () => {
  for (const [region, field, count] of [['sinnoh', 'zFrom', 3], ['unova', 'mFrom', 4], ['kalos', 'kFrom', 5]]) {
    const save = { n: { paid: 0 }, got: [] };
    assert.equal(check(save, chapter(region) - 1).count, count - 1);
    assert.equal(check(save, chapter(region), 5).count, count);
    assert.equal(save[field], 0);
    assert.equal(check(save, chapter('johto')).count, count);
  }
});

test('overflow follows the next open tier across regions but cannot be banked for a locked tier', () => {
  const save = { n: { paid: 24995 }, got: [], stage: 0, gauge: 24995 };
  assert.deepEqual(check(save, chapter('johto'), 25).rewards, [137]);
  assert.equal(save.stage, 1);
  assert.equal(save.gauge, 20);
  assert.deepEqual(check(save, chapter('hoenn'), 5).rewards, []);
  assert.equal(save.gauge, 25);
  save.gauge = 49995;
  save.n.paid = 74995;
  assert.deepEqual(check(save, chapter('hoenn'), 25).rewards, [233]);
  assert.equal(save.gauge, 0);
  assert.deepEqual(check(save, chapter('hoenn'), 500).rewards, []);
  assert.equal(save.gauge, 0);
  check(save, chapter('sinnoh'), 5);
  assert.equal(save.zFrom, 75520);
  assert.equal(save.stage, 2);
  assert.equal(save.gauge, 5);
});

test('Klefki needs 200,000 in tier 5, not lifetime spend, and pays only once', () => {
  const save = { n: { paid: 524994 }, got: [0, 1, 2, 3], stage: 4, gauge: 199994 };
  assert.deepEqual(check(save, chapter('kalos'), 5).rewards, []);
  assert.equal(save.gauge, 199999);
  save.gauge = 199995;
  assert.deepEqual(check(save, chapter('kalos'), 5).rewards, [707]);
  assert.deepEqual([...save.got], [0, 1, 2, 3, 4]);
  assert.equal(save.gauge, 0);
  assert.deepEqual(check(save, chapter('kalos'), 500).rewards, []);
});

test('legacy saves recover claimed tiers from paid Coins and the recorded region boundaries', () => {
  const save = { n: { paid: 200000 }, stage: 0, gauge: 50000 };
  assert.deepEqual(check(save, chapter('kalos')).remaining, [2, 3, 4]);
  check(save, chapter('kalos'), 5);
  assert.equal(save.stage, 2);
  assert.equal(save.gauge, 5);
  const late = { n: { paid: 524995 }, zFrom: 75000, mFrom: 175000, kFrom: 325000, stage: 4, gauge: 199995 };
  assert.deepEqual(check(late, chapter('kalos')).remaining, [4]);
  assert.deepEqual(check(late, chapter('kalos'), 5).rewards, [707]);
});

test('six badge-gated shops retain 32 regular prizes including the 1,200-Coin Klefki', () => {
  const { casinos } = JSON.parse(readFileSync(new URL('../docs/.vitepress/data/casino.json', import.meta.url), 'utf8'));
  assert.deepEqual(casinos.map(c => [c.region, c.regionZh, c.regionEn, c.badgeZh, c.badgeEn]), [
    ['kanto', '关都', 'Kanto', '雷电徽章', 'Thunder'], ['johto', '城都', 'Johto', '标准徽章', 'Plain'],
    ['hoenn', '丰缘', 'Hoenn', '电力徽章', 'Dynamo'], ['sinnoh', '神奥', 'Sinnoh', '铺石徽章', 'Cobble'],
    ['unova', '合众', 'Unova', '伏特徽章', 'Bolt'], ['kalos', '卡洛斯', 'Kalos', '电压徽章', 'Voltage']
  ]);
  const prices = shop => Array.from(shop.prizes, p => [p.id, p.price]);
  assert.deepEqual(casinos.map(prices), Array.from(g.CONFIG.CASINOS, prices));
  const regular = casinos.flatMap(prices);
  assert.equal(regular.length, 32);
  assert.deepEqual(regular.filter(([id]) => id === 707), [[707, 1200]]);
});
