import { ref } from 'vue';

export const quickDexId = ref<number | null>(null);
export const quickDexHistory = ref<number[]>([]);

export function openQuickDex(id: number, pushHistory = false) {
  if (pushHistory && quickDexId.value !== null && quickDexId.value !== id) {
    quickDexHistory.value = [...quickDexHistory.value, quickDexId.value];
  } else if (!pushHistory) {
    quickDexHistory.value = [];
  }
  quickDexId.value = id;
}

export function backQuickDex() {
  if (!quickDexHistory.value.length) return;
  const next = [...quickDexHistory.value];
  const prev = next.pop()!;
  quickDexHistory.value = next;
  quickDexId.value = prev;
}

export function closeQuickDex() {
  quickDexId.value = null;
  quickDexHistory.value = [];
}

export function handleQuickDexClick(e: MouseEvent, id: number) {
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
  e.preventDefault();
  openQuickDex(id);
}
