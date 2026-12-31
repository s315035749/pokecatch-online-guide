import { computed, inject, provide, type Ref, onMounted, onUnmounted, ref, watch } from 'vue';
import { useData } from 'vitepress';
import { localizedPath, publicSuffix } from './ja-shell.mjs';

// Keep the default theme's keyboard controls, responsive menus and appearance switch.
export function useLanguageFilters() {
  const suffix = ref('');
  provide('guide-language-suffix', suffix);
  const { page, hash } = useData();
  let previous = '';
  const sync = () => {
    if (previous === location.href) return;
    previous = location.href;
    suffix.value = publicSuffix(location.search, location.hash);
  };
  onMounted(() => {
    sync();
    // Several guide filters use history.replaceState without changing the route.
    document.addEventListener('focusin', sync);
    document.addEventListener('pointerover', sync);
    window.addEventListener('popstate', sync);
    watch([page, hash], sync);
  });
  onUnmounted(() => {
    document.removeEventListener('focusin', sync);
    document.removeEventListener('pointerover', sync);
    window.removeEventListener('popstate', sync);
  });
}

export function useLangs() {
  const suffix = inject<Ref<string>>('guide-language-suffix')!;
  const { site, page, localeIndex } = useData();
  const currentLang = computed(() => site.value.locales[localeIndex.value]);
  const localeLinks = computed(() => {
    const path = page.value.isNotFound ? '/' : page.value.relativePath.replace(/\.md$/, '');
    return Object.entries(site.value.locales).filter(([key]) => key !== localeIndex.value)
      .map(([key, item]) => ({ text: item.label,
        link: localizedPath(path, key === 'root' ? '' : '/' + key) + (page.value.isNotFound ? '' : suffix.value) }));
  });
  return { currentLang, localeLinks };
}
