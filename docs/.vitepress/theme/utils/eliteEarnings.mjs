import dex from '../../data/pokemon-index.json' with {type:'json'};
import {isDeoxys,isGenesectDrive} from './challengeForms.mjs';
import {available} from './winModes.mjs';
import {eliteNight,raidBase} from './eliteBoxGate.mjs';

export const tiers=[1,2,3,4,5];
export const ladders=[...available.elite,...available.league].map(({id,region,mega})=>({
  id,region,kind:typeof id==='string'?'league':mega?'mega':'boss'
}));
const forms=[386,38601,38602,38603];
export function deoxysForm(now){
  const monday=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate()-(now.getUTCDay()+6)%7);
  return forms[Math.floor(monday/604800000)%4];
}
// Chroma keys name the actual encounter. Only the I–V ladder uses this week's forme.
export const captures=[...available.chroma,...available.zone.filter(z=>isGenesectDrive(z.id))]
  .flatMap(({id,region,mega,roam})=>(id===386?forms:[id]).map(foe=>({
    id:foe,zone:id,region,kind:mega?'mega':isGenesectDrive(id)?'drive':roam?'roam':'boss'
  })));
// Drives share Genesect's ladder. The four Deoxys encounters already share zone 386.
export function groupCaptures(encounters){
  const groups=new Map();
  for(const row of encounters){
    const id=row.kind==='drive'?649:row.zone;
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id).push(row);
  }
  return groups;
}
export function stageRequest({box,revision,linkTo,night,forme},foe,tier,quality='quick'){
  const id=isDeoxys(foe)?386:foe;
  return {mode:'elite',quality,revision,box,eliteMoveTrial:false,
    night:id===488||id===491||eliteNight(id,night),context:{simulation:true,linkTo},
    target:{id,tier,...typeof id==='string'&&{encounter:'league'},...tier===0&&{encounter:'chroma'},...id===386&&{forme:tier===0?foe:forme}}};
}
const items={487:['griseous-orb'],720:['prison-bottle'],649:['burn-drive','douse-drive','shock-drive','chill-drive']};
export function reward({id,kind},tier){
  if(kind==='league')return {kind:'choice',frame:tier===5};
  const item=items[id]?.[tier-1];
  if(item)return {kind:'item',item};
  const mega=kind==='mega';
  if(tier===(mega?3:5))return {kind:'frame'};
  const [main,second]=dex[id].types;
  const type=(tier===3||mega&&tier===5)&&second||main;
  return {kind:'gem',gem:type+':'+(mega?4:3)};
}
export function progressFor(box,row){
  const log=box?.eliteProgress;
  const entry=(row.kind==='league'?log?.leagues:log?.zones)?.[row.id];
  const best=log?entry?.best??0:null;
  const rewards=tiers.map(tier=>{
    const prize=reward(row,tier);
    const result={tier,...prize,state:'unknown'};
    if(!log)return result;
    if(row.kind==='league'){
      const picked=entry?.gems[tier-1];
      if(picked===null)return {...result,state:'pending'};
      if(picked)return {...result,state:'claimed',type:picked};
    }else{
      const got=entry?.got[tier-1];
      // The game honours any earlier grant at a frame tier. At other
      // tiers old and current reward kinds must match to count as paid.
      if(got&&(got===prize.kind||prize.kind==='frame'))return {...result,state:'claimed'};
    }
    return {...result,state:tier<=best?'unknown':'unclaimed'};
  });
  return {best,rewards};
}
export function prerequisite(row,box,owned){
  if(!box)return '';
  const access=box.eliteProgress?.access;
  if(row.kind==='mega'){
    if(access&&!access.regions.includes('kalos'))return 'kalos';
    if(!owned.has(raidBase.get(row.id)))return 'missing';
    return box.eliteProgress&&!box.eliteProgress.zones[row.id]?.captured?'capture':'';
  }
  if(access&&!access.underground)return 'under';
  if((row.kind==='league'||postLeague.has(row.id))&&access&&!access.regions.includes(row.region))return 'region';
  if(row.kind==='league')return '';
  if(row.id===386)return access&&!access.forms?'forms':'';
  if(!owned.has(row.id))return 'missing';
  return box.dexDisplay&&!box.dexDisplay.caught.includes(row.id)&&!box.shinyDex.includes(row.id)?'dex':'';
}
export const stageKey=(id,tier)=>id+'/'+tier;
function encounterWindow(id,mega){
  if(mega)return 'raid';
  if(id===488)return 'full';
  if(id===491)return 'new';
  return eliteNight(id,false)===eliteNight(id,true)?(eliteNight(id,false)?'night':'day'):null;
}

// Access, clear progress and payment history are independent. Sending a
// hypothetical battle to the simulator must not imply the map is open.
export function ladderProgress(row,box,owned,calendar){
  const progress=progressFor(box,row),gate=prerequisite(row,box,owned);
  const window=encounterWindow(row.id,row.kind==='mega');
  const timed=inWindow(window,calendar);
  const uncertain=!box?.eliteProgress?.access||row.id===386||
    row.kind==='boss'&&!box.dexDisplay&&!box.shinyDex.includes(row.id);
  const open=gate||timed===false?false:uncertain?undefined:timed;
  return {...row,...progress,gate,window,open};
}

function entryState(row,tier){
  if(tier<row.best||tier===row.best&&(tier!==5||row.kind!=='boss'))return 'cleared';
  if(row.gate||row.open===false)return 'blocked';
  if(row.best===null||('open' in row&&row.open===undefined))return 'unknown';
  if(tier===row.best)return 'replay';
  return tier===row.best+1?'open':'later';
}
export const meets=(plan,threshold)=>!!plan?.selected&&
  (threshold===1?plan.selected.wins>0:plan.selected.wins*100>=plan.selected.n*threshold);
export function summarize(row,results,threshold){
  const start=row.best??0;
  const stages=row.rewards.map(r=>{
    const plan=results[stageKey(row.id,r.tier)];
    return {...r,entry:entryState(row,r.tier),plan,pass:meets(plan,threshold)};
  });
  let through=start;
  while(stages[through]?.pass)through++;
  const advance=through>start&&stages[start]?.entry==='open';
  const ready=advance?stages.filter(s=>s.tier>start&&s.tier<=through&&s.state==='unclaimed'):[];
  const pending=stages.filter(s=>s.state==='pending');
  const highest=stages.findLast(s=>s.pass)?.tier??0;
  return {...row,stages,through,ready,pending,done:stages.filter(s=>s.plan).length,
    advance,highest,next:stages[through]};
}
// Check the immediately playable tier for each ladder first. Always run
// the others as well. Rank scaling and matchups can change at every tier.
export function stageQueue(rows,results){
  const tasks=[];
  for(const offset of [0,1,2,3,4]){
    for(const {id,best} of rows){
      const tier=((best??0)+offset)%5+1;
      if(!results[stageKey(id,tier)])tasks.push({id,tier});
    }
  }
  return tasks;
}
// Map groups attached to chapters after the League are rendered only after
// Game.regionDone. These are map gates, separate from chromaStage itself.
const postLeague=new Set([646,64601,64602,649,64901,64902,64903,64904,645,64101,64201,64501,718]);
const driveTier={64901:2,64902:3,64903:1,64904:4};
// A dex entry, a held shiny, a historical tier reward and a zone catch are
// different facts. pc-box-1 omits cx.won/caught, cxf and the Aurora Ticket.
export function captureProgress(row,box,forme){
  const {id,zone,kind}=row,log=box.eliteProgress,access=log?.access;
  const drive=driveTier[id],mega=kind==='mega',rotating=zone===386;
  const entry=log?.zones[zone];
  const best=drive||!log?null:entry?.best??0;
  const base=mega?raidBase.get(id):id;
  const held=box.mons.some(m=>m.id===base);
  const registered=box.shinyDex.includes(id);
  const checks=[];
  if(mega){
    checks.push(['kalos',access?.regions.includes('kalos')],['base',held],['capture',log&&!!entry?.captured]);
  }else{
    if(postLeague.has(zone))checks.push(['region',access?.regions.includes(row.region)]);
    if(!drive)checks.push(['under',access?.underground]);
    if(rotating)checks.push(['ticket',undefined],['forms',access?.forms],['week',id===forme]);
    else checks.push(['held',held],['dex',box.dexDisplay?.caught.includes(id)||registered||
      (box.dexDisplay&&held?false:undefined)]);
  }
  if(drive)checks.push(['genesect',undefined]);
  // A prior ordinary win can preserve chromaStage, but the game's map
  // presents the next uncompleted Elite tier first, up to and including V.
  else checks.push(['v',best===null?undefined:best===5]);
  const window=encounterWindow(id,mega);
  return {...row,registered,checks,best,base,drive,window,blocked:checks.some(([,ok])=>ok===false)};
}
// LegendZones.moon uses the Paris date of (now − 8 hours).
// The live Mega boss and whether the dungeon has closed are not exported.
const paris=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'});
export function captureCalendar(now){
  const phase=Date.parse(paris.format(now.getTime()-28800000))/86400000%8;
  return {night:now.getHours()>=20||now.getHours()<8,
    tuesday:new Date(paris.format(now)).getUTCDay()===2,
    moon:phase<=1?'full':phase===4||phase===5?'new':null};
}
export function inWindow(window,calendar){
  if(window==='raid')return calendar.tuesday?undefined:false;
  if(window==='night')return calendar.night;
  if(window==='day')return !calendar.night;
  if(window)return calendar.night&&calendar.moon===window;
  return true;
}
export function captureSummary(row,results,threshold,calendar){
  const plan=results[stageKey(row.id,0)];
  const pass=meets(plan,threshold),open=inWindow(row.window,calendar);
  const missing=row.blocked||open===false;
  // Project only from an actual saved best through consecutive passes.
  const needsV=!row.drive&&row.best!==null&&row.best<5;
  const mapBlocked=row.checks.some(([key,ok])=>key!=='v'&&ok===false);
  const reachesV=needsV&&!mapBlocked&&tiers.slice(row.best).every(i=>meets(results[stageKey(row.zone,i)],threshold));
  const candidate=pass&&!row.registered&&open!==false&&!mapBlocked&&(row.best===5||reachesV||!!row.drive);
  return {...row,open,missing,reachesV,candidate,stages:[{tier:0,plan,pass}]};
}
export function bestPlan(report){
  if(report.reason==='NO_LEGAL_TEAM')return {unavailable:true};
  if(report.status!=='complete'||!report.plans?.length)return null;
  const {order,opening,openingSlots,changes,bans,selected}=report.plans[0];
  const tie=report.tieImpact;
  return {order,opening,openingSlots,changes,bans,selected,
    ...tie&&tie.state!=='stable'&&{tie:{state:tie.state,alternative:tie.alternative}}};
}
