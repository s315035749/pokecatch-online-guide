import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { buildHabitatQuests, createWildDirectory, groupWindows, staticEncounterWindows } from './pokedex-habitats.mjs';
import { encounterPlace, matchesEncounter } from './encounter-location.mjs';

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

function routeNode(g, ci, step) {
  const routes = g.STORY.CHAPTERS[ci].steps.filter(s => s.kind === 'route');
  return { ...step, ch: ci, lv: step.lv || g.STORY.routeBand(ci, routes.indexOf(step), routes.length) };
}

test('Frost Rotom needs a local night blizzard and switches sources after the quest', {skip: !existsSync(engine)}, async () => {
  const { createEngine } = await import(engine.href);
  const { g } = await createEngine({ autoUpdate: false });
  g.Game.load();
  const ci = 55;
  const { steps } = g.STORY.CHAPTERS[ci];
  const step = steps.find(s => s.once === 'rotom-frost');
  const route = steps.find(s => s.kind === 'route' && s.name === step.name);
  const lake = steps.find(s => s.kind === 'route' && g.I18N.en[s.name] === 'Lake Acuity');
  const rows = createWildDirectory(g, load('meta').types)(routeNode(g, ci, route), ci);
  const frost = rows.filter(row => row.id === 47903);
  const [wild] = frost.flatMap(row => row.encounterWindows);
  const [first] = staticEncounterWindows(g, step, ci);
  assert.deepEqual(buildHabitatQuests(g, frost)['rotom-frost'].questSteps.at(-1).encounterWindows, [first]);
  assert.deepEqual([first.region, first.chapter, first.location, first.locationKey],
    ['sinnoh', 56, 'Route 217', 'sinnoh-route-217']);
  assert.deepEqual([first.sourceKind, first.questStage, first.chance, first.caught], ['static', 'before', 0.25, [479]]);
  assert.deepEqual([wild.sourceKind, wild.questStage, wild.locationKey], ['wild', 'after', first.locationKey]);
  assert.ok(!('chance' in wild));
  assert.equal(frost.length, 1);
  assert.equal(frost[0].zh, '完成结冰洛托姆任务后，夜晚，暴风雪');
  assert.equal(frost[0].en, 'After the Frost Rotom quest, Night, Blizzard');
  const local = { ...encounterPlace(g, route, ci), phase: 'night', weather: 'blizzard',
    unlocked: true, gifts: {}, caught: [479] };
  const sources = (...observations) => [first, wild].filter(w => observations.some(o => matchesEncounter(w, o)));
  const done = { ...local, gifts: { 'rotom-frost': true } };
  assert.deepEqual(sources(local), [first]);
  assert.deepEqual(sources(done), [wild]);
  assert.deepEqual(sources({ ...local, caught: [] }), []);
  assert.deepEqual(sources({ ...local, gifts: { 'rotom-fan': true } }), [first]);
  for (const sample of [local, done]) {
    assert.deepEqual(sources({ ...sample, weather: 'snow' }, { ...sample, ...encounterPlace(g, lake, ci) }), []);
    for (const change of [{ phase: 'day' }, { region: 'kalos' }, { chapter: 55 }, { locationKey: lake.scene }, { unlocked: false }]) {
      assert.deepEqual(sources({ ...sample, ...change }), []);
    }
    for (const key of ['location', 'locationKey', 'weather', 'phase', 'gifts', 'unlocked']) {
      const w = sample === local ? first : wild;
      assert.equal(matchesEncounter(w, { ...sample, [key]: undefined }), null, key);
    }
  }
});

test('Safari windows reproduce each active engine encounter before and after individual quests', {skip: !existsSync(engine)}, async () => {
  const { createEngine } = await import(engine.href);
  const { g } = await createEngine({autoUpdate:false});
  g.Game.load();
  const { Game, Adventure, CONFIG, DAYTIME, FORMS } = g;
  const safari = CONFIG.SAFARI_DAYS;
  const ci = 101;
  const step = g.STORY.CHAPTERS[ci].steps.find(s => s.kind === 'route' && s.name === safari.zone);
  const node = routeNode(g, ci, step);
  const site = { ...encounterPlace(g, node, ci), unlocked: true };
  const matchesWindow = (w, rotation, phase, weather, gifts) => matchesEncounter(w, { ...site, rotation, phase, weather, gifts });
  const rows = createWildDirectory(g, load('meta').types)(node, ci);
  const index = new Map();
  for (const row of rows) {
    assert.ok(row.encounterWindows?.length, row.id + ': ' + row.zh);
    for (const w of row.encounterWindows) {
      assert.equal(w.chapter, 102);
      assert.equal(w.location, safari.zone);
      assert.equal(w.sourceKind, 'safari');
      assert.ok(!w.phase.includes('night') || !w.weather.includes('sun'));
      for (const rotation of w.rotation) {
        if (!index.has(rotation)) index.set(rotation, []);
        index.get(rotation).push({ id: row.id, w });
      }
    }
  }
  const quests = ['axew-nest', 'egg:636', 'spiritomb'];
  const female = new Map(FORMS.LIST.filter(f => f.female).map(f => [f.base, f.id]));
  const patterns = [...FORMS.formsOf(666)].filter(id => !g.Raids.RAID_FORMS[666].includes(id));
  const originalPhase = DAYTIME.forced;
  try {
    for (const done of [[], ...quests.map(q => [q]), quests]) {
      const gifts = Object.fromEntries(done.map(k => [k, true]));
      Game.sandbox({ ...Game.S, adv: { ...Game.S.adv, gifts } }, () => {
        for (const rotation of safari.types) {
          CONFIG.SAFARI_DAYS = { ...safari, types: [rotation] };
          for (const phase of ['morning', 'day', 'night']) {
            DAYTIME.force(phase);
            for (const weather of ['clear', 'rain', 'storm', 'sun']) {
              if (phase === 'night' && weather === 'sun') continue;
              const scene = { ...node, weather: weather === 'clear' ? null : weather };
              const expected = new Set();
              for (const e of Adventure.zonePool(scene, ci, true, null, true)) {
                if (!e.on || !(e.pct > 0)) continue;
                const ids = FORMS.baseOf(e.id) === 666 ? patterns : [e.id, female.get(e.id)].filter(Boolean);
                for (const id of ids) expected.add(id + ':' + (e.evolved ? 'evolved' : 'direct'));
              }
              const actual = index.get(rotation).filter(({ w }) => matchesWindow(w, rotation, phase, weather, gifts))
                .map(({ id, w }) => id + ':' + w.method);
              assert.deepEqual(actual.sort(), [...expected].sort(), [done, rotation, phase, weather].join('/'));
            }
          }
        }
      });
    }
  } finally {
    CONFIG.SAFARI_DAYS = safari;
    DAYTIME.force(originalPhase);
  }

  const methods = (id, type, phase, sky) => index.get(type)
    .filter(r => r.id === id && matchesWindow(r.w, type, phase, sky, {})).map(r => r.w.method);
  for (const type of ['steel', 'psychic']) {
    assert.deepEqual(methods(375, type, 'day', 'rain'), ['evolved']);
    assert.deepEqual(methods(375, type, 'day', 'storm'), ['direct']);
  }
  assert.deepEqual(methods(297, 'fighting', 'day', 'storm'), ['evolved']);
  assert.deepEqual(methods(297, 'fighting', 'night', 'storm'), ['direct']);
  assert.deepEqual(methods(525, 'rock', 'day', 'rain'), ['evolved']);
  assert.deepEqual(methods(525, 'rock', 'day', 'storm'), ['direct']);
  assert.deepEqual(methods(284, 'water', 'day', 'rain'), ['evolved']);
  assert.deepEqual(methods(284, 'flying', 'day', 'rain'), []);
  assert.deepEqual(methods(214, 'bug', 'night', 'clear'), ['direct']);
});

test('quest flags keep the first encounter separate from each post-quest route and form', {skip: !existsSync(engine)}, async () => {
  const { createEngine } = await import(engine.href);
  const { g } = await createEngine({autoUpdate:false});
  g.Game.load();
  const wild = createWildDirectory(g, load('meta').types);
  const { Game, Adventure, DAYTIME } = g;
  const families = {
    'axew-nest': [610, 611, 612], 'egg:636': [636, 637], spiritomb: [442], 'rotom-tv': [479],
    'rotom-heat': [47901], 'rotom-wash': [47902], 'rotom-frost': [47903],
    'rotom-fan': [47904], 'rotom-mow': [47905]
  };
  const rows = [];
  const originalPhase = DAYTIME.forced;
  try {
    for (const [ci, chapter] of g.STORY.CHAPTERS.entries()) {
      for (const step of chapter.steps.filter(s => s.kind === 'route' && s.wild)) {
        const node = routeNode(g, ci, step);
        const habitat = g.HABITATS[Adventure.habitatKey(node)];
        const keys = Object.keys(habitat || {}).filter(key => key.startsWith('quest:'));
        if (!keys.length) continue;
        const local = wild(node, ci);
        const site = { ...encounterPlace(g, node, ci), unlocked: true };
        rows.push(...local);
        if (Adventure.isSafari(node)) continue; // All rotations are compared above.
        const climate = DAYTIME.indoorNode(node) ? {} : g.WEATHER.climateOf(node) || {};
        for (const key of keys) {
          const quest = key.slice(6);
          const ids = families[quest];
          for (const gifts of [{}, { [quest]: true }, Object.fromEntries(Object.keys(families)
            .filter(k => k !== quest).map(k => [k, true]))]) {
            Game.sandbox({ ...Game.S, adv: { ...Game.S.adv, gifts } }, () => {
              for (const phase of ['morning', 'day', 'night']) {
                DAYTIME.force(phase);
                for (const weather of ['clear', ...Object.keys(climate).filter(k => climate[k] > 0)]) {
                  if (phase === 'night' && g.CONFIG.WEATHER.TYPES[weather]?.daylight) continue;
                  const scene = { ...node, weather: weather === 'clear' ? null : weather };
                  const live = Adventure.zonePool(scene, ci, true, null, true)
                    .filter(e => ids.includes(e.id) && e.on && e.pct > 0).map(e => e.id);
                  const shown = local.filter(row => ids.includes(row.id) && row.encounterWindows.some(w =>
                    matchesEncounter(w, { ...site, phase, weather, gifts }))).map(row => row.id);
                  assert.deepEqual(shown.sort(), live.sort(), [ci + 1, quest, phase, weather].join('/'));
                  if (!gifts[quest]) assert.equal(live.length, 0, quest);
                }
              }
            });
          }
        }
      }
    }
  } finally {
    DAYTIME.force(originalPhase);
  }
  const quests = buildHabitatQuests(g, rows);
  assert.deepEqual(Object.fromEntries(Object.entries(quests).map(([k, q]) => [k, q.relatedIds])), families);
  for (const [key, quest] of Object.entries(quests)) {
    assert.equal(quest.questKey, key);
    const first = quest.questSteps.at(-1);
    assert.equal(first.id, families[key][0]);
    if (key.startsWith('rotom-') && key !== 'rotom-tv') {
      assert.deepEqual(first.caught, [479]);
      assert.equal(first.chance, 0.25);
    }
  }
  const [find, nest] = quests['axew-nest'].questSteps;
  assert.deepEqual([find.chapter, find.item, find.rate, find.unit, find.upTo], [73, 'axew-fang', 0.1, 'route', 10]);
  assert.deepEqual([nest.kind, nest.needs, nest.needN], ['static', find.item, find.upTo]);
  const [egg] = quests['egg:636'].questSteps;
  assert.deepEqual([egg.chapter, egg.kind, egg.skies, egg.sure], [70, 'egg', ['sun'], true]);
  assert.ok(egg.badge);
  const [tower] = quests.spiritomb.questSteps;
  assert.deepEqual([tower.chapter, tower.night, tower.caught.length, tower.needs, tower.needN], [52, true, 16, 'soul', 108]);
});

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
