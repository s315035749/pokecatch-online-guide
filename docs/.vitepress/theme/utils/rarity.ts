export type RarityKey = 'common' | 'uncommon' | 'rare' | 'legendary' | 'unique' | 'supreme';

export interface RarityMeta {
  key: RarityKey;
  zh: string;
  en: string;
  gemZh: string;
  gemEn: string;
  color: string;
}

export const RARITY_ORDER: readonly RarityKey[] = [
  'supreme',
  'legendary',
  'rare',
  'uncommon',
  'common',
  'unique'
];

export const RARITY_META: Record<RarityKey, RarityMeta> = {
  common: {
    key: 'common',
    zh: '普通',
    en: 'Common',
    gemZh: '普通宝石',
    gemEn: 'Common Gem',
    color: '#9aa4b1'
  },
  uncommon: {
    key: 'uncommon',
    zh: '罕见',
    en: 'Uncommon',
    gemZh: '罕见宝石',
    gemEn: 'Uncommon Gem',
    color: '#3b82f6'
  },
  rare: {
    key: 'rare',
    zh: '稀有',
    en: 'Rare',
    gemZh: '稀有宝石',
    gemEn: 'Rare Gem',
    color: '#a855f7'
  },
  legendary: {
    key: 'legendary',
    zh: '传说',
    en: 'Legendary',
    gemZh: '传说宝石',
    gemEn: 'Legendary Gem',
    color: '#f5c518'
  },
  unique: {
    key: 'unique',
    zh: '独一无二',
    en: 'Unique',
    gemZh: '独一无二',
    gemEn: 'Unique',
    color: '#ff5fa2'
  },
  supreme: {
    key: 'supreme',
    zh: '至尊',
    en: 'Supreme',
    gemZh: '至尊宝石',
    gemEn: 'Supreme Gem',
    color: '#f5b84a'
  }
};

export function rarityLabel(key: string | undefined, isEn: boolean): string {
  if (!key) return '';
  const meta = RARITY_META[key as RarityKey];
  if (!meta) return key;
  return isEn ? meta.en : meta.zh;
}

export function rarityGemLabel(key: string | undefined, isEn: boolean): string {
  if (!key) return '';
  const meta = RARITY_META[key as RarityKey];
  if (!meta) return key;
  return isEn ? meta.gemEn : meta.gemZh;
}
