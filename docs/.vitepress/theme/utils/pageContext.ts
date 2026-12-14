import { ref } from 'vue';

export const REGIONS = ['kanto', 'johto', 'hoenn', 'sinnoh', 'unova', 'kalos'] as const;
export type RegionKey = typeof REGIONS[number];
export const DEX_REGIONS = ['all', ...REGIONS] as const;
export type PokedexRegionKey = typeof DEX_REGIONS[number];
export type ChallengeRegionKey = Exclude<PokedexRegionKey, 'all'>;
export type FarmingTabKey = 'exp' | 'gold' | 'belue' | 'soul';
export type CandyTierKey = 'r0' | 'r5';
export type WorldBossPhaseKey = 'shield' | 'capture';
export type CasinoTabKey = 'slots' | 'prizes' | 'pachi';
export type TierFilterKey = 'all' | 'T0' | 'T1' | 'T2';
export type ShinyTierFilterKey = 'all' | 'S' | 'A' | 'B';
export type RankPoolKey = 'legend' | 'rare' | 'uncommon';
export type PriorityDimKey = 'combo' | 'end' | 'res';
export type PriorityEndSubKey = 'all' | 'elite' | 'bloc' | 'candy' | 'ug';
export type PriorityResSubKey = 'all' | 'ug' | 'bloc' | 'candy';
export type PriorityRankCostKey = 'with-cost' | 'no-cost';
export type PriorityRankStageKey = 'r0' | 'r1' | 'r2' | 'r3' | 'r4';
export type PriorityTopN = 10 | 20 | 30 | 50 | 100;
export type TypeCategoryKey = 'all' | 'regular' | 'legend';
export type TypeBuildKey = 'r0' | 'max';
export type TypeDimKey = 'combo' | 'dpr' | 'surv';
export type UndergroundThemeKey = 'flooded' | 'volcanic' | 'crystal' | 'dark' | 'ancient' | 'galleries';
export type SecretCategoryKey = 'all' | 'riddles' | 'mechanics' | 'collection' | 'easter';
export type MegaTabKey = 'rules' | 'stones' | 'raids' | 'gems' | 'collection';
export type TeamIconSizeKey = 'sm' | 'md' | 'lg';

export const progressionRegion = ref<RegionKey>('kanto');
export const pokedexRegion = ref<PokedexRegionKey>('all');
export const challengeRegion = ref<'all' | ChallengeRegionKey>('all');
export const farmingTab = ref<FarmingTabKey>('exp');
export const candyTier = ref<CandyTierKey>('r0');
export const worldBossPhase = ref<WorldBossPhaseKey>('shield');
export const casinoTab = ref<CasinoTabKey>('slots');
export const priorityTier = ref<TierFilterKey>('all');
export const shinyTier = ref<ShinyTierFilterKey>('all');
export const rankPool = ref<RankPoolKey>('legend');
export const priorityDim = ref<PriorityDimKey>('combo');
export const priorityEndSub = ref<PriorityEndSubKey>('all');
export const priorityResSub = ref<PriorityResSubKey>('all');
export const priorityRankCost = ref<PriorityRankCostKey>('with-cost');
export const priorityRankStage = ref<PriorityRankStageKey>('r0');
export const priorityTopN = ref<PriorityTopN>(20);
export const typeCategory = ref<TypeCategoryKey>('all');
export const typeBuild = ref<TypeBuildKey>('r0');
export const typeDim = ref<TypeDimKey>('combo');
export const undergroundTheme = ref<UndergroundThemeKey>('flooded');
export const undergroundGuideMode = ref<'push' | 'maxpush' | 'pool'>('push');
export const secretCategory = ref<SecretCategoryKey>('all');
export const megaTab = ref<MegaTabKey>('rules');

const FARMING_TABS: readonly FarmingTabKey[] = ['exp', 'gold', 'belue', 'soul'];
const MEGA_TABS: readonly MegaTabKey[] = ['rules', 'stones', 'raids', 'gems', 'collection'];

export function syncFarmingTabFromUrl() {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  const tab = params.get('tab') || window.location.hash.replace(/^#/, '');
  if ((FARMING_TABS as readonly string[]).includes(tab)) {
    farmingTab.value = tab as FarmingTabKey;
  }
}

export function syncMegaTabFromUrl() {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('tab');
  const tab = raw === 'opals' ? 'gems' : raw;
  if (tab && (MEGA_TABS as readonly string[]).includes(tab)) {
    megaTab.value = tab as MegaTabKey;
  }
}
