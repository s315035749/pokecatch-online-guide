// Run after refreshing the Chinese source tables and Japanese glossary.
import { readFileSync, writeFileSync } from 'node:fs';
import { createGuideTranslator } from '../docs/.vitepress/theme/utils/ja-guide.mjs';

const read = path => readFileSync(new URL('../docs/' + path, import.meta.url), 'utf8').replaceAll('\r', '');
const dict = JSON.parse(process.env.JA_GUIDE_DICT ? readFileSync(process.env.JA_GUIDE_DICT, 'utf8') : read('.vitepress/data/ja-dict.json'));
const ja = createGuideTranslator(dict, key => { throw Error('Missing Japanese guide term: ' + key); });
// TableQuickFilter indexes textContent. Keep alternate names searchable but
// leave the printed table, visible labels and anchors in Japanese.
const index = JSON.parse(read('.vitepress/data/pokemon-index.json'));
function aliases(id, form = false) {
  const {nameZh, nameEn} = index[id];
  const names = [nameZh, nameEn, ...(form ? ['#' + id, dict.pokemon[id]] : [])];
  const text = names.join(' ').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  return '<span hidden> ' + text + '</span>';
}
const headings = {
  "# 进化条件与特殊形态大全": "# 進化条件と特別な姿",
  "<TableQuickFilter placeholder=\"搜索宝可梦、进化道具、条件或特殊形态\" :presets=\"['连接线', '安抚之铃', '之石', '携带', '形态', '卡带']\" />": "<TableQuickFilter placeholder=\"ポケモン・進化のどうぐ・条件・姿を検索\" :presets=\"['つながりのヒモ', 'やすらぎのすず', 'のいし', '手持ち', '姿', 'カセット']\" />",
  "## 1. 进化链总表（共 375 条）": "## 1. 進化系統一覧（375件）",
  "## 2. 多形态宝可梦（共 84 种）": "## 2. 複数の姿があるポケモン（84種）",
  "## 3. 未知图腾与特殊个体": "## 3. アンノーンと特別な個体",
  "- 未知图腾形态数：28（A B C D E F G H I J K L M N O P Q R S T U V W X Y Z ! ?）": "- アンノーンの姿は28種（A B C D E F G H I J K L M N O P Q R S T U V W X Y Z ! ?）",
  "- 特殊个体 ID：皮卡丘 (#90025)、插画家皮卡丘 (#90225)、圣诞皮卡丘 (#90125)": "- 特別な個体のID：ピカチュウ (#90025)、イラストレーターピカチュウ (#90225)、クリスマスピカチュウ (#90125)",
  "# 传说与幻之宝可梦获取指南": "# 伝説・幻のポケモンの入手方法",
  "- **梦幻野生出现概率**：`0.0003`（约 1 / 3,333）": "- **野生のミュウの出現率**：`0.0003`（約1 / 3,333）",
  "- **稀有野生占比**：`3%`": "- **レアな野生の割合**：`3%`",
  "- **传说基础捕获率参数**：`3`": "- **伝説の基本捕獲率パラメータ**：`3`",
  "<TableQuickFilter placeholder=\"搜索神兽名、地区、地点、天气或解锁条件\" :presets=\"['关都', '城都', '丰缘', '神奥', '合众', '全图鉴', '精英']\" />": "<TableQuickFilter placeholder=\"名前・地方・場所・天気・解放条件を検索\" :presets=\"['カントー', 'ジョウト', 'ホウエン', 'シンオウ', 'イッシュ', '図鑑を完成', 'エリート']\" />",
  "## 1. 传说区域（共 56 处）": "## 1. 伝説の出現エリア（56か所）",
  "### 关都（5 处）": "### カントー（5か所）",
  "### 城都（3 处）": "### ジョウト（3か所）",
  "### 丰缘（8 处）": "### ホウエン（8か所）",
  "### 神奥（12 处）": "### シンオウ（12か所）",
  "### 合众（21 处）": "### イッシュ（21か所）",
  "### 卡洛斯（7 处）": "### カロス（7か所）",
  "## 2. 游走传说宝可梦（共 8 只）": "## 2. 徘徊する伝説のポケモン（8匹）",
  "- **刷新机制**：每次停留 `15 分钟`，基础捕获率 `4%`，出现等级固定 `Lv.100`。": "- **出現の仕組み**：1回の滞在は`15分`、基本捕獲率は`4%`、出現レベルは`Lv.100`固定です。",
  "## 3. 活动传说 Boss（共 11 只）": "## 3. イベントの伝説ボス（11匹）",
  "## 传说超级团体战（8 种形态）": "## 伝説メガレイド（8形態）",
  "## 4. 传说谜题解法（共 6 处）": "## 4. 伝説の謎解き（6か所）"
};
function translate(line) {
  if (!/[一-龥]/.test(line)) return line;
  if (!line.startsWith('|')) {
    if (!headings[line]) throw Error('Unknown guide heading: ' + line);
    return headings[line];
  }
  return line.split(' | ').map((part, i) => {
    const value = part.replace(/^\| | \|$/g, '');
    const name = value.includes('(#') ? value.split(' / ').map(item => {
      const [, id] = /\(#(\d+)\)$/.exec(item);
      if (!dict.pokemon[id]) throw Error('Missing Pokémon #' + id);
      return dict.pokemon[id] + ' (#' + id + ')' + aliases(id);
    }).join(' / ') : ja(value);
    const form = i === 2 && /^\| (\d{5}) \|/.exec(line);
    return (i === 0 ? '| ' : '') + name + (form ? aliases(form[1], true) : '') + (part.endsWith(' |') ? ' |' : '');
  }).join(' | ');
}
for (const slug of ['evolutions', 'legendary-obtaining']) {
  const path = 'reference/' + slug + '.md';
  const output = read(path).split('\n').map(translate).join('\n');
  if (process.argv.includes('--check')) {
    if (output !== read('ja/' + path)) throw Error('Japanese table out of date: ' + slug);
  } else writeFileSync(new URL('../docs/ja/' + path, import.meta.url), output);
  console.log(slug, output.split('\n').filter(line => /^\| (?!-)/.test(line)).length, 'table rows including headers');
}
