import {assumedFriends,sourceDemand} from './undergroundBoxLoans.mjs';
import {requestContext} from './boxTeam/request.mjs';
import {ownerExclusions,shortlistLoans} from './undergroundBoxCandidates.mjs';
import {loanPool} from './undergroundLoanPool.mjs';

export const tierBonus=Object.freeze([0,.03,.06,.10,.15]);
export {loanPool as defaultLoanPool};

// These keys identify combat templates, never an actual daily reservation.
// A selected copy receives its own source and key after scheduling.
function offer(m){
  return {...m,owner:'pool_'+m.id,key:m.shiny?'shiny':'normal',
    points:0,regionOk:true,usedToday:false,away:false};
}
// Rank legal templates once per request. Joint packing uses a template
// as a reusable option. Only dispatchDetails allocates physical sources.
export function withGuests(scope,initial,context,templates,quality){
  // The target validator checks the visible bays. Its daily trip cap can
  // be smaller than the set of themes eligible for future screens.
  const target={...scope.target,themes:initial.bays.map(b=>b.theme)};
  const all=requestContext({mode:'underground',context,night:scope.night,target,
    loans:templates.map(offer)},scope.stock);
  if(all.status!=='ready')return all;
  const excluded=ownerExclusions(all,initial.used);
  const owners=all.stock.members.filter(m=>!excluded.get(m.key));
  const guests=(all.loans??[]).filter(m=>!all.byKey.get(m.key));
  const topics=owners.length<5&&initial.bays.every(b=>b.job==null&&!b.conditional)
    ?initial.bays.map(b=>b.theme):scope.target.themes;
  const limit=Math.min(Math.floor(owners.length/2),scope.target.maxTrips-initial.trips.length);
  const {ranked,picks}=shortlistLoans(owners,guests,[],topics,quality,limit>1);
  return {status:'ready',pool:picks.length?{...all,target:scope.target,loans:picks.map(p=>p.m)}:scope,
    search:{pool:templates.length,ranked,shortlisted:picks.length}};
}

export function loanUsage(tier,search,income,easy){
  const a=sourceDemand(income?.trips??[]),b=sourceDemand(easy?.trips??[]);
  return {tier,bonus:tierBonus[tier],assumedFriends,search,income:a,easy:b,
    ...income.branches&&{expected:{income:income.expectedLoans,easy:easy.expectedLoans},scope:'opening'},
    status:a.used||b.used||income.expectedLoans||easy.expectedLoans?'recommended':'no-improvement'};
}
