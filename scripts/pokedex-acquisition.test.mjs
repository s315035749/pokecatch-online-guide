import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc';
import { createEngine } from '../../sim/core/engine.mjs';
import { verifyReferenceBuild } from './reference-build.mjs';
import { enrichPokedex } from './pokedex-acquisition.mjs';
import { buildDexSearch } from '../docs/.vitepress/theme/utils/pokedexSearch.ts';
import { deoxysWeek, specialNotes, worldForms, raidOnly } from './reference-special.mjs';

const read = name => readFileSync(new URL(`../docs/.vitepress/${name}`, import.meta.url), 'utf8');
const { g, manifest } = await createEngine({ autoUpdate: false });
const reference = verifyReferenceBuild(readFileSync(new URL('../../cache/app.js', import.meta.url)), {
  ...manifest, version: g.CONFIG.VERSION
});
const hasFairyPlate = reference.build !== '293b5bb7e4';
const original = JSON.parse(read('data/pokedex-full.json')).list;
const grid = JSON.parse(read('data/pokedex-grid.json'));
const list = enrichPokedex(structuredClone(original), { g });
const dex = new Map(list.map(p => [p.id, p]));
const get = id => dex.get(id);
const edge = id => get(id).evoFrom.itemSource;
const legend = id => get(id).legendInfo;

test('图鉴与引擎一致，重复生成不改变结果、顺序或其他渠道', () => {
  assert.equal(list.length, g.POKEDEX.length);
  assert.deepEqual(new Set(dex.keys()), new Set(g.POKEDEX.map(p => p.id)));
  assert.deepEqual(list.map(p => p.id), original.map(p => p.id));
  for (const p of original) {
    assert.deepEqual(get(p.id).megaInfo, p.megaInfo);
    assert.deepEqual(get(p.id).habitats.filter(h => h.startsWith('Ch.102 ')), p.habitats.filter(h => h.startsWith('Ch.102 ')));
  }
  assert.deepEqual(enrichPokedex(structuredClone(list), { g }), list);
  assert.doesNotMatch(JSON.stringify(list), /undefined|牙牙之牙|见第 4 节/);
});

test('94 条道具进化关系的两端共享双语来源，限定商品先取得再补购', () => {
  const items = new Set();
  let count = 0;
  for (const [id, choices] of Object.entries(g.EVOLUTIONS)) {
    for (const e of choices.filter(e => e.item)) {
      count++;
      const forward = get(+id).evoTo.find(n => n.id === e.to);
      const reverse = get(e.to).evoFrom;
      assert.equal(reverse.id, +id);
      assert.equal(forward.cond, reverse.cond);
      assert.equal(forward.condEn, reverse.condEn);
      const source = edge(e.to);
      assert.deepEqual(forward.itemSource, source);
      assert.equal(source.id, e.item);
      assert.ok(source.first.zh && source.first.en);
      const shop = g.CONFIG.SHOP.find(s => s.id === e.item);
      if (shop) assert.equal(shop.price, source.price);
      if (shop?.once) {
        assert.equal(source.requires, shop.once);
        assert.ok(source.repeat.zh.includes('500,000') && source.repeat.en.includes('500,000'));
        assert.notEqual(source.unit, 'shop');
      }
      if (source.underground?.pool === 'evo-item-sinnoh') assert.equal(source.underground.floor, 25);
      items.add(e.item);
    }
  }
  assert.equal(count, 94);
  assert.equal(items.size, 28);
  assert.match(edge(26).first.zh, /1\/5.*1\/6.*1\/10/);
  assert.doesNotMatch(edge(471).first.zh, /关都|1\/6/);
  assert.match(edge(292).first.zh, /Lv.20.*另一只/);
  assert.deepEqual(get(291).acquisition, edge(292).first);
});

test('道具事件与候选顺序分开，退潮、携带、首次触发各有前置', () => {
  for (const id of [350, 367, 368, 683, 685]) {
    assert.equal(edge(id).eventRate, 0.7);
    assert.equal(edge(id).rate, 0.1);
    assert.doesNotMatch(get(id).evoFrom.cond, /掉落率|刷图/);
  }
  assert.match(edge(350).first.zh, /退潮/);
  for (const [first, second] of [[483, 484], [643, 644]]) {
    const a = legend(first).itemSource, b = legend(second).itemSource;
    assert.deepEqual(b.prior, [a.id]);
    assert.equal(a.rate, 0.05);
    assert.equal(b.eventRate, 0.7);
    assert.match(legend(second).cond, /已取得或未抽中/);
  }
  assert.match(legend(49201).cond, /白天.*队伍.*70%.*100%/);
  for (const id of [64101, 64201, 64501]) assert.match(legend(id).cond, /土地云.*70%.*10%/);
});

test('化石、侦测镜和六个谜题不覆盖其他直接来源', () => {
  for (const [id, ch] of [[138,7],[140,7],[142,7],[345,37],[347,37],[408,49],[410,49],[564,68],[566,68],[696,88],[698,88]]) {
    assert.ok(get(id).habitats.some(s => s.includes(`Ch.${ch} `) && s.includes('复活')));
    assert.ok(get(id).habitatsEn.some(s => /reviv/i.test(s)));
  }
  assert.ok(get(104).habitats.includes('Ch.5 宝可梦塔'));
  assert.ok(get(352).habitats.some(h => h.includes('游戏城')));
  for (const id of [92,93,104]) assert.equal(get(id).habitats.filter(h => h.includes('检视镜')).length, 1);
  for (const [key, door] of Object.entries(g.LegendZones.RIDDLES)) {
    assert.ok(get(door.legend).guideLinks[0].endsWith(`#riddle-${key}`));
    assert.match(legend(door.legend).cond, /展示|等待/);
  }
  assert.match(legend(378).cond, /120 秒/);
});

test('石板形态与配置双向对应，捕获本体与消耗石板分开说明', () => {
  const plates = Object.entries(g.CONFIG.UNDERGROUND.LOOT.PLATES);
  assert.equal(plates.length, hasFairyPlate ? 17 : 16);
  assert.deepEqual(new Set(g.FORMS.formsOf(493)), new Set([493, ...plates.map(([type]) => g.FORMS.plateForm(type))]));
  assert.match(legend(493).cond, /通关神奥联盟.*世界首领.*击破护盾.*捕获期.*本体/);
  assert.match(legend(493).condEn, /Sinnoh League.*World Boss.*breaks the shield.*base Arceus.*capture phase/);
  assert.doesNotMatch(legend(493).cond, /不能直接捕获/);
  assert.doesNotMatch(legend(493).condEn, /cannot be caught directly/);
  for (const [type, key] of plates) {
    const p = get(g.FORMS.plateForm(type));
    assert.equal(g.FORMS.plateOf(p.id), type);
    assert.equal(g.FORMS.baseOf(p.id), 493);
    assert.ok(p.formNote.includes(g.I18N['zh-Hans'][key]) && p.formNoteEn.includes(g.I18N.en[key]), type);
    assert.match(p.formNote, /世界首领开放.*已登场或图鉴已有记录.*地下通道第 25 层及以上.*挖墙或击败守卫/);
    assert.match(p.formNoteEn, /World Boss is unlocked.*appeared or be in your Pokédex.*walls or defeat guards.*Underground.*floor 25 or higher/);
    assert.match(p.formNote, /本体.*给予石板.*消耗.*永久改变形态.*每种形态限持有一只/);
    assert.match(p.formNoteEn, /Give Plate.*base Arceus.*consumes.*permanently changes.*one of each form/);
    assert.match(p.legendInfo.cond, /不能直接捕获/);
    assert.match(p.legendInfo.condEn, /cannot be caught directly/);
    assert.ok(p.legendInfo.cond.includes(legend(493).cond));
    assert.ok(p.legendInfo.condEn.includes(legend(493).condEn));
  }
});

test('世界首领未开放或阿尔宙斯尚未登场且无记录时不掉石板，解锁后从第 25 层起掉落', async () => {
  const { g: sim } = await createEngine({ autoUpdate: false });
  const { Game, STORY, CONFIG, WorldBoss, Underground } = sim;
  Game.load();
  const league = STORY.chaptersOf('sinnoh').filter(i => STORY.CHAPTERS[i].league).at(-1);
  const loot = CONFIG.UNDERGROUND.LOOT;
  assert.ok(loot.ITEMS.find(item => item.kind === 'plate').guard);
  const type = loot.PLATES.fairy ? 'fairy' : 'fire';
  const check = (open, recorded, available) => {
    Game.S.adv = { unlocked: league + Number(open), badges: [] };
    Game.S.seen = recorded ? { 493: true } : {};
    assert.equal(WorldBoss.open(), open);
    assert.equal(Underground.arceusOut(), available);
    const [before, after] = Underground.plateOdds(type, [[24, 24], [25, 25]]).rows;
    assert.equal(before.other, 0);
    assert.equal(after.other > 0, available);
  };
  check(false, true, false);
  check(true, false, false);
  check(true, true, true);
  Game.S.wb = { live: true };
  check(true, false, true);
});

test('妖精石板、阿尔宙斯形态和制裁光砾对应同一属性', () => {
  const plate = g.CONFIG.UNDERGROUND.LOOT.PLATES.fairy;
  if (!hasFairyPlate) {
    assert.equal(plate, undefined);
    assert.ok(!dex.has(49317));
    return;
  }
  assert.equal(plate, 'Plaque Pixie');
  assert.equal(g.FORMS.plateForm('fairy'), 49317);
  assert.equal(g.FORMS.plateOf(49317), 'fairy');
  const form = g.POKEDEX.find(p => p.id === 49317);
  assert.ok(form.learn.some(([lv, key]) => lv === 100 && key === 'judgment-fairy'));
  assert.ok(form.learnAll.some(([lv, key]) => lv === 90 && key === 'judgment-fairy'));
  const move = g.MOVES['judgment-fairy'];
  assert.deepEqual([move.type, move.power], ['fairy', 100]);
  const search = buildDexSearch(list, grid);
  for (const term of ['493-Q', '#49317']) assert.deepEqual([...search(term, () => false).ids], [49317]);
  for (const term of ['阿尔宙斯（妖精）', 'Arceus (Fairy)']) {
    const result = search(term, () => false);
    assert.deepEqual([...result.exact], [49317]);
    assert.deepEqual(result.ids, new Set(g.FORMS.formsOf(493)));
  }
});

test('任务前后、联盟计数和群战单位不混用', () => {
  for (const id of g.CONFIG.ONLINE_TRADE.QUEST) assert.equal(get(id).tradeInfo.zh, specialNotes(id).zh);
  for (const id of [610,611,612]) assert.match(get(id).questSteps.zh, /生成路线.*10%.*断牙.*10 颗/);
  for (const id of [636,637]) assert.match(get(id).questSteps.zh, /通关合众联盟后.*首次.*大晴天/);
  assert.match(get(442).questSteps.zh, /16 种.*20%.*108.*夜晚/);
  assert.match(get(490).acquisition.zh, /20 颗.*不计.*70%/);
  const fixedEggColors = ['0.6.342', '0.6.35', '0.6.351', '0.6.401', '0.6.41'].includes(reference.version);
  if (reference.build === '2211e63b0a' || fixedEggColors) {
    const routes = g.STORY.CHAPTERS.flatMap((chapter, i) => chapter.steps.flatMap(s => {
      const first = s.loot?.['egg:490'];
      const gift = s.loot?.['egg:490:shiny'];
      if (!first && !gift) return [];
      assert.deepEqual([s.item, first.badge, first.eggs, first.p, !!first.sure, !!first.shiny],
        [true, 'Maître Sinnoh', 20, 1, false, false]);
      assert.deepEqual([gift.badge, gift.after, gift.eggs, ...gift.team, gift.sure, gift.p, gift.shiny, !!gift.plain],
        ['Maître Sinnoh', 490, 100, 490, true, 1, true, true]);
      return [i + 1];
    }));
    assert.deepEqual([...routes], [59, 60, 66]);
    if (fixedEggColors) {
      assert.ok(g.CONFIG.PENSION.SHINY_LOCK.includes(490));
      assert.equal(g.CONFIG.ITEM_EVENT_CHANCE, 0.7);
      assert.match(get(490).acquisition.zh, /再孵化 100 颗蛋.*上阵.*全是异色.*普通色/s);
      assert.match(get(490).acquisition.en, /100 more Eggs.*active party.*all your Manaphy are Shiny.*regular/s);
      const { zh, en } = get(490).acquisition;
      assert.match(zh, /Ch\.59 的 220 号.*Ch\.60 的 223 号.*Ch\.66 的 226 号.*必得第二颗任务蛋/);
      assert.match(en, /20 new Eggs.*Earlier hatches do not count.*70%.*Route 220, 223 or 226 .*Ch\.59, 60 or 66.*guaranteed second quest Egg/s);
      assert.match(zh, /第一颗任务蛋固定为普通色.*第二颗通常为异色.*不受异色孵化加成影响/);
      assert.match(en, /first quest Egg is always regular.*second is Shiny.*boosts affect neither Egg/i);
      assert.deepEqual(original.find(p => p.id === 490).acquisition, { zh, en });
    } else {
      assert.match(get(490).acquisition.zh, /再孵 100 颗蛋.*入队.*只持有异色.*普通色/);
      assert.match(get(490).acquisition.en, /100 more Eggs.*in your party.*only Shiny Manaphy.*regular/);
    }
  } else {
    assert.ok(!g.STORY.CHAPTERS.some(ch => ch.steps.some(s => s.loot?.['egg:490:shiny'])));
    assert.doesNotMatch(get(490).acquisition.zh, /第二颗(?:任务)?蛋/);
    assert.doesNotMatch(get(490).acquisition.en, /second (?:quest )?Egg/i);
  }
  assert.match(legend(716).cond, /50 颗.*不计/);
  assert.match(legend(717).cond, /30,000.*也计入/);
  assert.match(legend(718).cond, /无需上阵.*5%.*群战整场只判一次.*100.*终结洞窟.*游走/);
  assert.match(legend(719).cond, /持有小碎钻.*2.5%.*不是/);
});

test('四周异色顺序和 4 个卡带的双重前置不替换普通门槛', () => {
  const forms = Array.from(g.LegendZones.ZONES.find(z => z.id === 386).forms);
  for (let i = 0; i < 4; i++) {
    const t = Date.UTC(2026, 11, 21 + 7 * i);
    const id = forms[Math.floor(Date.parse(g.Tower.weekKey(t)) / 604800000) % 4];
    assert.equal(deoxysWeek(t).id, id);
    assert.notEqual(deoxysWeek(t - 1).id, id);
    assert.deepEqual(legend(id).shinyUnlock.rotation, forms);
    assert.match(legend(id).cond, /1,000 BP/);
    assert.doesNotMatch(legend(id).shinyUnlock.zh, /船票/);
  }
  assert.equal(legend(649).shinyUnlock.requiredStage, 5);
  if (['9e78ef7b17', 'd26d21e3d6', '85caf67db8', '3590dc75ba', 'e2057e16bb', '2211e63b0a', '89eb0ac82c', '4683d5b759', 'ab134b0fa7', 'facbf5cb7b', '8d943327fc'].includes(reference.build)) {
    assert.equal(g.CONFIG.ELITE.CHROMA.CATCH, 0.01);
    for (const id of [...forms, 649]) {
      assert.match(legend(id).shinyUnlock.zh, /从第一次胜利起，每胜投 1 球，捕获率 1%/);
      assert.match(legend(id).shinyUnlock.en, /Every win, including the first, gives one throw at 1%/);
      assert.deepEqual(original.find(p => p.id === id).legendInfo.shinyUnlock, legend(id).shinyUnlock);
    }
  }
  for (const id of [64901,64902,64903,64904]) {
    const unlock = legend(id).shinyUnlock;
    assert.deepEqual(unlock.requiresCaught, [649,id]);
    assert.deepEqual(unlock.requiresHeld, [id]);
    assert.equal(unlock.kind, 'chromaOf');
    assert.match(legend(id).cond, /精英/);
    assert.doesNotMatch(get(id).formNote, /装备/);
  }
  const unlocks = list.filter(e => e.legendInfo?.shinyUnlock);
  const weekly = unlocks.filter(e => e.legendInfo.shinyUnlock.kind === 'worldBoss');
  assert.equal(unlocks.length - weekly.length, 9);
  assert.deepEqual(new Set(weekly.map(e => e.id)),
    new Set(['facbf5cb7b', '8d943327fc'].includes(reference.build) ? g.FORMS.formsOf(493) : []));
});

test('晴天形态三条来源、13 处自然大晴天和 18 种世界花纹', () => {
  const sunny = get(42101);
  assert.deepEqual(sunny.formSources.map(s => s.sourceKind), ['wild','honey','egg']);
  const places = sunny.formSources[1].locations;
  assert.equal(places.length, 13);
  assert.ok(places.every(p => p.zh && p.en && !p.zh.includes('215号道路')));
  assert.equal(get(421).formSources, undefined);
  assert.equal(new Set(worldForms).size, 18);
  assert.ok(raidOnly.every(id => !worldForms.includes(id) && get(id).formNote.includes('团体战')));
});

test('名称家族、编号精确、特殊个体和文字命中互不串联', () => {
  const search = buildDexSearch(list, grid);
  for (const q of ['小火龙','Charmander','CHARMANDER']) {
    const { ids, exact } = search(q, () => false);
    assert.deepEqual(exact, new Set([4]));
    assert.deepEqual(ids, new Set([4,5,6,70061,70062]));
  }
  for (const [q, id] of [['#004',4],['4',4],['No.006',6],['006-MX',70061],['#64902',64902],['#025',25]]) {
    assert.deepEqual([...search(q, () => true).ids], [id]);
  }
  assert.deepEqual([...search('皮卡丘（特别个体）', () => false).ids], [90025]);
  if (['d26d21e3d6', '85caf67db8', '3590dc75ba', 'e2057e16bb', '2211e63b0a', '89eb0ac82c', 'ab134b0fa7', 'facbf5cb7b', '8d943327fc'].includes(reference.build)) {
    for (const q of ['圣诞皮卡丘', 'Holiday Pikachu', '#90125']) assert.deepEqual([...search(q, () => false).ids], [90125]);
  }
  for (const id of [90025,90125,90225,17201]) assert.ok(!search('皮卡丘', () => false).ids.has(id));
  assert.deepEqual([...search('某个地点', p => p.id === 4).ids], [4]);
  assert.ok(!search('火', () => false).ids.has(70061) || get(70061).nameZh.includes('火'));
});

test('解密链接包含具体图鉴 ID，所有锚点都存在', () => {
  const guide = read('theme/components/SecretsGuideView.vue');
  for (const p of list) for (const path of p.guideLinks ?? []) {
    if (!path.includes('secrets')) continue;
    const url = new URL(path, 'https://example.invalid');
    assert.equal(url.searchParams.get('id'), String(p.id));
    assert.ok(guide.includes(`'${url.hash.slice(1)}'`), path);
  }
});

for (const name of ['PokedexView','PokedexGameGrid','QuickDexModal']) test(`${name} 单文件编译`, () => {
  const filename = `${name}.vue`;
  const { descriptor, errors } = parse(read(`theme/components/${filename}`), { filename });
  assert.deepEqual(errors, []);
  const { bindings } = compileScript(descriptor, { id: name });
  const result = compileTemplate({ id: name, filename, source: descriptor.template.content, compilerOptions: { bindingMetadata: bindings } });
  assert.deepEqual(result.errors, []);
});
