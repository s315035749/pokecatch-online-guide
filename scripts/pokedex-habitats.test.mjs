import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createWildDirectory, groupWindows } from './pokedex-habitats.mjs';

const load = name => JSON.parse(readFileSync(new URL('../docs/.vitepress/data/' + name + '.json', import.meta.url), 'utf8'));
const dex = load('pokedex-full');
const byId = new Map(dex.list.map(p => [p.id, p]));
const locations = id => byId.get(id).habitats;
const matching = (id, re) => locations(id).filter(x => re.test(x));

test('English and Chinese sources are paired, unique and usable for every entry', () => {
  assert.equal(byId.size, dex.total);
  for (const p of dex.list) {
    assert.equal(p.habitats.length, p.habitatsEn.length, String(p.id));
    assert.equal(p.habitats.length, new Set(p.habitats).size, String(p.id));
    assert.ok(p.habitats.length || p.legendInfo || p.formNote || p.evoFrom, String(p.id));
    p.habitats.forEach((value, i) => {
      const en = p.habitatsEn[i];
      assert.ok(value.trim() && en.trim(), String(p.id));
      assert.doesNotMatch(value + en, /undefined|NaN|\[object Object\]/);
      assert.doesNotMatch(en, /[\u4e00-\u9fff]/);
      assert.equal(value.match(/^Ch\.\d+/)?.[0], en.match(/^Ch\.\d+/)?.[0], String(p.id));
    });
  }
});

test('Sinnoh Honey Trees use terrain-specific cloaks; Kalos routes are Plant only', () => {
  for (const id of [41201, 41301]) {
    assert.equal(locations(id).length, 2);
    assert.equal(matching(id, /^Ch\.51 206号道路（甜甜蜜树/).length, 1);
    assert.equal(matching(id, /^Ch\.54 211号道路（甜甜蜜树/).length, 1);
  }
  for (const id of [41202, 41302]) {
    assert.equal(locations(id).length, 1);
    assert.match(locations(id)[0], /^Ch\.51 互动广场（甜甜蜜树/);
  }
  assert.equal(matching(412, /甜甜蜜树/).length, 11);
  assert.equal(matching(412, /^Ch\.54 218号道路（甜甜蜜树/).length, 1);
  assert.deepEqual(matching(412, /^Ch\.8/), ['Ch.85 3号道路', 'Ch.87 7号道路']);
  assert.equal(matching(446, /甜甜蜜树/).length, 14);
  assert.equal(matching(349, /每日轮换/).length, 5);
  assert.ok(locations(349).includes('Ch.51 天冠山'));
});

test('quests, rotation, terrain and time are independent restrictions', () => {
  assert.ok(matching(47903, /定点.*夜晚.*暴风雪.*洛托姆.*25%/).length);
  assert.ok(matching(47903, /任务后.*夜晚.*暴风雪/).length);
  assert.ok(matching(610, /^Ch\.102 .*任务后.*龙系.*夜晚.*下雨/).length);
  assert.ok(matching(20126, /^Ch\.52 .*夜晚.*雷暴/).length);
  assert.ok(matching(352, /^Ch\.38 .*得文侦测镜/).length);
  assert.ok(matching(92, /^Ch\.5 .*西尔佛检视镜/).length);
  assert.ok(matching(229, /^Ch\.93 .*夜晚/).length);
  assert.ok(matching(58501, /^Ch\.75 .*仅夏/).length);
  assert.ok(matching(42101, /^Ch\.84 .*大晴天/).length);
  for (const p of dex.list) {
    for (const source of p.habitats) {
      if (source.startsWith('Ch.102 朋友狩猎')) assert.match(source, /每日轮换：.+系/);
      assert.doesNotMatch(source, /夜晚[^）]*大晴天|非无特殊天气/);
    }
  }
});

test('forms with their own acquisition rules do not borrow the base species route', () => {
  for (const id of [66604, 66613]) {
    assert.equal(matching(id, /^Ch\./).length, 0);
    assert.match(byId.get(id).formNote, /团体战/);
  }
  for (const id of [666, 66601, 66619]) {
    assert.ok(matching(id, /^Ch\.87 .*花纹受世界分区限制/).length);
    assert.ok(matching(id, /^Ch\.102 .*虫系.*夜晚.*雷暴/).length);
    assert.equal(matching(id, /飞行系.*夜晚/).length, 0);
  }
  for (const id of [35101, 35102, 35103]) assert.match(locations(id)[0], /普通飘浮泡泡.*切换形态/);
  for (const id of [71101, 71102, 71103]) {
    assert.equal(locations(id).length, 0);
    const p = byId.get(id);
    assert.equal(p.catchKind, 'evo');
    assert.equal(p.evoFrom.id, id - 100);
    assert.ok(matching(p.evoFrom.id, /^Ch\.93 .*夜晚/).length);
    assert.match(p.formNote, /连接线/);
  }
  assert.equal(matching(17201, /^Ch\./).length, 0);
});

test('direct habitats never contain free-form evolution instructions or form notes', () => {
  for (const p of dex.list) {
    if (p.megaInfo) continue;
    assert.ok(!p.formNote || !p.habitats.includes(p.formNote), String(p.id));
    assert.ok(!p.formNoteEn || !p.habitatsEn.includes(p.formNoteEn), String(p.id));
  }
  assert.equal(matching(412, /206号道路|211号道路|互动广场/).length, 0);
  assert.equal(matching(41201, /218号道路|Ch\.85|Ch\.87/).length, 0);
  assert.ok(matching(284, /野生进化型.*水或虫系.*白天.*下雨/).length);
  assert.ok(matching(284, /虫或飞行系.*夜晚.*雷暴/).length);
});

test('merged conditions preserve the exact set of valid time and weather pairs', () => {
  const axes = [{key:'phase', values:['day','night']}, {key:'weather', values:['clear','rain','storm']}];
  const cells = axes[0].values.flatMap(phase => axes[1].values.map(weather => ({phase,weather})));
  for (let mask = 0; mask < 1 << cells.length; ++mask) {
    const active = cells.filter((_, i) => mask & (1 << i));
    const windows = groupWindows(active, axes);
    const expanded = cells.filter(cell => windows.some(window => window.every(([k, values]) => values.includes(cell[k]))));
    assert.deepEqual(expanded, active);
  }
});

// The simulator lives next to the guide checkout, not in the standalone site.
const engine = new URL('../../sim/core/engine.mjs', import.meta.url);

test('all simulated wild sources are present in both locales, without losing rotations', {skip: !existsSync(engine)}, async () => {
  const { createEngine } = await import(engine.href);
  const { g } = await createEngine({autoUpdate:false});
  g.Game.load();
  const daily = g.CONFIG.DAILY_SPOTS;
  const safari = g.CONFIG.SAFARI_DAYS;
  const wild = createWildDirectory(g, load('meta').types);
  const expected = new Map();
  let routes = 0;
  for (const [ci, chapter] of g.STORY.CHAPTERS.entries()) {
    const steps = chapter.steps.filter(s => s.kind === 'route');
    for (const [i, step] of steps.entries()) {
      if (!step.wild) continue;
      routes++;
      const node = {...step, ch: ci, lv: step.lv || g.STORY.routeBand(ci,i,steps.length)};
      const prefix = 'Ch.' + (ci+1) + ' ';
      for (const row of wild(node,ci)) {
        const zh = prefix + (g.I18N['zh-Hans'][node.name] || node.name) + (row.zh ? '（' + row.zh + '）' : '');
        const en = prefix + (g.I18N.en[node.name] || node.name) + (row.en ? ' (' + row.en + ')' : '');
        const p = byId.get(row.id);
        assert.ok(p, String(row.id));
        const pos = p.habitats.indexOf(zh);
        assert.ok(pos !== -1, row.id + ': ' + zh);
        assert.equal(p.habitatsEn[pos], en, row.id + ': ' + zh);
        if (!expected.has(row.id)) expected.set(row.id, new Set());
        expected.get(row.id).add(zh);
      }
    }
  }
  assert.equal(g.CONFIG.DAILY_SPOTS, daily);
  assert.equal(g.CONFIG.SAFARI_DAYS, safari);
  assert.ok(routes >= 267);
  assert.ok(expected.size > 590);
});
