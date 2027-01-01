import db from '../../data/win-rules.json' with {type:'json'};

// 0.6.401 facbf5cb7b. Shield calculations use Game.DEX, not combat stats.
export const raidBuild='0.6.401/facbf5cb7b';
export const isArceus=id=>id===493||(id>=49301&&id<=49317);
export const raidTypes=Object.keys(db.chart);
export const strongTypes=type=>raidTypes.filter(key=>db.chart[key][type]>1);
export const typeFactor=(id,type)=>db.stats[id].types.some(key=>db.chart[key][type]>1)?1.5:1;
export const normalForms=mons=>new Set(mons.filter(m=>!m.shiny&&isArceus(m.id)&&m.source!=='loan').map(m=>m.id)).size;
export const worldEligible=(m,phase,linkTo)=>!isArceus(m.id)&&m.source!=='loan'&&
  (phase==='shield'||phase==='second'||m.away===(linkTo==='sinnoh'));

// First shield only. The live multiplier in the game is authoritative.
export function feedbackBoost(day,dealt,hp){
  if(day<1||!hp)return 1;
  const ratio=dealt/(hp*Math.min(1,day/2));
  return ratio<.5?2:ratio<.8?1.5:1;
}
const paris=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Paris',hourCycle:'h23',
  year:'numeric',month:'numeric',day:'numeric',hour:'numeric'});
export function raidDay(ms){
  const p=Object.fromEntries(paris.formatToParts(ms).map(x=>[x.type,+x.value]));
  return new Date(Date.UTC(p.year,p.month-1,p.day-(p.hour<18?1:0))).toISOString().slice(0,10);
}

// 0 = no first catch, 1..3 current bar, 4 = confirmed broken. Never
// expose a later type just because it happened to be present in input.
export function revealedTypes(types,bar){
  const seen=[];
  for(const type of types.slice(0,Math.max(0,Math.min(3,bar)))){
    if(!raidTypes.includes(type)||seen.includes(type))break;
    seen.push(type);
  }
  return seen;
}
export function captureWindow(firstFall,broken,now){
  const day=86400000;
  const end=firstFall+day*(broken?2:1);
  return {broken,end,open:now>=firstFall&&now<end};
}

// Box exports have neither the current edition nor today's used UIDs.
export function nextStep({sinnoh,open,caught,forms,bar,underground,tier,shiny}){
  if(!sinnoh)return 'sinnoh';
  if(!open)return 'closed';
  if(!caught&&forms<18)return 'capture';
  if(caught===false&&forms===18&&bar===0)return 'capture';
  if(!bar)return 'wait';
  if(bar<4)return 'second';
  if(!underground)return 'underground';
  if(tier<5)return 'elite';
  return shiny?'done':'shiny';
}
export const eliteStages=['I','II','III','IV','V'];
export function eliteReward(tier,types){
  if(!eliteStages[tier-1])throw RangeError('INVALID_TIER');
  const choices=revealedTypes(types,3);
  return {kind:tier===5?'shiny':'gem',choices:choices.length===3?choices:[]};
}
