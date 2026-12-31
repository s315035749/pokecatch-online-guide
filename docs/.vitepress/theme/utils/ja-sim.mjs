import index from '../../data/pokemon-index.json' with {type:'json'};
import { findMembers } from './winSearch.mjs';

// Keep ID and dex number ordering. Kana are a search alias only.
const kana = value => value.normalize('NFKC').toLowerCase().replace(/[ぁ-ゖ]/g,
  c => String.fromCharCode(c.charCodeAt(0) + 0x60));
export const matchesKana = (name, query) => kana(name).includes(kana(query));
export function simMembers(text, locale) {
  if (!locale.isJa?.value) return findMembers(text);
  const normalized = text.normalize('NFKC');
  const original = findMembers(normalized);
  const query = normalized.trim().replace(/^#/, '').trim();
  if (!query || /^[0-9]+$/.test(query)) return original;
  const seen = new Set(original.map(m => m.id));
  const exact = [], partial = [];
  const q = kana(query);
  for (const mon of Object.values(index)) {
    if (seen.has(mon.id)) continue;
    const name = kana(locale.pokeName(mon.id));
    if (name === q) exact.push(mon);
    else if (name.includes(q)) partial.push(mon);
  }
  return [...exact, ...original, ...partial];
}

// The shared storage hook returns localized text rather than error codes.
export function boxMessage(message, isJa) {
  if (!message || !isJa) return message;
  switch (message) {
    case '无法读取本机 Box，请检查浏览器存储权限或重新导入。':
    case 'Cannot read My Box. Check site storage or import again.':
      return 'マイボックスを読み込めません。サイトの保存権限を確認するか、再度取り込んでください。';
    case '写入失败，请检查本机存储权限和剩余空间。':
    case 'Could not save. Check storage permissions and space.':
      return '保存できませんでした。端末の保存権限と空き容量を確認してください。';
    default: return message;
  }
}

// The arena also consumes the bilingual title factory from the Elite page.
export const challengeLabelsJa = {
  联盟连战: 'リーグ連戦', '传说超级团体战 · 普通捕获': '伝説メガレイド · 通常捕獲',
  游走捕获: '徘徊ポケモンの捕獲', 普通捕获: '通常捕獲', 异色捕获: '色違い捕獲',
  '章节超级团体战 · 闪光': '章別メガレイド · 色違い', '章节超级团体战 · 普通': '章別メガレイド · 通常色',
  精英: 'エリート'
};
