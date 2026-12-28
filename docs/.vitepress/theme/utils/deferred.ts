import { defineAsyncComponent, defineComponent, h, ref, type Component } from 'vue';
import LoadError from '../components/LoadError.vue';

export function deferred(loader: () => Promise<{ default: Component }>) {
  // Vue's async hydration waits for the loader before it can render the
  // errorComponent. Switch the parent instead if the import itself fails.
  const failed = ref(false);
  const view = defineAsyncComponent({
    loader: () => loader().catch(error => {
      if (import.meta.env.SSR) throw error;
      console.error(error);
      failed.value = true;
      return LoadError;
    }),
    delay: 15000,
    loadingComponent: () => h(LoadError, { slow: true })
  });
  return defineComponent({
    inheritAttrs: false,
    setup(_, { attrs, slots }) {
      return () => failed.value ? h(LoadError) : h(view, attrs, slots);
    }
  });
}
