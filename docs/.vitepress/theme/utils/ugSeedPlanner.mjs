import {inventory,availability} from './boxTeam/request.mjs';
import {available} from './winModes.mjs';
import {arceus,restingColours,claimColour} from './ugSeedRules.mjs';
import {partyIssue} from './boxTeam/party.mjs';
import {loanPool} from './undergroundLoanPool.mjs';
import {loanMembers} from './boxTeam/loans.mjs';
import {shortlistLoans,ownedSlate,rateLoan} from './undergroundBoxCandidates.mjs';

// Assign distinct teams to the visible bays. Skipping a team keeps its
// all-cave mean in reserve. No future cave, loot draw or battle is inspected.
function match({teams,ratings},shown,fromFloor){
  const states=new Map([[0,{score:0,trips:[]}]]);
  for(const team of teams){
    const scores=team.map(m=>ratings.get(m));
    for(const [mask,state] of [...states]){
      for(const [slot,theme] of shown.entries()){
        const next=mask|1<<slot;
        if(mask===next)continue;
        const score=state.score+scores.reduce((v,r)=>v+r.scores[theme]-r.mean,0);
        if(states.has(next)&&score<=states.get(next).score)continue;
        const ordered=[...scores].sort((a,b)=>b.scores[theme]-a.scores[theme]);
        const trip={theme,slot,fromFloor,order:ordered.map(r=>r.m.key),bans:ordered.map(r=>r.m.ban)};
        states.set(next,{score,trips:[...state.trips,trip]});
      }
    }
  }
  return [...states.values()].sort((a,b)=>b.trips.length-a.trips.length||b.score-a.score)[0].trips
    .sort((a,b)=>a.slot-b.slot).map((trip,dispatchOrder)=>({...trip,dispatchOrder}));
}

function guestTrip(trip,member,input,index){
  const owner=trip.loan?.owner??'assumed_'+(input.sent+index+1),key=member.id+(member.shiny?'s':'n');
  const {id,level,rank,shiny,up,h,ban}=member;
  const loan={id,level,rank,shiny,up,h,ban,owner,key,regionOk:true,away:false,usedToday:false};
  const order=trip.order.map(k=>k===member.key?'loan:'+input.revision+':'+owner+':'+key:k);
  return {...trip,order,loan,borrowTier:input.borrowTier,loanShinyBonus:member.shinyBonus};
}

export function guestTemplates({box,revision},include){
  const offers=loanPool({linkTo:box.linkTo,completedRegions:box.eliteProgress?.access?.regions})
    .filter(m=>!include||include(m))
    .map(m=>({...m,key:m.shiny?'shiny':'normal',owner:'pool_'+m.id,regionOk:true,
      points:0,usedToday:false,away:false}));
  return loanMembers(revision,offers,box.shinyDex);
}

export function guestPool(input){
  const {box,revision,shown,used,borrowTier}=input;
  if(borrowTier==null)return [];
  const stock=inventory(revision,box);
  const guests=guestTemplates(input);
  const owners=representatives(freeMembers(stock,used),shown,restingColours(stock.members,used));
  return shortlistLoans(owners,guests,[],shown,'quick',true).picks.map(row=>row.m);
}
function freeMembers(stock,used){
  const away=new Set(used),context={snapshot:'now',inCandy:stock.factory};
  return stock.members.filter((m,i)=>!away.has(i)&&
    !availability(m,'underground',null,context,stock.linkTo));
}

// Only one physical starter can be sent per colour. Keep the strongest
// visible starter in the automatic slate. An explicit legal wave takes
// precedence, and the combat roster still has the other forms.
export function representatives(free,shown,colours){
  if(!colours)return free;
  const caves=available.underground.filter(c=>shown.includes(c.id));
  const best=new Map();
  for(const m of free){
    if(!arceus(m)||colours.has(m.shiny))continue;
    const score=rateLoan(m,caves).mean;
    const prior=best.get(m.shiny);
    if(!prior||score>prior.score)best.set(m.shiny,{m,score});
  }
  return free.filter(m=>!arceus(m)||best.get(m.shiny)?.m===m);
}

// Each option keeps its two partners, current bans and slot. The source
// follows the group, not the species. It represents a distinct friend.
export function withGuest(input,{team,trip,index},guest,i){
  const next=team.with(i,guest);
  if(partyIssue('underground',next))return null;
  const updated=guestTrip({...trip,order:next.map(m=>m.key),bans:next.map(m=>m.ban)},guest,input,index);
  return {index,trip:updated,team:next.with(i,{...guest,key:updated.order[i],
    owner:updated.loan.owner,loanKey:updated.loan.key})};
}

export function guestOptions(input,pool,group){
  const {team,trip}=group;
  const alternatives=[];
  const occupied=team.findIndex(m=>m.source==='loan');
  const slots=trip.loan?[occupied]:[0,1,2];
  for(const guest of pool)for(const i of slots){
    if(trip.loan && guest.id===trip.loan.id && guest.shiny===trip.loan.shiny)continue;
    const option=withGuest(input,group,guest,i);
    if(option)alternatives.push(option);
  }
  return alternatives;
}

export function waveCandidates(input,pool=[]){
  const {box,revision,shown,used,sent,trips=[]}=input;
  const stock=inventory(revision,box);
  const colours=restingColours(stock.members,used);
  const claimed=colours && new Set(colours);
  const eligible=freeMembers(stock,used);
  const remaining=stock.underground.maxTrips-sent;
  const starts=stock.underground.starts;
  // Ordinary plans can include hypothetical guests, recalled members or a
  // different opening. Only inherit an executable, disjoint owned wave.
  const keys=new Set(eligible.map(m=>m.key));
  if(trips.length&&trips.length<=remaining&&new Set(trips.map(t=>t.slot)).size===trips.length&&
    trips.every(t=>!t.loan&&shown[t.slot]===t.theme&&starts.includes(t.fromFloor)&&
      t.order.length===3&&t.order.every(k=>keys.delete(k)&&claimColour(claimed,stock.byKey.get(k)))&&
      !partyIssue('underground',t.order.map(k=>stock.byKey.get(k)))))return trips;
  const free=representatives(eligible,shown,colours);
  const limit=Math.min(remaining,Math.floor(free.length/(pool.length?2:3)));
  if(!limit)throw new RangeError('NO_SEED_TEAM');
  const slate=ownedSlate(free,limit,pool);
  if(!slate.teams.length)throw new RangeError('NO_SEED_TEAM');
  return match(slate,shown,Math.max(...starts)).map((trip,i)=>{
    const guest=pool.find(m=>trip.order.includes(m.key));
    return guest?guestTrip(trip,guest,input,i):trip;
  });
}
