import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Check the files shipped to VitePress, without regenerating or enriching them first.
const read = name => JSON.parse(readFileSync(new URL(`../docs/.vitepress/data/${name}.json`, import.meta.url), 'utf8'));
const { total, list, dexRules } = read('pokedex-full');
const dex = new Map(list.map(p => [p.id, p]));
const mega = read('mega-guide');
const build = `${mega.gameVersion}/${mega.build}`;
// These tests also run against published files without a local engine or cache.
const snapshots = new Map([
  ['0.6.245/293b5bb7e4', { total: 908, skyEvery: 100, extendedPity: false }],
  ['0.6.247/c3fc96bd86', { total: 909, skyEvery: 100, extendedPity: false }],
  ['0.6.26/289ea66b06', { total: 909, skyEvery: 50, extendedPity: true }],
  ['0.6.26/b1a1792659', { total: 909, skyEvery: 50, extendedPity: true }],
  ['0.6.27/725f2cd2bb', { total: 909, skyEvery: 50, extendedPity: true }],
  ['0.6.29/921f27e475', { total: 909, skyEvery: 50, extendedPity: true }],
  ['0.6.292/34d9d7d808', { total: 909, skyEvery: 50, extendedPity: true }],
  ['0.6.31/3414d6b575', { total: 909, skyEvery: 50, extendedPity: true }],
  ['0.6.311/3d4b31f6fd', { total: 909, skyEvery: 50, extendedPity: true }],
  ['0.6.313/9e78ef7b17', { total: 909, skyEvery: 50, extendedPity: true }],
  ['0.6.341/2211e63b0a', { total: 910, skyEvery: 50, extendedPity: true }],
  ['0.6.342/89eb0ac82c', { total: 910, skyEvery: 50, extendedPity: true, holidayMoves: 14 }],
  ['0.6.351/ab134b0fa7', { total: 910, skyEvery: 50, extendedPity: true, holidayMoves: 14 }],
  ['0.6.401/facbf5cb7b', { total: 910, skyEvery: 50, extendedPity: true, holidayMoves: 14 }],
  ['0.6.41/8d943327fc', { total: 910, skyEvery: 50, extendedPity: true, holidayMoves: 14 }],
  ['0.6.332/e2057e16bb', { total: 910, skyEvery: 50, extendedPity: true }],
  ['0.6.331/3590dc75ba', { total: 910, skyEvery: 50, extendedPity: true }],
  ['0.6.33/85caf67db8', { total: 910, skyEvery: 50, extendedPity: true }],
  ['0.6.32/d26d21e3d6', { total: 910, skyEvery: 50, extendedPity: true }]
]);
const snapshot = snapshots.get(build);
assert.ok(snapshot, `Unsupported reference: ${build}`);
const hasPixiePlate = snapshot.total !== 908;

test('Published Pokédex and both grid layouts match the reference build', () => {
  const expected = snapshot.total;
  if (snapshot.extendedPity) {
    assert.deepEqual([dexRules.version, dexRules.build], [mega.gameVersion, mega.build]);
    const { official } = mega.mechanics;
    assert.deepEqual([official.version, official.build], [mega.gameVersion, mega.build]);
  }
  assert.equal(total, expected, build);
  assert.equal(list.length, total);
  assert.equal(dex.size, total);
  const grid = read('pokedex-grid');
  const ids = new Set(dex.keys());
  const holiday = snapshot.total === 910;
  if (holiday) assert.ok(ids.delete(90125));
  if (snapshot.holidayMoves) {
    const pikachu = dex.get(90125);
    assert.equal(pikachu.num, 25);
    assert.deepEqual(pikachu.types, ['electric', 'ice']);
    assert.equal(pikachu.learnset.length, snapshot.holidayMoves);
  }
  ids.delete(90025);
  ids.delete(90225);
  for (const key of ['lockedIds', 'unlockedIds']) {
    const cells = grid.regions.flatMap(region => region[key]);
    assert.equal(cells.length, expected - (holiday ? 3 : 2), key);
    assert.deepEqual(new Set(cells), ids, key);
  }
  assert.equal(dex.has(49317), hasPixiePlate);
  if (!dex.has(49317)) return;
  const p = dex.get(49317);
  assert.equal(grid.baseById[p.id], 493);
  assert.equal(grid.dexNoById[p.id], '493-Q');
  assert.ok(grid.formIds.includes(p.id));
  assert.deepEqual([p.nameZh, p.nameEn], ['阿尔宙斯（妖精）', 'Arceus (Fairy)']);
  assert.deepEqual(p.types, ['fairy']);
  const move = p.topMoves.find(m => m.nameZh === '制裁光砾');
  assert.ok(move, 'Missing Judgment for #49317');
  assert.deepEqual([move.nameEn, move.type, move.typeZh, move.typeEn], ['Judgment', 'fairy', '妖精', 'Fairy']);
  assert.deepEqual([move.lv, move.power], [90, 100]);
  assert.equal(read('en-dict').moves[move.nameZh], 'Judgment');
});

test('Published Plate names match the Pokédex and both evolution tables', () => {
  const index = read('pokemon-index');
  const forms = list.filter(p => p.num === 493 && p.id !== 493);
  assert.equal(forms.length, hasPixiePlate ? 17 : 16);
  assert.deepEqual(new Set(Object.values(index).filter(p => 'plate' in p).map(p => p.id)), new Set(forms.map(p => p.id)));
  assert.deepEqual(index[49316].plate, { zh: '钢铁石板', en: 'Iron Plate' });
  if (dex.has(49317)) assert.deepEqual(index[49317].plate, { zh: '妖精石板', en: 'Pixie Plate' });
  else assert.equal(index[49317], undefined);

  const rows = prefix => readFileSync(new URL(`../docs/${prefix}reference/evolutions.md`, import.meta.url), 'utf8').split(/\r?\n/);
  const zhRows = rows('');
  const enRows = rows('en/');
  for (const p of forms) {
    const { zh, en } = index[p.id].plate;
    const row = lines => lines.find(line => line.startsWith(`| ${p.id} |`));
    const zhRow = row(zhRows);
    const enRow = row(enRows);
    assert.ok(zh && zhRow?.includes(zh) && p.formNote.includes(zh), `#${p.id} ${zh}`);
    assert.ok(en && enRow?.includes(en) && p.formNoteEn.includes(en), `#${p.id} ${en}`);
    for (const text of [zhRow, p.formNote]) {
      assert.match(text, /消耗.*永久.*形态/);
      assert.doesNotMatch(text, /装备|携带/);
    }
    for (const text of [enRow, p.formNoteEn]) {
      assert.match(text, /consume.*permanently.*form/i);
      assert.doesNotMatch(text, /\b(?:hold|held|equip)\b|Fairy Plate/i);
    }
    const judgment = p.topMoves.find(m => m.nameZh === '制裁光砾');
    assert.equal(judgment?.type, p.types[0]);
    assert.ok(zhRow.includes(`制裁光砾变为${judgment.typeZh}属性`));
    assert.ok(enRow.includes(`Judgment becomes ${judgment.typeEn}-type`));
  }
});

test('Published Pokédex has all acquisition notes and links in both directions', () => {
  let edges = 0;
  let shiny = 0;
  for (const p of dex.values()) {
    if (p.legendInfo?.shinyUnlock) shiny++;
    for (const edge of p.evoTo) {
      if (!edge.itemSource) continue;
      const from = dex.get(edge.id).evoFrom;
      assert.equal(from.id, p.id);
      assert.deepEqual(from.itemSource, edge.itemSource);
      assert.ok(from.itemSource.first.zh && from.itemSource.first.en);
      edges++;
    }
  }
  assert.equal(edges, 94);
  assert.equal(shiny, ['0.6.401/facbf5cb7b', '0.6.41/8d943327fc'].includes(build) ? 27 : 9);
  const zygarde = dex.get(718);
  for (const note of [zygarde.legendInfo.cond, zygarde.legendInfo.condEn]) {
    assert.match(note, /5%/);
    assert.match(note, /100/);
  }
  assert.ok(zygarde.guideLinks.some(path => path.endsWith('#col-kalos-zygarde-cells')));
});

test('Published Safari and Honey Tree agree with the Pokédex', () => {
  const { pools } = read('friend-safari');
  const changed = new Set([222,280,296,297,322,375,425,525,597,607,613,614,669,705,714]);
  const rows = Object.values(pools).flat().filter(entry => changed.has(entry.id));
  assert.equal(rows.length, 23);
  assert.deepEqual(new Set(rows.map(e => e.id)), changed);
  for (const { id, conds } of rows) assert.ok(conds.includes('storm') && !conds.includes('rain'), String(id));
  assert.ok(dex.get(375).habitatsEn.some(text => /Friend Safari.*Wild evolved.*Rain/.test(text)));
  const tree = read('honey-tree');
  assert.equal(tree.pools.base.length, 7);
  assert.equal(tree.pools.sun.length, 8);
  assert.equal(tree.pools.sun.find(p => p.id === 42101).poolShare, 1000 / 110);
  const sunny = tree.locations.filter((loc, i) => tree.encounterPctByLocation[i].sun?.[42101] > 0);
  assert.equal(sunny.length, 13);
  assert.ok(!sunny.some(loc => loc.en.includes('215')));
  const form = dex.get(42101);
  for (const loc of sunny) {
    assert.ok(form.habitatsEn.some(row => row.startsWith(`Ch.${loc.chapter} ${loc.en}`) && row.includes('Honey Tree') && row.includes('Sunny')));
  }
});

test('Published evolution and raid tables use the same sources as the Pokédex in both languages', () => {
  for (const [prefix, lang, separator] of [['', 'Zh', '；'], ['en/', 'En', '; ']]) {
    const page = name => readFileSync(new URL(`../docs/${prefix}reference/${name}.md`, import.meta.url), 'utf8').split(/\r?\n/);
    const evolutions = page('evolutions');
    const raids = page('legendary-obtaining');
    for (const { id } of mega.forms) {
      const source = dex.get(id).megaInfo;
      const description = source[`sources${lang}`].join(separator);
      const row = evolutions.find(line => line.startsWith(`| ${id} |`));
      assert.ok(row?.endsWith(`| ${description} |`), `evolutions ${lang} #${id}`);
      if (source.raid) {
        assert.ok(raids.some(line => line.endsWith(`(#${id}) | ${description} |`)), `raid ${lang} #${id}`);
      }
    }
  }
});

test('Published stone descriptions distinguish base rates from the last possible attempt', () => {
  const mechanics = mega.mechanics;
  if (!snapshot.extendedPity) {
    assert.ok(!mechanics.wildPity && !mechanics.geodePity);
    return;
  }
  for (const { megaId, sources } of mega.stones) {
    const info = dex.get(megaId).megaInfo;
    for (const source of sources) {
      if (!['wild', 'geode', 'spot'].includes(source.channel)) continue;
      const curve = source.channel === 'wild' ? mechanics.wildPity[source.rate]
        : source.channel === 'geode' ? mechanics.geodePity : mechanics.spotPity;
      const { rows, ...summary } = curve;
      assert.deepEqual(source.pity, summary);
      assert.equal(rows.length, curve.guarantee);
      assert.equal(rows[curve.firstBoost - 2].rate, source.rate);
      assert.equal(rows[curve.firstBoost - 1].rate, source.rate + curve.step);
      assert.ok(rows.at(-2).rate < 1 && rows.at(-2).cumulative < 1);
      assert.equal(rows.at(-1).rate, 1);
      assert.equal(rows.at(-1).cumulative, 1);
      for (const lang of ['Zh', 'En']) {
        const lines = info[`sources${lang}`];
        assert.ok(lines.some(line => [curve.firstBoost, curve.guarantee].every(n => line.includes(String(n)))),
          `Missing ${source.channel} thresholds for #${megaId} (${lang})`);
      }
    }
  }
});

test('Published Mega guide separates colors, Safari encounters and the Coin Pusher', () => {
  assert.equal(mega.stones.length, 42);
  assert.equal(mega.forms.length, 50);
  assert.equal(mega.legendRaids.length, 8);
  for (const stone of mega.stones) {
    assert.ok(dex.get(stone.megaId).megaInfo, stone.key);
    for (const color of ['normal', 'shiny']) {
      assert.ok(stone.sources.some(s => s.color === 'both' || s.color === color), `${stone.key} ${color}`);
    }
  }
  const h = mega.stones.find(s => s.key === 'heracronite');
  assert.deepEqual(h.wildLocations.map(l => l.chapter), [16, 21]);
  assert.ok(dex.get(214).habitatsEn.some(row => /Friend Safari.*Bug or Fighting.*Night/.test(row)));
  const summary = dex.get(h.megaId).megaInfo.sourcesEn.join(' ');
  assert.match(summary, /Kalos League/);
  assert.match(summary, /\b3%/);
  assert.match(summary, /Ch\.16 Johto .*Route 33 \(daytime, including morning\)/);
  assert.match(summary, /Ch\.21 Johto .*Route 42 \(daytime, including morning\)/);
  assert.doesNotMatch(summary, /Friend Safari|Honey Tree/);
  assert.equal(mega.chapterRaids.filter(r => r.pity).length, 9);
  const exception = mega.chapterRaids.filter(r => !r.pity);
  assert.deepEqual(exception.map(r => r.key), ['lucarionite']);
  assert.equal(mega.mechanics.coinPusher.eligibleThreshold, 3300);
  assert.equal(mega.mechanics.coinPusher.skyEvery, snapshot.skyEvery);
  assert.deepEqual(read('casino').coinPusher, mega.mechanics.coinPusher);
  const stone = mega.stones.find(s => s.key === 'alakazite');
  const info = dex.get(stone.megaId).megaInfo;
  for (const source of [stone.normalSourcesEn, stone.normalSourcesZh, info.sourcesZh, info.sourcesEn]) {
    assert.match(source.join(' '), /3,?300/);
    assert.doesNotMatch(source.join(' '), /2,?000/);
  }
  assert.deepEqual(read('casino').casinos.map(c => c.prizes.length), [6,7,6,5,4,4]);
});
