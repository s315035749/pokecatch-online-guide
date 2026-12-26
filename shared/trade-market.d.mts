export const TRADE_MARKET_VERSION: '0.6.332';
export const TRADE_MARKET_BUILD: 'e2057e16bb';
export type MarketKey = 'quiet' | 'normal' | 'busy' | 'rush';
export type DemandKey = 'none' | 'low' | 'medium' | 'high';
export type TradeTier = 0 | 1 | 2;
interface Source {
  version: typeof TRADE_MARKET_VERSION;
  build: typeof TRADE_MARKET_BUILD;
}
export interface MarketTier {
  key: MarketKey;
  index: 0 | 1 | 2 | 3;
  weight: number;
  acceptMultiplier: number;
  speedMultiplier: number;
}
export interface TradeMarket extends MarketTier, Source {
  startsAtMs: number;
  endsAtMs: number;
  remainingMs: number;
  isGolden: boolean;
}
export interface TradeSpecies {
  id: number;
  baseId: number;
  tier: TradeTier;
  shinyAllowed: boolean;
  canRequest: boolean;
  quest: boolean;
}
export const TRADE_MARKET_TIERS: readonly Readonly<MarketTier>[];
export const TRADE_SPECIES: readonly Readonly<TradeSpecies>[];
export function getTradeMarket(nowMs: number): TradeMarket;

export interface DemandInput {
  giveId: number;
  wantId: number;
  shiny?: boolean;
  postedAtMs?: number;
  level?: number;
  ivs?: readonly number[] | null;
}
export interface TradeDemand extends Source {
  giveId: number;
  wantId: number;
  shiny: boolean;
  level: number;
  tier: TradeTier;
  giveScore: number;
  wantScore: number;
  delayMin: number | null;
  rank: 0 | 1 | 2 | 3;
  key: DemandKey;
}
export function getTradeDemand(input: DemandInput): TradeDemand;
export interface OfferInput extends DemandInput {
  postedAtMs: number;
  jitterRoll?: number;
}
export interface TradeStage {
  index: number;
  atMs: number;
  marketKey: MarketKey;
  speedMultiplier: number;
  threshold: number;
  guaranteed: boolean;
  afterTarget: boolean;
}
export interface TradeOfferStages {
  demand: TradeDemand;
  postedAtMs: number;
  expiresAtMs: number;
  cutoffAtMs: number;
  targetAtMs: number | null;
  guaranteedByMs: number | null;
  jitterRoll: number;
  firstWindowMs: [number, number] | null;
  stages: TradeStage[];
}
export function getTradeOfferStages(input: OfferInput): TradeOfferStages;
