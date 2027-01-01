import {
  specialNotes, deoxysForms, deoxysSteps, genesectDrives, genesectSteps,
  questTrades, patternRegions, patternWeights, worldTradePatterns, wantedPatterns, raidOnly, zoneChangeDays
} from './reference-special.mjs';

import { secondEgg, eggColor } from '../shared/manaphy-egg.mjs';

// Enrich the in-memory fullList before sync-data writes it. Never load generated data here.
const pair = (zh, en) => ({ zh, en });

// Keep the pre-0.6.291 capture instructions when regenerating archived Pokédex tables.
const legacyDeoxys = pair('通过精英 V 后，异色挑战按普通、攻击、防御、速度循环，每周一 00:00 UTC 切换。战胜后再打捕获战，各形态分别记录战胜和捕获。',
  'After Elite V, the Shiny challenge rotates Normal, Attack, Defense and Speed each Monday at 00:00 UTC. Win to open the capture battle. Wins and catches are tracked per form.');
const legacyGenesect = pair('盖诺赛克特本体通过精英 V 后，先战胜异色本体，再打捕获战。只有捕获异色本体后才可能开放卡带形态的异色捕获战。',
  'Clear Elite V on base Genesect, win its Shiny challenge, then catch it in the capture battle. Drive forms require the Shiny base catch.');


const percent = n => `${Number((100 * n).toFixed(4))}%`;
const local = (g, name) => pair(g.I18N['zh-Hans'][name], g.I18N.en[name]);
const place = (g, { ch, name }) => {
  const p = local(g, name);
  return pair(`Ch.${ch + 1} ${p.zh}`, `Ch.${ch + 1} ${p.en}`);
};
const secrets = id => `/reference/secrets#${id}`;
const underground = '/guide/underground';
const worldBoss = '/guide/world-boss';
const honey = '/reference/honey-tree';
const shell = pair(
  '让一只土居忍士在 Lv.20 进化为铁面忍者，获得美丽空壳。对另一只土居忍士使用，才能得到脱壳忍者。',
  'Evolve a Nincada into Ninjask at Lv.20 to get a Shed Shell. Use it on a different Nincada to get Shedinja.'
);

export function plateName(g, type) {
  const key = g.CONFIG.UNDERGROUND.LOOT.PLATES[type];
  const name = local(g, key);
  if (!key || !name.zh || !name.en) throw new Error(`Missing Plate name for ${type}`);
  return name;
}

function firstFloor(loot, group) {
  return loot.BANDS[group.w.findIndex(n => n > 0)];
}

function stonePickup(g, id) {
  const { STORY, Game } = g;
  // itemOdds normalizes the active table, then omits the random-stone row.
  const rates = STORY.CHAPTERS.flatMap((chapter, i) => {
    if (!chapter.steps.some(s => s.kind === 'route' && s.item) || !Game.shopStones(i).includes(id)) return [];
    const nonStone = g.Adventure.itemOdds(i).reduce((sum, item) => sum + item.p, 0);
    return [1 - nonStone];
  });
  const range = `${(Math.min(...rates) * 100).toFixed(2)}%–${(Math.max(...rates) * 100).toFixed(2)}%`;
  const event = percent(g.CONFIG.ITEM_EVENT_CHANCE);
  const pools = new Map();
  for (const key of ['kanto', 'johto', 'hoenn', 'sinnoh', 'unova', 'kalos']) {
    const ch = STORY.firstChapterOf(key);
    const stones = Game.shopStones(ch);
    if (!stones.includes(id)) continue;
    const regions = pools.get(stones.length) || [];
    regions.push(local(g, STORY.regionOf(ch).name));
    pools.set(stones.length, regions);
  }
  const shares = (lang, sep) => [...pools].map(([n, regions]) =>
    `${regions.map(r => r[lang]).join(sep)} 1/${n}`).join(lang === 'zh' ? '，' : ', ');
  return pair(
    `有拾取点的普通路线有 ${event} 概率触发道具事件。未被特殊道具替换时，抽到进化石的概率随徽章进度变化，约为 ${range}。抽中进化石后，指定石的概率为：${shares('zh', '、')}。同一地区重复拾取同种随机石改得金币。城镇随机道具也可能是进化石。`,
    `Regular routes with pickups have a ${event} item event chance. Unless a special drop takes priority, the stone chance per event is about ${range}, depending on badge progress. Given a stone, the share by route is ${shares('en', '/')}. Repeat random finds of the same stone in that region give money instead. Town item events can also roll stones.`
  );
}

// A route roll creates the event. Only then are unclaimed eligible items checked in order.
function pickup(g, steps, item) {
  const routes = steps.filter(s => s.loot?.[item]);
  if (!routes.length) return null;
  const route = routes[0];
  const loot = route.loot[item];
  const keys = Object.keys(route.loot);
  const prior = keys.slice(0, keys.indexOf(item));
  const rate = loot.p ?? loot;
  const eventRate = loot.sure ? 1 : g.CONFIG.ITEM_EVENT_CHANCE;
  const places = routes.map(s => place(g, s));
  return { places, rate, eventRate, prior, tide: route.tide, requires: loot.owns || [],
    unit: 'itemEvent', chapters: routes.map(s => s.ch + 1) };
}

function itemSource(g, steps, id) {
  if (id === 'shed-shell') return { id, first: shell, unit: 'evolution', requires: [290, 291] };
  const shop = g.CONFIG.SHOP.find(s => s.id === id);
  const price = shop.price.toLocaleString('en-US');
  const fixed = steps.find(s => s.kind === 'find' && s.item === id);
  const drop = pickup(g, steps, id);
  const loot = g.CONFIG.UNDERGROUND.LOOT;
  const pool = loot.ITEMS.find(group => group.of?.includes(id));
  const source = { id, price: shop.price, requires: shop.once || shop.region || null, unit: 'shop' };
  const zh = [], en = [];
  if (fixed) {
    const p = place(g, fixed);
    zh.push(`${p.zh}固定拾取。`);
    en.push(`Fixed pickup at ${p.en}.`);
    source.unit = 'fixed';
  }
  if (drop) {
    const p = drop.places[0];
    const tide = drop.tide === 'low';
    zh.push(`${p.zh}${tide ? '（浅滩洞穴退潮时进入）' : ''}：每次经过有 ${percent(drop.eventRate)} 概率触发道具事件，事件中有 ${percent(drop.rate)} 概率拾取。`);
    en.push(`${p.en}${tide ? ' (enter Shoal Cave at low tide)' : ''}: ${percent(drop.eventRate)} chance of an item event per visit, then ${percent(drop.rate)} per event.`);
    Object.assign(source, { unit: drop.unit, rate: drop.rate, eventRate: drop.eventRate });
  }
  if (!shop.once) {
    const region = shop.region && local(g, g.STORY.regionOf(g.STORY.firstChapterOf(shop.region)).name);
    zh.push(`${region ? `解锁${region.zh}后，` : ''}商店售价 ${price}。`);
    en.push(`${region ? `Unlock ${region.en} first. ` : ''}Shop price: ${price}.`);
    if (id.endsWith('-stone')) {
      const note = stonePickup(g, id);
      zh.push(note.zh);
      en.push(note.en);
    }
  } else {
    source.repeat = pair(`首次取得后可在商店补购，售价 ${price}。`, `After the first pickup, buy more in the shop for ${price}.`);
  }
  if (pool) {
    const floor = firstFloor(loot, pool);
    const first = !zh.length;
    source.underground = { floor, pool: pool.id, guard: pool.guard };
    if (first) source.unit = 'underground';
    zh.push(`${first ? '取得神奥森林徽章后，' : '也可在'}地下通道第 ${floor} 层起的墙壁和守卫奖励中${first ? '有机会找到，领取探索奖励后解锁补购' : '找到'}。`);
    en.push(`${first ? 'Earn the Sinnoh Forest Badge. ' : ''}Underground walls and guards can drop it from floor ${floor}.${first ? ' Collect the expedition rewards to unlock the shop.' : ''}`);
  }
  source.first = pair(zh.join(''), en.join(' '));
  return source;
}

function evolutions(g, byId, steps) {
  const sources = new Map();
  for (const [from, choices] of Object.entries(g.EVOLUTIONS)) {
    for (const { item, to } of choices) {
      if (!item) continue;
      const forward = byId.get(+from)?.evoTo.find(link => link.id === to);
      const reverse = byId.get(to)?.evoFrom;
      if (!forward || reverse?.id !== +from) throw new Error(`Missing Pokédex evolution ${from} → ${to}`);
      if (!sources.has(item)) sources.set(item, itemSource(g, steps, item));
      const source = sources.get(item);
      for (const edge of [forward, reverse]) {
        edge.itemSource = source;
        // The five old appended notes quote the conditional rate as a per-run rate.
        if (source.unit === 'itemEvent') {
          edge.cond = edge.cond.replace(/（Ch\.[^）]+）/u, '');
          edge.condEn = edge.condEn.replace(/ \(Ch\.[^)]+\)/u, '');
        }
      }
    }
  }
  byId.get(291).acquisition = shell;
}

const fossils = [
  [138, '贝壳化石', 'Helix Fossil', 2, '月见山', 'Mt. Moon', 7, '红莲岛研究所', 'Cinnabar Lab'],
  [140, '甲壳化石', 'Dome Fossil', 2, '月见山', 'Mt. Moon', 7, '红莲岛研究所', 'Cinnabar Lab'],
  [142, '秘密琥珀', 'Old Amber', 1, '深灰博物馆', 'Pewter Museum', 7, '红莲岛研究所', 'Cinnabar Lab'],
  [345, '根状化石', 'Root Fossil', 37, '幻影之塔', 'Mirage Tower', 37, '得文公司', 'Devon Corporation'],
  [347, '爪子化石', 'Claw Fossil', 37, '幻影之塔', 'Mirage Tower', 37, '得文公司', 'Devon Corporation'],
  [408, '头盖化石', 'Skull Fossil', 49, '黑金炭坑博物馆', 'Oreburgh Mining Museum'],
  [410, '盾甲化石', 'Armor Fossil', 49, '黑金炭坑博物馆', 'Oreburgh Mining Museum'],
  [564, '盖子化石', 'Cover Fossil', 70, '荒野名胜区', 'Desert Resort', 68, '七宝博物馆', 'Nacrene Museum'],
  [566, '羽毛化石', 'Plume Fossil', 70, '荒野名胜区', 'Desert Resort', 68, '七宝博物馆', 'Nacrene Museum']
];

function replaceHabitat(entry, match, text) {
  const index = entry.habitats.findIndex(s => match.test(s));
  if (index < 0) throw new Error(`Missing source for #${entry.id}: ${match}`);
  entry.habitats[index] = text.zh;
  entry.habitatsEn[index] = text.en;
}

function story(byId) {
  for (const [id, zh, en, ch, site, siteEn, to, lab, labEn] of fossils) {
    replaceHabitat(byId.get(id), new RegExp(`^Ch\\.${ch} `), pair(
      `Ch.${ch} ${site}${id === 142 ? '拾取' : '二选一，选择'}${zh}，${to ? `在 Ch.${to} ${lab}` : '在馆内'}复活。`,
      `Ch.${ch} ${siteEn}: ${id === 142 ? 'pick up the' : 'choose the'} ${en}. Revive it ${to ? `at Ch.${to} ${labEn}` : 'in the museum'}.`
    ));
  }
  for (const id of [696, 698]) replaceHabitat(byId.get(id), /^Ch\.88 /, pair(
    'Ch.88 闪耀洞窟：宝宝暴龙与冰雪龙二选一，当场复活。',
    'Ch.88 Glittering Cave: choose Tyrunt or Amaura for immediate revival.'
  ));
  for (const id of [92, 93, 104]) {
    const entry = byId.get(id);
    const scope = pair(
      `Ch.5 宝可梦塔：在 Ch.6 火箭队基地取得西尔佛检视镜后返回，${id === 104 ? '击败剧情幽灵后获赠卡拉卡拉。' : '幽灵显形后可捕获。'}`,
      `Ch.5 Pokémon Tower: return with the Silph Scope from the Ch.6 Rocket Hideout. ${id === 104 ? 'Defeat the story ghost to receive Cubone.' : 'The ghosts become visible and catchable.'}`
    );
    // Cubone is a story gift; keep wild route labels intact for Gastly and Haunter.
    if (id === 104) replaceHabitat(entry, /宝可梦塔.*检视镜/, scope);
    else entry.acquisition = scope;
    entry.guideLinks = [secrets('mech-silph-scope')];
  }
  const kecleon = byId.get(352);
  kecleon.acquisition = pair('在 Ch.38 120号道路触发大吾剧情，取得得文侦测镜后可在 119、120、123号道路遇到变隐龙。游戏城兑换无需侦测镜。',
    'Meet Steven on Ch.38 Route 120 for the Devon Scope to find Kecleon on Routes 119, 120 and 123. The Game Corner exchange needs no scope.');
  kecleon.guideLinks = [secrets('mech-devon-scope')];
}

function legends(g, byId, steps) {
  const zones = g.LegendZones.ZONES;
  function condition(entry, text) {
    entry.legendInfo = { ...entry.legendInfo, cond: text.zh, condEn: text.en };
  }
  const wait = g.CONFIG.LEGEND_ZONE.RIDDLE_WAIT / 1000;
  const doors = {
    regirock: pair('取得平衡徽章，在沙漠遗迹展示队伍中的格斗系宝可梦。', 'Earn the Balance Badge. Show a Fighting type from your party in the Desert Ruins.'),
    regice: pair(`取得拳击徽章，在小岛横穴选择「等待」，留在房间内 ${wait} 秒。`, `Earn the Knuckle Badge. Select Wait in Island Cave and stay for ${wait} seconds.`),
    registeel: pair('取得羽毛徽章，在古代墓穴展示队伍中的飞行系宝可梦。', 'Earn the Feather Badge. Show a Flying type from your party in the Ancient Tomb.')
  };
  for (const z of zones.filter(z => z.cond.kind === 'door')) {
    const entry = byId.get(z.id);
    const key = z.cond.key;
    const riddle = g.LegendZones.RIDDLES[key];
    let note = doors[key];
    if (riddle.team) {
      const names = riddle.team.map(id => byId.get(id));
      const league = local(g, g.STORY.REGIONS.find(r => r.key === z.region).name);
      const room = local(g, riddle.place);
      note = pair(`通关${league.zh}联盟，把${names.map(p => p.nameZh).join('、')}同时放入冒险队伍，在${room.zh}展示其中一只。`,
        `Clear the ${league.en} League. Bring ${names.map(p => p.nameEn).join(', ')} together in your party and show one of them at ${room.en}.`);
    }
    condition(entry, note);
    entry.guideLinks = [secrets(`riddle-${key}`)];
  }
  const items = {
    'adamant-orb': pair('金刚宝珠', 'Adamant Orb'), 'lustrous-orb': pair('白玉宝珠', 'Lustrous Orb'),
    'light-stone': pair('光明石', 'Light Stone'), 'dark-stone': pair('黑暗石', 'Dark Stone'),
    'reveal-glass': pair('现形镜', 'Reveal Glass'), gracidea: pair('葛拉西蒂亚花', 'Gracidea')
  };
  for (const z of zones) {
    const key = z.cond.list?.find(c => items[c.item])?.item;
    if (!key) continue;
    const entry = byId.get(z.id);
    const source = pickup(g, steps, key);
    const { places, prior, rate, eventRate } = source;
    const ids = [...new Set([...(z.cond.list.find(c => c.kind === 'owns')?.ids || []), ...source.requires])];
    const names = ids.map(id => byId.get(id));
    const pre = key === 'gracidea' ? pair('白天将陆上形态谢米放入队伍', 'Bring Land Forme Shaymin in your party during the day')
      : names.length ? pair(`持有${names.map(p => p.nameZh).join('、')}`, `Own ${names.map(p => p.nameEn).join(', ')}`)
        : pair('通关合众联盟', 'Clear the Unova League');
    const before = prior.length ? pair(`先判${items[prior[0]].zh}，已取得或未抽中才`, `Check ${items[prior[0]].en} first. Only if already obtained or missed, roll for `) : pair('', '');
    condition(entry, pair(`${pre.zh}。${places.map(p => p.zh).join(' / ')}每次经过有 ${percent(eventRate)} 概率触发道具事件。${before.zh}按 ${percent(rate)} 概率判定${items[key].zh}，仅限首次取得。`,
      `${pre.en}. ${places.map(p => p.en).join(' / ')}: ${percent(eventRate)} chance of an item event per visit. ${before.en}${items[key].en}: ${percent(rate)} per eligible event, once only.`));
    entry.legendInfo.itemSource = { id: key, ...source };
  }
  const base = byId.get(493);
  const trio = typeof g.WorldBoss?.three === 'function';
  const wb = g.CONFIG.WORLDBOSS;
  if (trio && (!g.LegendZones.get(493)?.wb || wb.UNLOCK !== 'sinnoh' || wb.CAPTURE_H !== 24 ||
      wb.CATCH !== .01 || g.CONFIG.ELITE.CHROMA.CATCH !== .01 || g.FORMS.formsOf(493).length !== 18 ||
      g.CONFIG.ELITE.TIERS.map(t => g.LegendZones.eliteReward(t, 493)).join() !== 'gem,gem,gem,gem,')) {
    throw new Error('Review Arceus World Boss access, rewards and capture');
  }
  const intro = pair('通关神奥联盟，参加阿尔宙斯世界首领活动。全服击破护盾后，在捕获期捕获本体。',
    'Clear the Sinnoh League and join the Arceus World Boss event. Once the server breaks the shield, catch base Arceus during the capture phase.');
  condition(base, intro);
  if (trio) {
    // The Elite field is a numeric power multiplier, not the current stage.
    base.legendInfo = { ...base.legendInfo, elite: '-', eliteEn: '-',
      env: '首盾击破后可捕获 24 小时。第二盾及时击破后延长 24 小时。',
      envEn: 'Catch for 24 hours after the first shield breaks. Break the second in time for 24 more hours.' };
  }
  const loot = g.CONFIG.UNDERGROUND.LOOT;
  const floor = firstFloor(loot, loot.ITEMS.find(row => row.kind === 'plate'));
  for (const id of new Set([493, ...g.FORMS.formsOf(493)])) {
    const entry = byId.get(id);
    const type = g.FORMS.plateOf(id);
    const plate = type ? plateName(g, type) : pair('对应属性的石板', 'matching Plate');
    if (trio) {
      const location = pair(
        `世界首领开放后，若阿尔宙斯已登场或图鉴已有记录，可在地下通道第 ${floor} 层及以上挖墙或击败守卫，有机会获得${plate.zh}。仅在普通色本体的资料卡选择「给予石板」，会消耗石板并永久改变形态。普通色每种形态限持有一只，异色不能用石板。`,
        `Once the World Boss is unlocked, Arceus must have appeared or be in your Pokédex. Dig into walls or defeat guards in the Underground on floor ${floor} or higher for a chance to find the ${plate.en}. Choosing Give Plate on non-Shiny base Arceus consumes the Plate and permanently changes its form. You can own only one of each form in its non-Shiny color. Shiny Arceus cannot use Plates.`);
      entry.guideLinks = [worldBoss, underground, secrets('col-arceus')];
      entry.catchPct = wb.CATCH * 100;
      entry.legendInfo = { ...base.legendInfo,
        cond: type ? `普通色石板形态不能直接捕获。${intro.zh}` : intro.zh,
        condEn: type ? `Non-Shiny Plate forms cannot be caught directly. ${intro.en}` : intro.en,
        shinyUnlock: { kind: 'worldBoss', baseId: 493, formId: id, requiredStage: 5,
          zh: '解锁地下通道，当届已捕获本体或持有全 18 种普通色形态，第二盾击破后挑战精英 I–V。每届重打，前四阶各选一颗至尊宝石。过 V 后可捕获异色，每球 1%，每届限一只，属性从当周三种中选定。',
          en: 'Unlock the Underground and catch Arceus this event or own all 18 non-Shiny forms. After the second shield falls, clear Elite I–V again each event. Pick one Supreme Gem per tier I–IV. After V, catch one Shiny per event at 1% per ball and choose one of the three weekly types.' } };
      if (type) {
        entry.formNote = location.zh;
        entry.formNoteEn = location.en;
      } else entry.acquisition = location;
      continue;
    }
    const note = pair(
      `世界首领开放后，若阿尔宙斯已登场或图鉴已有记录，可在地下通道第 ${floor} 层及以上挖墙或击败守卫，有机会获得${plate.zh}。在阿尔宙斯本体的资料卡选择「给予石板」，会消耗石板并永久改变形态。每种形态限持有一只。`,
      `Once the World Boss is unlocked, Arceus must have appeared or be in your Pokédex. Dig into walls or defeat guards in the Underground on floor ${floor} or higher for a chance to find the ${plate.en}. Choosing Give Plate on base Arceus’s summary consumes the Plate and permanently changes Arceus’s form. You can own only one of each form.`
    );
    entry.guideLinks = [worldBoss, underground, secrets('col-arceus')];
    if (type) {
      entry.formNote = note.zh;
      entry.formNoteEn = note.en;
      entry.legendInfo = { ...base.legendInfo, place: '阿尔宙斯本体的资料卡', placeEn: 'Base Arceus summary', env: '仅限形态转换', envEn: 'Form change only' };
      condition(entry, pair(`此形态不能直接捕获。${intro.zh}`, `This form cannot be caught directly. ${intro.en}`));
    } else entry.acquisition = note;
  }
  const horde = g.CONFIG.HORDE;
  const carbink = pair(`Ch.89 镜穴：小碎钻仅在群战中出现。${percent(horde.CHANCE)} 是符合条件的野战触发群战的概率，不是遇到小碎钻的概率。`,
    `Ch.89 Reflection Cave: Carbink appears only in hordes. ${percent(horde.CHANCE)} is the horde chance per eligible wild encounter, not the chance of finding Carbink.`);
  byId.get(703).acquisition = carbink;
  condition(byId.get(719), pair(`先捕获并持有小碎钻。${carbink.zh}`, `Catch and keep Carbink first. ${carbink.en}`));
  for (const id of [703, 719]) byId.get(id).guideLinks = [secrets('col-kalos-horde-carbink')];
}

function quests(g, byId, steps) {
  const keys = new Map();
  for (const pool of Object.values(g.HABITATS)) {
    for (const [key, ids] of Object.entries(pool)) {
      if (key.startsWith('quest:')) for (const id of Object.keys(ids)) keys.set(+id, key.slice(6));
    }
  }
  const souls = g.CONFIG.SOULS;
  const tower = steps.find(s => s.once === souls.once);
  const ghosts = tower.caught.map(id => byId.get(id));
  const fang = steps.find(s => s.questFind?.until === 'axew-nest').questFind;
  const instructions = {
    spiritomb: pair(`先捕获指定的 ${ghosts.length} 种幽灵系：${ghosts.map(p => p.nameZh).join('、')}。之后在神奥击败幽灵系野生宝可梦，每场符合条件的野战有 ${percent(souls.rate)} 概率获得 1 个灵魂，不含定点战和传说区域。集齐 ${souls.need} 个后，夜晚前往 Ch.52 灵魂之塔。`,
      `Catch these ${ghosts.length} Ghost types first: ${ghosts.map(p => p.nameEn).join(', ')}. Then defeat wild Ghost types in Sinnoh for a ${percent(souls.rate)} chance of one Soul per eligible battle, excluding static and Legend Zone battles. Bring ${souls.need} Souls to Ch.52 Hallowed Tower at night.`),
    'axew-nest': pair(`Ch.73 吹寄洞穴每次生成路线时有 ${percent(fang.p)} 概率安排一次断牙拾取。集齐 ${fang.upTo} 颗，触发牙牙巢穴定点战。`,
      `Each time the Ch.73 Mistralton Cave route is generated, there is a ${percent(fang.p)} chance of one Broken Fang pickup. Collect ${fang.upTo} to trigger the Axew Nest encounter.`),
    'egg:636': pair('通关合众联盟后，首次在大晴天到访 Ch.70 荒野名胜区必得燃烧虫的蛋。在培育屋孵化，孵化器满时蛋会排队。',
      'After clearing the Unova League, your first sunny visit to Ch.70 Desert Resort guarantees a Larvesta Egg. Hatch it at Day Care. The egg queues if the incubator is full.')
  };
  const groups = { spiritomb: [442], 'axew-nest': [610, 611, 612], 'egg:636': [636, 637] };
  const rotoms = steps.filter(s => s.once?.startsWith('rotom-'));
  for (const [key, ids] of Object.entries(groups)) {
    const slug = { spiritomb: 'spiritomb', 'axew-nest': 'axew', 'egg:636': 'larvesta' }[key];
    for (const id of ids) {
      const entry = byId.get(id);
      entry.questKey = keys.get(id) ?? keys.get(ids[0]);
      if (entry.questKey !== key) throw new Error(`Unknown quest for #${id}`);
      entry.questSteps = instructions[key];
      entry.relatedIds = ids.filter(other => other !== id);
      entry.guideLinks = [secrets(`col-${slug}`)];
    }
  }
  for (const st of rotoms) {
    const entry = byId.get(st.id);
    entry.questKey = keys.get(st.id);
    if (st.once !== entry.questKey) throw new Error(`Unknown Rotom quest: ${st.once}`);
    entry.relatedIds = rotoms.map(s => s.id).filter(id => id !== st.id);
    entry.guideLinks = [secrets('col-rotom')];
    if (st.id !== 479) entry.questSteps = pair('夜晚在 Ch.50 森之洋馆调查电视，先捕获洛托姆，再完成对应电器形态的定点战。',
      'Check the TV at Ch.50 Old Chateau at night. Catch Rotom first, then complete the static encounter for this appliance.');
  }
  replaceHabitat(byId.get(442), /^Ch\.52 灵魂之塔/, pair('Ch.52 灵魂之塔（定点·夜晚）', 'Ch.52 Hallowed Tower (Static · Night)'));
  replaceHabitat(byId.get(610), /^Ch\.73 吹寄洞穴（定点/, pair('Ch.73 吹寄洞穴（定点·牙牙巢穴）', 'Ch.73 Mistralton Cave (Static · Axew Nest)'));
  replaceHabitat(byId.get(636), /^Ch\.70 荒野名胜区（(?:刷图掉蛋|燃烧虫的蛋)/, pair('Ch.70 荒野名胜区（燃烧虫的蛋·大晴天）', 'Ch.70 Desert Resort (Larvesta Egg · Sunny)'));
  const egg = pickup(g, steps, 'egg:490');
  const manaphy = byId.get(490);
  for (const p of egg.places) {
    replaceHabitat(manaphy, new RegExp(`^${p.zh.replace('.', '\\.')}`), pair(`${p.zh}（玛纳霏的蛋）`, `${p.en} (Manaphy Egg)`));
  }
  manaphy.guideLinks = [secrets('col-manaphy')];
  for (const id of [716, 717, 718]) byId.get(id).guideLinks = [secrets('col-kalos-zygarde-cells')];
}

function sharedNotes(g, byId, steps) {
  if (['facbf5cb7b', '8d943327fc'].includes(g.BUILD)) {
    for (const id of [52101, 66801]) {
      const entry = byId.get(id);
      if (!entry.formNote.includes('均有 50% 概率获得。')) continue;
      entry.formNote = entry.formNote.replace('均有 50% 概率获得。', '初判均为 50%。进化时若抽中的形态受持有上限限制，会改选可用形态，以预览为准。');
      entry.formNoteEn = entry.formNoteEn.replace('50% chance', '50% initial chance') + ' If the rolled form is at its ownership limit, evolution picks an available form. Check the preview.';
    }
  }
  const zones = g.LegendZones.ZONES;
  // Only archived, pre-0.6.291 sources need a separate Shiny capture battle.
  const separateShinyBattle = ['293b5bb7e4', 'c3fc96bd86', '289ea66b06', 'b1a1792659', '725f2cd2bb', '921f27e475'].includes(g.BUILD);
  // Form entries can initially share a single zoneInfo object. Never mutate it in place.
  const rotation = Array.from(zones.find(z => z.id === 386).forms);
  if (rotation.join() !== deoxysForms.map(f => f.id).join()) throw new Error('Deoxys rotation changed');
  for (const formId of [...rotation, 649, ...genesectDrives.map(d => d.id)]) {
    const entry = byId.get(formId);
    const zone = zones.find(z => z.id === formId || z.forms?.includes(formId));
    const drive = genesectDrives.find(d => d.id === formId);
    if (drive && !(zone.noElite && zone.chromaOf === 649 && zone.cond.list.some(c => c.item === drive.key))) {
      throw new Error(`Genesect Drive mismatch: ${formId}`);
    }
    const deoxys = rotation.includes(formId);
    const shared = specialNotes(formId);
    const shiny = deoxys ? deoxysSteps[2] : drive ? genesectSteps.at(-1) : shared;
    const unlockText = separateShinyBattle && !drive ? (deoxys ? legacyDeoxys : legacyGenesect) : shiny;
    if (!shared.zh.endsWith(shiny.zh) || !shared.en.endsWith(shiny.en)) throw new Error(`Shiny note mismatch: ${formId}`);
    const shinyUnlock = {
      kind: deoxys ? 'weekly' : drive ? 'chromaOf' : 'elite',
      baseId: zone.chromaOf ?? zone.id, formId, requiredStage: drive ? 3 : 5,
      rotation: deoxys ? rotation : null, requiresCaught: drive ? [649, formId] : [],
      requiresHeld: drive ? [formId] : [], ...unlockText
    };
    entry.guideLinks = [secrets(deoxys ? 'col-deoxys' : 'col-genesect')];
    entry.legendInfo = { ...entry.legendInfo, shinyUnlock };
    if (deoxys) {
      const [ticket, normal] = deoxysSteps;
      entry.legendInfo.cond = ticket.zh + normal.zh;
      entry.legendInfo.condEn = `${ticket.en} ${normal.en}`;
    }
    if (drive) {
      // A Drive unlocks the encounter, not an equipment toggle.
      entry.formNote = entry.formNote?.match(/（(.+)）/)?.[1] ?? entry.formNote;
      entry.formNoteEn = entry.formNoteEn?.match(/\((.+)\)/)?.[1] ?? entry.formNoteEn;
    }
  }
  for (const id of [490, 716, 717, 718]) {
    const entry = byId.get(id);
    const note = specialNotes(id);
    let extra = pair('', '');
    if (id === 490) {
      const rate = percent(g.CONFIG.ITEM_EVENT_CHANCE);
      extra = pair(`前往 Ch.59 220号水路、Ch.60 223号水路或 Ch.66 226号水路。每次经过有 ${rate} 概率触发道具事件，满足条件后首次触发必得玛纳霏的蛋，送入培育屋孵化。`,
        ` Visit Sea Route 220 (Ch.59), 223 (Ch.60) or 226 (Ch.66). Each visit has a ${rate} chance of an item event. The first eligible event guarantees a Manaphy Egg sent to Day Care.`);
      const second = steps.filter(s => s.loot?.['egg:490:shiny']);
      // Preserve the archived 0.6.341 wording. Later packs pin #490's first Egg to regular.
      if (second.length && g.BUILD !== '2211e63b0a' && g.CONFIG.PENSION.SHINY_LOCK?.includes(490)) {
        extra = pair(
          '前往下列任一水路，每次有 ' + rate + ' 概率触发道具事件。满足条件后首次触发必得玛纳霏的蛋，送入培育屋孵化。\n' + secondEgg.zh + '\n' + eggColor.zh,
          ' Visit any sea route below. Each visit has a ' + rate + ' chance of an item event. The first eligible event guarantees a Manaphy Egg sent to Day Care.\n' + secondEgg.en + '\n' + eggColor.en);
      } else if (second.length) {
        const { eggs } = second[0].loot['egg:490:shiny'];
        extra.zh += `孵出玛纳霏后再孵 ${eggs} 颗蛋，带玛纳霏入队重访任一上述水路，必得第二颗蛋。通常孵出异色，若只持有异色玛纳霏，则孵出普通色。`;
        extra.en += ` Hatch ${eggs} more Eggs after Manaphy hatches. Revisit any of these routes with Manaphy in your party for a guaranteed second Egg. It hatches into a Shiny unless you own only Shiny Manaphy, in which case it gives a regular one.`;
      }
    }
    if (id === 718) extra = pair('定点、训练家、道馆、活动、对战塔、精英、传说区域和游走战不计。可在 Ch.85 收集，夜间也可去 Ch.89。',
      ' Static, Trainer, Gym, event, Tower, Elite, Legend Zone and roaming battles do not count. Try Ch.85 or visit Ch.89 at night.');
    if (entry.legendInfo) entry.legendInfo = { ...entry.legendInfo, cond: note.zh + extra.zh, condEn: note.en + extra.en };
    else entry.acquisition = pair(note.zh + extra.zh, note.en + extra.en);
  }
  for (const { id, questKey, anchor, oneOnly, normalDexRequired, exchangeKind } of questTrades) {
    const entry = byId.get(id);
    if ((entry.questKey ?? null) !== questKey) throw new Error(`Trade quest mismatch: ${id}`);
    entry.tradeInfo = { questKey, oneOnly, normalDexRequired, exchangeKind, ...specialNotes(id) };
    entry.guideLinks ??= [secrets(anchor)];
    if (oneOnly) {
      entry.formNote = entry.formNote?.replace('且不可在线交易', '');
      entry.formNoteEn = entry.formNoteEn?.replace(/ and (?:cannot be traded online|is untradeable|untradeable online)/i, '');
    }
  }
  for (const id of [...worldTradePatterns, ...raidOnly]) {
    const entry = byId.get(id);
    entry.guideLinks = [secrets('col-kalos-vivillon-goodra')];
    if (raidOnly.includes(id)) {
      entry.formNote = '普通团体战轮换限定花纹。世界训练家不提供此花纹，也不能在“想要的物种”中选择。';
      entry.formNoteEn = 'Only available in the regular raid rotation. World Trainers do not offer this pattern, and it cannot be selected in Wanted species.';
      continue;
    }
    const region = patternRegions.find(r => r.tiers.flat().includes(id));
    const tier = region.tiers.findIndex(ids => ids.includes(id));
    const share = percent(patternWeights[tier] / region.tiers[tier].length);
    entry.formNote = `${region.zh}分区：野生彩粉蝶或粉蝶蛹 Lv.12 进化时，此花纹占 ${share}。进化不受朋友狩猎轮换限制。首次遇到彩粉蝶时按设备时区绑定分区，满 ${zoneChangeDays} 天且时区分区改变才更新。其他分区可通过世界交换获得。`;
    entry.formNoteEn = `${region.en}: ${share} of wild Vivillon or Lv.12 Spewpa evolutions have this pattern. Evolution ignores the Friend Safari rotation. The first encounter binds the device time zone group. It changes only after ${zoneChangeDays} days and a change of group. Other regions can use World Trade.`;
    if (wantedPatterns.includes(id)) {
      entry.formNote += '满足交换条件后，可在“想要的物种”中选择此花纹。';
      entry.formNoteEn += ' Once eligible, you can select this pattern in Wanted species.';
    }
    if (['facbf5cb7b', '8d943327fc'].includes(g.BUILD)) {
      entry.formNote += '进化时若初选花纹受持有上限限制，会改选当前池内可用的花纹，以预览为准。';
      entry.formNoteEn += ' If the rolled pattern is at its ownership limit, evolution picks an available pattern from the current pool. Check the preview.';
    }
  }
}

function sunshine(g, byId, steps, honeyTree) {
  const spot = g.CONFIG.DAILY_SPOTS.find(s => s.honey && s.when?.sun?.[42101]);
  const sunny = steps.filter(s => s.kind === 'route' && spot?.zones.includes(s.name) &&
    g.STORY.regionOf(s.ch).key === 'sinnoh' && g.WEATHER.climateOf(s)?.sun > 0);
  if (honeyTree) {
    const expected = honeyTree.locations.filter(loc => loc.allowedWeather.day.includes('sun'));
    if (sunny.length !== expected.length || sunny.some(step => {
      const { en } = local(g, step.name);
      return !expected.some(loc => loc.chapter === step.ch + 1 && loc.en === en);
    })) throw new Error('Pokédex and Honey Tree disagree on natural sunny locations');
  }
  if (!sunny.length) throw new Error('Missing sunny Honey Tree pool');
  const entry = byId.get(42101);
  entry.formSources = [
    { sourceKind: 'wild', ...pair('Ch.84 12号道路：大晴天可在野外遇到。', 'Ch.84 Route 12: appears in the wild in sunny weather.') },
    { sourceKind: 'honey', locations: sunny.map(s => place(g, s)), ...pair(`神奥甜甜蜜树：轮换到能出现大晴天的 ${sunny.length} 个地点之一时，白天大晴天可遇到。`,
      `Sinnoh Honey Tree: look during a sunny day when the active tree is at one of the ${sunny.length} locations with natural sun.`) },
    { sourceKind: 'egg', ...pair('培育屋：大晴天孵化樱花儿蛋。', 'Day Care: hatch a Cherrim Egg in sunny weather.') }
  ];
  entry.formNote = entry.formSources.map(s => s.zh).join('\n');
  entry.formNoteEn = entry.formSources.map(s => s.en).join('\n');
  entry.guideLinks = [honey];
}

/** Called synchronously after fullList is complete, before writing pokedex-full.json. */
export function enrichPokedex(entries, { g, honeyTree }) {
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const steps = g.STORY.CHAPTERS.flatMap(({ steps }, ch) => steps.map(step => ({ ...step, ch })));
  evolutions(g, byId, steps);
  story(byId);
  legends(g, byId, steps);
  quests(g, byId, steps);
  sharedNotes(g, byId, steps);
  sunshine(g, byId, steps, honeyTree);
  for (const entry of entries) {
    if (entry.guideLinks) entry.guideLinks = entry.guideLinks.map(path =>
      path.replace('/reference/secrets#', `/reference/secrets?id=${entry.id}#`));
  }
  return entries;
}
