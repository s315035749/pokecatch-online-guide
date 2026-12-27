import { evaluate, evaluateGoal } from './undergroundGoals.mjs';
export const caves = ['flooded','volcanic','crystal','dark','ancient','galleries'];
export const storageKey = 'pokecatch-guide:underground:public-day:v1';

// After two claims both formerly absent caves must have appeared, in either order.
export function visibleAt(plan,wave) {
  if (!wave) return Array.from(plan.screen,i=>caves[Number(i)]);
  const spent = plan.trips.slice(wave*2-2,wave*2).map(t=>t.theme);
  return caves.filter(c=>!spent.includes(c));
}

export function tripRequest(members,trip) {
  const team = trip.ids.map(code=>{
    const {up,h} = members[code];
    return {id:Math.abs(code),shiny:code>0,level:100,rank:5,shinyBonus:code>0?20:0,up,h,taste:'',ban:[]};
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
  let start=minute;
  const times=waves.map((duration,i)=>{
    if (i<first) return null;
    const at=start;
    start=Math.max(start+duration,now);
    return {at,end:start};
  });
  return {times,lateStart:times[4]?.at>=1200,overnight:start>=1440};
}

export const goalFromMask = m => ({
  stones:[0,1,2,3,4].filter(i=>m & (1<<i)), candy:!!(m & 32)
});
export function maskFor({stones,candy}) {
  return stones.reduce((bits,i)=>bits | (1<<i),candy?32:0);
}

export function scheduleId(mask,side,arm,screen) {
  return [mask===31?'growth':'g'+mask+'-'+side,arm,screen].join('/');
}

export function routes(data,mask,arm,screen) {
  const entry=data.choices[arm+'/'+screen]?.[mask-1];
  if (entry===undefined) return [];
  return Array.isArray(entry)?entry:[entry];
}

function decode(data,id) {
  if (typeof id!=='string') return null;
  const [token,arm,screen]=id.split('/');
  const [,m,s]=/^g(\d+)-([012])$/.exec(token)??[];
  const mask=token==='growth'?31:Number(m),side=Number(s??0);
  if (scheduleId(mask,side,arm,screen)!==id || routes(data,mask,arm,screen)[side]==null) return null;
  return {goal:goalFromMask(mask),arm,screen,side};
}
export const selection=decode;

// A route only stores column references and synchronous wave times. Its paid
// vector is present exactly when at least one retained sample crossed midnight.
export function publicDay(data,mask,arm,screen,side=0) {
  const index=routes(data,mask,arm,screen)[side];
  if (index==null) return;
  const id=scheduleId(mask,side,arm,screen);
  if (index===-1) {
    const row=data.days[id];
    return {...row,id,runs:data.runs,paid:row};
  }
  const {ids,waves,late,lateStart,paid}=data.routes[index];
  const trips=ids.map(k=>data.columns[k]);
  const total=fn=>trips.reduce((n,t)=>n+fn(t),0);
  const all={shards:total(t=>t.shards),candy:total(t=>t.candy),
    geodes:data.weights.growth.map((_,i)=>total(t=>t.geodes[i]))};
  const {eq,geodeEq}=evaluate(all);
  const loanMinutes=trips.reduce((n,t,i)=>n+(t.guest===null?0:waves[i>>1]),0);
  const ownMinutes=6*waves.reduce((a,b)=>a+b,0)-loanMinutes;
  return {...all,id,screen,eq,geodeEq,ownMinutes,loanMinutes,loans:total(t=>Number(t.guest!==null)),
    runs:data.held,trips:ids,waves,late,lateStart,
    paid:paid?{shards:paid[0],geodes:paid.slice(1,6),candy:paid[6]}:all};
}
export function tripOf(data,k) {
  if (typeof k==='string') return data.trips[k];
  const trip=data.columns[k];
  const {eq,geodeEq}=evaluate(trip);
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
  const legacy=revision===data.legacyRevision && Object.hasOwn(data.days,id);
  if ((!legacy && revision!==data.revision) || !decode(data,id) || !Number.isInteger(wave) || wave<0 || wave>5 ||
      (sent!==null && (!Number.isFinite(sent) || sent<0 || sent>=1440 || wave===5)))
    return 'mismatch';
  return {id,wave,day,revision:data.revision,sent,mismatch:!!mismatch};
}
