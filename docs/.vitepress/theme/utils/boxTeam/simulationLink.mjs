import {orderedTeam,requestContext} from './request.mjs';

// Resolve the accepted edits in the player's formation, never the proposed
// edits or the automatic opener. Keep the verification sample for comparison.
export function boxSimulation(input,plan){
  const row=orderedTeam(requestContext(input),plan);
  if(row.status!=='ready')return null;
  const team=row.team.map(({id,level,rank,shiny,shinyBonus,taste,up,h,ban,eliteGuest,source,arceusR5})=>
    ({id,level,rank,shiny,shinyBonus,taste,up,h,ban,
      ...input.mode==='bloc'&&arceusR5>0&&{arceusR5},
      ...input.mode==='elite'&&eliteGuest&&source==='loan'&&{eliteGuest:true,source}}));
  return {...row.condition,team,seed:plan.selected.first,runs:plan.selected.n};
}
