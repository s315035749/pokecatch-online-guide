import targets from '../../data/win-targets.json' with {type:'json'};
import {undergroundDepth,undergroundStarts} from './box.mjs';
import {tripLimit,requestContext,capacity} from './boxTeam/request.mjs';
import {loanIssue} from './boxTeam/loans.mjs';
import {dispatchMembers} from './undergroundBoxLoans.mjs';
import {ownerExclusions} from './undergroundBoxCandidates.mjs';
import {arceus} from './ugSeedRules.mjs';

export const starts=targets.underground.starts;
const known=new Set(targets.underground.themes.map(row=>row.key));
const importedLink=box=>box.linkTo===undefined||box.linkTo==='unknown'?'':box.linkTo==='sinnoh'?'sinnoh':'other';
export function freshDay(box){
  const ug=box.underground;
  return {slots:ug?.slots??0,highest:ug?Math.max(1,undergroundDepth(ug)):0,themes:['','','',''],
    unlocked:false,link:importedLink(box),
    returned:false,released:false,night:false,resume:null};
}

export function conditions(form,box){
  const {slots,highest,night,resume}=form;
  const imported=importedLink(box);
  const link=imported||form.link;
  const visible=form.themes.slice(0,slots);
  const duplicate=visible.some((v,i)=>v&&visible.indexOf(v)!==i);
  // A restored form can predate the migration. Only a Box without progress needs manual input.
  const levels=box.underground?undergroundStarts(box.underground):starts.filter(x=>x<=highest);
  const maxTrips=tripLimit(slots);
  const mismatch=!!box.underground&&slots!==box.underground.extra+1;
  const ready=slots&&levels.length&&link&&(form.simulation||form.unlocked)&&!duplicate&&!mismatch&&visible.every(v=>known.has(v));
  const context={...(form.simulation?{simulation:true}:{unlocked:form.unlocked}),snapshot:'new-day',returnedBeforeStart:form.returned,
    undergroundPlan:'refresh-branches',undergroundPacking:slots<4?'owner-spread-1':resume?'owner-exchange-2':'prefix-regroup-3',
    ...(!imported&&link?{linkTo:link==='sinnoh'?'sinnoh':null}:{}),
    ...(form.released?{factoryRunning:false}:{}),...(resume?{undergroundResume:resume}:{})};
  // Previous four-bay reports could spend two forms of the same colour.
  if(slots===4&&box.mons?.filter(arceus).length>1)context.undergroundPacking+='/rest-colour';
  // Like the solver's hypothetical guest, assume the Leagues are cleared.
  // A known link can still put every copy on the wrong side of Sinnoh.
  const destination=box.linkTo===undefined?context.linkTo:box.linkTo;
  const borrowBlocked=loanIssue({regionOk:true},context,destination)==='REGION';
  return {target:ready?{slots,maxTrips,starts:levels,themes:visible}:null,
    context,night,levels,maxTrips,duplicate,mismatch,imported,link,borrowBlocked};
}

// Count the shared admission decisions once per member. While the player is
// choosing caves, eligibility is known but a trip bound is not yet available.
export function dispatchPreview(stock,{target,context,night,loans}){
  const scope=requestContext({mode:'underground',target,context,night,loans},stock);
  if(scope.status==='locked')return {issue:'locked'};
  if(scope.status==='invalid')return {issue:'invalid'};
  if(scope.missing.includes('linkTo'))return {issue:'link'};
  if(scope.missing.includes('inCandy'))return {issue:'factory'};
  const byKey=ownerExclusions(scope,new Set()),excluded={};
  for(const {key} of stock.members){
    const reason=byKey.get(key);
    if(reason)excluded[reason]=(excluded[reason]??0)+1;
  }
  const total=stock.members.length;
  const pool=scope.status==='ready'?capacity({...scope,byKey}):null;
  const available=pool?.available??(total-Object.values(excluded).reduce((a,b)=>a+b,0));
  const hasLoan=scope.loans?.some(m=>!scope.byKey.get(m.key));
  const issue=available<(hasLoan?2:3)?'members':!pool?'settings':pool.possible?null:'groups';
  return {total,excluded,available,...pool,issue};
}

// Only accepted changes belong to the dispatched lineup. Keep the original
// order and include disabled moves carried over from the import.
export const tripMembers=dispatchMembers;

// Only a currently visible cave has a known bay. Future waves can move between bays.
export function dispatchNotes(box,trip,index,now){
  const a=box.underground?.assignments;
  if(!a||index===undefined||trip.protected||trip.conditional||trip.start!==now)return {};
  const drafts=a.drafts.flatMap((team,i)=>i!==trip.slot&&team.includes(index)?[i+1]:[]);
  return {road:a.road.includes(index),raid:a.raid.includes(index),drafts};
}

// A forecast can include an unoccupied bay used later. Only a matching,
// immediate departure may be carried over into the committed prefix.
export function sections(plan,visible,now){
  const out={current:[],later:[],protected:[]};
  for(const t of plan.trips){
    if(t.protected)out.protected.push(t);
    else if(!t.conditional&&t.start===now&&visible[t.slot]===t.theme)out.current.push(t);
    else out.later.push(t);
  }
  return out;
}

// v0.9.2 stored the first dispatch before asking for a collection time.
// Keep those individual reservations and the original caves for the solver.
export function restoreDispatch(saved){
  const {form,pending,collected}=saved;
  if(form.slots>=3&&pending?.trips.length&&!collected?.length&&
    pending.trips.every(t=>t.wave===0&&t.claim>pending.now)){
    return {form:{...form,resume:pending}};
  }
  return saved;
}

export function waveGroups(plan){
  const waves=[];
  for(const trip of plan.trips){
    if(trip.protected)continue;
    if(waves.at(-1)?.wave!==trip.wave)
      waves.push({type:'wave',wave:trip.wave,start:trip.start,claim:trip.claim,trips:[]});
    waves.at(-1).trips.push(trip);
  }
  return waves;
}
export function commitWave(plan,visible,revision,now,previous,replay){
  const parts=sections(plan,visible,now);
  // The solver can optimistically schedule a collection at "now" when a
  // different bay was collected late. Only the player confirms prior returns.
  const kept=previous?.trips??parts.protected;
  // Only new departures use the current verification clock and seed.
  const trips=[...kept,...parts.current.map(({clock,swap,...t})=>({...t,protected:true,replay}))];
  return {revision,now,trips};
}

// Players confirm only what has actually returned. The predicted end of an
// outstanding team cannot silently free a bay or a member.
export function afterVisit(prefix,returned,at,dayMinutes=1440){
  if(!Number.isFinite(at)||at<=prefix.now||at>=dayMinutes||!returned.length)return null;
  const trips=prefix.trips.map(t=>{
    if(t.claim<=prefix.now)return t;
    if(returned.includes(t.slot))return {...t,end:Math.min(t.end,at),claim:at};
    return {...t,claim:Math.max(t.claim,at+1)};
  });
  return {...prefix,trips,now:at};
}
