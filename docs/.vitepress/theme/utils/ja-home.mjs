// The full in-game market names remain visible above the hourly forecast.
export const marketMoodsJa = { quiet: '静か', normal: 'いつも通り', busy: 'にぎやか', rush: '大にぎわい' };

// Treat hiragana and katakana alike, including half-width kana and full-width IDs.
export function tradeSearchKey(text) {
  return text.normalize('NFKC').toLowerCase().replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 0x60));
}
