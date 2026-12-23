import {parseBox,boxMembers} from '../box.mjs';
import {available,modeLimit,sameBuild,tastePenalty} from '../winModes.mjs';
import {challengeRegion,validChallenge} from '../eliteBoxTarget.mjs';
import db from '../../../data/win-rules.json' with {type:'json'};
import data from '../../../data/win-targets.json' with {type:'json'};
import rules from '../../../data/box-rules.json' with {type:'json'};
import {beingOf,boxModes,editMoves,effectiveSwitch,partyIssue} from './party.mjs';

export const version='box-team-3/'+db.version+'/'+db.build;
export const tripLimit=slots=>[0,8,9,10,10][slots];
export function inventory(revision,input){
  if(!(Number.isSafeInteger(revision)&&revision>=0)&&
    !(typeof revision==='string'&&revision.length&&!revision.includes(':')))throw new RangeError('Invalid revision');
  if(!sameBuild||[rules,data].some(r=>r.build!==db.build||r.version!==db.version))
    throw new Error('RULE_MISMATCH');
  const box=parseBox(JSON.stringify(input));
  const members=boxMembers(box).map((m,i)=>({...m,key:revision+':'+i}));
  const ug=box.underground;
  return {revision,members,byKey:new Map(members.map(m=>[m.key,m])),autoSwitch:box.autoSwitch,
    factory:box.factoryIndices?.map(i=>members[i].key),
    linkTo:box.linkTo,underground:ug&&{slots:ug.slots,maxTrips:tripLimit(ug.extra+1),
      starts:data.underground.starts.filter(f=>f<=Math.max(1,ug.best))}};
}

const day=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\d$/.test(value)&&
  Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
function targetIssue(mode,t,ug,simulation){
  if(!boxModes.includes(mode)||!t)return 'INVALID_TARGET';
  switch(mode){
    case 'underground': {
      const {slots,maxTrips,starts,themes}=t;
      const fits=Number.isInteger(slots)&&slots>0&&slots<=4&&maxTrips===(ug?.maxTrips??tripLimit(slots))&&
        (!ug||slots===ug.slots)&&Array.isArray(starts)&&starts.length&&
        starts.every(f=>(ug?.starts??data.underground.starts).includes(f))&&
        Array.isArray(themes)&&themes.length>0&&themes.length<=maxTrips&&
        themes.every(id=>available.underground.some(row=>row.id===id));
      return fits?null:'INVALID_TARGET';
    }
    case 'candy':return day(t.date)&&t.fromFloor===1&&data.types.includes(t.type)?null:'INVALID_TARGET';
    case 'bloc':return ((simulation&&t.date===undefined)||day(t.date))&&data.bloc.bosses.includes(t.id)&&
      (t.flavor==='all'||Object.hasOwn(tastePenalty,t.flavor))?null:'INVALID_TARGET';
    case 'elite':return validChallenge(t,simulation)?null:'INVALID_TARGET';
  }
}

// Scope availability to this target. Old pc-box-1 had only a per-member
// "away" flag and cannot tell which side of an unfinished link hosts a zone.
export function availability(m,mode,target,context,linkTo){
  // A guide team can be assembled after pickup. Keep checking the member's region.
  if(m.source==='daycare'&&context.simulation!==true)return 'DAYCARE';
  if(m.source==='under'){
    if(mode!=='underground'||context.snapshot==='now')return 'UNDERGROUND_BUSY';
    const returned='returnedBeforeStart' in context?context.returnedBeforeStart:context.returned;
    if(returned!==true)return 'UNDERGROUND_BUSY';
  }
  if(mode==='candy'||mode==='bloc')return m.away?'REGION':'';
  if(mode==='underground'&&context.inCandy?.includes(m.key))return 'FACTORY_BUSY';
  if(linkTo===undefined||linkTo==='unknown')return 'UNKNOWN_REGION';
  const region=mode==='underground'?'sinnoh':challengeRegion(target);
  if(m.away!==(linkTo===region))return 'REGION';
  return '';
}

const unknown=x=>x==null||x==='unknown';
function factoryContext(stock,c){
  // The fixture adapter may have a single raw offset. Production uses keys.
  if(!unknown(c.factoryRunning)&&typeof c.factoryRunning!=='boolean')return null;
  const released=c.snapshot==='new-day'&&c.factoryRunning===false;
  const occupied=new Set(released?[]:stock.factory);
  if(c.factoryIndex!==undefined&&!unknown(c.factoryIndex)){
    if(!Number.isInteger(c.factoryIndex)||stock.members[c.factoryIndex]?.source!=='box')return null;
    occupied.add(stock.members[c.factoryIndex].key);
  }
  if(c.inCandy!==undefined&&!unknown(c.inCandy)){
    if(!Array.isArray(c.inCandy)||c.inCandy.some(k=>stock.byKey.get(k)?.source!=='box'))return null;
    for(const key of c.inCandy)occupied.add(key);
  }
  const running=(!released&&stock.factory!==undefined)||occupied.size>0||c.factoryRunning===true;
  const uncertain=['factoryIndex','inCandy','factoryRunning'].some(k=>k in c&&unknown(c[k]));
  return {running,inCandy:[...occupied],uncertain};
}

export function requestContext(input,stock=inventory(input.revision,input.box)){
  const {mode,context={}}=input;
  const invalid={status:'invalid',reason:'INVALID_CONTEXT'};
  if(!context||typeof context!=='object'||Array.isArray(context))return invalid;
  const {night:defaultNight=false}=context;
  const {night=defaultNight}=input;
  const target={...mode==='underground'&&stock.underground,...input.target};
  const missing=[];
  if(mode==='underground'){
    if(target.maxTrips===undefined&&Number.isInteger(target.slots))target.maxTrips=tripLimit(target.slots);
    for(const k of ['slots','maxTrips','starts','themes'])if(target[k]==null)missing.push(k);
  }
  const destination=stock.linkTo===undefined?context.linkTo:stock.linkTo;
  const linkTo=destination==='unknown'?undefined:destination;
  if(linkTo!=null&&!Object.hasOwn(rules.pools,linkTo))return invalid;
  const simulation=context.simulation===true;
  if(!missing.length&&targetIssue(mode,target,stock.underground,simulation))
    return {status:'invalid',reason:'INVALID_TARGET'};
  if(unknown(night))missing.push('night');
  else if(typeof night!=='boolean')return invalid;
  // Guide simulations plan for a chosen encounter. Entry checks still apply
  // to actual runs, while both paths share the same roster and party rules.
  if(!simulation){
    if(context.unlocked===false)return {status:'locked',reason:'LOCKED'};
    if(context.unlocked!==true)missing.push('unlocked');
  }
  if(['elite','underground'].includes(mode)&&linkTo===undefined)missing.push('linkTo');
  if(mode==='underground'&&context.snapshot==='new-day'&&'returnedBeforeStart' in context&&
    unknown(context.returnedBeforeStart)&&stock.members.some(m=>m.source==='under'))missing.push('returnedBeforeStart');
  let effective=context;
  if(mode==='underground'||mode==='candy'){
    const factory=factoryContext(stock,context);
    if(!factory)return invalid;
    if(mode==='candy'&&factory.running)return {status:'locked',reason:'FACTORY_RUNNING'};
    if(factory.uncertain||factory.running&&!factory.inCandy.length)missing.push('inCandy');
    effective={...context,inCandy:factory.inCandy};
  }
  if(mode==='elite'&&!simulation){
    const zone=available.elite.find(z=>z.id===target.id);
    // Mega availability and rotating forms are part of the caller's zone check.
    if(!zone.mega&&zone.eliteId===zone.id&&!stock.members.some(m=>m.id===target.id))
      return {status:'locked',reason:'TARGET_NOT_OWNED'};
    const best=context.eliteBest;
    if(unknown(best))missing.push('eliteBest');
    else if(!Number.isInteger(best)||best<0||best>5)return invalid;
    else if(target.tier!==best+1)return {status:'locked',reason:target.tier<=best?'ALREADY_CLEARED':'PREVIOUS_TIER'};
  }
  const autoSwitch=effectiveSwitch(mode,stock.autoSwitch);
  const eligibility=stock.members.map(m=>({key:m.key,reason:availability(m,mode,target,effective,linkTo)}));
  const byKey=new Map(eligibility.map(m=>[m.key,m.reason]));
  return {status:missing.length?'pending':'ready',missing,eligibility,byKey,target,mode,stock,night,autoSwitch};
}

// Capacity bounds are necessary conditions. Passing them does not prove
// that a route, a legal combination, or an optimal party was found.
export function capacity(scope){
  if(scope.status!=='ready')return {status:scope.status,reason:scope.reason,missing:scope.missing};
  const eligible=scope.stock.members.filter(m=>!scope.byKey.get(m.key));
  const available=eligible.length;
  if(scope.mode!=='underground')return {available,possible:available>0};
  const required=3*scope.target.maxTrips;
  const groups=new Set(eligible.map(beingOf)).size;
  return {available,required,groups,possible:available>=3&&groups>=3,
    tripUpperBound:groups<3?0:Math.min(scope.target.maxTrips,Math.floor(available/3)),
    shortfall:Math.max(0,required-available)};
}

export function orderedTeam(scope,{order,changes=[],theme,fromFloor}){
  const {mode,target,stock,night}=scope;
  const invalid=reason=>({status:'invalid',reason});
  if(!stock)return scope;
  if(!Array.isArray(order)||!order.length||order.length>modeLimit(mode)||
    (mode==='underground'&&order.length!==3))return invalid('TEAM_SIZE');
  const baseline=order.map(k=>stock.byKey.get(k));
  if(baseline.some(m=>!m))return invalid('UNKNOWN_MEMBER');
  const issue=partyIssue(mode,baseline,target.encounter);
  if(issue)return invalid(issue);
  for(const key of order){
    const reason=scope.byKey.get(key);
    if(reason==='UNDERGROUND_BUSY'&&scope.missing.includes('returnedBeforeStart'))continue;
    if(reason&&reason!=='UNKNOWN_REGION')return {status:'unavailable',reason,key};
  }
  if(scope.status==='pending')return {status:'pending',missing:scope.missing};
  const team=baseline.slice(),edited=new Set();
  if(!Array.isArray(changes))return invalid('INVALID_MOVE');
  for(const change of changes){
    const i=order.indexOf(change?.key);
    if(i<0||edited.has(i))return invalid('INVALID_MOVE');
    team[i]=editMoves(team[i],change);
    if(!team[i])return invalid('INVALID_MOVE');
    edited.add(i);
  }
  const q={mode,night,autoSwitch:scope.autoSwitch};
  if(mode==='underground'){
    q.target=theme??target.themes[0];
    q.fromFloor=fromFloor??target.starts[0];
    if(!target.themes.includes(q.target)||!target.starts.includes(q.fromFloor))return invalid('CLOSED_START');
  }else if(mode==='candy')Object.assign(q,{target:target.type,date:target.date,fromFloor:1});
  else if(mode==='bloc')Object.assign(q,{target:target.id,flavor:target.flavor,date:target.date});
  else{
    Object.assign(q,{target:target.id,tier:target.tier});
    for(const key of ['encounter','shinyFoe','forme'])if(target[key]!==undefined)q[key]=target[key];
  }
  return {status:'ready',order:[...order],changes,baseline,team,condition:q};
}
export function inspectTeam(input){
  return orderedTeam(requestContext(input),input);
}

// Each alternative is a separate full day. A partial candidate is allowed
// for screening, never presented as a completed daily plan.
export function validateDay(scope,trips){
  if(scope.status!=='ready')return {status:scope.status,reason:scope.reason,missing:scope.missing};
  if(scope.mode!=='underground'||!Array.isArray(trips)||trips.length>scope.target.maxTrips)
    return {status:'invalid',reason:'TRIP_COUNT'};
  const used=new Set(),bays=new Set(),teams=[];
  for(const trip of trips){
    const {wave,slot}=trip;
    const bay=wave+':'+slot;
    if(!Number.isInteger(wave)||wave<0||!Number.isInteger(slot)||slot<0||slot>=scope.target.slots||bays.has(bay))
      return {status:'invalid',reason:'INVALID_SLOT'};
    bays.add(bay);
    const r=orderedTeam(scope,trip);
    if(r.status!=='ready')return r;
    for(const k of r.order){
      if(used.has(k))return {status:'invalid',reason:'REUSED_TODAY',key:k};
      used.add(k);
    }
    teams.push({...r,wave,slot});
  }
  const missingTrips=scope.target.maxTrips-teams.length;
  return {status:missingTrips?'partial':'ready',teams,missingTrips,shortfall:capacity(scope).shortfall};
}
