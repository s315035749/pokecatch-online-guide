// Same initial 4× pace as captureClock. Only battle ticks count here, not
// throw odds, zone loops, or the time the browser spent making a plan.
const stepMs=2800/2.5;
export function expectedWinSeconds({n,wins,steps,battleSteps,avgSteps}){
  if(!(wins>0&&wins<=n))return null;
  // Timed encounters already have steps. Ranked and League batches have
  // battleSteps instead. Both cover losses as well as victories.
  const total=steps??battleSteps??(avgSteps*n);
  return Number.isFinite(total)&&total>=n?total*stepMs/(1000*wins):null;
}

// The original index identifies the team in the report, replay and guest card.
// Keep the solver's tie breaks within equal win rates, even after switching back.
export function rankTeams(plans,sort='rate'){
  const rows=plans.map(({selected},index)=>({index,seconds:expectedWinSeconds(selected)}));
  return rows.sort((a,b)=>{
    if(sort==='time'&&a.seconds!==b.seconds)return (a.seconds??Infinity)-(b.seconds??Infinity);
    const x=plans[a.index].selected,y=plans[b.index].selected;
    return y.wins*x.n-x.wins*y.n||a.index-b.index;
  });
}
