// UI-only fixtures. The deliberately different second result checks that the
// whole wave is replaced, even when the second team did not change.
import { mockWave } from './ug-seed-play.fixture.mjs';

export function kindOf(args) {
  return args.loanCycle ? args.loanCycle.selected ? 'change' : 'prepare' :
    args.forecastState ? 'range' : 'main';
}

export function mockMenus({ base, count }) {
  const ids = [68, 59, 65, 103, 69, 26, 12, 15, 18, 22];
  const menus = base.map(t => t.loan ? ids.slice(0, count).map(id => {
    const alt = structuredClone(t);
    const at = alt.order.findIndex(key => key.startsWith('loan:'));
    alt.loan.id = id;
    alt.loan.key = id + 'n';
    alt.order[at] = alt.order[at].replace(/[^:]+$/, alt.loan.key);
    alt.seedResult.floor = 201; // Menu pricing must never reach the cards.
    alt.seedResult.cleared = 200;
    return alt;
  }) : []);
  return { menus, stats:{ predictCalls:0 } };
}

export function mockAnswer(args, slots = [2, 0], guests = [0, 1]) {
  switch (kindOf(args)) {
    case 'main': return mockWave(args, slots, guests);
    case 'prepare': return mockMenus(args.loanCycle);
    case 'change': {
      const { base, selected } = args.loanCycle;
      const trips = structuredClone(selected);
      const changed = trips[0].loan?.id !== base[0].loan?.id;
      trips.forEach((t, i) => {
        t.seedResult = structuredClone(base[i].seedResult);
        const r = t.seedResult;
        if (t.loan?.id !== base[i].loan?.id) {
          Object.assign(r, { floor:355, cleared:354, ms:4800000, candy:40, shards:60 });
        }
        if (changed && !i) r.plates = args.plates.includes('ice') ? [] : ['ice'];
        if (changed && i === 1) {
          r.geodes[4] = 2;
          r.plates = args.plates.includes('grass') ? [] : ['grass'];
          r.candy += 3;
        }
      });
      return { trips, stats:{ predictCalls:0 } };
    }
    case 'range': {
      const high = args.forecastState.plates.includes('ice');
      const drops=high ? [3,4,3,3,4,5,5,4] : [1,1,2,2,1,2,2,1];
      const count=10-args.forecastState.sent;
      return { paths:drops.map(n=>({geodes:[0,0,0,0,n],candy:0,shards:0,count,ms:0,floors:300*count})), calls:0 };
    }
  }
}
