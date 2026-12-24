import { computed, onMounted, onUnmounted, shallowRef, type Ref } from 'vue';
import pokedex from '../../data/pokedex-full.json';
import grid from '../../data/pokedex-grid.json';

const STORAGE_KEY = 'pc-dex-caught';
const SHINY_KEY = 'pc-dex-shiny-caught';
const guideIds = new Set(pokedex.list.map(({ id }) => id));
const normalMarks = shallowRef<ReadonlySet<number>>(new Set());
const shinyMarks = shallowRef<ReadonlySet<number>>(new Set());
const marks = (shiny: boolean) => shiny ? shinyMarks : normalMarks;
// The shared detail sheet uses this context only while the full Pokédex is mounted.
export const dexSheet = shallowRef<{shiny: boolean; fromBox: boolean; imageState: (id: number) => string | undefined}>();
const dexNumbers: Partial<Record<number, string>> = grid.dexNoById;

export function formatDexNum({ id, num, megaTag }: { id: number; num: number; megaTag?: string }) {
  const base = String(num).padStart(3, '0');
  return dexNumbers[id] ?? (megaTag ? `${base}-${megaTag}` : base);
}

function parseIds(text: string, shiny: boolean): number[] {
  const progress = JSON.parse(text);
  const ids: unknown = shiny ? progress?.shiny : progress;
  if (!Array.isArray(ids) || !ids.every((id) => guideIds.has(id))) {
    throw new Error('Invalid Pokédex progress');
  }
  return ids;
}

function loadProgress(shiny: boolean) {
  const text = readDexStorage(shiny ? SHINY_KEY : STORAGE_KEY);
  const caught = marks(shiny);
  try {
    caught.value = new Set(text === null ? [] : parseIds(text, shiny));
  } catch {
    caught.value = new Set();
  }
}

export function readDexStorage(key: string) {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeDexStorage(key: string, value: string) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Progress stays available in memory if browser storage is disabled or full.
  }
}

export function useDexProgress(shiny?: Readonly<Ref<boolean>>) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) loadProgress(false);
    if (event.key === SHINY_KEY || event.key === null) loadProgress(true);
  };
  onMounted(() => {
    loadProgress(false);
    loadProgress(true);
    window.addEventListener('storage', onStorage);
  });
  onUnmounted(() => window.removeEventListener('storage', onStorage));
  return computed(() => marks(!!shiny?.value).value);
}

function saveProgress(ids: Set<number>, shiny: boolean) {
  marks(shiny).value = ids;
  writeDexStorage(shiny ? SHINY_KEY : STORAGE_KEY, exportDexProgress(shiny));
}

export function setDexCaught(ids: Iterable<number>, mark: boolean, shiny = false) {
  const next = new Set(marks(shiny).value);
  for (const id of ids) {
    if (mark) next.add(id);
    else next.delete(id);
  }
  saveProgress(next, shiny);
}

export function toggleDexCaught(id: number, shiny = false) {
  setDexCaught([id], !marks(shiny).value.has(id), shiny);
}

export function exportDexProgress(shiny = false) {
  const ids = [...marks(shiny).value].sort((a, b) => a - b);
  return JSON.stringify(shiny ? { shiny: ids } : ids);
}

export function importDexProgress(text: string, shiny = false) {
  setDexCaught(parseIds(text, shiny), true, shiny);
}

export function clearDexProgress(shiny = false) {
  saveProgress(new Set(), shiny);
}
