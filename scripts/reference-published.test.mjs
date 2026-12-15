import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Check the files shipped to VitePress, without regenerating or enriching them first.
const read = name => JSON.parse(readFileSync(new URL(`../docs/.vitepress/data/${name}.json`, import.meta.url), 'utf8'));
const dex = new Map(read('pokedex-full').list.map(p => [p.id, p]));
const mega = read('mega-guide');

test('Published Pokédex has all acquisition notes and links in both directions', () => {
  assert.equal(dex.size, 908);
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
  assert.equal(shiny, 9);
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
  const stone = mega.stones.find(s => s.key === 'alakazite');
  const info = dex.get(stone.megaId).megaInfo;
  for (const source of [stone.normalSourcesEn, stone.normalSourcesZh, info.sourcesZh, info.sourcesEn]) {
    assert.match(source.join(' '), /3,?300/);
    assert.doesNotMatch(source.join(' '), /2,?000/);
  }
  assert.deepEqual(read('casino').casinos.map(c => c.prizes.length), [6,7,6,5,4,4]);
});
