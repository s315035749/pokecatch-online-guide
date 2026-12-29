import {branchTrips} from '../docs/.vitepress/theme/utils/undergroundBoxBranches.mjs';
import {nextScreens} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs';

// A deterministic observed route for assertions that require a whole day.
// Fill only the dispatched bays, in reverse order to exercise the slot map.
export function route(plan,index=0){
  if(!plan.branches)return plan.trips;
  const screens=[];
  let visible=plan.branches.opening,trips=branchTrips(plan);
  while(trips.length<plan.count){
    const sent=trips.slice(-plan.sizes[screens.length]).map(t=>t.theme);
    const choices=nextScreens(visible,sent);
    const drawn=choices[index%choices.length].filter(k=>!visible.includes(k));
    visible=visible.map(k=>sent.includes(k)?drawn.pop():k);
    screens.push(visible);
    trips=branchTrips(plan,screens);
  }
  return [...(plan.prefix??[]),...trips];
}
