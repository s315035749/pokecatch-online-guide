import data from '../../data/win-targets.json' with {type:'json'};
import db from '../../data/win-rules.json' with {type:'json'};
import { parkMiller } from './winFloors.mjs';

export function shieldFactor(id,type,bonus=data.world.typeBonus){
  return bonus&&type&&db.stats[id].types.some(t=>db.chart[t]?.[type]>1)?bonus:1;
}

function shield(model){
  const c=data.world,q=model.condition;
  // Shield power is independent of natures, regional dex tiers and chosen moves.
  const power=q.team.map(m=>{
    const base=db.stats[m.id].base;
    const attack=Math.max(base.atk,base.spa);
    return Math.floor((Math.floor(2*attack*m.level/100)+5)*((m.shiny?1+db.shinyFoe:1)*db.rank**m.rank));
  });
  const seconds=Math.min(c.max,Math.max(c.min,c.seconds*(power.reduce((s,n)=>s+n,0)/c.base)**c.exp));
  return (seed,random)=>{
    // The original driver creates two state IDs, then a UID for each party member.
    for(let i=0;i<2+power.length;i++)random();
    const spread=1+c.spread*(2*random()-1);
    const damage=power.map((n,i)=>Math.round(n*c.dps*seconds*spread*q.boost*shieldFactor(q.team[i].id,q.shieldType)));
    return {win:damage.reduce((s,n)=>s+n,0)>=q.targetDmg,turns:seconds,damage,
      alive:damage.map(()=>true),stage:0,cleared:0,failure:q.target};
  };
}

function effectiveness(move,types){
  return types.reduce((eff,t)=>eff*(db.chart[move.type]?.[t]??1),1);
}
function damageBase(level,power,attack,defense){
  return Math.floor(Math.floor(Math.floor(2*level/5+2)*power*attack/defense)/50)+2;
}
function blockBattle(model){
  const q=model.condition,c=data.bloc,{base,types}=db.stats[q.target];
  const normalize=c.bst/Object.values(base).reduce((a,b)=>a+b);
  const stages=model.steps.map(({lv:level,r:rank,hp})=>{
    const coefficient=db.rank**rank;
    const raw=k=>Math.floor(2*base[k]*normalize*level/100);
    const stat=k=>Math.floor((raw(k)+5)*coefficient*(q.flavor===k?1+c.like:1));
    return {level,hp:Math.round(Math.floor((raw('hp')+level+10)*coefficient)*c.hp*hp),
      atk:stat('atk'),spa:stat('spa'),def:stat('def'),spd:stat('spd')};
  });
  const rotation=c.moves[q.target].map(key=>({...db.moves[key],key,spread:c.spread.includes(key)}));
  const lineup=model.allies.map(mon=>{
    // The timed event uses the species' base offensive stats for move choice.
    let best,score=0,neutral,neutralScore=0;
    for(const m of mon.moves){
      if(!m.power)continue;
      const attack=db.stats[mon.id].base[m.cat==='spec'?'spa':'atk'];
      const raw=m.power*m.accuracy*(mon.types.includes(m.type)?1.5:1)*attack;
      if(raw>neutralScore){neutral=m;neutralScore=raw;}
      const value=raw*effectiveness(m,types);
      if(value>score){best=m;score=value;}
    }
    // Game.bestMoveAgainst falls back to bestMove without type advantage.
    // With no attacks, even a status move keeps its type and zero power.
    best??=neutral;
    if(!best){
      const last=db.stats[mon.id].learn.findLast(([lv])=>lv<=mon.level);
      best=last?{...db.moves[last[1]],power:0}:db.moves.struggle;
    }
    const special=best.cat==='spec';
    return stages.map(s=>damageBase(mon.level,best.power,special?mon.stats.spa:mon.stats.atk,special?s.spd:s.def)*
      (mon.types.includes(best.type)?1.5:1)*Math.max(0.25,effectiveness(best,types)));
  });
  const interval=c.boss/(q.flavor==='spe'?1+c.like:1);
  const count=lineup.length;
  return seed=>{
    const rand=parkMiller(seed);
    let stage=0,left=stages[0].hp,nextBoss=interval,index=Math.floor(rand()*rotation.length);
    const hp=model.allies.map(m=>m.max),damage=hp.map(()=>0);
    const hit=hp.map((_,i)=>0.3+i*c.hit/count),special=hp.map((_,i)=>c.special*(0.35+0.65*i/count));
    let time=0,firstKo,finish;
    while(time<c.seconds){
      const active=[];
      let next=nextBoss,actor=-1,burst=false;
      for(let i=0;i<count;i++){
        if(hp[i]<=0)continue;
        active.push(i);
        if(special[i]<next){next=special[i];actor=i;burst=true;}
        if(hit[i]<next){next=hit[i];actor=i;burst=false;}
      }
      if(!active.length)break;
      if(next>=c.seconds){time=c.seconds;break;}
      time=next;
      if(actor<0){
        const move=rotation[index++%rotation.length],boss=stages[stage],spec=move.cat==='spec';
        const victims=move.spread?active:[active[Math.floor(rand()*active.length)]];
        let knocked=0;
        for(const i of victims){
          const m=model.allies[i];
          const dmg=damageBase(boss.level,move.power,spec?boss.spa:boss.atk,spec?m.stats.spd:m.stats.def);
          hp[i]-=Math.round(dmg*(types.includes(move.type)?1.5:1)*effectiveness(move,m.types)*
            (0.85+0.15*rand())*(move.spread?c.spreadX:1)*c.bossScale);
          if(hp[i]<=0)knocked++;
        }
        if(knocked)firstKo??=time;
        if(knocked===active.length)finish={move:move.key,knocked};
        nextBoss+=interval;
      }else{
        const critical=rand()<1/16;
        const dealt=Math.round(lineup[actor][stage]*(0.85+0.15*rand())*(critical?1.5:1)*(burst?c.bonus:1)*c.teamScale);
        damage[actor]+=dealt;
        left-=dealt;
        while(left<=0&&stage+1<stages.length)left+=stages[++stage].hp;
        if(burst){special[actor]+=c.special;hit[actor]=Math.max(hit[actor],time+1);}
        else hit[actor]=time+c.hit*(0.92+0.16*rand());
      }
    }
    return {win:stage>=(q.targetStep??stages.length-1),stage,cleared:stage,turns:time,damage,
      alive:hp.map(v=>v>0),failure:'#'+(stage+1),finish,firstKo,hpLeft:Math.max(0,left)/stages[stage].hp};
  };
}
export function timedBattle(model){
  return model.mode==='worldboss'?shield(model):blockBattle(model);
}
