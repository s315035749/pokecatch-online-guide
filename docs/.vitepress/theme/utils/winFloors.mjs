import data from '../../data/win-targets.json' with {type:'json'};
import dex from '../../data/pokemon-index.json' with {type:'json'};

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
export function towerFloor(floor,date){
  const cfg=data.tower;
  const monday=new Date(date+'T00:00:00Z');
  monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
  const week=monday.toISOString().slice(0,10);
  const block=Math.floor((floor-1)/cfg.themeFloors), span=data.types.length/2;
  const order=shuffle(data.types,calendarRandom(week+'|'+Math.floor(block/span)));
  const theme=order.slice(2*(block%span),2*(block%span)+2);
  let pool=cfg.pool.filter(id=>dex[id].types.some(t=>theme.includes(t)));
  const boss=floor%cfg.bossEvery===0;
  if(boss)pool=pool.sort((a,b)=>dex[b].bst-dex[a].bst).slice(0,cfg.top);
  const level=Math.min(cfg.cap,Math.floor(cfg.start+(floor-1)*cfg.step)+(boss?cfg.bossLevel:0));
  const points=curve(cfg.curve,floor)+(boss?cfg.bossRank:0);
  const ids=shuffle(pool,calendarRandom(week+'|floor|'+floor)).slice(0,cfg.size);
  const ranks=Math.min(ids.length*5,points);
  return {theme,team:ids.map((id,i)=>({id,level,rank:Math.floor(ranks/ids.length)+Number(i<ranks%ids.length),
    statMult:1+cfg.over*Math.max(0,points-ranks)}))};
}
export function candyFloor(floor,date,type){
  const cfg=data.candy,pool=cfg.pools[type];
  if(floor%cfg.reward===0)return [];
  const rand=calendarRandom('candy|'+date+'|'+floor);
  const rank=Math.max(0,Math.min(5,1+Math.floor((floor-cfg.rankFrom)/cfg.every)));
  const level=Math.min(100,curve(cfg.curve,floor));
  const statMult=1+cfg.over*Math.max(0,floor-cfg.rankFrom-4*cfg.every);
  return Array.from({length:cfg.size},()=>({id:pool[Math.floor(rand()*pool.length)],level,rank,statMult}));
}
export function floorPlan(q,row,variant){
  const rand=randomStream(q.seed+variant);
  // Two initial state IDs and one ID per party member precede the route rolls.
  for(let i=0;i<2+q.team.length;i++)rand();
  const out=[];
  let heal=false;
  const date=q.date??'2026-12-20';
  for(let floor=q.fromFloor;floor<=q.toFloor;floor++){
    const add=(team,guard=false)=>{
      out.push({team,floor,heal,guard,kind:'trainer',end:false});
      heal=false;
    };
    if(q.mode==='tower')add(towerFloor(floor,date).team);
    else if(q.mode==='candy'){
      add(candyFloor(floor,date,q.target));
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
      if(floor%c.guard===0){heal=true;encounter(row.guard,true);}
    }
    out.at(-1).end=true;
  }
  return out;
}
