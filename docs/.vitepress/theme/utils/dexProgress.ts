import { onMounted, onUnmounted, shallowRef } from 'vue';
import pokedex from '../../data/pokedex-full.json';
import grid from '../../data/pokedex-grid.json';

const STORAGE_KEY = 'pc-dex-caught';
const guideIds = new Set(pokedex.list.map(({ id }) => id));
const caught = shallowRef<ReadonlySet<number>>(new Set());
const dexNumbers: Partial<Record<number, string>> = grid.dexNoById;

export function formatDexNum({ id, num, megaTag }: { id: number; num: number; megaTag?: string }) {
  const base = String(num).padStart(3, '0');
  return dexNumbers[id] ?? (megaTag ? `${base}-${megaTag}` : base);
}

function parseIds(text: string): number[] {
  const ids: unknown = JSON.parse(text);
  if (!Array.isArray(ids) || !ids.every((id) => guideIds.has(id))) {
    throw new Error('Invalid Pokédex progress');
  }
  return ids;
}

function loadProgress() {
  const text = readDexStorage(STORAGE_KEY);
  try {
    caught.value = new Set(text === null ? [] : parseIds(text));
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

export function useDexProgress() {
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) loadProgress();
  };
  onMounted(() => {
    loadProgress();
    window.addEventListener('storage', onStorage);
  });
  onUnmounted(() => window.removeEventListener('storage', onStorage));
  return caught;
}

function saveProgress(ids: Set<number>) {
  caught.value = ids;
  writeDexStorage(STORAGE_KEY, exportDexProgress());
}

export function setDexCaught(ids: Iterable<number>, mark: boolean) {
  const next = new Set(caught.value);
  for (const id of ids) {
    if (mark) next.add(id);
    else next.delete(id);
  }
  saveProgress(next);
}

export function toggleDexCaught(id: number) {
  setDexCaught([id], !caught.value.has(id));
}

export function exportDexProgress() {
  return JSON.stringify([...caught.value].sort((a, b) => a - b));
}

export function importDexProgress(text: string) {
  setDexCaught(parseIds(text), true);
}

export function clearDexProgress() {
  saveProgress(new Set());
}
