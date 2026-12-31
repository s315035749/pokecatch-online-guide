import DefaultTheme from 'vitepress/theme';
import type { Theme } from 'vitepress';
import Layout from './Layout.vue';
import FeatureVersion from './components/FeatureVersion.vue';
import PokemonSlot from './components/PokemonSlot.vue';
import HomeView from './components/HomeView.vue';
import { deferred } from './utils/deferred';
import { loadJapanese } from './utils/i18n';
import './custom.css';

export default {
  extends: DefaultTheme,
  Layout,
  enhanceApp({ app, router, siteData }) {
    router.onBeforePageLoad = async href => {
      const path = new URL(href, 'https://guide.invalid').pathname;
      const base = siteData.value.base;
      const relative = !import.meta.env.SSR && path.startsWith(base) ? path.slice(base.length) : path.slice(1);
      if (/^ja(?:\/|$)/.test(relative)) await loadJapanese();
    };
    app.directive('pc-pending', {
      getSSRProps: () => ({ disabled: true, 'data-pc-pending': '' }),
      created(el, _, vnode) {
        // Hydration installs this element's listeners in the same task.
        // Restore its actual disabled binding, including a bare disabled.
        if (!el.hasAttribute('data-pc-pending')) return;
        el.removeAttribute('data-pc-pending');
        const disabled = vnode.props?.disabled;
        el.disabled = disabled === '' || !!disabled;
      }
    });
    app.component('FeatureVersion', FeatureVersion);
    app.component('PokemonSlot', PokemonSlot);
    app.component('ChapterProgressionExplorer', deferred(() => import('./components/ChapterProgressionExplorer.vue')));
    app.component('SnowballRouteTracker', deferred(() => import('./components/SnowballRouteTracker.vue')));
    app.component('LegendBossLookup', deferred(() => import('./components/LegendBossLookup.vue')));
    app.component('LegendaryRouteView', deferred(() => import('./components/LegendaryRouteView.vue')));
    app.component('FarmingGuideView', deferred(() => import('./components/FarmingGuideView.vue')));
    app.component('PriorityGuideView', deferred(() => import('./components/PriorityGuideView.vue')));
    app.component('UndergroundGuideView', deferred(() => import('./components/UndergroundGuideView.vue')));
    app.component('TypeTierListView', deferred(() => import('./components/TypeTierListView.vue')));
    app.component('TypeBadgeGrid', deferred(() => import('./components/TypeBadgeGrid.vue')));
    app.component('TableQuickFilter', deferred(() => import('./components/TableQuickFilter.vue')));
    app.component('TeamAvatarStrip', deferred(() => import('./components/TeamAvatarStrip.vue')));
    app.component('PokedexView', deferred(() => import('./components/PokedexView.vue')));
    app.component('HomeView', HomeView);
    app.component('CasinoGuideView', deferred(() => import('./components/CasinoGuideView.vue')));
    app.component('CandyFactoryView', deferred(() => import('./components/CandyFactoryView.vue')));
    app.component('LegendaryChallengesView', deferred(() => import('./components/LegendaryChallengesView.vue')));
    app.component('BlocBossView', deferred(() => import('./components/BlocBossView.vue')));
    app.component('TastePriorityView', deferred(() => import('./components/TastePriorityView.vue')));
    app.component('RankPriorityView', deferred(() => import('./components/RankPriorityView.vue')));
    app.component('ShinyPriorityView', deferred(() => import('./components/ShinyPriorityView.vue')));
    app.component('GrowthRouteView', deferred(() => import('./components/GrowthRouteView.vue')));
    app.component('SecretsGuideView', deferred(() => import('./components/SecretsGuideView.vue')));
    app.component('MegaGuideView', deferred(() => import('./components/MegaGuideView.vue')));
    app.component('BossAuraView', deferred(() => import('./components/BossAuraView.vue')));
    app.component('TopContextBar', deferred(() => import('./components/TopContextBar.vue')));
  }
} satisfies Theme;
