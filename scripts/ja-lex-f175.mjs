// Offline, opt-in. Run from site with --cache DIR --ja FILE and optionally --write.
// Only the checked-in glossary is needed to build the guide. Never ship language bundles.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { runInNewContext } from 'node:vm';

const source = {
  version: '0.6.354', build: '94ea9c5723',
  // https://pokecatch-online.app/bundle/lang-ja.06d05a42dc.js
  ja: '06d05a42dcfdff215f7f2ff56df561776f45c6b9261c155265257ac88ae875ea',
  'zh-Hans': 'e79afa5bf73d38199be5a5be480f8bf7ceb4a53c6868e7e418ab2774465be8f3',
  en: 'd40a95e16eea35b787cb9415dc74089643117e111e062439b3e354ea5f0f3b7f',
  app: 'a1d85fb417e219a91033558c1585adf8fa86c87c79a43aa329e50549142d033f'
};
const { values } = parseArgs({options: {cache:{type:'string'}, ja:{type:'string'}, write:{type:'boolean'}}});
assert(values.cache && values.ja, 'Provide --cache DIR --ja FILE for the pinned offline sources');
const read = file => readFileSync(file, 'utf8');
const data = name => new URL('../docs/.vitepress/data/' + name + '.json', import.meta.url);
const table = name => JSON.parse(read(data(name)));
function verified(file, key) {
  const buf = readFileSync(file);
  assert.equal(createHash('sha256').update(buf).digest('hex'), source[key], key);
  return buf.toString('utf8');
}
function pack(lang) {
  const file = lang === 'ja' ? values.ja : resolve(values.cache, 'lang-' + lang + '.js');
  const window = {};
  runInNewContext(verified(file, lang), {window}, {timeout:3000});
  return {...window.I18N_DATA[lang], terms:window.I18N[lang]};
}
const manifest = JSON.parse(read(resolve(values.cache,'manifest.json')));
assert.equal(manifest.build, source.build);
const app = verified(resolve(values.cache,'app.js'), 'app');
const zh = pack('zh-Hans'), en = pack('en'), ja = pack('ja');
for (const part of ['pokemon','moves','items','terms']) {
  const keys = x => Object.keys(x[part]).sort();
  assert.deepEqual(keys(zh),keys(ja),part);
  // Spiky-eared Pichu has an English-only form token in this build.
  assert.deepEqual(keys(en),part==='terms' ? [...keys(ja),'Troizépi'].sort() : keys(ja),part);
}
const dex = table('pokemon-index'), full = table('pokedex-full').list;
const english = table('en-dict'), guide = table('mega-guide');
const pokemon = {}, moves = {}, terms = {};
const lookup = Object.groupBy(Object.keys(zh.terms), k => zh.terms[k]);
// A French key, not a row number, links translations. Use English to break ties.
function translation(label, counterpart) {
  let keys = lookup[label] ?? [];
  if (counterpart) keys = keys.filter(k => en.terms[k] === counterpart);
  const distinct = new Set(keys.map(k => ja.terms[k]));
  return distinct.size === 1 ? [...distinct][0] : undefined;
}
function add(label, word) {
  assert(word && label, 'Unresolved ' + label);
  if (Object.hasOwn(terms,label)) assert.equal(terms[label],word,label);
  terms[label] = word;
}
const typeKeys = {normal:'normal',fire:'feu',water:'eau',grass:'plante',electric:'électrik',ice:'glace',
  fighting:'combat',poison:'poison',ground:'sol',flying:'vol',psychic:'psy',bug:'insecte',rock:'roche',
  ghost:'spectre',dragon:'dragon',dark:'ténèbres',steel:'acier',fairy:'fée'};
for (const [type,t] of Object.entries(table('meta').types)) add(t.zh,ja.terms[typeKeys[type]]);
for (const [key,label] of Object.entries(zh.moves)) {
  assert.equal(en.moves[key],english.moves[label],key);
  moves[label] = ja.moves[key];
}
// Special battle action lives outside I18N_DATA.moves. Typed variants share the name.
moves[zh.terms['Devenir Dieu']] = ja.terms['Devenir Dieu'];
assert.deepEqual(Object.keys(moves).sort(),Object.keys(english.moves).sort());
const battleMoves = Object.keys(table('win-rules').moves);
for (const key of battleMoves) {
  const parent = key.replace(/^(judgment|techno-blast)-[a-z]+$/, '$1');
  const label = parent === 'become-god' ? zh.terms['Devenir Dieu'] : zh.moves[parent];
  assert(moves[label],key);
}
for (const [key,label] of Object.entries(zh.items)) {
  assert.equal(en.items[key],english.terms[label],key);
  add(label,ja.items[key]);
  add(label.normalize('NFKC'),ja.items[key]);
}
for (const o of guide.stones) add(o.stoneZh,ja.items[o.key]);
// Special forms with no separate name in the base species dictionary.
const names = {17201:'ギザみみピチュー',90025:'ピカチュウ（特別な個体）',
  90125:ja.terms['Pikachu de Noël'],90225:ja.terms['Pikachu Illustrateur']};
function identify(m) {
  const {id,num,formZh,formEn} = m;
  assert.equal(m.baseNameEn,en.pokemon[num][0],String(id));
  const base = ja.pokemon[num][0];
  if (names[id]) return names[id];
  if (num === 201) {
    assert.match(formZh,/^[A-Z!?]$/);
    assert.equal(formEn,formZh);
    return base + '（' + formZh + '）';
  }
  if (id === num) return base;
  if (/^Mega(?: [XY])?$/.test(formEn)) return 'メガ' + base + formEn.slice(4).trim();
  if (formEn === 'Primal') return 'ゲンシ' + base;
  // The Chinese Rock and Poison labels also mean grey and poisoning. Read the actual plate type.
  if (num === 493) {
    const [type] = m.types;
    assert.equal(type,formEn.toLowerCase());
    return base + '（' + ja.terms[typeKeys[type]] + '）';
  }
  const form = translation(formZh,formEn);
  assert(form, 'Unresolved form ' + id);
  add(formZh,form);
  return form.includes(base) ? form : base + '（' + form + '）';
}
const byId = new Map(full.map(x=>[x.id,x]));
for (const [id,m] of Object.entries(dex)) {
  assert.equal(String(m.id),id);
  const ref = byId.get(m.id);
  assert.equal(ref.num,m.num);
  const word = identify(m);
  pokemon[id] = word;
  add(ref.nameZh,word);
  if (m.id !== 90025) add(m.nameZh,word); // #25 shares the index label, not the display identity.
}
add('未知图腾',ja.pokemon[201][0]);
add('負电拍拍',ja.pokemon[312][0]);
assert.equal(byId.size,910);
assert.equal(new Set(Object.values(pokemon)).size,910);

// Collect only names and labels occurring in guide data. Exclude narrative text, templates and UI strings.
const fields = /^(?:name|leader|region|badge|zone|place|stone|baseName|location|type|item|trainer|weather|title|reviveLocation|chapterName|locationName|map|area|berry|reward|city|gym|species|stat|flavor|route|node)(?:Zh)?$/;
const labels = new Set();
function collect(value,key) {
  if (typeof value === 'string') {
    if (fields.test(key) && value.length <= 18 && !/[{}<>。！？、，]/.test(value)) labels.add(value);
  } else if (Array.isArray(value)) {
    for (const x of value) collect(x,key);
  } else if (value) {
    for (const [k,v] of Object.entries(value)) collect(v,k);
  }
}
for (const group of [full,guide,...['chapters','win-targets','elite-core','honey-tree','type-tiers',
  'candy-guide','friend-safari','priority','bloc-boss','leagues','farming','meta','casino','shiny-priority'].map(table)]) collect(group);
const locations = new Set(full.flatMap(m=>(m.encounterWindows??[]).map(w=>w.location)));
for (const key of locations) {
  assert(ja.terms[key] && zh.terms[key] && en.terms[key],key);
  labels.add(zh.terms[key]);
}
for (const [key,label] of Object.entries(zh.terms)) {
  if (/^(Baie |Gemme |Géode |Plaque |Fossile |Bonbon Exp|Orbe |Module )/.test(key) &&
      label.length<=10 && !/[{}<>。！？、，]/.test(label)) labels.add(label);
}
for (const label of ('关都 城都 丰缘 神奥 合众 卡洛斯 超级进化 形态 等阶 辣 涩 酸 苦 甜 宝可方块 ' +
  '培育屋 糖果工厂 地下通道 宝石 晶洞 碎片 树果 化石 精英 联盟冠军 四天王 宝可梦联盟 神奇糖果 ' +
  '晴朗 下雨 雷暴 下雪 大晴天 火山灰 起雾 沙暴 暴风雪 狂风 白天 夜晚 黑夜 早晨 早上 ' +
  '游戏城 进化 秘密琥珀 异色蛋 道具 宝可梦中心 野生宝可梦 训练家 招式 徽章 冠军 能力 市场 蛋 游走 传说的宝可梦 幻之宝可梦 ' +
  '图鉴 图鉴编号 未知图腾图鉴 各地区图鉴 宝可方块首领 世界首领 首领 今日团体战 精英联盟 神秘异色 好友 好友卡 石板 ' +
  '中毒 麻痹 混乱 灼伤 冰冻 睡眠 基础异色加成 水淹 火山 水晶 幽暗 远古 坑道 繁茂 工业 冰封 骸骨 巢穴 ' +
  '愤怒之湖 送神山山顶 精练之塔 桄榔 捩木 大丽 石兰 青葙 北尚 夜妮 昼珠 夕丝 朝蜜 南厦 ' +
  '黑色市 双龙道馆 联盟 喜欢的口味 讨厌的口味 ' +
  '红色宝可方块 黄色宝可方块 蓝色宝可方块 绿色宝可方块 粉红色宝可方块 彩虹宝可方块 ' +
  '靛莓果 甜甜蜜树 惩戒之壶 金刚宝珠 白玉宝珠 白金宝珠 极光船票 性格胶囊 传说超级团体战 ' +
  '银河队基地 广播塔 N的城堡 巨人洞窟 魁奇思 红莲岛实验室 闪耀洞窟 布拉塔诺博士的研究所 颚之化石 鳍之化石 ' +
  '经验糖果S 经验糖果M 经验糖果XL 经验糖果特大 精灵球 大师球 普通宝石 少见宝石 稀有宝石 传说宝石 至尊宝石').split(' ')) labels.add(label);
// Reviewed collisions, guide aliases and game-specific labels absent from the source pack.
const curated = {
  普通:'通常',常见:'よくいる',罕见:'ややめずらしい',少见:'ややめずらしい',稀有:'めずらしい',传说:'伝説',至尊:'至高',独一无二:'唯一',
  罕见宝石:'ややめずらしいジュエル',罕见晶洞:'ややめずらしいジオード',蛋白石:'オパール',进阶:'ランクアップ',
  宝可梦:'ポケモン',异色:'色違い',闪光:'色違い',普通色:'通常色','我的 Box':'マイボックス',我的Box:'マイボックス',
  对战塔:'バトルタワー',交换:'交換',战斗:'バトル',异色团体战:'色違いレイド',团体战:'レイド',超级石:'メガストーン',
  等级:'レベル',地区:'地方',精英挑战:'エリートチャレンジ',升阶:'ランクアップ',孵蛋:'ふか',属性:'タイプ',
  雪天:'雪',进化石:'進化の石',口味:ja.terms.Goûts,喜好:'好きな味',忌口:'苦手な味',进阶石:'ランクアップ用ジュエル',
  '异色（闪光）':'色違い','满口味性格（Taste）':'味を最大まで強化',打败联盟后:'リーグ制覇後',
  方块首领:'ポロックボス',天气:'天気',物理:'物理',特殊:'特殊',变化:'変化',
  '超级进化 X':'メガシンカX','超级进化 Y':'メガシンカY',淹没:'水没',熔岩:'火山',结晶:'水晶',
  烈日:ja.terms['Soleil ardent'],'clear(动态)':'晴れ（変動）',
  雷电徽章:ja.terms['Badge Foudre'],标准徽章:ja.terms['Badge Plaine'],电力徽章:ja.terms['Badge Dynamo'],彩虹:'レインボー',
  '大嘴娃（超级）':pokemon[73031],'班基拉斯（超级）':pokemon[72481],闪光暴鲤龙:'色違いのギャラドス',
  超级进化相框:'メガシンカフレーム',异色超级进化相框:'色違いメガシンカフレーム',茉蜜姬:'モミジ',克蕾儿:'コレア',
  '创始之殿（世界 Boss）':'はじまりのま（ワールドボス）',阿尔宙斯本体的资料卡:'アルセウスの図鑑ページ',
  晴天:'晴れ',雨:'雨',雨天:'雨',暴风雨:'雷雨',雷雨:'雷雨',雾:'霧',浓雾:'濃霧',无天气要求:'天気不問',
  早晨:'朝',早上:'朝',夜晚:'夜',黑夜:'夜',原始回归:'ゲンシカイキ',刺刺耳:'ギザみみ',
  物攻:'こうげき',特攻:'とくこう',物防:'ぼうぎょ',特防:'とくぼう',速度:'すばやさ',
  背盖化石:'ふたのカセキ',红莲岛实验室:'グレンけんきゅうじょ',布拉塔诺博士的研究所:'プラターヌ博士の研究所',
  联系绳:'つながりのヒモ',太阳之石:'たいようのいし',月亮之石:'つきのいし',愤怒的暴鲤龙:'怒りのギャラドス',创始之殿:'はじまりのま',
  '超梦进化石 X':'ミュウツナイトX','超梦进化石 Y':'ミュウツナイトY',拉帝亚斯进化石:'ラティアスナイト',拉帝欧斯进化石:'ラティオスナイト',
  蒂安希进化石:'ディアンシナイト',靛蓝色宝珠:'あいいろのたま',朱红色宝珠:'べにいろのたま',陨石:'いんせき',
  '经验糖果 S':'けいけんアメS','经验糖果 M':'けいけんアメM','经验糖果 L':'けいけんアメL','经验糖果 XL':'けいけんアメXL',
  经验糖果L:'けいけんアメL',特大经验糖果:'けいけんアメXL',
  淹没洞窟:'水没洞窟',熔岩洞窟:'火山洞窟',结晶洞窟:'水晶洞窟',幽暗洞窟:'暗闇の洞窟',远古洞窟:'古代の洞窟',普通坑道:'通常の坑道',
  繁茂洞窟:'密林の洞窟',工业洞窟:'工場の洞窟',冰封洞窟:'氷結洞窟',骸骨洞窟:'墓場の洞窟',巢穴洞窟:'アジトの洞窟',陨石洞窟:'隕石の洞窟'
};
for (const [label,word] of Object.entries(curated)) add(label,word);
// Both chapters have exactly the same published Chinese and English label.
// Use the original regional keys and never pick a single badge based on dictionary order.
for (const [region, key] of [['johto','Badge Glacier'],['sinnoh','Badge Glaçon']]) {
  assert(app.includes('name:"'+key+'",reg:"'+region+'"'));
  const regionZh = region === 'johto' ? '城都' : '神奥';
  add(regionZh+' · 冰河徽章',ja.terms[region === 'johto' ? 'Johto' : 'Sinnoh']+'・'+ja.terms[key]);
}
add('冰河徽章',ja.terms['Badge Glacier']+' / '+ja.terms['Badge Glaçon']);
add('冰河','アイス / グレイシャ');
const places = [...labels].filter(label => /^(?:Ch\.\d+ )?(?:关都|城都|丰缘|神奥|合众|卡洛斯) · /.test(label));
for (const place of places) labels.add(place.split(' · ')[1]);
for (const label of labels) {
  // A weather label can also be a move with a different spelling (e.g. 大晴天).
  if (terms[label]) continue;
  const word = translation(label) || translation(label,english.terms[label]);
  if (word) add(label,word);
}
for (const place of places) {
  const [,chapter,region,name] = place.match(/^(?:Ch\.(\d+) )?(.+) · (.+)$/);
  assert(terms[region] && terms[name],place);
  add(place,(chapter ? '第'+chapter+'章 ' : '') + terms[region] + '・' + terms[name]);
}
for (const label of labels) {
  const rank = label.match(/^地下宝石 Rank (\d+)(（满阶）)?$/);
  if (rank) add(label,'地下のジュエル ランク'+rank[1]+(rank[2] ? '（最大）' : ''));
  const road = label.match(/^(关都|城都|丰缘|神奥|合众|卡洛斯) (\d+(?:–\d+)?) 号道路$/);
  if (road) {
    const name = road[2]==='12–13' ? '12～13ばんどうろ' : terms[road[2]+'号道路'];
    assert(name,label);
    add(label,terms[road[1]]+'・'+name);
  }
  const spot = label.match(/^(城都|丰缘|卡洛斯)(愤怒之湖|送神山山顶|精练之塔)$/);
  if (spot) add(label,terms[spot[1]]+'・'+terms[spot[2]]);
}
for (const key of locations) assert(terms[zh.terms[key]],key);
for (const key of ['Inondés','Volcaniques','Cristaux','Obscurs','Anciens','Galeries','Luxuriants',
  'Industriels','Gelés','Ossuaire','Repaire','Météorite']) {
  // The short cave label 隕石 and the inventory item いんせき share the same Chinese string.
  assert.equal(terms[zh.terms[key] + (key==='Météorite' ? '洞窟' : '')]?.includes(ja.terms[key]),true,key);
}
for (const x of guide.legendRaids) assert(terms[x.stoneZh],x.stoneZh);
const result = {pokemon,moves,terms};
if (values.write) writeFileSync(data('ja-dict'),JSON.stringify(result,null,2)+'\n');
else assert.deepEqual(result,table('ja-dict'));
console.log({source,forms:Object.keys(pokemon).length,base:Object.keys(ja.pokemon).length,
  moves:Object.keys(moves).length,battleMoveKeys:battleMoves.length,items:Object.keys(ja.items).length,terms:Object.keys(terms).length,
  encounterLocationKeys:locations.size,checkedOverrides:Object.keys(curated).length});
