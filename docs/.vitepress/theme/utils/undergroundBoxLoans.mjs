import {boxMembers} from './box.mjs';
import {withBans,restores} from './boxTeam/openMoves.mjs';
import {capacity} from './boxTeam/request.mjs';
import {ownerExclusions} from './undergroundBoxCandidates.mjs';
import {loanMembers} from './boxTeam/loans.mjs';
import {editMoves,partyIssue} from './boxTeam/party.mjs';
import {friendBonus,withFriendBonus} from './undergroundBoxLoot.mjs';
export {orderedTeam as dispatchTeam} from './boxTeam/request.mjs';

// Only the common parser creates members. Keep a portable, original-format
// snapshot for an already dispatched trip, independent of later picker edits.
function snapshot({owner,loanKey:key,id,level,rank,shiny,up,h,ban,points,regionOk,usedToday,away}){
  return {owner,key,id,level,rank,shiny,up,h,ban,points,regionOk,usedToday,away};
}
export function loanOf(scope,row){
  return row.order.map(k=>scope.loanByKey?.get(k)).find(Boolean);
}

// Public loan validation requires a numeric points field. Template battles
// use a neutral value internally and expose only the selected tier.
function savedOffer(trip){
  return trip.borrowTier===undefined?trip.loan:{...trip.loan,points:0};
}

// The shared request has already resolved the borrowing day and eligibility.
export function loanContext(scope,context={}){
  if(!Array.isArray(context.roadKeys??[])||
    !Array.isArray(context.creditedOwners??[])||!Array.isArray(context.stagedTeams??[])||
    context.stagedTeams?.some(a=>!Array.isArray(a)))throw new RangeError('INVALID_LOANS');
  return scope.loanDay;
}

// The saved prefix is checked independently of live offers. A disabled,
// removed or busy copy is never added to the pool for new departures.
export function prefixScope(scope,trips){
  if(trips.some(t=>!Array.isArray(t.order)||(!t.loan&&t.order.some(k=>!scope.stock.byKey.has(k)))))
    throw new RangeError('INVALID_PREFIX');
  if(!trips.some(t=>t.loan))return scope;
  const loanByKey=new Map(scope.loanByKey),byKey=new Map(scope.byKey);
  for(const t of trips){
    if(!t.loan)continue;
    const [guest]=loanMembers(scope.stock.revision,[savedOffer(t)],scope.stock.shinyDex);
    if(!t.order.includes(guest.key))throw new RangeError('INVALID_PREFIX');
    loanByKey.set(guest.key,guest);
    byKey.delete(guest.key);
  }
  return {...scope,loanByKey,byKey};
}
const dailyLimit=3;
export const assumedFriends=30;
export function sourceDemand(trips){
  const groups=new Map();
  let held=0,used=0;
  for(const t of trips){
    if(!t.loan)continue;
    const {owner}=t.loan;
    if(!groups.has(owner))groups.set(owner,{owner,assumed:t.borrowTier!==undefined,held:0,used:0,total:0});
    const group=groups.get(owner);
    if(t.protected){group.held++;held++;}else{group.used++;used++;}
    group.total++;
  }
  // Quota alone gives a lower bound, independent of the illustrative
  // one-source-per-trip assignment. Preserve all prior reservations.
  const sources=[...groups.values()],total=held+used;
  const tier=trips.find(t=>t.loan&&!t.protected)?.borrowTier;
  const reserved=sources.filter(g=>g.held);
  const spare=reserved.reduce((n,g)=>n+(g.assumed&&trips.every(t=>
    !t.protected||t.loan?.owner!==g.owner||t.borrowTier===tier)?dailyLimit-g.held:0),0);
  const minFriends=reserved.length+Math.ceil(Math.max(0,used-spare)/dailyLimit);
  return {held,used,total,minFriends,sourceCount:sources.length,sources};
}

// A refreshed listing can contain three new cards even after an earlier
// dispatch. Count that dispatch and today's flags once per distinct copy.
function reservations(scope,trips){
  const taken=new Map();
  function hold(owner,key){
    if(!taken.has(owner))taken.set(owner,new Set());
    taken.get(owner).add(key);
  }
  if(scope.loanDay==='today')for(const m of scope.loans??[])if(m.usedToday)hold(m.owner,m.loanKey);
  for(const t of trips)if(t.loan)hold(t.loan.owner,t.loan.key);
  return taken;
}
export function overQuota(scope,trips){
  return [...reservations(scope,trips).values()].some(keys=>keys.size>dailyLimit);
}

// Anonymous providers are assigned only to selected rows. Neither combat
// nor the search tree is multiplied by provider permutations.
export function allocator(trips){
  const held=new Set(trips.filter(t=>t.loan).map(t=>t.loan.owner));
  // At most ten departures. Skip any held sources and assign a fresh
  // friend only after a guest wins a slot, even for identical templates.
  let next=1;
  return ()=>{
    while(next<=assumedFriends){
      const id=next++,owner='assumed_'+id;
      if(!held.has(owner))return {owner,key:'guest_'+id};
    }
    throw new RangeError('LOAN_QUOTA');
  };
}
export function dispatchPool(scope,initial,day,templates=false){
  const {used,trips}=initial,excluded={};
  const taken=reservations(scope,trips),limits=new Map();
  const offers=scope.loans??[],eligible=offers.filter(m=>{
    if(!templates&&used.has(m.key))return false;
    const full=!templates&&taken.get(m.owner)?.size>=dailyLimit;
    const reason=scope.byKey.get(m.key)||(full?'LOAN_QUOTA':'');
    if(reason)excluded[reason]=(excluded[reason]??0)+1;
    return !reason;
  });
  const byKey=ownerExclusions(scope,used);
  const available=scope.stock.members.filter(m=>!byKey.get(m.key)).concat(eligible);
  const borrowing={day,excluded,held:trips.filter(t=>t.loan).length,eligible:eligible.length};
  const remaining=scope.target.maxTrips-trips.length;
  let supply=eligible,credits=eligible.length;
  if(templates){
    // Count repeated beings only in the capacity bound. Candidates and
    // simulations use a single representative of each form and colour.
    supply=eligible.flatMap(m=>Array(remaining).fill(m));
  }else if(taken.size){
    for(const [owner,group] of Map.groupBy(eligible,m=>m.owner)){
      const limit=dailyLimit-(taken.get(owner)?.size??0);
      if(group.length>limit){
        credits-=group.length-limit;
        for(const m of group)limits.set(m.key,{owner,limit});
      }
    }
  }
  if(!templates)for(const key of used)byKey.set(key,'REUSED_TODAY');
  const left=capacity({...scope,loans:supply,byKey,target:{...scope.target,maxTrips:remaining}});
  if(limits.size){
    const slots=left.available+Math.min(credits,Math.floor(left.available/2),remaining);
    left.tripUpperBound=Math.min(left.tripUpperBound,Math.floor(slots/3));
    left.shortfall=Math.max(left.shortfall,3*remaining-slots);
  }
  const pool=trips.length?{...capacity(scope),possible:true,tripUpperBound:trips.length+left.tripUpperBound,
    shortfall:left.shortfall}:left;
  if(templates){
    // Do not expose a capacity calculation as a count of real offers.
    delete pool.loans;
    pool.templates=eligible.length;
    borrowing.assumed=true;
  }
  return {available,borrowing,pool,limits};
}

// A rendered roster can have precomputed bonuses and no shinyDex. The
// recorded guest keeps the bonus actually used for that simulation.
export function dispatchMembers(box,trip){
  const owned=box.shinyDex?boxMembers(box):box.mons;
  const revision=trip.order.find(key=>key.split(':').length===2)?.split(':')[0];
  const guest=trip.loan&&loanMembers(revision,[savedOffer(trip)],box.shinyDex??[])[0];
  if(guest&&!trip.order.includes(guest.key))throw new RangeError('UNKNOWN_MEMBER');
  const team=trip.order.map(key=>{
    const change=trip.changes?.find(c=>c.key===key);
    if(key===guest?.key){
      if(change)throw new RangeError('LOAN_MOVES_LOCKED');
      if(trip.borrowTier!==undefined)delete guest.points;
      return {...guest,shinyBonus:trip.loanShinyBonus??guest.shinyBonus,restore:[]};
    }
    const index=Number(key.split(':')[1]),member=owned[index];
    if(!member||key!==revision+':'+index)throw new RangeError('UNKNOWN_MEMBER');
    const final=change&&!trip.bans?editMoves(member,change):member;
    if(!final)throw new RangeError('INVALID_MOVE');
    return {...final,key,index,restore:change?.restore??[]};
  });
  // A saved loan trip can predate the picker check. Recheck its snapshot
  // without requiring the lender to still appear in the current offers.
  const issue=guest&&partyIssue('underground',team);
  if(issue)throw new RangeError(issue);
  if(!trip.bans)return team;
  return withBans(team,trip.bans).map((m,i)=>m.source==='loan'?m:{...m,restore:restores(team[i],m.ban)});
}
export function guestValue(value,loan,hypothesis){
  if(!loan)return value;
  const fb=hypothesis?.bonus??friendBonus(loan.points);
  // A selected objective needs the bonus on the underlying drops before
  // scoring. Applying withFriendBonus afterwards resets eq to shard value.
  if(value.withBonus)return value.withBonus(fb);
  return (f,s)=>withFriendBonus(value(f,s),fb);
}
export function dispatchDetails(scope,plan,context={},hypothesis){
  const allocate=hypothesis&&allocator(plan.trips.filter(t=>t.protected));
  const road=new Set(context.roadKeys??[]);
  const credited=new Set(context.creditedOwners??[]),returns=new Map();
  // Collection awards at most one point per source per Paris day. A later
  // dispatch can cross a tier. Never boost another team in the same wave.
  const trips=plan.trips.map(t=>{
    if(t.protected){
      if(t.loan&&t.borrowTier===undefined&&t.meanFloor>0){
        const owner=t.loan.owner;
        // A refreshed source may already include the point from this prefix.
        if(scope.loans?.some(m=>m.owner===owner&&m.points>t.loan.points))credited.add(owner);
        returns.set(owner,Math.min(returns.get(owner)??Infinity,t.claim));
      }
      return t;
    }
    const loan=loanOf(scope,t),own=t.order.filter(k=>scope.stock.byKey.has(k));
    const confirm=own.filter(k=>road.has(k));
    // Idle bay drafts are movable. Only report an actual other-bay conflict
    // when the slot mapping is known, never reserve the member for the day.
    const clearDrafts=t.conditional||t.start!==(context.now??0)?[]:(context.stagedTeams??[]).flatMap((team,slot)=>
      slot===t.slot?[]:team.filter(k=>t.order.includes(k)).map(key=>({slot,key})));
    const {resources,quota,...details}=t;
    const row={...details,cleared:t.meanFloor-t.fromFloor+1,confirm,clearDrafts,experienceKeys:own};
    if(!loan)return row;
    if(hypothesis){
      const {points,...template}=snapshot(loan);
      const {owner,key}=hypothesis.provider??allocate();
      const order=t.order.map(k=>k===loan.key?'loan:'+scope.stock.revision+':'+owner+':'+key:k);
      return {...row,order,loan:{...template,owner,key},loanShinyBonus:loan.shinyBonus,borrowTier:hypothesis.tier,
        fb:hypothesis.bonus,requiresPoint:false};
    }
    const {owner,points}=loan,prior=returns.get(owner);
    const earned=!credited.has(owner)&&prior<=t.start;
    const fb=friendBonus(points+Number(earned)),base=friendBonus(points);
    const shards=base===fb?row.shards:row.shards/(1+base)*(1+fb);
    // Native checks the absolute floor, even if a high start clears no new floor.
    if(row.meanFloor>0)returns.set(owner,Math.min(prior??Infinity,t.claim));
    return {...row,loan:snapshot(loan),loanShinyBonus:loan.shinyBonus,fb,shards,eq:shards+row.geodeEq,requiresPoint:fb!==base};
  });
  const waves=[...Map.groupBy(trips,t=>t.claim)].map(([claim,group])=>{
    const end=Math.max(...group.map(t=>t.end));
    return {claim,end,bottlenecks:group.filter(t=>t.end===end).map(t=>t.theme)};
  });
  const delta=trips.reduce((v,t,i)=>v+(t.shards-plan.trips[i].shards),0);
  return {...plan,trips,waves,shards:plan.shards+delta,eq:plan.eq+delta};
}
