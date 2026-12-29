import { tripMembers } from './undergroundBoxPage.mjs';

function singleTrip(target, fromFloor, team, night, runs, seed) {
  // Underground always picks the fighter automatically, regardless of the Box setting.
  return { mode: 'underground', target, fromFloor, night, autoSwitch: true, runs, seed, team };
}

export function boxTripRequest(stock, trip, replay) {
  // A carried trip may have been verified before the clock or the search tier changed.
  const sample = trip.protected ? trip.replay : replay;
  if (!sample) return null;
  const team = tripMembers(stock, trip).map(({ id, level, rank, shiny, shinyBonus, up, h, ban, source }) =>
    ({ id, level, rank, shiny, shinyBonus, taste: '', up: { ...up }, h, ban: [...ban],
      ...(source==='loan'?{source}:{}) }));
  return singleTrip(trip.theme, trip.fromFloor, team, sample.night, trip.trials, sample.seed);
}

const stat = { '辣': 'atk', '涩': 'spa', '酸': 'def', '苦': 'spd', '甜': 'spe' };
function trained(id, shiny, flavor, hate) {
  return {
    id, level: 100, rank: 5, shiny, shinyBonus: shiny ? 20 : 0, ban: [],
    taste: stat[flavor], penalty: stat[hate], tastePct: 20, penaltyPct: 20
  };
}

// The daily review and reserve samples use 09:00 UTC (17:00 in the original run).
// Loadouts carry color explicitly. Alternative and reserve IDs encode it in the sign.
export function dailyTripRequest(cave, fromFloor, ids, members) {
  const team = ids.map(code => {
    const { shiny, flavor, hate } = members[code];
    return trained(Math.abs(code), shiny ?? (code > 0), flavor, hate);
  });
  return singleTrip(cave, fromFloor, team, false, 1000, 23001);
}

// The R5 push benchmark uses the fixed local 20:00 clock of underground-worker.
export function pushTripRequest(cave, row, fromFloor = row.bestPushFromFloor) {
  const team = row.ids.map((id, i) => trained(id, true, row.flavors[i], row.hateFlavors[i]));
  return singleTrip(cave, fromFloor, team, true, 1000, 23001);
}
