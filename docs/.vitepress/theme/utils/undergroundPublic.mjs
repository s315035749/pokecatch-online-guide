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

export function restore(data,stored,day) {
  if (!stored) return null;
  if (stored.day!==day) return 'expired';
  const {id,wave,revision,mismatch,sent}=stored;
  if (revision!==data.revision || !Object.hasOwn(data.days,id) || !Number.isInteger(wave) || wave<0 || wave>5 ||
      (sent!==null && (!Number.isFinite(sent) || sent<0 || sent>=1440 || wave===5)))
    return 'mismatch';
  return {id,wave,day,revision,sent,mismatch:!!mismatch};
}
