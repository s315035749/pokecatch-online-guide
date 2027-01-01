// Snapshot checked by scripts/boss-aura.test.mjs against the isolated game engine.
// The site-wide cache can target another build, so do not use its version label here.
export const rules = {
  version: '0.6.41', build: '8d943327fc', levelCap: 100, maxRank: 5,
  primalKyogre: { hp: 3.9123, power: 0.486 },
  rankStat: 1.15, exponent: 1, over: 0.1, normalCaptureChance: 0.01
} as const;

export type Member = { level: number; rank: number; shiny: boolean; enabled: boolean };
export const modes = [
  'legend', 'chapter', 'chapterShiny', 'catch', 'megaElite', 'elite', 'shinyChallenge',
  'regional', 'story', 'leagueElite', 'factory', 'tower', 'bloc', 'wild',
  'worldShield', 'worldCapture', 'event', 'fete15'
] as const;
export type Mode = typeof modes[number];

export function hasAura(mode: Mode) {
  return mode === 'legend' || mode === 'chapter' || mode === 'chapterShiny' || mode === 'worldCapture';
}

function rankOf(rank: number) {
  return Math.min(rules.maxRank, Math.max(0, Math.floor(+rank || 0)));
}

// The independent catch is step 7 in the menu, but starts a tier I battle.
export function battleTier(mode: Mode, tier = 1) {
  if (mode === 'catch') return 1;
  if (mode === 'shinyChallenge') return 5;
  if (mode === 'elite' || mode === 'megaElite' || mode === 'leagueElite') return Math.max(1, rankOf(tier));
  return 0;
}

export function evaluate(team: readonly Member[], mode: Mode, tier = 1) {
  const active = hasAura(mode);
  const target = battleTier(mode, tier);
  const members = team.flatMap((member, index) => {
    if (!member.enabled) return [];
    const rank = rankOf(member.rank);
    const level = Math.min(+member.level || 0, rules.levelCap);
    const contribution = active && !member.shiny
      ? Math.max(1, level / rules.levelCap * rules.rankStat ** rank) : 1;
    const effectiveRank = target && rank > target ? target + (rank - target) * rules.over : rank;
    return [{ index, contribution, effectiveRank, stat: rules.rankStat ** effectiveRank }];
  });
  const sum = members.reduce((total, m) => total + m.contribution, 0);
  const aura = active && members.length ? (sum / members.length) ** rules.exponent : 1;
  const peak = Math.max(1, ...members.map(m => m.contribution));
  const top = peak > 1 ? members.filter(m => m.contribution === peak).map(m => m.index) : [];
  return { active, aura, hp: aura, damage: aura ** 2, top, members };
}

export function preset(regular: number, shiny: number, fillRank = 0): Member[] {
  return Array.from({ length: 6 }, (_, index) => ({
    level: rules.levelCap, rank: index < regular + shiny ? rules.maxRank : fillRank,
    shiny: index >= regular && index < regular + shiny, enabled: true
  }));
}

export const presets = [preset(0, 0), preset(1, 0), preset(1, 5), preset(3, 3), preset(6, 0), preset(0, 6)];

// In binary, 1.15 squared is just below the decimal midpoint 1.3225.
// Compensate for floating-point noise only at the final display boundary.
export function fixed(n: number, digits = 3) {
  return (n + Math.sign(n) * Math.abs(n) * Number.EPSILON * 2).toFixed(digits);
}
