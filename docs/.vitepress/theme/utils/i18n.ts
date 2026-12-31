import { computed } from 'vue';
import { useData } from 'vitepress';
import { localizedPath } from './ja-shell.mjs';
import { dictionary as japanese, installJapanese } from './ja-dictionary.mjs';
export { japanese };
import pokemonIndex from '../../data/pokemon-index.json';
import metaData from '../../data/meta.json';

export type LocaleKey = 'zh-CN' | 'en-US' | 'ja-JP';

export async function loadJapanese() {
  if (japanese) return;
  try {
    const { default: data } = await import('../../data/ja-dict.json');
    installJapanese(data);
  } catch (error) {
    if (import.meta.env.SSR) throw error;
    // Rejecting onBeforePageLoad leaves the previous page under the new URL.
    console.warn('日本語の辞書を読み込めませんでした。英語名を表示します。', error);
  }
}

const TYPE_JA: Record<string, string> = {
  normal: 'ノーマル', fire: 'ほのお', water: 'みず', grass: 'くさ', electric: 'でんき', ice: 'こおり',
  fighting: 'かくとう', poison: 'どく', ground: 'じめん', flying: 'ひこう', psychic: 'エスパー', bug: 'むし',
  rock: 'いわ', ghost: 'ゴースト', dragon: 'ドラゴン', dark: 'あく', steel: 'はがね', fairy: 'フェアリー'
};

type PokeIndexEntry = {
  id: number;
  num: number;
  nameZh: string;
  nameEn?: string;
  baseNameZh?: string;
  baseNameEn?: string;
  formZh?: string | null;
  formEn?: string | null;
  mega?: boolean;
  types: string[];
  typesZh: string[];
  bst: number;
  legendary: boolean;
  mythical: boolean;
};

type TypeMetaEntry = {
  key: string;
  zh: string;
  en?: string;
  color: string;
};

const pokedex = pokemonIndex as Record<string, PokeIndexEntry>;
const typeMap = (metaData.types || {}) as Record<string, TypeMetaEntry>;

const REGION_NAMES: Record<string, { zh: string; en: string; ja: string }> = {
  all: { zh: '全部', en: 'All', ja: 'すべて' },
  kanto: { zh: '关都', en: 'Kanto', ja: 'カントー' },
  johto: { zh: '城都', en: 'Johto', ja: 'ジョウト' },
  hoenn: { zh: '丰缘', en: 'Hoenn', ja: 'ホウエン' },
  sinnoh: { zh: '神奥', en: 'Sinnoh', ja: 'シンオウ' },
  unova: { zh: '合众', en: 'Unova', ja: 'イッシュ' },
  kalos: { zh: '卡洛斯', en: 'Kalos', ja: 'カロス' }
};

export const regionZh = (key: string) => REGION_NAMES[key].zh;

const TYPE_EN_FALLBACK: Record<string, string> = {
  normal: 'Normal',
  fire: 'Fire',
  water: 'Water',
  grass: 'Grass',
  electric: 'Electric',
  ice: 'Ice',
  fighting: 'Fighting',
  poison: 'Poison',
  ground: 'Ground',
  flying: 'Flying',
  psychic: 'Psychic',
  bug: 'Bug',
  rock: 'Rock',
  ghost: 'Ghost',
  dragon: 'Dragon',
  dark: 'Dark',
  steel: 'Steel',
  fairy: 'Fairy'
};

export function useLocale() {
  const { lang, site } = useData();
  const isEn = computed(() => lang.value.startsWith('en'));
  const isJa = computed(() => lang.value.startsWith('ja'));
  const localePrefix = computed(() => isJa.value ? '/ja' : isEn.value ? '/en' : '');

  function t(zh: string, en: string, ja?: string): string {
    if (isJa.value) return ja ?? en;
    return isEn.value ? en : zh;
  }

  function tf(zhTpl: string, enTpl: string, vars: Record<string, string | number>, jaTpl?: string): string {
    const tpl = t(zhTpl, enTpl, jaTpl);
    return tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
  }

  function localePath(path: string): string {
    return localizedPath(path, localePrefix.value, site.value.base);
  }

  function pokeName(id: number | string, fallbackZh?: string): string {
    const entry = pokedex[String(id)];
    if (isJa.value) return japanese?.pokemon[String(id)] ?? entry?.nameEn ?? ('#' + id);
    if (isEn.value) {
      const en = entry?.nameEn || fallbackZh || entry?.nameZh || `#${id}`;
      return isMegaPokemon(id) ? en.replace(/Méga/g, 'Mega') : en;
    }
    if (isMegaPokemon(id) && entry?.nameZh) {
      return entry.nameZh;
    }
    return fallbackZh || entry?.nameZh || `#${id}`;
  }

  function typeName(key: string, fallbackZh?: string): string {
    const entry = typeMap[key];
    if (isJa.value) return TYPE_JA[key] ?? japanese?.terms[entry?.zh || fallbackZh || key] ?? entry?.en ?? key;
    if (isEn.value) {
      return entry?.en || TYPE_EN_FALLBACK[key] || key;
    }
    return fallbackZh || entry?.zh || key;
  }

  function regionName(key: string): string {
    const r = REGION_NAMES[key];
    if (!r) return key;
    return t(r.zh, r.en, r.ja);
  }

  return {
    lang,
    isEn,
    isJa,
    localePrefix,
    t,
    tf,
    localePath,
    pokeName,
    typeName,
    regionName
  };
}

export function isMegaPokemon(id: number | string): boolean {
  const entry = pokedex[String(id)];
  return Boolean(entry?.mega || /^(?:Méga|Mega|超级进化|原始回归|Primal)/i.test(entry?.formEn || entry?.formZh || ''));
}
