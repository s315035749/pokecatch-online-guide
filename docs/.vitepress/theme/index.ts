import DefaultTheme from 'vitepress/theme';
import type { Theme } from 'vitepress';
import Layout from './Layout.vue';
import FeatureVersion from './components/FeatureVersion.vue';
import PokemonSlot from './components/PokemonSlot.vue';
import ChapterProgressionExplorer from './components/ChapterProgressionExplorer.vue';
import SnowballRouteTracker from './components/SnowballRouteTracker.vue';
import LegendBossLookup from './components/LegendBossLookup.vue';
import LegendaryRouteView from './components/LegendaryRouteView.vue';
import FarmingGuideView from './components/FarmingGuideView.vue';
import PriorityGuideView from './components/PriorityGuideView.vue';
import UndergroundGuideView from './components/UndergroundGuideView.vue';
import TypeTierListView from './components/TypeTierListView.vue';
import TypeBadgeGrid from './components/TypeBadgeGrid.vue';
import TableQuickFilter from './components/TableQuickFilter.vue';
import TeamAvatarStrip from './components/TeamAvatarStrip.vue';
import PokedexView from './components/PokedexView.vue';
import HomeView from './components/HomeView.vue';
import CasinoGuideView from './components/CasinoGuideView.vue';
import CandyFactoryView from './components/CandyFactoryView.vue';
import { defineAsyncComponent } from 'vue';
const LegendaryChallengesView = defineAsyncComponent(() => import('./components/LegendaryChallengesView.vue'));
import BlocBossView from './components/BlocBossView.vue';
import WorldBossView from './components/WorldBossView.vue';
import TastePriorityView from './components/TastePriorityView.vue';
import RankPriorityView from './components/RankPriorityView.vue';
import ShinyPriorityView from './components/ShinyPriorityView.vue';
import GrowthRouteView from './components/GrowthRouteView.vue';
import SecretsGuideView from './components/SecretsGuideView.vue';
import MegaGuideView from './components/MegaGuideView.vue';
import BossAuraView from './components/BossAuraView.vue';
import TopContextBar from './components/TopContextBar.vue';
import './custom.css';

export default {
  extends: DefaultTheme,
  Layout,
  enhanceApp({ app }) {
    app.component('FeatureVersion', FeatureVersion);
    app.component('PokemonSlot', PokemonSlot);
    app.component('ChapterProgressionExplorer', ChapterProgressionExplorer);
    app.component('SnowballRouteTracker', SnowballRouteTracker);
    app.component('LegendBossLookup', LegendBossLookup);
    app.component('LegendaryRouteView', LegendaryRouteView);
    app.component('FarmingGuideView', FarmingGuideView);
    app.component('PriorityGuideView', PriorityGuideView);
    app.component('UndergroundGuideView', UndergroundGuideView);
    app.component('TypeTierListView', TypeTierListView);
    app.component('TypeBadgeGrid', TypeBadgeGrid);
    app.component('TableQuickFilter', TableQuickFilter);
    app.component('TeamAvatarStrip', TeamAvatarStrip);
    app.component('PokedexView', PokedexView);
    app.component('HomeView', HomeView);
    app.component('CasinoGuideView', CasinoGuideView);
    app.component('CandyFactoryView', CandyFactoryView);
    app.component('LegendaryChallengesView', LegendaryChallengesView);
    app.component('BlocBossView', BlocBossView);
    app.component('WorldBossView', WorldBossView);
    app.component('TastePriorityView', TastePriorityView);
    app.component('RankPriorityView', RankPriorityView);
    app.component('ShinyPriorityView', ShinyPriorityView);
    app.component('GrowthRouteView', GrowthRouteView);
    app.component('SecretsGuideView', SecretsGuideView);
    app.component('MegaGuideView', MegaGuideView);
    app.component('BossAuraView', BossAuraView);
    app.component('TopContextBar', TopContextBar);
  }
} satisfies Theme;
