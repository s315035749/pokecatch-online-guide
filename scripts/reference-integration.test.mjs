import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEngine } from '../../sim/core/engine.mjs';
import { referenceFeatures, verifyReferenceBuild } from './reference-build.mjs';

const data = name => JSON.parse(readFileSync(new URL(`../docs/.vitepress/data/${name}.json`, import.meta.url), 'utf8'));
const { total, list, habitatQuests, dexRules } = data('pokedex-full');
const dex = new Map(list.map(p => [p.id, p]));
const mega = data('mega-guide');
const safari = data('friend-safari');
const honey = data('honey-tree');
const casino = data('casino');
const engine = await createEngine({ autoUpdate: false });
const { g } = engine;
const reference = verifyReferenceBuild(readFileSync(new URL('../../cache/app.js', import.meta.url)), engine.manifest);
const { build, version } = reference;
const { separateNormalCapture, pusherSkyEvery, tradeMarket, shinySystemOffers } = referenceFeatures(reference);
assert.equal(version, g.CONFIG.VERSION);
// Both 0.6.26 builds introduced the extended pity tables. Keep the expected
// generation independent of the generated guide and the trade mechanics.
const modern = !['293b5bb7e4', 'c3fc96bd86'].includes(build);
const hasPixiePlate = version !== '0.6.245';
const hasHolidayPikachu = ['d26d21e3d6', '85caf67db8', '3590dc75ba', 'e2057e16bb',
  '2211e63b0a', '89eb0ac82c', 'ab134b0fa7', 'facbf5cb7b', '8d943327fc'].includes(build);

if (tradeMarket) test('共享市场候选与本次生成的图鉴、原版评分和形态一致', async () => {
  const { buildTradeMarket } = await import('./build-trade-market.mjs');
  const { marketSnapshot } = await import('./reference-special.mjs');
  const market = marketSnapshot(build, reference.sha256);
  assert.deepEqual(buildTradeMarket(g, reference.sha256), market);
  assert.equal(market.species.length, 769);
  for (const [id, , , baseId] of market.species) assert.ok(dex.has(id) && dex.has(baseId), String(id));
});
g.Game.load();

test('item evolution times match the engine in both directions and both guide languages', () => {
  const tables = ['reference', 'en/reference'].map(dir =>
    readFileSync(new URL('../docs/' + dir + '/evolutions.md', import.meta.url), 'utf8').split(/\r?\n/));
  const timed = [];
  for (const [from, choices] of Object.entries(g.EVOLUTIONS)) {
    for (const { to, item } of choices) {
      if (!item) continue;
      const when = g.CONFIG.TIME_EVOLUTIONS[to];
      const edge = dex.get(+from).evoTo.find(e => e.id === to);
      const back = dex.get(to).evoFrom;
      assert.equal(back.id, +from);
      for (const [i, key] of ['cond', 'condEn'].entries()) {
        const time = when === 'day' ? ['白天', 'Daytime'] : ['夜晚', 'Nighttime'];
        const expected = when ? [time[i]] : [];
        const labels = s => s.match(/白天|夜晚|Daytime|Nighttime/g) ?? [];
        assert.deepEqual(labels(edge[key]), expected, from + ' → ' + to);
        assert.equal(edge[key], back[key]);
        if (when) {
          const row = tables[i].find(line => line.includes('(#' + from + ')') && line.includes('(#' + to + ')'));
          assert.ok(row, from + ' → ' + to);
          assert.deepEqual(labels(row), expected, row);
        }
      }
      if (when) timed.push(to);
    }
  }
  assert.deepEqual(timed.sort((a, b) => a - b), [113, 196, 197, 315, 358, 448, 461, 472]);
});

test('stone sources agree with both the dex and Mega.DROPS, independently of base encounters', () => {
  assert.equal(mega.build, engine.manifest.build);
  assert.equal(mega.gameVersion, g.CONFIG.VERSION);
  assert.equal(dex.size, g.POKEDEX.length);
  assert.equal(dex.size, hasHolidayPikachu ? 910 : hasPixiePlate ? 909 : 908);
  assert.equal(total, dex.size);
  assert.deepEqual(new Set(dex.keys()), new Set(g.POKEDEX.map(p => p.id)));
  assert.equal(mega.forms.length, 50);
  assert.equal(mega.stones.length, 42);
  for (const stone of mega.stones) {
    const p = dex.get(stone.megaId);
    assert.equal(p.megaInfo.stoneKey, stone.key);
    assert.deepEqual(p.megaInfo.sources, stone.sources);
    for (const lang of ['Zh', 'En']) {
      const descriptions = [...new Set([...stone[`normalSources${lang}`], ...stone[`shinySources${lang}`]])];
      descriptions.push(...stone.wildLocations.map(l => l[lang.toLowerCase()]));
      assert.deepEqual(p.megaInfo[`sources${lang}`], descriptions);
      assert.deepEqual(lang === 'Zh' ? p.habitats : p.habitatsEn, descriptions);
      assert.doesNotMatch(descriptions.join(' '), /重复色作废|duplicate color discarded|取回进化石|2,000 枚/);
    }
    const drops = g.Mega.DROPS.filter(d => [].concat(d.gem).includes(stone.key));
    const wild = stone.sources.filter(s => s.channel === 'wild');
    assert.equal(wild.length, drops.length);
    for (const [i, s] of wild.entries()) {
      const d = drops[i];
      assert.deepEqual(s.familyIds, [...d.fam]);
      assert.deepEqual(s.allowedAt, d.at ? [...d.at] : null);
      assert.equal(s.conditions.when, d.when ?? null);
      assert.equal(s.conditions.afterLeague, 'kalos');
      assert.equal(s.rate, d.rate);
      for (const l of s.locations) {
        assert.ok(!d.at || d.at.includes(l.name) || d.at.includes(`${l.region}:${l.name}`));
        assert.ok(l.windows.length && l.windows.every(w => d.fam.includes(w.id)));
      }
    }
  }
  assert.ok(dex.get(214).encounterWindows.some(w => w.sourceKind === 'safari' && w.phase.includes('night')));
  const [source] = dex.get(72141).megaInfo.sources;
  assert.deepEqual(source.locations.map(l => l.chapter), [16, 21]);
  assert.equal(source.rate, 0.03);
  assert.ok(source.locations.every(l => l.windows.every(w => !w.phase.includes('night'))));
  const heracross = dex.get(72141);
  assert.doesNotMatch(heracross.habitats.join(' '), /朋友狩猎|蜜树/);
  for (const [chapter, route] of [[16, 33], [21, 42]]) {
    assert.ok(heracross.habitats.some(h => h.startsWith(`Ch.${chapter} `) && h.includes(`${route}号道路`) && h.includes('白天（含早晨）')));
    assert.ok(heracross.habitatsEn.some(h => h.startsWith(`Ch.${chapter} `) && h.includes(`Route ${route}`) && h.includes('including morning')));
  }
});

test('chapter pity and the Coin Pusher survive serialization in all consumers', () => {
  assert.equal(mega.chapterRaids.filter(r => r.dropPolicy === 'fixed').length, 1);
  const raids = mega.chapterRaids.filter(r => r.dropPolicy !== 'fixed');
  assert.equal(raids.length, 9);
  const fixed = mega.chapterRaids.find(r => r.dropPolicy === 'fixed');
  assert.equal(fixed.key, 'lucarionite');
  assert.equal(fixed.dropRate, 1);
  assert.ok(!fixed.pity);
  for (const r of raids) {
    assert.deepEqual([r.pity.normal.guarantee, r.pity.shiny.guarantee], modern ? [223, 106] : [127, 102]);
    if (modern) assert.deepEqual([r.pity.normal.firstBoost, r.pity.shiny.firstBoost], [30, 10]);
  }
  assert.equal(casino.coinPusher.skyEvery, pusherSkyEvery);
  assert.equal(casino.coinPusher.eligibleThreshold, 3300);
  assert.deepEqual(casino.coinPusher, mega.mechanics.coinPusher);
  assert.deepEqual(casino.coinPusher, mega.stones.find(s => s.key === 'alakazite').sources.find(s => s.channel === 'casino').coinPusher);
  assert.deepEqual(casino.casinos.map(c => c.prizes.length), [6, 7, 6, 5, 4, 4]);
});

test('Legendary Mega raids use the build-specific capture stage and rewards', () => {
  const separate = separateNormalCapture;
  const rule = mega.mechanics.normalCapture;
  assert.deepEqual(rule, separate
    ? { stage: 7, battleTier: 1, ballsPerWin: 1, rate: 0.01, unlocksTier: 1,
        ...(['facbf5cb7b', '8d943327fc'].includes(build) && { pity: { firstBoostThrow: 251, increment: .001, separateColors: true } }) }
    : { tier: 1, ballsPerWin: 1, rate: 0.01, retryTier: 1 });
  assert.deepEqual(mega.mechanics.legendRewards, { ...g.CONFIG.MEGA_RAID.REWARDS });
  assert.deepEqual(Object.values(mega.mechanics.legendRewards), [separate ? 'gem' : 'capture', 'gem', 'frame', 'gem', 'gem']);
  assert.deepEqual(mega.legendRaids.map(r => r.foeId), [71501,73801,73821,77191,71502,73841,73811,73831]);
  assert.equal(rule.rate, g.CONFIG.ELITE.CHROMA.CATCH);
  assert.equal(mega.legendRaids.length, 8);
  for (const { foeId } of mega.legendRaids) {
    const mon = dex.get(foeId);
    assert.deepEqual(mon.megaInfo.normalCapture, rule);
    assert.equal(mon.catchPct, 1);
    if (separate) {
      assert.match(mon.formNote, /普通形态捕获战.*精英 I 的战斗参数.*1%.*重打捕获战.*开放正式精英 I.*精英 V/);
      assert.match(mon.formNoteEn, /capture battle.*Elite I battle stats.*1%.*Retry the capture battle.*unlocks Elite I.*Elite V/);
      assert.doesNotMatch(mon.formNote + mon.formNoteEn, /重新击败精英 I|defeat Elite I again|undefined|NaN/);
    } else {
      assert.match(mon.formNote, /精英 I 后投 1 球.*1%.*重新击败精英 I.*精英 V/);
      assert.match(mon.formNoteEn, /Elite I for one throw.*1%.*defeat Elite I again.*Elite V/);
    }
    assert.deepEqual(mon.habitats, [mon.formNote]);
    assert.deepEqual(mon.habitatsEn, [mon.formNoteEn]);
  }
  for (const { megaId } of mega.stones) assert.equal(dex.get(megaId).catchPct, 0);
});

test('official suggestions retain engine order and form IDs without forecasting live bosses', () => {
  const { official } = mega.mechanics;
  // The previously published legacy snapshots predate the official suggestions field.
  if (!modern && !official && mega.legendRaids.every(r => !('officialTips' in r))) return;
  assert.deepEqual([official.version, official.build, official.perBoss], [version, build, modern ? 12 : 7]);
  assert.ok(!mega.mechanics.firstRaidDate);
  for (const { foeId, officialTips, previewDate, rotationOrder } of mega.legendRaids) {
    assert.equal(previewDate, undefined);
    assert.equal(rotationOrder, undefined);
    assert.equal(officialTips.length, official.perBoss);
    assert.deepEqual(officialTips.map(p => p.id), [...g.MegaRaid.tips(foeId)]);
    for (const tip of officialTips) assert.ok(dex.has(tip.id) && tip.nameZh && tip.nameEn);
  }
});

test('spot, wild and Supreme Geode counters keep their build-specific units and reset conditions', () => {
  const sources = mega.stones.flatMap(stone => stone.sources);
  const spots = sources.filter(source => source.channel === 'spot');
  assert.equal(new Set(spots.map(s => s.stoneKey)).size, 6);
  for (const s of spots) {
    assert.equal(s.rollUnit, 'discoveryCheck');
    assert.equal(s.gap, 15);
    assert.deepEqual([s.rate, s.pity.after, s.pity.step, s.pity.guarantee],
      modern ? [0.01, 34, 0.005, 232] : [0.01, 30, 0.005, 228]);
    assert.equal(s.pity.expectedChecks.toFixed(2), modern ? '40.06' : '37.60');
    if (modern) assert.deepEqual([s.counterKey, s.resetOn, s.pity.firstBoost], [s.stoneKey, 'spawn', 35]);
  }
  const wild = sources.filter(s => s.channel === 'wild');
  const geodes = sources.filter(s => s.channel === 'geode');
  assert.equal(wild.length, 16);
  assert.equal(geodes.length, 3);
  if (!modern) {
    for (const s of [...wild, ...geodes]) assert.ok(!s.pity);
    return;
  }
  const byRate = new Map([[0.03, [50, 243]], [0.015, [75, 271]], [0.01, [100, 297]]]);
  assert.deepEqual(new Set(wild.map(s => s.rate)), new Set(byRate.keys()));
  for (const s of wild) {
    const p = s.pity;
    assert.deepEqual([p.rollUnit, p.base, p.step, s.resetOn], ['eligibleDefeat', s.rate, 0.005, 'drop']);
    assert.deepEqual([p.firstBoost, p.guarantee], byRate.get(s.rate));
    assert.equal(s.counterKey, s.candidates.length > 1 ? 'charizardite' : s.stoneKey);
  }
  assert.deepEqual(wild.filter(s => s.counterKey === 'charizardite').map(s => s.stoneKey).sort(),
    ['charizardite-x', 'charizardite-y']);
  for (const s of geodes) {
    const p = s.pity;
    assert.deepEqual([s.counterKey, s.resetOn, p.rollUnit], ['stoneDry', 'drop', 'openSupreme']);
    assert.deepEqual([p.base, p.firstBoost, p.step, p.guarantee], [0.1, 10, 0.025, 45]);
  }
});

test('Pachinko tier rewards remain separate from Game Corner purchases in both languages', () => {
  const tiers = casino.pachinko.shinyPity;
  assert.deepEqual(tiers.map(t => [t.id, t.at]), [[137, 25000], [233, 50000], [474, 100000], [556, 150000], [707, 200000]]);
  for (const { id, at, unlock, unlockEn } of tiers) {
    const mon = dex.get(id);
    const coins = at.toLocaleString('en-US');
    assert.ok(mon.habitats.some(s => s.includes('弹珠机（异色）') && s.includes(coins) && s.includes(unlock)));
    assert.ok(mon.habitatsEn.some(s => s.includes('Pachinko (Shiny)') && s.includes(coins) && s.includes(unlockEn)));
  }
  assert.ok(dex.get(707).habitats.some(s => /1200 代币兑换/.test(s)));
  assert.deepEqual(casino.casinos.map(c => [c.regionZh, c.regionEn]), [
    ['关都','Kanto'], ['城都','Johto'], ['丰缘','Hoenn'], ['神奥','Sinnoh'], ['合众','Unova'], ['卡洛斯','Kalos']
  ]);
});

test('published learnsets preserve the engine level, move and original species for each affected form', () => {
  const entries = list.filter(p => p.learnset);
  if (!modern) {
    assert.equal(dexRules, undefined);
    assert.equal(entries.length, 0);
    return;
  }
  assert.deepEqual(dexRules, { version, build, unownSpeciesIds: [...g.UNOWN.ids] });
  const forms = entries.filter(p => p.num !== p.id && p.id !== 90125);
  assert.equal(entries.some(p => p.id === 90125), hasHolidayPikachu);
  assert.equal(forms.length, 34);
  assert.equal(forms.reduce((n, p) => n + p.learnset.length, 0), 620);
  for (const { id, learnset } of entries) {
    assert.deepEqual(learnset.map(m => [m.lv, m.key, m.sourceId]),
      Array.from(g.Game.learnAllOf({ id }), move => [...move]), `#${id}`);
  }
});

test('Vivillon offers and wanted patterns exclude both raid-only patterns', () => {
  const regular = [...g.FORMS.vivillonAll()];
  assert.equal(regular.length, 18);
  for (const id of regular) {
    assert.match(dex.get(id).formNote, /满足交换条件.*想要的物种/);
    assert.match(dex.get(id).formNoteEn, /Once eligible.*Wanted species/);
    const { formNote, formNoteEn } = dex.get(id);
    if (!shinySystemOffers) {
      assert.doesNotMatch(formNote + formNoteEn, /愿望单|wish list|wish for base/i);
    } else if (id === 666) {
      assert.match(formNote, /#666 .*18 种常规花纹.*随机/);
      assert.match(formNoteEn, /base #666.*random.*18 regular patterns/);
    } else {
      assert.ok(formNote.includes(`愿望单中选 #${id}`) && formNoteEn.includes(`#${id} on the wish list`));
    }
  }
  for (const id of g.Raids.RAID_FORMS[666]) {
    assert.ok(!regular.includes(id));
    assert.match(dex.get(id).formNote, /团体战.*不能在“想要的物种”/);
    assert.match(dex.get(id).formNoteEn, /raid rotation.*cannot be selected/);
    assert.doesNotMatch(dex.get(id).formNote + dex.get(id).formNoteEn, /愿望单|wish list/i);
  }
});

test('all 15 Safari migrations agree with the banner without dropping rainy evolutions', () => {
  const ids = [222, 280, 296, 297, 322, 375, 425, 525, 597, 607, 613, 614, 669, 705, 714];
  const rows = Object.values(safari.pools).flat().filter(r => ids.includes(r.id));
  assert.equal(rows.length, 23);
  for (const row of rows) assert.deepEqual(row.conds, ['storm'], String(row.id));
  const windows = id => dex.get(id).encounterWindows.filter(w => w.sourceKind === 'safari');
  for (const id of ids) {
    assert.ok(rows.some(r => r.id === id));
    const direct = windows(id).filter(w => w.method === 'direct');
    assert.ok(direct.length && direct.every(w => w.weather.includes('storm') && !w.weather.includes('rain')), String(id));
  }
  for (const id of [375, 525]) assert.ok(windows(id).some(w => w.method === 'evolved' && w.weather.includes('rain')));
});

test('Route 217 keeps Frost Rotom first encounter and repeat encounters separate', () => {
  const windows = dex.get(47903).encounterWindows;
  assert.equal(windows.length, 2);
  const first = windows.find(w => w.sourceKind === 'static');
  const repeat = windows.find(w => w.sourceKind === 'wild');
  for (const w of [first, repeat]) {
    assert.deepEqual([w.region, w.chapter, w.location, w.locationKey], ['sinnoh', 56, 'Route 217', 'sinnoh-route-217']);
    assert.deepEqual(w.phase, ['night']);
    assert.deepEqual(w.weather, ['blizzard']);
    assert.equal(w.questKey, 'rotom-frost');
  }
  assert.equal(first.questStage, 'before');
  assert.deepEqual(first.caught, [479]);
  assert.equal(first.chance, 0.25);
  assert.equal(repeat.questStage, 'after');
  assert.ok(repeat.requires.includes('quest:rotom-frost'));
  assert.equal(repeat.chance, undefined);
  const quest = habitatQuests['rotom-frost'].questSteps.find(step => step.kind === 'static');
  assert.deepEqual(quest.encounterWindows, [first]);
});

test('石板奖励从第 25 层开放，图鉴和解密页使用相同的形态与道具名称', () => {
  const loot = g.CONFIG.UNDERGROUND.LOOT;
  const pool = loot.ITEMS.find(row => row.kind === 'plate');
  const weightAt = floor => pool.w[loot.BANDS.findLastIndex(min => min <= floor)];
  assert.equal(weightAt(24), 0);
  assert.ok(weightAt(25) > 0 && pool.guard);
  const index = data('pokemon-index');
  const forms = Object.values(index).filter(p => p.num === 493 && p.id !== 493);
  assert.equal(forms.length, hasPixiePlate ? 17 : 16);
  for (const { id, plate, types } of forms) {
    assert.equal(g.FORMS.plateOf(id), types[0]);
    assert.equal(g.FORMS.plateForm(types[0]), id);
    const mon = dex.get(id);
    assert.ok(mon.guideLinks.some(link => link.endsWith('#col-arceus')));
    // The checked-in 0.6.245 index predates localized Plate names.
    if (plate || hasPixiePlate) {
      assert.ok(plate?.zh && mon.formNote.includes(plate.zh), `#${id} 石板`);
      assert.ok(plate?.en && mon.formNoteEn.includes(plate.en), `#${id} Plate`);
    }
  }
});

test('quest steps, shiny unlocks and sunny Honey Tree sources reach the published dex', () => {
  assert.equal(Object.keys(habitatQuests).length, 9);
  for (const q of Object.values(habitatQuests)) {
    assert.ok(q.questSteps.length);
    for (const id of q.relatedIds) assert.ok(dex.get(id).encounterWindows.some(w => w.questKey === q.questKey));
  }
  for (const id of [442, 610, 611, 612, 636, 637]) assert.ok(dex.get(id).questSteps.zh && dex.get(id).questSteps.en);
  assert.equal(list.filter(p => p.legendInfo?.shinyUnlock).length, ['facbf5cb7b', '8d943327fc'].includes(build) ? 27 : 9);
  for (const id of [64901, 64902, 64903, 64904]) assert.deepEqual(dex.get(id).legendInfo.shinyUnlock.requiresCaught, [649, id]);
  assert.deepEqual([honey.pools.base.length, honey.pools.sun.length, honey.days.length], [7, 8, 1826]);
  const sunny = honey.locations.filter(l => l.allowedWeather.day.includes('sun'));
  assert.equal(sunny.length, 13);
  const cherrim = dex.get(42101);
  assert.equal(cherrim.formSources.find(s => s.sourceKind === 'honey').locations.length, sunny.length);
  assert.deepEqual(cherrim.formSources.map(s => s.sourceKind), ['wild', 'honey', 'egg']);
  for (const loc of sunny) assert.ok(cherrim.habitats.some(h => h.startsWith(`Ch.${loc.chapter} ${loc.zh}`)));
  assert.doesNotMatch(cherrim.habitats.join(' '), /215号道路/);
});
