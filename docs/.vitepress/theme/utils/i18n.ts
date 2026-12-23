import { computed } from 'vue';
import { useData } from 'vitepress';
import pokemonIndex from '../../data/pokemon-index.json';
import metaData from '../../data/meta.json';

export type LocaleKey = 'zh-CN' | 'en-US';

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

const REGION_NAMES: Record<string, { zh: string; en: string }> = {
  all: { zh: '全部', en: 'All' },
  kanto: { zh: '关都', en: 'Kanto' },
  johto: { zh: '城都', en: 'Johto' },
  hoenn: { zh: '丰缘', en: 'Hoenn' },
  sinnoh: { zh: '神奥', en: 'Sinnoh' },
  unova: { zh: '合众', en: 'Unova' },
  kalos: { zh: '卡洛斯', en: 'Kalos' }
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
  const { lang } = useData();
  const isEn = computed(() => lang.value.startsWith('en'));
  const localePrefix = computed(() => (isEn.value ? '/en' : ''));

  function t(zh: string, en: string): string {
    return isEn.value ? en : zh;
  }

  function tf(zhTpl: string, enTpl: string, vars: Record<string, string | number>): string {
    const tpl = isEn.value ? enTpl : zhTpl;
    return tpl.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? String(vars[k]) : `{${k}}`));
  }

  function localePath(path: string): string {
    const norm = path.startsWith('/') ? path : `/${path}`;
    if (!isEn.value) return norm;
    if (norm === '/') return '/en/';
    if (norm === '/en' || norm.startsWith('/en/')) return norm;
    return `/en${norm}`;
  }

  function pokeName(id: number | string, fallbackZh?: string): string {
    const entry = pokedex[String(id)];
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
    if (isEn.value) {
      return entry?.en || TYPE_EN_FALLBACK[key] || key;
    }
    return fallbackZh || entry?.zh || key;
  }

  function regionName(key: string): string {
    const r = REGION_NAMES[key];
    if (!r) return key;
    return isEn.value ? r.en : r.zh;
  }

  return {
    lang,
    isEn,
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
