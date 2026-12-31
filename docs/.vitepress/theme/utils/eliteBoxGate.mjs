import {requestContext} from './boxTeam/request.mjs';
import {eliteModelReady} from './eliteBoxCompat.mjs';
import {guestVersion} from './eliteBoxGuest.mjs';
import {challengeRow,raidBase} from './eliteBoxTarget.mjs';
export {challengeRegion,raidBase} from './eliteBoxTarget.mjs';

// Imported clear records alone cannot determine the live event calendar.
// Presence is an inventory fact. Unlock and best must refer to the selected zone.
const day=[483,643,648,716,49201],night=[484,644,64801,717,492];
export function eliteNight(id,localNight){
  return id===488||id===491||night.includes(id)||(!day.includes(id)&&localNight);
}
const invalid=reason=>({status:'invalid',reason});

export function eliteScope(input){
  const {box,target,context={}}=input;
  if(!box)return invalid('NO_BOX');
  if(context.eliteModel!==undefined&&context.eliteModel!==guestVersion)return invalid('RULE_MISMATCH');
  // The Box solver receives no chapter, hourly weather or carried HP. Never
  // silently downgrade an explicit request for a full route to a boss fight.
  if(target?.encounter==='zone'&&(input.zoneApproach||target.zoneApproach||context.zoneApproach))
    return invalid('INVALID_CONTEXT');
  // Reject a damaged compact file before B1 can interpret it as a raw backup.
  if(box.format===undefined&&box.mons?.some?.(m=>m?.source!==undefined))return invalid('INVALID_BOX');
  const phase=context.simulation===true?eliteNight(target?.id,input.night??false):input.night??false;
  const request={revision:input.revision??0,box,mode:'elite',target,context,night:phase};
  let scope;
  try{
    scope=requestContext(request);
  }catch(error){
    if(error.message==='RULE_MISMATCH')return invalid('RULE_MISMATCH');
    if(error instanceof SyntaxError||error instanceof RangeError)return invalid('INVALID_BOX');
    throw error;
  }
  // Locked targets have no usable roster. Preserve the solver's public reason.
  if(!scope.stock)return scope.reason==='TARGET_NOT_OWNED'?{...scope,reason:'TARGET_NOT_HELD'}:scope;
  if(!eliteModelReady(target,phase))return invalid('RULE_MISMATCH');
  const {id,encounter}=target,boss=challengeRow(target);
  const {stock,eligibility}=scope,best=context.eliteBest;
  const needsHolder=!encounter||encounter==='mega'||encounter==='chroma';
  const requiredId=needsHolder&&id!==386?raidBase.get(id)??id:null;
  const holders=stock.members.filter(m=>m.id===requiredId).map(m=>m.key);
  const missing=new Set(scope.missing);
  const pool=stock.members.filter(m=>!scope.byKey.get(m.key));
  const gate={target,requiredId,holders,unlocked:context.unlocked??null,eliteBest:best??null,
    nextTier:best==null||best===5?null:best+1,linkTo:stock.linkTo===undefined?context.linkTo:stock.linkTo,
    region:boss.region,eligibility,available:missing.has('linkTo')?null:pool.length,autoSwitch:stock.autoSwitch};
  const stop=reason=>({status:'locked',reason,gate});
  if(context.simulation!==true){
    if(requiredId&&!holders.length)return stop('TARGET_NOT_HELD');
    if(context.windowOpen===false)return stop('CLOSED_WINDOW');
    if(day.includes(id)||night.includes(id)){
      if(input.night==null)missing.add('night');
      else if(night.includes(id)!==input.night)return stop('CLOSED_WINDOW');
    }
    if((boss.mega||[488,491].includes(id))&&context.windowOpen!==true)missing.add('windowOpen');
    if(boss.mega){
      if(context.capDone===false)return stop('RAID_CAPTURE_REQUIRED');
      if(context.capDone!==true)missing.add('capDone');
    }
    if(id===386){
      if(context.allForms===false)return stop('FORMS_REQUIRED');
      if(context.allForms!==true)missing.add('allForms');
      if(context.foe==null)missing.add('foe');
      else if(context.foe!==boss.eliteId)return {status:'unsupported',reason:'ROTATING_FOE',gate};
    }
  }
  if(missing.size)return {status:'pending',reason:'MISSING_CONTEXT',missing:[...missing],gate};
  if(!pool.length)return {status:'impossible',reason:'NO_LEGAL_TEAM',gate};
  return {status:'ready',gate,request,scope,pool};
}
