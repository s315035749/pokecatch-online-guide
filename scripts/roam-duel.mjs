import assert from 'node:assert/strict';
import {createEngine} from '../../sim/core/engine.mjs';
import {tasteSteps} from './elite-frontier.mjs';
import {buildShinyDexReqs,normalizeBuildsShiny} from './shiny-dex-helper.mjs';

// This is an encounter-conditioned, local custom duel. It has no map,
// ownership or capture preconditions and never supplies a raid prerequisite.
export const firstSeed = id => 12000000 + id*5*1024 + 256;
export const stamp = (ids,builds) => JSON.stringify(ids.map((id,i)=>{
  const b=builds[i];return [id,b.r,b.t,!!b.s,b.sd??0,b.fixed??null];
}));
export function profile(g,spec){
  const {foeId:id,zoneId,region}=spec;
  assert(spec.kind==='roam' && spec.elite===0 && spec.chroma===0 && !spec.mcap && id===zoneId,'Expected ordinary roaming target');
  const {TEAM_SIZE,MAX_LEVEL,ENEMY_HP_PER_ALLY,LEGEND_ZONE,ROAMING}=g.CONFIG;
  assert.equal(TEAM_SIZE,6);
  assert(ROAMING.GROUPS.some(group=>group.ids.includes(id)&&group.regions.includes(region)),'Wrong target or region');
  const level=MAX_LEVEL;
  assert(level>=ROAMING.MIN_LEVEL);
  const hpMult=LEGEND_ZONE.ROAM_HP*(1+(TEAM_SIZE-1)*ENEMY_HP_PER_ALLY);
  const power=LEGEND_ZONE.ROAM_POWER,weather=ROAMING.WEATHER[id]??'clear';
  const hp=g.Game.maxHp({...g.Game.makeMon(id,level),foe:true,hpMult});
  assert(hp>0&&power>0&&Number.isFinite(hpMult));
  return {mode:'duel',id,region,level,slots:TEAM_SIZE,power,hpMult,hp,weather,time:spec.time??Date.UTC(2026,10,27,12)};
}
export function metrics(samples,p){
  assert.equal(samples.length,100,'Expected 100 trials');
  let wins=0,turns=0,steps=0,ko=0;
  for(const row of samples){
    assert.equal(row.length,5);
    const [w,t,s,k,hp]=row;
    assert((w===0||w===1)&&Number.isInteger(t)&&t>0&&Number.isInteger(s)&&s>=t,'Invalid turn or result');
    assert(Number.isInteger(k)&&k>=0&&k<=p.slots&&hp===p.hp,'Invalid casualties or HP');
    wins+=w;turns+=t;steps+=s;ko+=k;
  }
  return {wins,winRate:wins,bossHp:p.hp,avgTurns:+(turns/100).toFixed(1),avgSteps:steps/100,avgKo:+(ko/100).toFixed(2)};
}
export function play(engine,p,ids,seed){
  const {Game:G,Adventure:A}=engine.g;
  const b=A.state.battle, allies=G.activeTeam().slice();
  assert(b?.boss&&b.roam&&b.kind==='wild'&&b.power===p.power&&b.turn===0&&!b.queue?.length,'Not a fresh custom duel');
  assert.equal(b.enemies.length,1);
  const foe=b.enemies[0];
  assert(foe.id===p.id&&foe.level===p.level&&foe.hp===p.hp&&G.maxHp(foe)===p.hp,'Wrong opening opponent');
  assert.equal(allies.length,p.slots);
  assert.equal(new Set(allies).size,p.slots);
  assert.deepEqual(allies.map(uid=>G.getMon(uid).id),ids);
  // The custom duel initializer defaults a lone wild opponent to one ally.
  // Configure the lineup in the isolated arena, before the first action.
  b.allies=allies.slice();b.slots=p.slots;
  engine.setSeed(seed);
  let meter,turns=0;
  for(let steps=1;steps<=6000;steps++){
    const before=b.turn;
    const events=A.step();
    if(steps===1){assert.equal(b.slots,p.slots);assert.deepEqual(b.allies,allies);}
    if(b.turn>before)turns+=b.turn-before;
    else if(!A.state.battle&&events.some(e=>['attack','victory','defeat'].includes(e.type)))turns++;
    for(const e of events){
      if(e.type==='meter'){assert(!meter);meter=e;}
      assert(!['zoneShut','zoneOver','noTeam','battleStart','chapterEnd'].includes(e.type),'Unexpected duel event '+e.type);
    }
    const win=events.some(x=>x.type==='victory');
    const loss=events.some(x=>x.type==='defeat'||x.type==='fled');
    if(!win&&!loss&&A.state.battle)continue;
    assert(win!==loss&&turns>0,'Missing or contradictory settlement: '+events.map(x=>x.type));
    assert(meter?.rows?.length&&meter.boss===p.id&&meter.won===win,'Missing or contradictory battle meter: '+JSON.stringify([p.id,meter?.boss,meter?.won,win,events.map(x=>x.type)]));
    assert.equal(meter.bossHp,p.hp,'Opening HP mismatch');
    const seen=new Set();let ko=0;
    for(const row of meter.rows){
      assert(allies.includes(row.uid)&&!seen.has(row.uid));seen.add(row.uid);
      if(row.ko)ko++;
    }
    return [+win,turns,steps,ko,p.hp];
  }
  throw Error('Unfinished duel '+p.id+' seed '+seed);
}
export async function arena(spec,build){
  const engine=await createEngine({autoUpdate:false,indexStoryForSimulation:true});
  assert.equal(engine.manifest.build,build);
  const {g}=engine;g.Game.load();
  const p=profile(g,spec),steps=tasteSteps(g.TASTES);
  async function lineup(ids,metas,raw){
    assert.equal(ids.length,p.slots);
    assert.deepEqual(ids,metas.map(m=>m.id));assert.equal(raw.length,p.slots);
    const builds=normalizeBuildsShiny(metas,raw);
    const shinyDex=Object.fromEntries(Object.entries(buildShinyDexReqs(metas,builds)??{}).map(([k,v])=>[k,v/10]));
    const team=ids.map((id,i)=>{
      const m=metas[i],b=builds[i],s=steps[b.t];
      assert(!b.s||(!m.isLegend&&b.sd>0));
      const taste=b.t?{h:m.dump,up:{[m.mainOff]:s.n},sw:{},n:s.k}:undefined;
      return {id,reg:p.region,level:p.level,rank:b.r,shiny:!!b.s,taste};
    });
    const req={mode:'duel',kind:'wild',boss:true,roam:true,slots:p.slots,power:p.power,team,
      enemies:[{id:p.id,level:p.level,hpMult:p.hpMult}],env:{time:p.time,weather:p.weather,shinyDex,allowCapture:false,maxSteps:1}};
    const init=await engine.runOnce(req,firstSeed(p.id),false);
    assert(init.failReason==='maxSteps'&&init.totalTurns===0&&init.steps===1,'Duel advanced before seeding');
    const baseline=g.Game.S;
    // The idle custom fight is the only state reused; each match has its own copy.
    return seed=>{
      assert.equal(g.Game.S,baseline,'Replaced arena');
      assert(Number.isSafeInteger(seed));
      return g.Game.sandbox(structuredClone(baseline),()=>play(engine,p,ids,seed));
    };
  }
  return {p,lineup,g};
}
