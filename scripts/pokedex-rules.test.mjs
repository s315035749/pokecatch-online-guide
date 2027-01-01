import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createEngine } from '../../sim/core/engine.mjs';
import { verifyReferenceBuild } from './reference-build.mjs';
import { buildDexRules } from './pokedex-rules.mjs';
import { encounterPlace, matchesEncounter } from './encounter-location.mjs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const { g, manifest } = await createEngine({ autoUpdate: false });
const reference = verifyReferenceBuild(read('../../cache/app.js'), { ...manifest, version: g.CONFIG.VERSION });
// Keep the three generations of expectations independent of the generated dex.
// Holiday Pikachu builds retain both the Kalos palette and the split learnsets.
const holiday = ['d26d21e3d6', '85caf67db8', '3590dc75ba', 'e2057e16bb', '2211e63b0a',
  '89eb0ac82c', 'ab134b0fa7', 'facbf5cb7b', '8d943327fc'].includes(reference.build);
const pinkKalos = holiday || ['725f2cd2bb', '921f27e475', '34d9d7d808', '3414d6b575',
  '3d4b31f6fd', '9e78ef7b17'].includes(reference.build);
const target = pinkKalos || ['289ea66b06', 'b1a1792659'].includes(reference.build);
const { Game } = g;
Game.load();
const dex = JSON.parse(read('../docs/.vitepress/data/pokedex-full.json'));
const byId = new Map(dex.list.map(p => [p.id, p]));
if (reference.build === '8d943327fc') test('displayed sizes and Day Care roles match each form, including gated supports', () => {
  const { roles, hold, forest, wish, shinyEgg } = dex.dayCare;
  const state = Game.freshState();
  state.adv = { badges: [] };
  Game.sandbox(state, () => {
    for (const { id } of g.POKEDEX) {
      const entry = byId.get(id);
      assert.deepEqual([entry.height, entry.weight], [Game.DEX[id].height, Game.DEX[id].weight], String(id));
      assert.equal(Game.supportKey(id), forest.includes(roles[id]) ? null : roles[id] ?? null, String(id));
    }
    state.adv.badges.push('Forêt');
    for (const { id } of g.POKEDEX) {
      assert.equal(Game.supportOf({ id, shiny: true }), roles[id] ?? null, String(id));
      assert.equal(Game.supportOf({ id, shiny: false }), id === 132 ? null : roles[id] ?? null, String(id));
    }
    assert.equal(Game.supportKey(wish), null);
    assert.equal(wish, g.CONFIG.WISH.mon);
    for (const [key, rule] of Object.entries(g.CONFIG.PENSION.SUPPORTS)) assert.equal(hold[key], rule.hold);
    assert.deepEqual(shinyEgg, Array.from({ length: 6 }, (_, rank) => Game.supportFor(132, rank)));
  });
});
const forms = [42101, 52101, ...Array.from({ length: 19 }, (_, i) => 66601 + i), 66801,
  66901, 66902, 66903, 66904, 67001, 67002, 67003, 67004, 67101, 67102, 67103, 67104];

test('34 种形态：按形态 ID、等级、招式 ID 和来源 ID 核对两套完整快照', () => {
  const rows = forms.map(id => [id, Game.learnAllOf({ id })]);
  const digest = createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  assert.equal(digest, target ? '31e040a779c391403972490a7b1261cbc4b17900a996a36d6a06bdffdbb1579a'
    : 'b80fc9499a73dffd88c59df06642d0fbdb49db7778e608becdef259d389beebb');
  assert.equal(rows.reduce((n, [, moves]) => n + moves.length, 0), target ? 620 : 454);
  const shown = dex.list.filter(p => p.learnset);
  const expected = target ? [...forms, 421, 521, 666, 668, 669, 670, 671, ...(holiday ? [90125] : [])] : [];
  assert.deepEqual(new Set(shown.map(p => p.id)), new Set(expected));
  for (const { id, learnset } of shown) {
    assert.deepEqual(learnset.map(m => [m.lv, m.key, m.sourceId]), JSON.parse(JSON.stringify(Game.learnAllOf({ id }))), `#${id}`);
    assert.ok(learnset.every(m => m.nameZh && m.nameEn && byId.has(m.sourceId) && g.MOVES[m.key]));
  }
  if (target) {
    const level = id => byId.get(id).learnset.find(m => m.key === 'bug-buzz').lv;
    assert.deepEqual([level(66601), level(66616)], [47, 48]);
    assert.ok(byId.get(42101).learnset.some(m => m.key === 'solar-beam' && m.lv === 54));
  }
});

test('拒绝错误的构建、过期的升级等级和招式 ID', () => {
  const raw = JSON.parse(read('../../data/raw/pokedex.json'));
  for (const change of [{ build: 'invalid' }, { sha256: 'invalid' }, { version: 'invalid' }]) {
    assert.throws(() => buildDexRules(g, { ...reference, ...change }, raw), /Unknown reference build/);
  }
  assert.throws(() => buildDexRules({ CONFIG: { VERSION: 'invalid' } }, reference, raw), /Unsupported/);
  assert.throws(() => buildDexRules({ CONFIG: g.CONFIG, BUILD: 'invalid' }, reference, raw), /Unsupported/);
  const mixed = { CONFIG: g.CONFIG, BUILD: g.BUILD, Game: {
    learnAllOf: ({ id }) => [[id === 66601 ? 47 : 38, 'bug-buzz', id]]
  } };
  assert.throws(() => buildDexRules(mixed, reference, raw), /Unknown Vivillon learnsets/);
  const move = raw.find(p => p.id === 67104).learn[0];
  move[0]++;
  assert.throws(() => buildDexRules(g, reference, raw), /#67104/);
  move[0]--;
  move[1] = 'invalid';
  assert.throws(() => buildDexRules(g, reference, raw), /#67104/);
});

test('地区图鉴使用客户端的图鉴色，卡洛斯首页保留蓝色', () => {
  const grid = JSON.parse(read('../docs/.vitepress/data/pokedex-grid.json'));
  const kalos = grid.regions.find(r => r.key === 'kalos');
  assert.deepEqual([kalos.nameZh, kalos.nameEn], ['卡洛斯', 'Kalos']);
  for (const region of grid.regions) {
    const source = g.STORY.REGIONS.find(r => r.key === region.key);
    assert.equal(region.color, source.color, region.key);
  }
  const source = g.STORY.REGIONS.find(r => r.key === 'kalos');
  assert.equal(source.home ?? source.color, '#3b6fe0');
  assert.equal(kalos.color, pinkKalos ? '#d8709a' : '#3b6fe0');
});

test('未知图腾：旧档中已捕获、仅见过和已失去的形态分别判定', async () => {
  const ids = [...g.UNOWN.ids];
  assert.equal(ids.length, 28);
  assert.deepEqual(dex.dexRules, target
    ? { version: reference.version, build: reference.build, unownSpeciesIds: ids } : undefined);
  assert.equal(new Set(ids.map(id => byId.get(id).id)).size, 28);
  const other = ids.slice(1);
  // An entry without a currently owned Pokémon is lost, not caught. Use a
  // separate engine for that case because the client caches ownership.
  const lost = (await createEngine({ autoUpdate: false })).g.Game;
  lost.load();
  lost.sandbox({ ...lost.S, dex: { 20127: { caught: 1 } }, mons: [] }, () => {
    assert.equal(lost.dexState(201), target ? 'lost' : 'unknown');
  });
  Game.sandbox({ ...Game.S, dex: Object.fromEntries(other.map(id => [id, { caught: 1 }])),
    mons: other.map(id => ({ id, uid: String(id) })) }, () => {
    assert.equal(Game.dexState(201), target ? 'caught' : 'unknown');
    assert.equal(Game.inDex(201), false);
    assert.ok(other.every(id => Game.dexState(id) === 'caught'));
  });
  for (const id of other) {
    Game.sandbox({ ...Game.S, dex: {}, seen: { [id]: true } }, () => {
      assert.equal(Game.dexState(201), target ? 'seen' : 'unknown');
    });
  }
});

test('冬季蛋新增的两个卡洛斯家族，不把进化型写成指定奖励', () => {
  const rows = dex.list.filter(p => p.winterEgg);
  assert.deepEqual(rows.map(p => p.id).sort((a,b) => a-b), target ? [698,699,712,713] : []);
  for (const p of rows) {
    assert.equal(p.winterEgg.familyId, Game.candyFamily(p.id));
    assert.equal(p.winterEgg.region, Game.regionOfDex(p.id));
    assert.ok(Game.familyOf(p.winterEgg.familyId).includes(p.id));
  }
});

test('花色与南瓜尺寸说明不依赖已删除的 slugOf', () => {
  for (const id of forms.filter(id => id >= 66901)) {
    assert.match(byId.get(id).formNote, /花蓓蓓/);
    assert.match(byId.get(id).formNoteEn, /Flabébé/);
  }
  for (const id of [71001,71002,71003,71101,71102,71103]) {
    assert.match(byId.get(id).formNote, /尺寸/);
    assert.match(byId.get(id).formNoteEn, /size/);
  }
});

test('22 个野蛮鲈鱼路线节点：5 个室内节点、宝可梦村雨天和清晨边界', () => {
  // The published legacy snapshots have no indoor field. Derive it independently.
  const indoorKeys = new Set();
  for (const [ch, chapter] of g.STORY.CHAPTERS.entries()) {
    for (const step of chapter.steps) {
      const node = { ...step, ch };
      if (step.kind === 'route' && step.wild && g.DAYTIME.indoorNode(node)) {
        indoorKeys.add(encounterPlace(g, node, ch).locationKey);
      }
    }
  }
  for (const id of [550, 55001]) {
    const p = byId.get(id);
    const windows = p.encounterWindows;
    assert.equal(windows.length, 22);
    assert.equal(windows.filter(w => indoorKeys.has(w.locationKey)).length, 5);
    for (const w of windows) {
      const indoor = indoorKeys.has(w.locationKey);
      if (target || w.indoor !== undefined) assert.equal(Boolean(w.indoor), indoor);
      if (indoor) assert.deepEqual(w.weather, ['clear']);
      const village = w.chapter === 96 && w.location === 'Village Pokémon';
      if (village) assert.deepEqual(w.weather, ['rain']);
      for (const phase of ['morning','day','night']) {
        const local = { ...w, phase, weather: village ? 'rain' : 'clear', unlocked: true };
        const expected = (!target && indoor) || (id === 550 ? phase === 'night' : phase !== 'night');
        assert.equal(matchesEncounter(w, local), expected, `${id} ${w.location} ${phase}`);
      }
    }
    assert.ok(windows.some(w => w.location === 'Village Pokémon'));
    if (target) {
      assert.match(p.formNote, /蓝条纹.*夜晚.*红条纹/);
      assert.match(p.formNoteEn, /Blue.*red.*night/);
      assert.doesNotMatch(p.formNote, /不受昼夜限制/);
    } else if (id === 55001) assert.match(p.formNote, /室内不受昼夜限制/);
  }
});


test('荒废酒店：排除室内无效的夜间、雨天候选，不误删可用的野生遭遇', () => {
  const ci = 92;
  const step = g.STORY.CHAPTERS[ci].steps.find(s => s.kind === 'route' && s.name === 'Hôtel Désolation');
  const node = { ...step, ch: ci, weather: null };
  assert.equal(g.DAYTIME.indoorNode(node), true);
  const phase = g.DAYTIME.forced;
  try {
    for (const time of ['morning', 'day', 'night']) {
      g.DAYTIME.force(time);
      const candidates = g.Adventure.zonePool(node, ci, true, null, false);
      const active = candidates.filter(p => p.on && p.pct > 0);
      assert.ok(active.length > 0);
      for (const id of [60, 92]) {
        assert.equal(candidates.some(p => p.id === id), !target);
        assert.ok(!active.some(p => p.id === id));
        assert.ok(!byId.get(id).encounterWindows.some(w => w.location === node.name));
      }
    }
  } finally {
    g.DAYTIME.force(phase);
  }
});
