import data from '../../data/win-targets.json' with {type:'json'};
import dex from '../../data/pokemon-index.json' with {type:'json'};
import rules from '../../data/win-rules.json' with {type:'json'};

// Boss order must track base-stat revisions, including in a staged upgrade.
const bst=id=>rules.powerHp?Object.values(rules.stats[id].base).reduce((a,b)=>a+b,0):dex[id].bst;

export function floorDates(now){
  return {
    tower:now.toISOString().slice(0,10),
    candy:new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(now)
  };
}

export function randomStream(seed) {
  let s = (seed||1) >>> 0;
  return () => {
    let v = s = (s + 0x6d2b79f5) >>> 0;
    v = Math.imul(v ^ v >>> 15, v | 1);
    v ^= v + Math.imul(v ^ v >>> 7, v | 61);
    return ((v ^ v >>> 14) >>> 0) / 4294967296;
  };
}

// The tower and factory draw a schedule once for a given week/day. Battle rolls
// are independent. These two RNGs also support replaying a dated lineup.
export function parkMiller(seed){
  let x=seed%2147483647||1;
  return ()=>{x=x*16807%2147483647;return x/2147483647;};
}
function calendarRandom(key){
  let h=2166136261;
  for(const c of key)h=Math.imul(h^c.charCodeAt(0),16777619);
  return parkMiller(h>>>0);
}
function shuffle(items,rand){
  const result=[...items];
  for(let i=result.length-1;i>0;i--){
    const j=Math.floor(rand()*(i+1));
    [result[i],result[j]]=[result[j],result[i]];
  }
  return result;
}
function curve(points,floor){
  const i=points.findIndex(([at])=>at>=floor);
  if(!i)return points[0][1];
  const end=i<0?points.length-1:i;
  const [x,y]=points[end-1],[u,v]=points[end];
  return Math.floor(y+(floor-x)*(v-y)/(u-x));
}
const referenceDay='2026-12-20';
// Trainer classes are chosen by the weekly stream. Names use the battle
// stream. Paired trainers draw two distinct names, bosses draw none.
const general=data.tower.trainers.filter(([types])=>!types);
const specialists=data.tower.trainers.filter(([types])=>types);
function namePool(ids,roll){
  const matches=specialists.filter(([types])=>ids.every(id=>dex[id].types.some(t=>types.includes(t))));
  const list=matches.length&&roll<0.5?matches:general;
  const fraction=matches.length?(roll*2)%1:roll;
  return list[Math.floor(fraction*list.length)][1];
}
export function towerFloor(floor,date=referenceDay){
  const cfg=data.tower;
  const monday=new Date(date+'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
  const week=monday.toISOString().slice(0,10);
  const block=Math.floor((floor-1)/cfg.themeFloors), span=data.types.length/2;
  const order=shuffle(data.types,calendarRandom(week+'|'+Math.floor(block/span)));
  const theme=order.slice(2*(block%span),2*(block%span)+2);
  let pool=cfg.pool.filter(id=>dex[id].types.some(t=>theme.includes(t)));
  const boss=floor%cfg.bossEvery===0;
  if(boss)pool=pool.sort((a,b)=>bst(b)-bst(a)).slice(0,cfg.top);
  const level=Math.min(cfg.cap,Math.floor(cfg.start+(floor-1)*cfg.step)+(boss?cfg.bossLevel:0));
  // The game returns zero before applying the boss bonus through the first anchor.
  const points=floor<=cfg.curve[0][0]?0:curve(cfg.curve,floor)+(boss?cfg.bossRank:0);
  const schedule=calendarRandom(week+'|floor|'+floor);
  const ids=shuffle(pool,schedule).slice(0,cfg.size);
  const ranks=Math.min(ids.length*5,points);
  const shiny=cfg.shiny?.FLOORS.filter(start=>floor>=start).length??0;
  return {theme,names:boss?null:namePool(ids,schedule()),team:ids.map((id,i)=>({id,level,rank:Math.floor(ranks/ids.length)+Number(i<ranks%ids.length),
    ...(i<shiny?{shiny:true,shinyBonus:cfg.shiny.STAT}:{}),
    statMult:1+cfg.over*Math.max(0,points-ranks)}))};
}
function candyEncounter(floor,date,type){
  const cfg=data.candy,pool=cfg.pools[type];
  if(floor%cfg.reward===0)return {team:[]};
  const rand=calendarRandom('candy|'+date+'|'+floor);
  const rank=Math.max(0,Math.min(5,1+Math.floor((floor-cfg.rankFrom)/cfg.every)));
  const level=Math.min(100,curve(cfg.curve,floor));
  const statMult=1+cfg.over*Math.max(0,floor-cfg.rankFrom-4*cfg.every);
  const team=Array.from({length:cfg.size},()=>({id:pool[Math.floor(rand()*pool.length)],level,rank,statMult}));
  // Class selection uses the calendar stream. Drawing the actual name uses battle RNG.
  return {team,names:namePool(team.map(m=>m.id),rand())};
}
export function candyFloor(floor,date,type){
  return candyEncounter(floor,date,type).team;
}
// The underground has an actual last floor. The other two use a simulator cutoff.
export const floorLimit=mode=>mode==='underground'?data.underground.cap:data.scheduledLimit;

// Underground.wallMs takes the surviving party size, the dispatch floor and
// the absolute floor being dug. The deep rate applies on the threshold itself.
export function undergroundWallMs(alive,fromFloor,floor){
  const {wallMs,wallFrom,slow,deep}=data.underground.timing;
  const base=deep&&floor>=deep.FROM?deep.MS:wallFrom[fromFloor]??wallMs;
  return base*slow[Math.max(0,Math.min(slow.length-1,alive))];
}
export function undergroundStepCost(fromFloor,alive,floor){
  const {floorExtra,stepMs}=data.underground.timing;
  return floorExtra+undergroundWallMs(alive,fromFloor,floor)/stepMs;
}
export function undergroundMultiplier(fromFloor){
  const {base,startBonus}=data.underground.loot;
  return base*(startBonus[fromFloor]??1);
}

// The trial carries absolute last-cleared floor and cumulative Adventure.step
// counts. aliveAfter and clearSteps start at the first attempted floor.
export function undergroundClock(fromFloor,trial,teamSize=data.underground.size){
  const {stage,underSteps,aliveAfter,clearSteps}=trial;
  const {cap,timing:{stepMs,floorExtra}}=data.underground;
  if(aliveAfter.length!==stage-fromFloor+1||clearSteps.length!==aliveAfter.length)
    throw new RangeError('Incomplete Underground timing trace');
  const at=Array(fromFloor-1).fill(0);
  let alive=teamSize,extraSteps=0,wallMs=0;
  for(let i=0;i<aliveAfter.length;i++){
    const floor=fromFloor+i;
    const wall=undergroundWallMs(alive,fromFloor,floor);
    wallMs+=wall;
    extraSteps+=floorExtra+wall/stepMs;
    at.push(Math.round(clearSteps[i]+extraSteps));
    alive=aliveAfter[i];
  }
  // Defeat includes the last combat but no more digging. At the cap, the
  // chapterEnd step follows the final floor timestamp. Send adds one tick.
  const last=at.at(-1)??0;
  const end=stage===cap?last:Math.max(last,Math.round(underSteps+extraSteps));
  return {at,end,ms:(Math.max(end,at.at(-1)??underSteps)+1)*stepMs,wallMs,extraSteps};
}

// Each entry stores the reward floor and amounts of Rare, XL and Mega XL Candy.
export function factoryRewards(){
  const {reward,curve,payout}=data.candy;
  const cap=curve.at(-1)[0],rows=payout.initial.slice();
  for(let floor=rows.at(-1)[0]+reward;floor<=data.scheduledLimit;floor+=reward){
    const scale=(1+payout.over)**((floor-cap)/reward);
    const big=Math.max(1,Math.round(payout.baseXp*scale/payout.bigXp));
    rows.push([floor,payout.rareAfterCap[floor]??0,0,big]);
  }
  return rows;
}

export function* floorPlan(q,row,variant,dispatchPlan){
  const rand=dispatchPlan??randomStream(q.seed+variant);
  // The ordinary simulator includes state/member IDs. A dispatch plan
  // already points at the first wild pick, independent of the battle dice.
  if(!dispatchPlan)for(let i=0;i<2+q.team.length;i++)rand();
  let heal=false,camps=0;
  const date=q.date??referenceDay;
  const end=q.toFloor??floorLimit(q.mode);
  for(let floor=q.fromFloor;floor<=end;floor++){
    const out=[];
    const add=(team,guard=false)=>{
      out.push({team,floor,heal,guard,kind:'trainer',end:false,...(camps?{camps}:{})});
      camps=0;
      heal=false;
    };
    if(q.mode==='tower'){
      const row=towerFloor(floor,date);
      add(row.team);
      out[0].names=row.names;
    }
    else if(q.mode==='candy'){
      const row=candyEncounter(floor,date,q.target);
      add(row.team);
      out[0].names=row.names;
      heal=floor%data.candy.camp===0;
    }else{
      const c=data.underground, r=c.ranks;
      const level=Math.min(100,Math.round(c.start+(floor-1)*c.step));
      const rank=Math.max(0,Math.min(5,(floor-r.FROM)/r.EVERY));
      const statMult=1+Math.max(0,floor-r.FROM-5*r.EVERY)*r.AFTER;
      const encounter=(pool,guard=false)=>{
        const id=pool[Math.floor(rand()*pool.length)];
        const high=guard?Math.min(5,Math.floor(rank)+1):Math.floor(rank)+Number(floor>=r.FROM&&rank<5&&rand()<rank%1);
        add([{id,level,rank:floor<r.FROM?0:high,statMult:statMult*(guard?c.guardMult:1)}],guard);
      };
      encounter(row.wild);
      const extra=c.extra.MAX*Math.max(0,Math.min(1,(floor-c.extra.FROM)/(c.extra.TO-c.extra.FROM)));
      const count=Math.floor(extra)+Number(extra%1>0&&rand()<extra%1);
      for(let j=0;j<count;j++)encounter(row.wild);
      heal=rand()<c.camp;
      camps=Number(heal);
      if(floor%c.guard===0){heal=true;camps++;encounter(row.guard,true);}
      if(q.underTiming&&camps)out.at(-1).campAfter=true;
    }
    out[out.length-1].end=true;
    for(let i=0;i<out.length;i++)yield out[i];
  }
}
