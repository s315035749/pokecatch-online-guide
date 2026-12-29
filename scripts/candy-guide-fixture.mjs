import targets from '../docs/.vitepress/data/win-targets.json' with { type: 'json' };

// Synthetic layout and transport case only. The first member's points come
// from feeding 25 Atk and then 8 SpA. The rewards are not game measurements.
export function fixture() {
  const ids = [73831, 643, 484, 485, 721, 55501];
  const team = ids.map(id => ({ id, level: 100, rank: 5, shiny: true, shinyBonus: 20,
    taste: 'spa', penalty: 'atk', tastePct: 20, penaltyPct: 20, ban: [] }));
  Object.assign(team[0], { taste: '', penalty: '', h: 'spe', up: { atk: 8.244602, spa: 8 },
    sw: { atk: { e0: 0.2, n: 25, i: 8 } }, n: 33 });
  team[1].ban = ['overheat'];
  Object.assign(team[3], { level: 99, rank: 4, shiny: false, shinyBonus: 0, tastePct: 17.125 });
  return {
    gameVersion: targets.version, build: targets.build, appSha: targets.sha256, method: 'synthetic',
    types: [{ type: 'grass', zh: '草', r5: {
      ids, team, avg: 99.3, min: 90, max: 104, reach: { 90: 1, 95: 0.75, 100: 0.5, 105: 0, 110: 0 },
      perRun: { rare: 30, xl: 51, big: 140, xp: 91650000 }, daily2: { rare: 60, xl: 102, big: 280, xp: 183300000 },
      sample: { version: targets.version, build: targets.build, days: 30, trials: 60 },
      night: false, autoSwitch: false, source: 'synthetic'
    } }]
  };
}

// Frozen R5 examples from 16cdc3c. These keep the legacy adapter covered
// after the measured guide replaces the original JSON.
export const historical = {
  method: 'historical-5F-projection', sampleVersion: '0.6.232', sampleBuild: '5c4243f096',
  rewardVersion: '0.6.245', trials: 6, types: [
    { type: 'water', r5: {
      ids: [243,483,484,644,64201,71811], flavors: ['涩','涩','涩','辣','涩','涩'],
      avg: 90.5, min: 87, max: 92, reach: {90: 4/6},
      perRun: {rare: 170/6, xl: 51, big: 110, xp: 73650000}, daily2: {rare: 340/6, xl: 102, big: 220, xp: 147300000}
    } },
    { type: 'dark', r5: {
      ids: [64601,286,382,73841,483,484], flavors: ['辣','辣','涩','涩','涩','涩'],
      avg: 89.58, min: 87, max: 92, reach: {90: 5/12}, sample: {version:'0.6.247',build:'c3fc96bd86',trials:12},
      perRun: {rare: 325/12, xl: 51, big: 104.75, xp: 70500000}, daily2: {rare: 325/6, xl: 102, big: 209.5, xp: 141000000}
    } }
  ]
};
