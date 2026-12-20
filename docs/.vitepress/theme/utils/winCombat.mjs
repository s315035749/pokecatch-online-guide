import db from '../../data/win-rules.json' with {type:'json'};
import { tastePenalty } from './winModes.mjs';

const moves=Object.fromEntries(Object.entries(db.moves).map(([key,m])=>[key,{...m,key}]));
const fallback={...moves.struggle,typeless:true};
const immunity=Object.fromEntries(Object.entries(db.immunity).map(([effect,ids])=>[effect,new Set(ids)]));
export function unit(m,tier,boost,scale=1,enemy=false){
  const {id,level,rank=0,taste='',penalty=tastePenalty[taste]}=m;
  const {base,types,learn}=db.stats[id];
  const effective=tier&&rank>tier?tier+(rank-tier)*db.over:rank;
  const shiny=m.shiny?(m.shinyBonus!=null?m.shinyBonus/100:enemy?db.shinyFoe:0):0;
  const multiplier=(1+shiny)*(m.statMult??1)*db.rank**effective;
  const stats={};
  for(const [key,value] of Object.entries(base)){
    const raw=Math.floor(2*value*level/100)+(key==='hp'?level+10:5);
    const nature=key===taste?1+(m.tastePct??20)/100:taste&&key===penalty?1-(m.penaltyPct??20)/100:1;
    stats[key]=Math.floor(raw*multiplier*nature);
  }
  const max=m.hp??Math.floor(stats.hp*Math.min(db.maxHpScale,1+db.levelScale*level/100)*boost*scale);
  // Ditto keeps its own HP, speed and defenses. Only the attacking form changes per target.
  const transform=id===132?other=>unit({...m,id:other},tier,boost,scale,enemy):undefined;
  return {id,level,types,stats,max,enemy,transform,moves:learn.filter(([lv])=>lv<=level)
    .map(([,key])=>moves[key]).filter(m=>m&&!m.blacklisted)};
}

const factor=(type,types)=>types.reduce((f,t)=>f*(db.chart[type]?.[t]??1),1);
function choices(a,b,weather,night){
  const original=a;
  if(a.transform&&b.id!==a.id)a=a.transform(b.id);
  const damage=[],effects=[];
  const base=(2*a.level/5+2)/50;
  for(const move of [...a.moves,fallback]){
    if(move===fallback&&damage.length)break;
    const eff=move.typeless?1:factor(move.type,b.types);
    if(!eff)continue;
    if(!move.power){
      if(a===original&&move.effect&&!immunity[move.effect]?.has(b.id))effects.push(move);
      continue;
    }
    const stab=!move.typeless&&a.types.includes(move.type);
    const boost=eff*(stab?1.5:1)*(move.typeless?1:(weather[move.type]??1)*(night?db.night[move.type]??1:1));
    const physical=move.cat==='phys';
    const slope=base*(physical?a.stats.atk/b.stats.def:a.stats.spa/b.stats.spd);
    const score=(slope*move.power+2)*boost*move.accuracy;
    damage.push({move,eff,stab,slope,physical,score,mult:boost*db.levelGap**(a.level-b.level)});
  }
  const main=damage.reduce((a,b)=>b.score>a.score?b:a);
  const turns=Math.max(1,b.max/Math.max(0.001,Math.floor((main.slope*main.move.power+2)*main.mult*0.925)*main.move.accuracy));
  return {damage,effects,main,turns};
}
export function prepareGroups(model,matchups){
  const {groups,allies,tier,zone,boss,condition:q}=model;
  const weather=model.weatherDamage??db.weather[model.weather]??{};
  const foes=[],pairs=[];
  for(const group of groups){
    const gym=group.kind==='gym',power=group.power??1;
    const multiplier=gym?db.gymScale*power*Math.max(1,db.size/group.team.length)**db.gymExp:1;
    group.power=(gym?db.gymDamage:db.enemyDamage[group.kind])*power;
    group.offset=foes.length;
    group.monsters=group.team.map(m=>{
      const key=matchups&&[m.id,m.level,m.rank,m.statMult].join('/');
      const cached=matchups?.get(key);
      if(cached){
        const mon={...cached,index:foes.length};
        pairs.push(mon.options);
        foes.push(mon);
        return mon;
      }
      const scale=boss?(1+db.perAlly*(db.size-1))*m.hpPower:multiplier;
      const mon=unit(m,0,zone?1:db.hpBoost,scale,true);
      mon.index=foes.length;
      mon.boss=boss;
      mon.elite=tier;
      mon.options=allies.map(a=>{
        const out=choices(a,mon,weather,q.night),incoming=choices(mon,a,weather,q.night);
        const pool=incoming.damage.filter(x=>!x.move.typeless);
        const stab=pool.filter((x,i)=>x.stab&&pool.findIndex(v=>v.move.key===x.move.key)===i).sort((a,b)=>a.move.power-b.move.power);
        const other=pool.filter(x=>x!==incoming.main).sort((a,b)=>Number(a.stab)-Number(b.stab)||a.move.power-b.move.power);
        const counter=pool.find(x=>x.move.key===model.counter)||
          (zone&&!model.counter&&stab.length?stab[(stab.length-1)>>1]:other[0]??incoming.main);
        return {out,incoming,counter,burst:pool.find(x=>x.move.key===model.burst),value:Math.log2(incoming.turns/out.turns)};
      });
      matchups?.set(key,mon);
      pairs.push(mon.options);
      foes.push(mon);
      return mon;
    });
  }
  return {foes,pairs};
}

function fresh(mon,index){
  return {mon,index,hp:mon.max,damage:0,miss:false,status:'',age:0,cap:0,sleep:0,confusion:0,
    lock:0,resist:0,rage:0,source:null};
}
function available(v,effect){
  if(effect==='confusion')return !v.confusion;
  if(v.status||immunity[effect]?.has(v.mon.id))return false;
  return !v.lock||!['freeze','sleep'].includes(effect);
}
const fading=effect=>db.resist.ON.includes(effect);
function statusChance(v,effect){
  const resist=fading(effect)?Math.max(db.resist.FLOOR,db.resist.STEP**v.resist):1;
  return resist*(db.eliteResist[v.mon.elite]??1);
}
function inflict(v,effect,source,rand){
  if(effect==='confusion'){v.confusion=2+Math.floor(rand()*4);return;}
  v.status=effect;v.age=0;
  if(effect==='poison'||effect==='burn')v.source=source;
  if(effect==='sleep')v.sleep=1+Math.floor(rand()*3);
  if(fading(effect)){
    const fade=db.bossStatus.FADE[effect];
    v.cap=v.mon.boss?fade[Math.min(v.resist,fade.length-1)]:0;
    v.resist++;
    if(effect==='sleep'&&v.cap)v.sleep=1+Math.floor(rand()*v.cap);
  }
}
function unlock(a){
  a.status='';
  if(a.mon.boss)a.lock=db.bossStatus.LOCK_CD+1;
}
function cannotAct(a,rand){
  if(a.status==='sleep'||a.status==='freeze'){
    const limited=a.mon.boss&&a.age>=Math.min(db.bossStatus.LOCK_MAX,a.cap);
    if(!limited&&(a.status==='sleep'?a.age<a.sleep:rand()>=db.thaw)){a.age++;return true;}
    unlock(a);
  }else if(a.status==='paralysis'){
    a.age++;
    if(rand()<db.fullPara)return true;
  }
  if(a.confusion>0&&--a.confusion>0&&rand()<db.confusion){
    const {level,stats}=a.mon;
    const loss=Math.max(1,Math.floor((2*level/5+2)*40*stats.atk/stats.def/50+2));
    a.hp-=loss;
    // The native meter assigns status damage to the last poison/burn source.
    if(a.mon.enemy&&a.source)a.source.damage+=loss;
    return true;
  }
  return false;
}
function residual(a){
  const {status,mon}=a;
  if(status==='paralysis'&&a.age>=(a.cap||db.statusFx.PARA_TURNS))a.status='';
  if(status!=='burn'&&status!=='poison')return;
  const div=mon.boss?db.hurt[mon.elite]??db.bossHurt:8;
  const loss=Math.max(1,Math.floor(mon.max/div));
  a.hp-=loss;
  a.source.damage+=loss;
  if(++a.age>=(mon.boss?db.dotTurns:db.statusFx.DOT_TURNS))a.status='';
}
function mod(physical,a,b){
  const up=physical?a.status==='burn':a.status==='poison';
  const down=physical?b.status==='sleep':b.status==='freeze';
  return (up?0.75:1)/(down?0.75:1);
}
function best(opts,a,b){
  if(!a.status&&!b.status)return opts.main;
  let score=0,selected=opts.main;
  for(const x of opts.damage){
    const s=x.score*mod(x.physical,a,b);
    if(s>score){score=s;selected=x;}
  }
  return selected;
}
function finisher(opts,a,v,scale){
  let selected;
  for(const x of opts.damage){
    const m=x.move;
    const power=m.hits==='2-5'?2*m.perHit:m.power;
    const min=Math.max(1,Math.floor((x.slope*mod(x.physical,a,v)*power+2)*x.mult*0.85));
    if(Math.round(min*scale)<v.hp)continue;
    if(!selected||m.accuracy>selected.move.accuracy||
      m.accuracy===selected.move.accuracy&&m.power>selected.move.power)selected=x;
  }
  return selected;
}
function hit(a,v,opts,scale,rand,forced){
  let attack=forced??finisher(opts,a,v,scale);
  if(!attack){
    attack=best(opts,a,v);
    const status=opts.effects.findLast(m=>available(v,m.effect));
    if(status&&(rand()<db.statusChance||attack.move.typeless)){
      if(rand()<status.chance*statusChance(v,status.effect))inflict(v,status.effect,a,rand);
      return 0;
    }
  }
  const {move,slope,mult,physical}=attack;
  if(!a.miss&&rand()>move.accuracy){a.miss=true;return 0;}
  a.miss=false;
  const hits=move.hits;
  let count=Array.isArray(hits)?hits.length:hits||1;
  if(hits==='2-5'){
    let roll=rand();count=2;
    while(count<5&&(roll-=db.hitOdds[count-2])>0)count++;
  }
  let amount=0;
  const base=slope*mod(physical,a,v);
  for(let i=0;i<count;i++){
    const power=Array.isArray(hits)?hits[i]:hits?move.perHit:move.power;
    const crit=rand()<db.crit?db.critMult:1;
    const raw=Math.max(1,Math.floor((base*power+2)*mult*crit*(0.85+0.15*rand())));
    if(amount<v.hp)amount+=Math.max(1,Math.round(raw*scale));
  }
  // The in-game damage meter credits the full last hit, including overkill.
  a.damage+=amount;
  v.hp-=amount;
  if(!forced&&v.hp>0){
    if(v.status==='freeze'&&move.type==='fire')unlock(v);
    const effect=move.effect==='tri'?['burn','paralysis','freeze'][Math.floor(rand()*3)]:move.effect;
    if(effect&&rand()<move.chance*statusChance(v,effect)&&available(v,effect))inflict(v,effect,a,rand);
  }
  return amount;
}
const pick=(list,rand)=>list[Math.floor(rand()*list.length)];
const alive=m=>m.hp>0;
const speed=a=>a.mon.stats.spe*(a.status==='paralysis'?0.25:1);
function selectTeam(side,enemies,slots,current){
  const team=side.filter(alive);
  const rate=m=>enemies.reduce((s,e)=>s+e.mon.options[m.index].value,0)/enemies.length+(current.includes(m)?0.1:0);
  for(const m of team)m.rating=rate(m);
  const next=team.sort((a,b)=>b.rating-a.rating).slice(0,slots);
  if(!current.length)return next;
  const additions=next.filter(a=>!current.includes(a));
  return current.map(a=>next.includes(a)?a:additions.shift()).filter(Boolean);
}
function target(a,enemies,rand){
  let key=-1,selected;
  for(const foe of enemies){
    const x=best(foe.mon.options[a.index].out,a,foe);
    const value=x.move.power*x.eff/foe.hp*(0.95+rand()*0.1);
    if(value>key){key=value;selected=foe;}
  }
  return selected;
}
// An unassigned burst uses one move selected against the entire active party.
// The same move can be ineffective against one of the recipients.
function groupMove(foe,field){
  const scores=new Map();
  for(const a of field){
    const options=foe.mon.options[a.index].incoming;
    for(const x of options.damage){
      if(x.move.typeless)continue;
      const amount=x.score*mod(x.physical,foe,a);
      scores.set(x.move.key,(scores.get(x.move.key)??0)+amount);
    }
  }
  let value=0,choice;
  for(const m of foe.mon.moves){
    if(scores.get(m.key)>value){value=scores.get(m.key);choice=m.key;}
  }
  return choice;
}
function retaliate(foe,field,group,model,rand){
  if(foe.status==='freeze'||foe.status==='sleep'||foe.status==='paralysis'&&rand()<db.bossStatus.PARA_BLOCK)return;
  const burst=++foe.rage>=db.rage;
  if(burst)foe.rage=0;
  const raw=group.power/(db.enemyDamage[group.kind]??1);
  const victims=burst?field:[pick(field,rand)];
  const burstKey=burst&&!model.burst?groupMove(foe,field):undefined;
  for(const victim of victims){
    const p=foe.mon.options[victim.index];
    const attack=!burst?p.counter:burstKey?
      p.incoming.damage.find(x=>x.move.key===burstKey):p.burst??best(p.incoming,foe,victim);
    if(attack)hit(foe,victim,p.incoming,raw*(burst?db.burst:db.counter),rand,attack);
    else if(!foe.miss&&rand()>moves[burstKey].accuracy)foe.miss=true;
    else foe.miss=false;
  }
}
function battle(group,model,side,rand){
  const enemies=group.monsters.map(fresh);
  const max=group.kind==='static'||model.boss?db.size:group.slots??(
    group.kind==='trainer'&&enemies.length>=3&&db.triple.REGIONS.includes(group.region)&&rand()<db.triple.CHANCE?3:
    group.kind==='trainer'&&enemies.length>=2&&rand()<db.double?2:1);
  let front=enemies.slice(0,Math.min(max,3)),field=selectTeam(side,front,max,[]);
  let turns=0,calm=0;
  const ratio=team=>team.reduce((s,a)=>s+Math.max(0,a.hp),0)/team.reduce((s,a)=>s+a.mon.max,0);
  while(field.length&&front.length){
    if(turns>=db.rounds||calm>=db.stall){
      const pass=!model.tier&&ratio(side)>ratio(enemies);
      return {turns,loss:pass?null:front[0]};
    }
    calm++;turns++;
    const queue=[...field,...front].sort((a,b)=>speed(b)-speed(a)||rand()-0.5);
    for(const a of queue){
      if(!field.length||!front.length)break;
      if(!alive(a)||!(a.mon.enemy?front:field).includes(a))continue;
      const skipped=cannotAct(a,rand);
      let dealt=0;
      if(!skipped){
        if(a.mon.enemy){
          const v=pick(field,rand);
          dealt=hit(a,v,a.mon.options[v.index].incoming,group.power,rand);
        }else{
          const v=target(a,front,rand);
          dealt=hit(a,v,v.mon.options[a.index].out,1,rand);
        }
      }
      if(alive(a)&&front.some(alive)&&field.some(alive))residual(a);
      if(dealt||a.status==='burn'||a.status==='poison')calm=0;
      if(model.boss&&!a.mon.enemy&&dealt&&alive(front[0])){
        const victims=field.filter(alive);
        if(victims.length)retaliate(front[0],victims,group,model,rand);
      }
      if(!front.every(alive)||!field.every(alive)){
        front=enemies.filter(alive).slice(0,Math.min(max,3));
        if(front.length)field=selectTeam(side,front,max,field);
      }
    }
    for(const f of front)if(f.lock>0)f.lock--;
  }
  return {turns,loss:front[0]};
}
export function fight(model,rand){
  const side=model.allies.map(fresh);
  let turns=0,stage=0,cleared=0,failure,stop;
  // Seeded battle entry also assigns opponent UIDs before the turn queue.
  if(model.zone||model.mode==='chapterRaid')rand();
  if(model.mode==='roam'){rand();rand();}
  for(const group of model.groups){
    if(group.heal){
      for(const a of side){
        a.hp=a.mon.max;a.status='';a.age=0;
      }
    }
    if(!group.team.length){stage++;continue;}
    for(const a of side){a.confusion=0;a.resist=0;}
    if(model.mode==='league'||model.mode==='candy'){
      for(let i=0;i<group.team.length;i++)rand();
    }
    // Underground shuffles the team before each encounter. This breaks ties in auto-switch scores.
    const lineup=model.mode==='underground'?[...side]:side;
    if(lineup!==side){
      for(let i=lineup.length-1;i>0;i--){
        const j=Math.floor(rand()*(i+1));
        [lineup[i],lineup[j]]=[lineup[j],lineup[i]];
      }
    }
    const result=battle(group,model,lineup,rand);
    turns+=result.turns;
    if(result.loss){
      stop=result.loss.mon.index;
      failure=group.floor?'#'+group.floor:String(result.loss.mon.id);
      cleared+=stop-group.offset;
      break;
    }
    cleared+=group.team.length;
    if(group.end)stage++;
  }
  return {win:failure==null,turns,damage:side.map(a=>a.damage),alive:side.map(alive),stage,cleared,failure,stop};
}
