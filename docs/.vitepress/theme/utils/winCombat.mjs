import standardRules from '../../data/win-rules.json' with {type:'json'};
import {statsOf,towerOrder} from './winStats.mjs';
import {powerFactor,liveAttack,cureOnHit} from './winCombatPower.mjs';
import {wildRoute} from './eliteWild.mjs';

export const {unit,prepareGroups,undergroundMatchups,climbGroups,best,finisher,turnQueue,matchupRating,selectFace,boundaryResult,fight}=createCombat(standardRules);

// Count the living front line only for rules that opt in. Older tables use
// the number brought into the fight, even after a knockout.
export function rageGain(db,brought,active){
  if(!db.rageTeam)return 1;
  const count=db.battle?.activeRage?active:brought;
  return db.size/Math.max(1,Math.min(db.size,count));
}

// Bind one immutable ruleset per engine, including its matchup caches.
export function createCombat(db){
// Keep the hot move reads monomorphic, including status and multi-hit moves.
const moves=Object.fromEntries(Object.entries(db.moves).map(([key,m])=>[key,{
  key,type:m.type,cat:m.cat,power:m.power,accuracy:m.accuracy,hits:m.hits,perHit:m.perHit,
  effect:m.effect,chance:m.chance,blacklisted:m.blacklisted,typeless:false,
  hpRule:db.powerHp?.[key],condition:db.powerIf?.[key],accuracyPct:m.accuracyPct,burn:db.statusFx.STAT.burn[1]
}]));
const fallback={...moves.struggle,typeless:true};
const immunity=Object.fromEntries(Object.entries(db.immunity).map(([effect,ids])=>[effect,new Set(ids)]));
function unit(m,tier,boost,scale=1,enemy=false){
  const {id,level}=m;
  const {types,learn}=db.stats[id];
  const stats=statsOf(m,tier,enemy,db);
  const max=m.hp??Math.floor(stats.hp*Math.min(db.maxHpScale,1+db.levelScale*level/100)*boost*scale);
  // Ditto keeps its own HP, speed and defenses. Only the attacking form changes per target.
  const transform=id===132?other=>unit({...m,id:other},tier,boost,scale,enemy):undefined;
  let usable=learn.filter(([lv])=>lv<=level).map(([,key])=>moves[key]).filter(m=>m&&!m.blacklisted);
  if(m.ban?.length){
    const enabled=usable.filter(move=>!m.ban.includes(move.key));
    if(enabled.some(move=>move.power>0))usable=enabled;
  }
  const result={id,level,types,stats,max,enemy,transform,moves:usable};
  // Each available plate has its own stats, taste and move bans. The caller
  // supplies the resolved same-color candidates in native inventory order.
  if(!enemy&&db.arceus?.ids.includes(id)&&m.arceusFaces?.length){
    result.faces=[...m.arceusFaces.map(face=>unit({...face,arceusR5:m.arceusR5},tier,boost,scale))];
  }
  return result;
}

const factor=(type,types)=>types.reduce((f,t)=>f*(db.chart[type]?.[t]??1),1);
function choices(a,b,weather,night,tower,fixedScale,orderedAttack){
  const original=a;
  if(a.transform&&b.id!==a.id)a=a.transform(b.id);
  const damage=[],effects=[];
  let variableHp=false;
  const level=2*a.level/5+2,base=level/50;
  const gap=db.levelGap**(a.level-b.level);
  for(let i=0;i<=a.moves.length;i++){
    const move=i===a.moves.length?fallback:a.moves[i];
    if(move===fallback&&damage.length)break;
    const eff=move.typeless?1:factor(move.type,b.types);
    if(!eff)continue;
    if(!move.power){
      if(a===original&&move.effect&&!immunity[move.effect]?.has(b.id))effects.push(move);
      continue;
    }
    const stab=!move.typeless&&a.types.includes(move.type);
    const climate=move.typeless?1:(weather[move.type]??1)*(night?db.night[move.type]??1:1);
    const boost=eff*(stab?1.5:1)*climate;
    const physical=move.cat==='phys';
    const slope=base*(physical?a.stats.atk/b.stats.def:a.stats.spa/b.stats.spd);
    const option={move,eff,stab,slope,physical,score:(slope*move.power+2)*boost*move.accuracy,boost,climate,mult:boost*gap};
    if(move.hpRule||move.condition?.half)variableHp=true;
    if(db.powerHp||orderedAttack){
      option.ordered=db.powerHp?liveAttack(a,b,option,gap,db.statusFx.STAT):orderedAttack(a,b,option,gap);
      option.score=option.ordered.score();
    }
    damage.push(option);
  }
  const main=damage.reduce((a,b)=>b.score>a.score?b:a);
  // At large level gaps even the best incoming attack can round down to zero.
  // Rate a hit at a minimum of one HP before weighting by accuracy.
  // Switching uses the game's damage order. Factoring out a slope can turn
  // an exact integer into the preceding float just before the floor.
  const atk=main.physical?a.stats.atk:a.stats.spa,def=main.physical?b.stats.def:b.stats.spd;
  // Auto-switch strips HP and status from both combatants.
  const power=main.move.power*powerFactor(main.move);
  const raw=level*power*atk/def/50+2;
  const hit=Math.floor(raw*((main.stab?1.5:1)*main.climate)*main.eff*gap*0.925);
  const expected=main.ordered?Math.max(1,hit)*(main.move.accuracyPct??main.move.accuracy*100)/100:
    (tower||db.battle?Math.max(1,hit):hit)*main.move.accuracy;
  const turns=db.battle&&!expected?1000:Math.max(1,b.max/Math.max(0.001,expected));
  // A Box underground matchup is reused across thousands of trips. With
  // no status modifiers the guaranteed damage and tie order are constant.
  let finishers;
  if(fixedScale!==undefined&&!variableHp&&!(db.powerHp&&main.move.typeless)){
    finishers=damage.slice().sort((x,y)=>y.move.accuracy-x.move.accuracy||y.move.power-x.move.power);
    let kept=0,threshold=-Infinity;
    for(const x of finishers){
      const power=x.move.hits==='2-5'?2*x.move.perHit:x.move.power;
      const raw=x.ordered?x.ordered.hit(power,'','',1,.85):Math.max(1,Math.floor((x.slope*power+2)*x.mult*0.85));
      const minimum=db.powerHp?Math.max(1,Math.round(raw*fixedScale)):Math.round(raw*fixedScale);
      // An earlier move covers every HP value this one could finish.
      if(minimum<=threshold)continue;
      x.minimum=threshold=minimum;
      finishers[kept++]=x;
    }
    finishers.length=kept;
  }
  return {damage,effects,main,turns,finishers,variableHp,userMax:a.max};
}
// Ranks 0..5, levels up to 100 and six-digit IDs fit exactly in this key.
// Floors with fractional stat multipliers keep their full value.
function opponentKey(m){
  return m.statMult===1||m.statMult===2
    ?((m.statMult*101+m.level)*6+m.rank)*1000000+m.id:[m.id,m.level,m.rank,m.statMult].join('/');
}
function prepareGroup(group,model,offset,matchups){
  const {allies,tier,zone,boss,condition:q}=model;
  const weather=group.damage??model.weatherDamage??db.weather[group.weather??model.weather]??{};
  const gym=group.kind==='gym',power=group.power??1;
  const multiplier=gym?db.gymScale*power*Math.max(1,db.size/group.team.length)**db.gymExp:1;
  group.power=(gym?db.gymDamage:db.enemyDamage[group.kind])*power;
  group.offset=offset;
  group.monsters=group.team.map((m,i)=>{
    const key=matchups&&opponentKey(m);
    const cached=matchups?.get(key);
    if(cached)return model.undergroundBatch||cached.index===offset+i?cached:{...cached,index:offset+i};
    const scale=boss?(1+db.perAlly*(db.size-1))*m.hpPower:multiplier;
    const mon=unit(m,0,zone?1:db.hpBoost,scale,true);
    mon.index=offset+i;
    // A legacy event has six static slots but no rageMax or boss status rules.
    mon.boss=boss&&model.mode!=='event';
    mon.elite=tier;
    const matchup=a=>{
      const night=group.night??model.night??q.night;
      const out=choices(a,mon,weather,night,model.tower,model.undergroundBatch?1:undefined,model.orderedAttack);
      const incoming=choices(mon,a,weather,night,model.tower,model.undergroundBatch?group.power:undefined,model.orderedAttack);
      // These trainer fights never use the boss counter or burst tables.
      if(model.undergroundBatch)return {out,incoming,value:Math.log2(incoming.turns/out.turns)};
      const pool=incoming.damage.filter(x=>!x.move.typeless);
      const stab=pool.filter((x,i)=>x.stab&&pool.findIndex(v=>v.move.key===x.move.key)===i).sort((a,b)=>a.move.power-b.move.power);
      const other=pool.filter(x=>x!==incoming.main).sort((a,b)=>Number(a.stab)-Number(b.stab)||a.move.power-b.move.power);
      const counter=pool.find(x=>x.move.key===model.counter)||
        (zone&&!model.counter&&stab.length?stab[(stab.length-1)>>1]:other[0]??incoming.main);
      return {out,incoming,counter,burst:pool.find(x=>x.move.key===model.burst),value:Math.log2(incoming.turns/out.turns)};
    };
    // Only compute pairs that actually enter the rotating six, even with a full Box.
    if(model.tower||allies.some(a=>a.faces)){
      const cache=new Map();
      mon.options=model.tower?[]:allies.map(matchup);
      mon.against=a=>{
        if(!cache.has(a))cache.set(a,matchup(a));
        return cache.get(a);
      };
    }else mon.options=allies.map(matchup);
    matchups?.set(key,mon);
    return mon;
  });
}

function prepareGroups(model,matchups){
  // Only underground variants repeat identical enemies with the same rules.
  // Their options hold both outgoing and incoming scores in ally index order.
  let scoped;
  if(matchups&&model.mode==='underground'){
    const q=model.condition;
    const key=JSON.stringify([db.build,q.target,q.night,q.autoSwitch,q.team]);
    if(!matchups.has(key))matchups.set(key,new Map());
    scoped=matchups.get(key);
  }
  const foes=[];
  for(const group of model.groups){
    prepareGroup(group,model,foes.length,scoped);
    foes.push(...group.monsters);
  }
  return {foes,pairs:foes.map(m=>m.options)};
}

// One formation per physical slot. Larger caves can exceed 8K distinct
// opponents. At the cap, evaluate new pairs normally without retaining them.
class FormationTable extends Map {
  set(key,mon){
    if(this.size<12288)super.set(key,mon);
    return this;
  }
}
// The key includes the ordered, fully resolved team, effective settings and
// rules. Seeds change routes, never the static move options of a given pair.
function undergroundMatchups(){
  let key,table;
  return model=>{
    const {seed,runs,perSeed,...condition}=model.condition;
    const next=JSON.stringify([db.version,db.build,model.weather,model.weatherDamage,condition]);
    if(next!==key){key=next;table=new FormationTable();}
    return table;
  };
}

// Draw only the floors that are reached. Fixed weekly/daily encounters can
// reuse the same prepared groups, but underground routes change on every run.
function climbGroups(model,formation){
  const random=model.mode==='underground';
  if(random&&formation)model.undergroundBatch=true;
  const matchups=random?(formation?.(model)??new Map()):undefined;
  const fixed=random?null:[...model.floors(0)];
  return function* (trial){
    let offset=0;
    for(const group of fixed??model.floors(trial)){
      // The underground generator yields exactly one trainer per encounter.
      // Keep offsets on the encounter, never on the shared opponent.
      const known=model.undergroundBatch&&matchups.get(opponentKey(group.team[0]));
      if(known){
        group.power=db.enemyDamage.trainer;
        group.offset=offset;
        group.monsters=[known];
      }else if(!group.monsters)prepareGroup(group,model,offset,matchups);
      offset+=group.team.length;
      yield group;
    }
  };
}

function fresh(mon,index){
  return {mon,index,faces:mon.faces&&[mon,...mon.faces],hp:mon.max,damage:0,miss:false,status:'',age:0,cap:0,sleep:0,confusion:0,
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
function skippedBy(a,rand){
  if(a.status==='sleep'||a.status==='freeze'){
    const limited=a.mon.boss&&a.age>=Math.min(db.bossStatus.LOCK_MAX,a.cap);
    if(!limited&&(a.status==='sleep'?a.age<a.sleep:rand()>=db.thaw)){a.age++;return a.status;}
    unlock(a);
  }else if(a.status==='paralysis'){
    a.age++;
    if(rand()<db.fullPara)return a.status;
  }
  if(a.confusion>0&&--a.confusion>0&&rand()<db.confusion){
    const {level,stats}=a.mon;
    const loss=Math.max(1,Math.floor((2*level/5+2)*40*stats.atk/stats.def/50+2));
    a.hp-=loss;
    // The native meter assigns status damage to the last poison/burn source.
    if(a.mon.enemy&&a.source)a.source.damage+=loss;
    return 'confusion';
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
  return true;
}
function mod(physical,a,b){
  const up=physical?a.status==='burn':a.status==='poison';
  const down=physical?b.status==='sleep':b.status==='freeze';
  return (up?0.75:1)/(down?0.75:1);
}
// Adventure.jt applies status multipliers to stats, before adding the flat 2.
function moveScore(x,a,b){
  if(x.ordered)return x.ordered.score(a.status,b.status,a,b);
  return (x.slope*x.move.power*mod(x.physical,a,b)+2)*x.boost*x.move.accuracy;
}
function best(opts,a,b){
  if(!opts.variableHp&&!a.status&&!b.status)return opts.main;
  let score=0,selected=opts.main;
  for(const x of opts.damage){
    const s=moveScore(x,a,b);
    if(s>score){score=s;selected=x;}
  }
  return selected;
}
function finisher(opts,a,v,scale){
  if(opts.finishers&&!a.status&&!v.status){
    const list=opts.finishers;
    if(list[list.length-1].minimum<v.hp)return;
    for(let i=0;i<list.length;i++)if(list[i].minimum>=v.hp)return list[i];
    return;
  }
  let selected;
  for(const x of opts.damage){
    const m=x.move;
    if(m.typeless&&db.powerHp)continue;
    const power=(m.hits==='2-5'?2*m.perHit:m.power)*powerFactor(m,a,v,false,opts.userMax);
    const min=x.ordered?x.ordered.hit(power,a.status,v.status,1,0.85):
      Math.max(1,Math.floor((x.slope*mod(x.physical,a,v)*power+2)*x.mult*0.85));
    if((db.powerHp?Math.max(1,Math.round(min*scale)):Math.round(min*scale))<v.hp)continue;
    if(!selected||m.accuracy>selected.move.accuracy||
      m.accuracy===selected.move.accuracy&&m.power>selected.move.power)selected=x;
  }
  return selected;
}
function hit(a,v,opts,scale,rand,forced,review,onStatus,spread=false){
  let attack=forced??finisher(opts,a,v,scale);
  if(!attack){
    attack=best(opts,a,v);
    const status=opts.effects.length&&opts.effects.findLast(m=>available(v,m.effect));
    if(status&&(rand()<db.statusChance||attack.move.typeless)){
      a.trace?.(a,v,status,0);
      if(rand()<status.chance*statusChance(v,status.effect)){
        inflict(v,status.effect,a,rand);
        onStatus?.();
      }
      return 0;
    }
  }
  const {move,slope,mult,physical}=attack;
  if((spread||!a.miss)&&(db.powerHp?rand()*100>move.accuracyPct:rand()>move.accuracy)){
    if(review&&!a.mon.enemy)review.misses++;
    if(!spread)a.miss=true;
    a.trace?.(a,v,move,0);
    return 0;
  }
  if(!spread)a.miss=false;
  const hits=move.hits;
  let count=Array.isArray(hits)?hits.length:hits||1;
  if(hits==='2-5'){
    let roll=rand();count=2;
    while(count<5&&(roll-=db.hitOdds[count-2])>0)count++;
  }
  let amount=0;
  const base=slope*mod(physical,a,v);
  for(let i=0;i<count;i++){
    const power=(Array.isArray(hits)?hits[i]:hits?move.perHit:move.power)*powerFactor(move,a,v,false,opts.userMax);
    const crit=rand()<db.crit?db.critMult:1;
    const roll=0.85+0.15*rand();
    const raw=attack.ordered?attack.ordered.hit(power,a.status,v.status,crit,roll):
      Math.max(1,Math.floor((base*power+2)*mult*crit*roll));
    if(amount<v.hp){
      if(review&&crit>1)review[a.mon.enemy?'foeCrits':'allyCrits']++;
      amount+=Math.max(1,Math.round(raw*scale));
      // In doubles the first surviving opponent need not have dealt the final hit.
      if(review&&a.mon.enemy&&amount>=v.hp)review.finish={
        cause:'attack',id:a.mon.id,victim:v.mon.id,type:move.typeless?null:move.type,
        effective:attack.eff>1,critical:crit>1
      };
    }
  }
  // The in-game damage meter credits the full last hit, including overkill.
  a.damage+=amount;
  v.hp-=amount;
  if(cureOnHit(move,v,amount)==='sleep'&&v.mon.boss)v.lock=db.bossStatus.LOCK_CD+1;
  a.trace?.(a,v,move,amount);
  if((!forced||spread)&&v.hp>0){
    if(v.status==='freeze'&&move.type==='fire')unlock(v);
    const effect=move.effect==='tri'?['burn','paralysis','freeze'][Math.floor(rand()*3)]:move.effect;
    if(effect&&rand()<move.chance*statusChance(v,effect)&&available(v,effect))inflict(v,effect,a,rand);
  }
  return amount;
}
const pick=(list,rand)=>list[Math.floor(rand()*list.length)];
const alive=m=>m.hp>0;
const speed=a=>a.mon.stats.spe*(a.status==='paralysis'?0.25:1);
// Match the short battle queues observed in Chrome 159 (game 0.6.292).
// Scan back from the tail. Each tied neighbour gets one roll, so detecting
// a sorted run cannot give one side a second chance against the same foe.
function turnQueue(field,front,rand,trial){
  const queue=[...field,...front];
  // Use the running engine's own short-array sort for paired native runs.
  // The order of equal-speed comparisons depends on the JS runtime.
  if(trial?.native){
    queue.sort((a,b)=>speed(b)-speed(a)||rand()-0.5);
    for(let i=2;i<queue.length;i++)if(speed(queue[i])===speed(queue[i-2]))trial.multi=true;
    return queue;
  }
  // Binary insertion is the other observed browser order. Only explicit
  // paired replays use it. A single tied pair still gets exactly one roll.
  if(trial?.binary){
    for(let i=1;i<queue.length;i++){
      const next=queue[i],spe=speed(next);
      let lo=0,hi=i;
      while(lo<hi){
        const mid=(lo+hi)>>1;
        if((speed(queue[mid])-spe||rand()-0.5)<0)hi=mid;
        else lo=mid+1;
      }
      for(let j=i;j>lo;j--)queue[j]=queue[j-1];
      queue[lo]=next;
    }
    for(let i=2;i<queue.length;i++)if(speed(queue[i])===speed(queue[i-2]))trial.multi=true;
    return queue;
  }
  for(let i=1;i<queue.length;i++){
    const next=queue[i],spe=speed(next);
    let j=i;
    while(j>0){
      const prev=queue[j-1],other=speed(prev);
      if(other>spe)break;
      if(other===spe){
        // The prefix is sorted. Detect a third active member on the first
        // equal comparison, even when this roll immediately stops insertion.
        if(trial&&j>1&&speed(queue[j-2])===spe)trial.multi=true;
        if(rand()>=0.5)break;
      }
      queue[j--]=prev;
    }
    queue[j]=next;
  }
  return queue;
}
function matchupRating(options,multiple){
  if(!multiple||options.length<2)return options.reduce((n,x)=>n+x.value,0)/options.length;
  let incoming=0,out=0,weak=0;
  for(const pair of options){
    incoming+=1/pair.incoming.turns;
    out=Math.max(out,1/pair.out.turns);
    weak=Math.max(weak,pair.incoming.main.eff);
  }
  return Math.log2(out/incoming)-(weak>=4?1.5:weak>=2?0.5:0);
}
function strongest(side,options){
  let best,score=-Infinity;
  for(const member of side){
    if(!alive(member))continue;
    const value=options[member.index].value;
    if(value>score){best=member;score=value;}
  }
  return best;
}
// A native face switch keeps the road slot, transfers status and preserves
// the fraction of HP. The incumbent alone gets a 0.05 tie preference.
function selectFace(member,enemies,multiple){
  const previous=member.mon;
  const score=face=>matchupRating(enemies.map(e=>e.mon.against(face)),multiple);
  let chosen=previous,rating=score(previous)+.05;
  for(const face of member.faces){
    if(face===previous)continue;
    const next=score(face);
    if(next>rating){chosen=face;rating=next;}
  }
  if(chosen!==previous){
    member.hp=Math.max(1,Math.round(chosen.max*(member.hp/previous.max)));
    member.mon=chosen;
  }
  for(const e of enemies)e.mon.options[member.index]=e.mon.against(chosen);
}

function selectTeam(side,enemies,slots,current,model){
  if(!model.tower&&model.mode!=='candy'){
    for(const m of side)if(m.faces&&alive(m))selectFace(m,enemies,!model.horde);
  }
  // Underground always brings one fighter against one opponent. The
  // dispatch shuffles side before each encounter. Keep that order on ties.
  if(model.undergroundBatch){
    const best=strongest(side,enemies[0].mon.options);
    return best?[best]:[];
  }
  const {tower}=model;
  if(tower){
    for(const m of side){
      if(m.forms){
        const score=mon=>enemies.reduce((n,e)=>n+e.mon.against(mon).value,0)/enemies.length;
        let best=score(m.mon)+0.05;
        for(const form of m.forms){
          const value=score(form);
          if(value>best){m.mon=form;best=value;}
        }
      }
      for(const e of enemies)e.mon.options[m.index]=e.mon.against(m.mon);
    }
  }
  const team=side.filter(alive);
  const rate=m=>{
    const options=enemies.map(e=>e.mon.options[m.index]);
    return matchupRating(options,db.battle?.jointSwitch&&!model.horde)+(current.includes(m)?0.1:0);
  };
  if((tower??model.condition).autoSwitch!==false){
    for(const m of team)m.rating=rate(m);
    team.sort((a,b)=>b.rating-a.rating);
  }
  const next=team.slice(0,slots);
  return keepSlots(current,next);
}
function keepSlots(current,next){
  if(!current.length)return next;
  const additions=next.filter(a=>!current.includes(a));
  return current.map(a=>next.includes(a)?a:additions.shift()).filter(Boolean);
}
function target(a,enemies,rand){
  let key=-1,selected;
  for(const foe of enemies){
    const x=best(foe.mon.options[a.index].out,a,foe);
    const value=x.move.power*powerFactor(x.move,a,foe)*x.eff/foe.hp*(0.95+rand()*0.1);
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
      // The native party-wide sum applies accuracy before effectiveness.
      // A one-ulp change can break a tie that should follow learn order.
      const {physical,move}=x;
      const source=foe.mon.stats,target=a.mon.stats;
      const atk=(physical?source.atk:source.spa)*(foe.status===(physical?'burn':'poison')?0.75:1);
      const def=(physical?target.def:target.spd)*(a.status===(physical?'sleep':'freeze')?0.75:1);
      const weight=move.accuracy*(x.stab?1.5:1)*x.climate;
      const amount=db.powerHp?x.ordered.score(foe.status,a.status,foe,a):
        ((2*foe.mon.level/5+2)*move.power*atk/Math.max(1,def)/50+2)*weight*x.eff;
      scores.set(x.move.key,(scores.get(x.move.key)??0)+amount);
    }
  }
  let value=0,choice;
  for(const m of foe.mon.moves){
    if(scores.get(m.key)>value){value=scores.get(m.key);choice=m.key;}
  }
  return choice;
}
// Legacy static events use Adventure.xr, not a rage burst. One group
// choice splits the attack over live targets with independent accuracy rolls.
function eventAttack(foe,field,power,rand,review){
  const options=foe.mon.options;
  const effect=options[field[0].index].incoming.effects.some(m=>available(field[0],m.effect));
  if(effect&&rand()<db.statusChance)return;
  const key=groupMove(foe,field);
  if(!key)return;
  let dealt=0;
  for(const v of field){
    const opts=options[v.index].incoming,x=opts.damage.find(x=>x.move.key===key);
    if(x)dealt+=hit(foe,v,opts,power/field.length,rand,x,review,undefined,true);
    else rand(); // the accuracy check precedes immunity
  }
  return dealt;
}
function retaliate(foe,field,group,model,rand){
  if(foe.status==='freeze'||foe.status==='sleep'||foe.status==='paralysis'&&rand()<db.bossStatus.PARA_BLOCK)return;
  // field has already been filtered for living targets after residual damage.
  foe.rage+=rageGain(db,model.allies.length,field.length);
  const burst=foe.rage>=db.rage-1e-9;
  if(burst)foe.rage=0;
  const raw=group.power/(db.enemyDamage[group.kind]??1);
  const victims=burst?field:[pick(field,rand)];
  const burstKey=burst&&!model.burst?groupMove(foe,field):undefined;
  for(const victim of victims){
    const p=foe.mon.options[victim.index];
    const attack=!burst?p.counter:burstKey?
      p.incoming.damage.find(x=>x.move.key===burstKey):p.burst??best(p.incoming,foe,victim);
    if(attack)hit(foe,victim,p.incoming,raw*(burst?db.burst:db.counter),rand,attack);
    else{
      const move=moves[burstKey];
      foe.miss=!foe.miss&&(db.powerHp?rand()*100>move.accuracyPct:rand()>move.accuracy);
      foe.trace?.(foe,victim,moves[burstKey],0);
    }
  }
}
// The same array is used by battle() through each knockout and refill.
function rotation(model,side){
  const ready=[];
  return floor=>{
    ready.length=0;
    for(const {index,forms} of towerOrder(model.tower,floor)){
      const m=side[index];
      if(!alive(m))continue;
      m.forms=forms;
      m.ready=true;
      ready.push(m);
      if(ready.length===db.size)break;
    }
    return ready;
  };
}
// Tower.team() and CandyRun.team() return the surviving line-up. The game
// scales its maximum HP up to six slots before the strict comparison.
function boundaryResult(mode,tier,side,enemies){
  const climb=mode==='tower'||mode==='candy';
  const ratio=(team,size=team.length)=>{
    const max=team.reduce((s,a)=>s+a.mon.max,0);
    const hp=team.reduce((s,a)=>s+Math.max(0,a.hp),0);
    return hp/(max*Math.max(size,team.length)/Math.max(1,team.length)||1);
  };
  if(!tier&&ratio(climb?side.filter(alive):side,climb?db.size:0)>ratio(enemies))return 'victory';
  // Only an Underground escape advances the simulated route. A normal
  // wild escape remains a failed attempt with no catch roll.
  return mode==='underground'?'fled':'defeat';
}
// Box dispatches have one active ally and one enemy. Keep the same rolls
// and status handling as battle(), without constructing a queue per turn.
function undergroundDuel(group,model,side,rand){
  const foe=fresh(group.monsters[0],0),options=foe.mon.options;
  let ally=strongest(side,options),turns=0,steps=1,calm=0;
  while(ally){
    if(turns>=db.rounds+1||calm>=db.stall){
      const ruling=boundaryResult(model.mode,model.tier,side,[foe]);
      if(ruling==='fled')return {turns,steps:steps+1,exited:true,knockouts:0};
      return {turns,steps:steps+1,loss:null,directDefeat:false};
    }
    if(turns>0)calm++;
    turns++;
    const actor=ally,diff=speed(actor)-speed(foe);
    const enemyFirst=diff<0||diff===0&&rand()<0.5;
    for(let i=0;i<2;i++){
      const incoming=enemyFirst===(i===0);
      // A replacement does not inherit the fainted member's pending move.
      if(!incoming&&actor!==ally)break;
      const a=incoming?foe:actor;
      steps++;
      let dealt=0;
      if(!skippedBy(a,rand)){
        rand(); // Enemy target or friendly targeting jitter, even for one target.
        const pair=options[ally.index];
        dealt=incoming?hit(foe,ally,pair.incoming,group.power,rand):hit(ally,foe,pair.out,1,rand);
      }
      if(a.status&&alive(a)&&(incoming?alive(ally)||side.some(alive):alive(foe)))residual(a);
      if(dealt||a.status==='burn'||a.status==='poison')calm=0;
      if(!alive(foe))return {turns,steps};
      if(!alive(ally)){
        ally=strongest(side,options);
        if(!ally)return {turns,loss:foe,steps};
        steps++;
      }
    }
  }
  return {turns,loss:foe,steps};
}
function battle(group,model,side,rand,review,rotate){
  const single=model.undergroundBatch;
  const enemies=group.monsters.map(fresh);
  if(group.asleep)inflict(enemies[0],'sleep',null,rand);
  if(model.trace)for(const m of enemies)m.trace=model.trace;
  const max=group.kind==='static'||model.boss?db.size:group.slots??(
    group.kind==='trainer'&&enemies.length>=3&&db.triple.REGIONS.includes(group.region)&&rand()<db.triple.CHANCE?3:
    group.kind==='trainer'&&enemies.length>=2&&rand()<db.double?2:1);
  let front=enemies.slice(0,Math.min(max,3)),field=selectTeam(side,front,max,[],model);
  model.entry?.(field,front,side);
  model.order?.(field,front);
  if(review)Object.assign(review,{slots:max,enemies});
  // One Adventure.step opens a boss battle. Live queue entries each use
  // one more step, including status skips. Counters and throws are inline.
  let steps=1;
  let turns=0,calm=0;
  // The opening queue precedes the first turn and calm counter increment.
  const limit=db.rounds+1;
  const onStatus=rotate?()=>{calm=0;}:undefined;
  while(field.length&&front.length){
    if(turns>=limit||calm>=db.stall){
      const ruling=boundaryResult(model.mode,model.tier,side,enemies);
      if(review)review.finish={cause:turns>=limit?'limit':'stall'};
      if(ruling==='fled')return {turns,steps:steps+1,exited:true,knockouts:enemies.filter(m=>!alive(m)).length};
      // The limit check takes its own step. Ranked timeouts reset the zone
      // immediately, unlike a static wipe followed by zoneLoop.
      return {turns,loss:ruling==='defeat'?front[0]:null,steps:steps+1,directDefeat:!!model.tier&&ruling==='defeat'};
    }
    if(turns)calm++;
    turns++;
    // Exactly one opponent, with the same tie draw as linear insertion.
    let queue;
    if(single){
      const a=field[0],b=front[0],diff=speed(a)-speed(b);
      queue=diff<0||diff===0&&rand()<0.5?[b,a]:[a,b];
    }else queue=turnQueue(field,front,rand,model.turnTrial);
    for(const a of queue){
      if(!field.length||!front.length)break;
      if(!a||!alive(a)||!(a.mon.enemy?front:field).includes(a))continue;
      steps++;
      const hp=a.hp;
      const skipped=skippedBy(a,rand);
      if(rotate&&a.hp<hp)calm=0;
      if(skipped&&review&&!a.mon.enemy){
        const {missedActions}=review;
        missedActions[skipped]=(missedActions[skipped]??0)+1;
        if(!alive(a))review.finish={cause:skipped,victim:a.mon.id};
      }
      let dealt=0;
      if(!skipped){
        if(a.mon.enemy){
          const spread=model.mode==='event'&&field.length>1?eventAttack(a,field,group.power,rand,review):undefined;
          if(spread!==undefined)dealt=spread;
          else{
            const v=pick(field,rand);
            dealt=hit(a,v,a.mon.options[v.index].incoming,group.power,rand,undefined,review,onStatus);
          }
        }else{
          // Target scoring consumes one draw even for the only legal foe.
          if(single)rand();
          const v=single?front[0]:target(a,front,rand);
          dealt=hit(a,v,v.mon.options[a.index].out,1,rand,undefined,review,onStatus);
        }
      }
      // Knockouts still tick status damage while the opposing team has reserves.
      if(rotate&&a.mon.enemy&&!field.every(alive))rotate(group.floor);
      if(alive(a)&&(a.mon.enemy?side:enemies).some(alive)){
        const status=a.status;
        if(residual(a)&&rotate)calm=0;
        if(review&&!a.mon.enemy&&!alive(a))review.finish={cause:status,victim:a.mon.id};
      }
      if(dealt||!rotate&&(a.status==='burn'||a.status==='poison'))calm=0;
      if(!a.mon.enemy&&dealt&&front[0].mon.boss&&alive(front[0])){
        const victims=field.filter(alive);
        if(victims.length)retaliate(front[0],victims,group,model,rand);
      }
      if(single){
        if(!alive(front[0]))return {turns,steps};
        if(!alive(field[0])){
          field=selectTeam(side,front,max,field,model);
          if(field.length)steps++; // Adventure.step emits send before the next action
          if(field.length)model.order?.(field,front);
        }
        continue;
      }
      if(!front.every(alive)||!field.every(alive)){
        const opponents=enemies.filter(alive).slice(0,Math.min(max,3));
        const refill=rotate||model.mode==='candy'||db.battle;
        front=refill?keepSlots(front,opponents):opponents;
        if(rotate)rotate(group.floor);
        if(front.length){
          const next=selectTeam(side,front,max,field,model);
          if(refill)for(const m of field)if(!next.includes(m)){
            m.confusion=0;
            // Switching out cancels the pending action even if this member
            // returns later in the same round after another knockout.
            const pending=queue.indexOf(m);
            if(pending>=0)queue[pending]=null;
          }
          field=next;
          // Wild replacements use a separate send tick. A boss already fields all survivors.
          if(field.length&&(model.mode==='underground'||model.condition.zoneApproach&&group.kind==='wild'))steps++;
          if(field.length)model.order?.(field,front);
        }
      }
    }
    for(const f of front)if(f.lock>0)f.lock--;
  }
  return {turns,loss:front[0],steps};
}
// Use the same combatants across the approach and the boss. Each encounter
// selects a fresh field; HP and persistent effects follow the physical slot.
function approach(model,side,rand){
  if(!model.approach){
    const wild={...model,boss:false,groups:[]};
    model.approach={wild,...wildRoute(model.condition,group=>{
      prepareGroup(group,wild,0);
      return group;
    })};
  }
  const {wild,count,next}=model.approach;
  wild.entry=model.entry;
  wild.trace=model.trace;
  wild.order=model.order;
  let steps=0;
  for(let i=0;i<count;i++){
    for(const a of side){a.confusion=0;a.resist=0;a.miss=false;}
    const result=battle(next(rand),wild,side,rand);
    for(const a of side)if(a.hp<0)a.hp=0;
    steps+=result.steps;
    if(result.loss)return {steps,loss:result.loss};
  }
  for(const a of side){a.damage=0;a.miss=false;}
  return {steps};
}
function fight(model,rand,groups=model.groups,observe){
  const side=model.allies.map(fresh);
  // Tower rotation can bring in a reserve after the floor has opened.
  if(model.trace)for(const m of side)m.trace=model.trace;
  if(db.battle&&!model.condition.tieRule)model.turnTrial??={native:true};
  const road=model.mode==='underground'&&db.battle?[...side]:null;
  const dispatch=road&&[...side];
  const under=road&&model.condition.underTiming?{underSteps:0,aliveAfter:[],clearSteps:[],lastClearSteps:0}:null;
  const rotate=model.tower&&rotation(model,side);
  let exits=0,bossExits=0;
  let turns=0,stage=0,cleared=0,failure,stop,guardId,levelStop;
  let timing;
  const path=model.condition.zoneApproach?approach(model,side,rand):null;
  if(path?.loss)return {win:false,beforeBoss:true,turns:0,steps:path.steps,stage:0,cleared:0,
    failure:String(path.loss.mon.id),damage:side.map(()=>0),alive:side.map(alive)};
  // Seeded battle entry also assigns opponent UIDs before the turn queue.
  if(model.boss&&model.mode!=='roam')rand();
  if(model.mode==='roam'){rand();rand();}
  for(const group of groups){
    if(group.heal){
      for(const a of side){
        a.hp=a.mon.max;a.status='';a.age=0;
      }
    }
    if(!group.team.length){stage++;continue;}
    const ready=rotate?rotate(group.floor):side;
    if(!ready.length){levelStop=group.floor;break;}
    for(const a of ready){a.confusion=0;a.resist=0;}
    // Tower draws at the opening node, CandyRun from the second node.
    if((rotate||model.mode==='candy'&&stage)&&group.names!==null){
      const first=Math.floor(rand()*group.names);
      if(group.names)while(Math.floor(rand()*group.names)===first){} // paired names must differ
    }
    if(model.mode==='league'||model.mode==='candy'||rotate){
      for(let i=0;i<group.team.length;i++)rand();
    }
    // Underground shuffles the team before each encounter. This breaks ties in auto-switch scores.
    const lineup=road??(model.mode==='underground'?[...side]:ready);
    if(lineup!==ready){
      // A dispatch shuffles both team and road, even on a healing node.
      // Only the cumulative road order is used for the next selection.
      for(let node=road?(group.camps??0):0;node>=0;node--){
        if(road)for(let i=dispatch.length-1;i>0;i--){
          const j=Math.floor(rand()*(i+1));
          [dispatch[i],dispatch[j]]=[dispatch[j],dispatch[i]];
        }
        for(let i=lineup.length-1;i>0;i--){
          const j=Math.floor(rand()*(i+1));
          [lineup[i],lineup[j]]=[lineup[j],lineup[i]];
        }
        // A camp restores road from the shuffled dispatch, including
        // consecutive random and guaranteed pre-guard camps.
        if(node)for(let i=0;i<lineup.length;i++)lineup[i]=dispatch[i];
      }
      if(road)rand(); // opponent UID
    }
    // Route statistics and climb replays observe battles without extra rolls.
    const review=observe&&{
      entryHp:ready.reduce((sum,a)=>sum+Math.max(0,a.hp),0),active:ready.filter(alive).length,
      fullHp:rotate?ready.reduce((sum,a)=>sum+a.mon.max,0):undefined,
      statuses:[...new Set(ready.filter(alive).map(a=>a.status).filter(Boolean))],
      missedActions:{},allyCrits:0,foeCrits:0,misses:0
    };
    if(observe&&model.undergroundBatch&&group.monsters[0].index!==group.offset)
      group.monsters[0]={...group.monsters[0],index:group.offset};
    const result=model.undergroundBatch&&!review&&!model.entry&&!model.order&&!model.trace&&!lineup.some(a=>a.faces)
      ?undergroundDuel(group,model,lineup,rand)
      :battle(group,model,lineup,rand,review,rotate);
    if(under){
      // A normal camp belongs to the floor just cleared. Both camps
      // before a guard belong to the guard's own floor.
      under.underSteps+=result.steps+(group.guard?group.camps:0);
      if(group.end&&!result.loss){
        if(group.campAfter)under.underSteps++;
        under.lastClearSteps=under.underSteps;
        under.clearSteps.push(under.underSteps);
        // Since 0.6.351 the sandbox resolves borrowed allies too. The next
        // wall uses everyone's rounded HP after any camp on this floor.
        under.aliveAfter.push(group.campAfter?side.length:
          side.reduce((n,m)=>n+Number(Math.round(m.hp/m.mon.max*100)>0),0));
      }
    }
    // The endgame badge enables a coin check after a trainer victory,
    // consuming a roll even when the configured chance is zero.
    if(road&&!result.loss&&!result.exited&&model.condition.casino!==false&&rand()<db.battle.trainerChance)rand();
    if(model.boss&&model.mode!=='raid'&&(model.catchRate||model.mode==='chapterRaid')){
      timing={steps:result.steps,directDefeat:!!result.directDefeat};
      if(path){timing.approachSteps=path.steps;timing.steps+=path.steps;}
    }
    observe?.(group,result,review);
    turns+=result.turns;
    if(result.loss){
      // Single-foe Box battles reuse the static matchup at different route offsets.
      stop=model.undergroundBatch?group.offset:result.loss.mon.index;
      failure=group.floor?'#'+group.floor:String(result.loss.mon.id);
      if(group.guard)guardId=result.loss.mon.id;
      cleared+=stop-group.offset;
      break;
    }
    if(result.exited){
      exits++;
      if(rotate&&group.names===null)bossExits++;
    }
    cleared+=result.knockouts??group.team.length;
    if(group.end)stage++;
  }
  return {...timing,...under,win:failure==null&&!levelStop,levelStop,ready:rotate?side.map(m=>!!m.ready):undefined,
    exits,...(rotate?{bossExits}:{}),turns,damage:side.map(a=>a.damage),alive:side.map(alive),stage,cleared,failure,stop,guardId};
}

return {unit,prepareGroups,undergroundMatchups,climbGroups,best,finisher,turnQueue,matchupRating,selectFace,boundaryResult,fight};
}
