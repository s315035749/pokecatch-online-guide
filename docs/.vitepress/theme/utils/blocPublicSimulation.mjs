// Keys in the encounter are independent of each party member's own taste.
export const singleFlavors = { atk: '辣', def: '酸', spa: '涩', spd: '苦', spe: '甜' };

export function blocPublicRequest(boss, tier, flavor) {
  if (flavor !== 'all' && !Object.hasOwn(singleFlavors, flavor)) return null;
  const shiny = tier === 'r5';
  if (!shiny && tier !== 'r0') return null;

  // solve-bloc-boss.makeMonObj uses Lv.100, no bans, and either no taste
  // or a maxed single taste (16 blocks). Never infer the disliked stat.
  const { ids, tasteProfiles } = boss.plans[tier];
  if (shiny && ids.some((_, i) => {
    const profile = tasteProfiles?.[i];
    return profile?.cubesFed !== 16 || !profile.boost || !profile.penalty;
  })) return null;

  const team = ids.map((id, i) => ({
    id, level: 100, rank: shiny ? 5 : 0, shiny, shinyBonus: shiny ? 20 : 0,
    taste: shiny ? tasteProfiles[i].boost : '', tastePct: shiny ? 20 : 0,
    penalty: shiny ? tasteProfiles[i].penalty : '', penaltyPct: shiny ? 20 : 0,
    ban: []
  }));

  // The boss has no difficulty tier. The timed fight ignores night and switching.
  return {
    mode: 'bloc', target: boss.bossId, tier: 0, flavor, night: false, autoSwitch: true,
    runs: 1000, seed: 23001, team
  };
}
