import { pokemon, terms, moves } from './ja-dictionary.mjs';
import { caveNamesJa } from './undergroundNames.mjs';

export { terms, moves };
const term = (text: string) => terms[text] ?? text;

// Search keys only. Keep the display spelling and form discriminators (! ? ♀ ♂ X Y) intact.
export function normalizeJaSearch(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 96))
    .replace(/[\s・()\-]/g, '');
}

const aliases: Record<number, string[]> = {
  29: ['ニドランメス'], 32: ['ニドランオス'],
  47901: ['ロトムヒート'], 47902: ['ロトムウォッシュ'], 47903: ['ロトムフロスト'],
  47904: ['ロトムスピン'], 47905: ['ロトムカット'],
  64601: ['キュレムブラック'], 64602: ['キュレムホワイト']
};
export function matchesJaPokemon(id: number, query: string): boolean {
  const key = normalizeJaSearch(query);
  if (!pokemon[id]) return false;
  if (/^#?\d+$/.test(key)) return Number(key.replace('#', '')) === id;
  return normalizeJaSearch(pokemon[id]).includes(key) || !!aliases[id]?.some(name => name.includes(key));
}

const restrictions: Record<string, string> = {
  仅白天: '昼のみ', 仅夜晚: '夜のみ', 仅春季: '春のみ', 仅夏季: '夏のみ', 仅秋季: '秋のみ', 仅冬季: '冬のみ'
};
export function progression(tag: string, id?: number): string {
  const match = tag.match(/^(.+?)\((.*)\)$/);
  if (!match) return term(tag);
  const name = id === undefined ? term(match[1]) : pokemon[id] ?? '#' + id;
  const evolve = match[2].endsWith('进化');
  const parts = match[2].replace(/进化$/, '').split('/').map(part => {
    const condition = part.trim().replace(/^需/, '');
    return restrictions[condition] ?? term(condition);
  });
  return name + '（' + parts.join(' / ') + (evolve ? 'で進化' : '') + '）';
}

export const categories: Record<string, string> = {
  物攻: '物理', 特攻: '特殊', 变化: '変化', 物攻手: '物理アタッカー', 特攻手: '特殊アタッカー',
  双刀偏物攻: '両刀（物理寄り）', 双刀偏特攻: '両刀（特殊寄り）'
};
export function taste(text: string): string {
  return text.replace(/物攻|物防|特攻|特防|速度|[辣涩酸苦甜]/g, term);
}
export function tier(text: string): string {
  return text.replace(/^裸 /, '未強化 ').replace(/^异色|^闪/, '色違い').replace('·', '・')
    .replace('单味', '味1種').replace('终局顶配', '最終強化');
}

const oldCaves: Record<string, string> = { 水泽洞窟: 'flooded', 水晶洞窟: 'crystal', 通廊洞窟: 'galleries' };
const shortTypes: Record<string, string> = {
  岩: '岩石', 地: '地面', 超: '超能力', 超能: '超能力', 鬼: '幽灵', 格: '格斗', 妖: '妖精', 普: '一般', 飞: '飞行'
};
export function cavern(text: string): string {
  const [name, types] = text.split('（');
  const title = name === '陨石' ? '隕石' : caveNamesJa[oldCaves[name] ?? name] ?? term(name);
  if (!types) return title;
  const detail = types.replace(/）$/, '').split(/\s*\/\s*/).map(t => term(shortTypes[t] ?? t));
  return title + '（' + detail.join(' / ') + '）';
}
export function spot(text: string): string {
  if (text.startsWith('四天王：')) return '四天王：' + term(text.slice(4));
  const league = text.match(/^(#[\d–]+) (.+?)联盟（(\d+) 连战）$/);
  if (league) return league[1] + ' ' + term(league[2]) + 'リーグ（' + league[3] + '連戦）';
  const map = text.match(/^(#\d+) (.+?)·([^（]+)(?:（(.+)）)?$/);
  if (!map) return term(text);
  const [, chapter, region, place, detail] = map;
  const where = terms[region + ' · ' + place] ?? term(region) + '・' + term(place);
  return chapter + ' ' + where + (detail ? '（' + detail.split('·').map(term).join('・') + '）' : '');
}
const breeding: Record<string,string> = {
  '培育屋 1/8 孵蛋': '育て屋でふか（1/8）', '任务后 1/8 孵蛋': 'クエスト後にふか（1/8）',
  培育屋孵蛋: '育て屋でふか', 任务后可孵蛋: 'クエスト後にふか可能',
  '化石复活后 1/8 孵蛋': '化石を復元後にふか（1/8）', '化石复活/孵蛋': '化石の復元 / ふか',
  '野生/定点/赠蛋（禁产蛋）': '野生・固定シンボル・もらえるタマゴ（タマゴを産まない）',
  '不可生蛋·野生闪': 'タマゴを産まない・野生の色違い'
};
export function breedLabel(text: string): string {
  return breeding[text] ?? text.replace(/^(.+?)孵蛋$/, (_, name) => term(name) + 'のタマゴをかえす');
}
export function scene(text: string): string {
  return text
    .replace(/^精英 Top1 需闪 (\d+) 场$/, 'エリート1位・色違い必須 $1戦')
    .replace(/^精英 Top1 需味 (\d+) 场$/, 'エリート1位・味の強化必須 $1戦')
    .replace(/^精英 Top1 需升阶 (\d+) 场$/, 'エリート1位・ランクアップ必須 $1戦')
    .replace(/^精英前置硬门槛核心（(\d+) 场刚需）$/, 'エリート解放に必須（$1戦）')
    .replace(/^零传说起步 4 宠之一$/, '伝説なしで始める4匹のうちの1匹')
    .replace(/^地下大洞窟高效刷宝石主力$/, '大地下洞窟のジュエル集めの主力')
    .replace(/^全\s*[五六56]\s*(?:地区|区)神兽通池 (\d+) 项 #1$/, '全地方の伝説戦で$1部門1位')
    .replace(/^全神兽 Top 10 出场 (\d+) 次$/, '伝説戦トップ10に$1回登場')
    .replace(/^全神兽路线出场 (\d+) 次$/, '伝説の捕獲ルートで$1回出場')
    .replace(/^地区联盟不切队冠军成员$/, 'チーム変更なしでリーグ制覇')
    .replace(/^全游走神兽通刷队员$/, 'すべての徘徊伝説戦に対応')
    .replace(/^方块首领 (\d+)\/(\d+) 场（通用主力）$/, 'ポロックボス $1/$2戦（主力）')
    .replace(/^方块首领 (\d+)\/(\d+) 场$/, 'ポロックボス $1/$2戦')
    .replace(/^地下通道 (\d+)\/(\d+) 主题$/, '地下通路 $1/$2テーマ')
    .replace(/^糖果工厂低保 (\d+)\/(\d+) \+ 冲层 (\d+) 次$/, 'アメ工場 50階 $1/$2・高層挑戦 $3回')
    .replace(/^糖果工厂低保 (\d+)\/(\d+)$/, 'アメ工場 50階 $1/$2')
    .replace(/^糖果工厂冲层 (\d+) 次$/, 'アメ工場 高層挑戦 $1回');
}
export function build(text: string): string {
  return text.replace(/(?:直接)?喂满 (\d+) 颗/g, 'ポロックを$1個与える')
    .replace(/异色|闪光/g, '色違い').replace(/满口味/g, '味を最大まで強化')
    .replace('培育屋刷闪', '育て屋で色違いを狙う').replace(/Rank /g, 'ランク')
    .replace('（精英 I 稳过）', '（エリートIを安定クリア）')
    .replace('（精英 III/IV 刚需）', '（エリートIII/IVで必須）')
    .replace('（地下/高难通刷）', '（地下・高難度で活躍）');
}

export function cost(text: string): string {
  return text.replace('全员裸面板 R0', '全員未強化 R0').replace(/裸(?:面板)?\s*R0/g, '未強化 R0')
    .replace('单味+20% R0', '味1種+20% R0').replace(/零传说/g, '伝説なし')
    .replace(/全\s*[六6]\s*(?:个\s*)?(?:冒险|地区|区)\s*通池/g, '全6地方共通')
    .replace(/全\s*[六6]\s*(?:个\s*)?(?:地区|区)/g, '全6地方').replace(/(\d+)\s*地区/g, '$1地方')
    .replace(/(?:Mega\s*石|超级石)/g, 'メガストーン').replace(/(?:Mega\s*进化|超级进化)/g, 'メガシンカ')
    .replace(/含\s*(メガストーン|メガシンカ|Mega)/g, (_, item) => (item === 'Mega' ? 'メガシンカ' : item) + 'を含む')
    .replace(/(\d+)\s*颗?\s*蛋白石/g, 'オパール$1個').replace(/蛋白石/g, 'オパール')
    .replace(/共\s*(\d+)\s*阶\s*\/\s*(\d+)\s*颗宝石\((?:含传说(\d+)阶|0传说阶)\)/g,
      (_, ranks, gems, legendary) => '合計' + ranks + 'ランク / ジュエル' + gems + '個（伝説' + (legendary ?? '0') + 'ランク）')
    .replace(/共\s*(\d+)\s*阶宝石\((?:含传说(\d+)|0传说阶)\)/g,
      (_, gems, legendary) => 'ジュエル' + gems + '個（伝説' + (legendary ?? '0') + '個）')
    .replace(/(\d+)\s*宝石/g, 'ジュエル$1個')
    .replace(/(\d+)\s*闪\(([^)]+)\)/g, (_, count, reqs: string) => {
      const regions = reqs.split('/').map(part => part.trim().replace(/^(.+?)闪图(\d+)%$/, (_, region, pct) => term(region) + 'の色違い図鑑' + pct + '%'));
      return '色違い' + count + '匹（' + regions.join(' / ') + '）';
    })
    .replace(/(\d+)\s*闪/g, '色違い$1匹').replace(/(\d+)\s*口味\(共(\d+)颗\)/g, '味強化$1匹（ポロック計$2個）')
    .replace(/(\d+)\s*口味/g, '味強化$1匹').replace(/(\d+)\s*天然味(?:\(0颗\))?/g, '生まれつきの味$1匹（0個）')
    .replace(/共(\d+)颗/g, '計$1個').replace(/异色|闪/g, '色違い').replace(/满味|满口味/g, '味最大')
    .replace(/口味|[辣涩酸苦甜]/g, term);
}
export function obtain(text: string, id?: number): string {
  const pair = '育て屋で色違いの親とベリブのみを使う';
  const base = text.match(/^抓捕初阶「(.+?)」放入培育屋，配异色亲代与靛莓果出闪$/);
  if (base) return term(base[1]) + 'を捕まえ、' + pair + '（色違い率1/8）';
  const fossil = text.match(/^先通过主线或地下挖掘复活「(.+?)」，再放进培育屋 1\/8 刷闪$/);
  if (fossil) return 'ストーリーか地下採掘で' + term(fossil[1]) + 'の化石を入手し、復元後に育て屋で色違いを狙う（1/8）';
  if (/（仅此途径|无法孵蛋）/.test(text) && id) return pokemon[id] + 'はタマゴを産まないため、野生・固定シンボル・プレゼントで入手';
  return text.replace('完成对应任务后放入培育屋，配异色亲代与靛莓果 1/8 刷闪', 'クエスト達成後、' + pair + '（色違い率1/8）')
    .replace('抓捕本体放入培育屋，配异色亲代与靛莓果出闪', '捕まえてから' + pair + '（色違い狙い）')
    .replace('游戏城弹珠机保底或兑换后 1/8 孵蛋', 'ゲームコーナーのパチンコの天井か景品交換で入手後、タマゴをかえす（1/8）')
    .replace('禁产蛋（仅限野外/定点/剧情刷闪）', 'タマゴを産まない（野生・固定シンボル・ストーリーでのみ色違いを狙える）');
}
