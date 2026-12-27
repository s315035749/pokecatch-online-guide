import { defineAsyncComponent, type Component } from 'vue';
import LoadError from '../components/LoadError.vue';

export function deferred(loader: () => Promise<{ default: Component }>) {
  return defineAsyncComponent({ loader, errorComponent: LoadError });
}
