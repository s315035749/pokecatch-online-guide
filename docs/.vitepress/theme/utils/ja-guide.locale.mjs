import { createGuideTranslator } from './ja-guide.mjs';
import { dictionary } from './ja-dictionary.mjs';

// A reader can visit a different language before switching to Japanese.
let translate;
export function guideJa(text) {
  if (!dictionary) return text;
  translate ??= createGuideTranslator(dictionary);
  return translate(text);
}
export const jaName = id => dictionary?.pokemon[id] || '';
export const jaMove = name => dictionary?.moves[name] || guideJa(name);
export const kana = s => s.normalize('NFKC').toLowerCase().replace(/[ぁ-ゖ]/g,
  ch => String.fromCharCode(ch.charCodeAt(0) + 0x60));
