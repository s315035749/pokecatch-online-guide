import {lastPair} from './undergroundPublicTail.mjs';
import { evaluate, evaluateGoal } from './undergroundGoals.mjs';
import {screenKey,themeKeys} from './undergroundBranches.mjs';
import {solvePublic,usesJointPool} from './undergroundPublicPolicy.mjs';
export const caves=themeKeys;
export const storageKey = 'pokecatch-guide:underground:public-day:v1';

// Only a previously observed path can identify the later visible themes.
export function visibleAt(plan,wave,refreshes=[]) {
  return wave===0?plan.branches.opening:refreshes[wave-1];
}

export function tripRequest(members,trip) {
  const team = trip.ids.map((code,i)=>{
    const {up,h} = members[code];
    return {id:Math.abs(code),shiny:code>0,level:100,rank:5,shinyBonus:code>0?20:0,up,h,taste:'',ban:[],...(i===trip.guest?{source:'loan'}:{})};
  });
  return {mode:'underground',target:trip.theme,fromFloor:trip.fromFloor,team,
    night:false,autoSwitch:true,runs:1000,seed:23001};
}

const paris = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
export function clock(now = Date.now()) {
  const {year,month,day,hour,minute,second} = Object.fromEntries(paris.formatToParts(now).map(x=>[x.type,x.value]));
  return {day:[year,month,day].join('-'),minute:hour*60+Number(minute)+second/60};
}

export function timing(waves,first=0,minute=480,now=minute) {
  // Keep the dispatch clock in milliseconds. Adding fractional minutes can
  // turn a return at midnight into 1439.9999999999998.
  let start=Math.round(minute*60000);
  const current=Math.round(now*60000);
  const times=waves.map((duration,i)=>{
    if (i<first) return null;
    const at=start/60000;
    start=Math.max(start+Math.round(duration*60000),current);
    return {at,end:start/60000};
  });
  return {times,lateStart:times.at(-1)?.at>=1200,overnight:start>=1440*60000};
}

export const goalFromMask = m => ({
  stones:[0,1,2,3,4].filter(i=>m & (1<<i)), candy:!!(m & 32)
});
export function maskFor({stones,candy}) {
  return stones.reduce((bits,i)=>bits | (1<<i),candy?32:0);
}

export function scheduleId(mask,side,arm,screen,minute=480) {
  // The column revision is unchanged, but dispatch decisions have changed.
  // Never replay an observed refresh prefix against a different policy.
  const token=mask===31?'growth':'g'+mask+'-'+side;
  const goal=goalFromMask(mask),tiers=goal.stones.length;
  const joint=usesJointPool(canonical(screen)?.split(',').length,goal);
  const dual=joint&&minute===0&&(mask===24||mask===56&&side===1);
  const revision=minute===0&&mask===56&&side===1?'p9:':dual?'p8:':joint?(arm==='A'?'p7:':'p6:'):mask>32&&side===1&&tiers>=2&&tiers<5?'p3:':'p2:';
  return [canonical(screen)?revision+token:token,arm,screen].join('/')+(minute===480?'':'@'+minute);
}

function canonical(screen){
  if(Array.isArray(screen))return screen.length>0&&screen.length<=4?screenKey(screen):null;
  if(typeof screen!=='string')return null;
  const nums=screen.split(',').map(Number);
  return nums.length<=4 && nums.join()===screen && nums.every((n,i)=>caves[n]&&(!i||n>nums[i-1]))?screen:null;
}
export function routes(data,mask,arm,screen){
  if(!Number.isInteger(mask)||mask<1||mask>63||!['A','C'].includes(arm)||!canonical(screen))return [];
  return mask>32?[0,1,2]:[0];
}
export function selection(data,id){
  if(typeof id!=='string')return null;
  const [route,when]=id.split('@');
  const minute=when===undefined?480:Number(when);
  if(!(minute>=0 && minute<=1440))return null;
  const [versioned,arm,screen]=route.split('/');
  const token=versioned.replace(/^p[236789]:/,'');
  const [,m,s]=/^g(\d+)-([012])$/.exec(token)??[];
  const mask=token==='growth'?31:Number(m),side=Number(s??0);
  if(scheduleId(mask,side,arm,screen,minute)!==id || routes(data,mask,arm,screen)[side]==null)return null;
  return {goal:goalFromMask(mask),arm,screen,side,...(minute===480?{}:{minute})};
}
export function publicDay(data,mask,arm,screen,side=0,minute=480){
  const key=canonical(screen);
  if(routes(data,mask,arm,key)[side]==null || !Number.isFinite(minute) || minute<0 || minute>1440)return;
  const opening=key.split(',').map(n=>caves[n]);
  const row=solvePublic(data,opening,goalFromMask(mask),arm,side,minute);
  if(!row)return;
  const id=scheduleId(mask,side,arm,key,minute);
  return {...row,id,screen:key,easy:{...row.easy,id,screen:key}};
}
// A public guest is a template. Bind it to a separate hypothetical friend
// by dispatch position (zero-based), never by species or by column index.
export function tripOf(data,k,ordinal){
  const trip=data.columns[k];
  const {eq,geodeEq}=evaluate(trip);
  if(trip.guest!==null && ordinal!==undefined){
    if(!Number.isInteger(ordinal)||ordinal<0||ordinal>=10)throw RangeError('INVALID_DISPATCH_INDEX');
    const owner='friend-'+(ordinal+1);
    return {...trip,eq,geodeEq,loan:{owner,uid:'guest:'+owner,points:80,template:trip.ids[trip.guest]}};
  }
  return {...trip,eq,geodeEq};
}

export function rewards(goal,loot) {
  const {gems,candy}=evaluateGoal(goal,loot);
  const lines=!gems?[]:gems.scores.map((n,i)=>({
    tier:gems.mode==='legacy'?'eq':gems.order[i],n,credit:gems.mode==='legacy'?0:gems.exchange[gems.order[i]]
  }));
  if (goal.candy) lines.push({tier:'candy',n:candy,credit:0});
  return lines;
}

export function restore(data,stored,day) {
  if (!stored) return null;
  if (stored.day!==day) return 'expired';
  const {id,wave,revision,mismatch,sent}=stored;
  const selected=selection(data,id);
  const hasTail=stored.tailMinute!==undefined;
  if(hasTail && (!selected || stored.easy || !/^p[67]:g16-0\//.test(id) || wave<3 ||
      !Number.isFinite(stored.tailMinute) || stored.tailMinute<(selected.minute??480) || stored.tailMinute>=1440))return 'mismatch';
  if(revision!==data.revision || !selected || !Number.isInteger(wave) || wave<0 ||
      wave>(hasTail?5:[0,8,5,4,4][selected.screen.split(',').length]) ||
      sent!==null || !Array.isArray(stored.refreshes) || typeof stored.done!=='boolean' ||
      wave!==stored.refreshes.length+Number(stored.done))return 'mismatch';
  return {id,wave,day,revision,sent,mismatch:!!mismatch,easy:stored.easy===true,
    refreshes:stored.refreshes,done:stored.done,...(hasTail?{tailMinute:stored.tailMinute}:{})};
}

// Supply the actual collection minute once. Replay uses that saved minute,
// even when reopening the page later. No default change to the four-wave day.
export function publicTail(data,record,day,minute){
  const state=restore(data,record,day);
  if(!state||typeof state==='string'||state.easy||state.mismatch||!/^p[67]:g16-0\//.test(state.id))return null;
  if(state.tailMinute===undefined&&(state.wave!==3||state.done))return null;
  const saved=selection(data,state.id);
  const plan=publicDay(data,16,saved.arm,saved.screen,0,saved.minute??480);
  const at=state.tailMinute??minute;
  const patch=lastPair(data,plan,record.bays,state,at,saved.arm);
  return patch?{...patch,record:{...state,bays:record.bays,tailMinute:at}}:null;
}
