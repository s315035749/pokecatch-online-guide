// Local, encounter-conditioned combat only. No route, unlock, catch or victory proof.
import assert from 'node:assert/strict';
import {createEngine,zoneStepOutcome} from '../../sim/core/engine.mjs';
import {tasteSteps} from './elite-frontier.mjs';
import {buildShinyDexReqs,normalizeBuildsShiny} from './shiny-dex-helper.mjs';
import {raidBases} from './raid-chroma-path.mjs';
import {routeFor} from './solve-raid-chroma.mjs';
import {read} from './solve-capture-union.mjs';
import {getGlobalLegendBossSpecs} from '../../sim/core/pools.mjs';

// The original openRoute starts one session per target using the prerequisite
// lineup's shared regional shiny dex. Swapping builds inside that session does
// not change the effective regional bonuses. Reconstruct them from the same
// input team selection (never from observed results). Costs still use each build.
let archive;
const environments=new WeakMap();
function routeEnvironment(g,spec){
  archive??=read(new URL('../docs/.vitepress/data/legend-capture-challenges.json',import.meta.url)).bosses;
  if(!environments.has(g))environments.set(g,new Map());
  const cache=environments.get(g);
  if(!cache.has(spec.foeId)){
    const normal=getGlobalLegendBossSpecs(g).map(s=>({key:'normal-'+s.foeId,spec:{...s,elite:0,chroma:0}}));
    const {team,metas}=routeFor({spec},normal,archive);
    const reqs=buildShinyDexReqs(metas,team.builds)??{};
    const shinyDex=Object.fromEntries(Object.entries(reqs).map(([r,v])=>[r,v/10]));
    cache.set(spec.foeId,{routeKey:lineupKey(team.ids,team.builds),shinyDex});
  }
  return cache.get(spec.foeId);
}

export const finalSeed=id=>(id*5+8)*1024+12000000+256;
export const lineupKey=(ids,builds)=>JSON.stringify(ids.map((id,i)=>{
  const b=builds[i];return [id,b.r,b.t,+!!b.s,b.sd||0];
}));
export function duelProfile(g,spec){
  const {foeId:id,zoneId,time,elite,chroma}=spec,z=g.LegendZones.get(id);
  const C=g.CONFIG;
  assert(z?.mega&&raidBases.get(id)===z.base&&id===zoneId&&chroma===2&&elite===5);
  assert.equal(z.weather??null,spec.weather??null);assert.equal(z.region,spec.region);
  assert.equal(C.TEAM_SIZE,6);assert.equal(C.MAX_LEVEL,z.level);assert.equal(C.HP_BOOST,1.1);
  const hpMult=z.hp*(1+(C.TEAM_SIZE-1)*C.ENEMY_HP_PER_ALLY);
  const foe={...g.Game.makeMon(id,z.level,{shiny:true}),rank:elite,elite,foe:true};
  const bossHp=Math.floor(g.Game.statsOf(foe).hp*C.HP_LEVEL_MAX*hpMult);
  return {...routeEnvironment(g,spec),id,time,elite,chroma,region:z.region,bg:z.bg,weather:z.weather??null,level:z.level,
    hpPower:z.hp,power:z.power,hpMult,bossHp,slots:C.TEAM_SIZE,firstSeed:finalSeed(id)};
}

export async function duelEngine(build){
  const engine=await createEngine({autoUpdate:false,indexStoryForSimulation:true});
  assert.equal(engine.manifest.build,build);engine.g.Game.load();return engine;
}

export function fixedArena(engine,spec,{calibration=false}={}){
  const {g}=engine,{Game:G,Adventure:A,CONFIG:C}=g;
  const p=duelProfile(g,spec),levels=tasteSteps(g.TASTES),pending=[];
  let last,baseline;
  // The custom arena has a 10% HP bonus absent from these encounters. Cancel it on
  // BOTH teams, with a rounding guard at integer stat boundaries, and assert every HP.
  const scale=(1+Number.EPSILON*2)/C.HP_BOOST;
  function prepare(ids,metas,builds){
    // Calibration alone reproduces the old session's cached regional bonus.
    // Production always lets the duel API load the actual candidate's declared tiers.
    const reqs=buildShinyDexReqs(metas,builds)??{};
    const shinyDex=calibration?p.shinyDex:Object.fromEntries(Object.entries(reqs).map(([r,v])=>[r,v/10]));
    const team=ids.map((id,i)=>{
      const m=metas[i],b=builds[i],s=levels[b.t];assert.equal(m.id,id);
      const taste=b.t?{h:m.dump,up:{[m.mainOff]:s.n},sw:{},n:s.k}:undefined;
      return {id,reg:p.region,level:p.level,rank:b.r,shiny:!!b.s,hpMult:scale,taste};
    });
    assert(ids.length===p.slots||ids.length===1);
    // Use the duel terrain and the opponent rank only. The map-level elite
    // option triggers progression settlement, which is not part of a duel.
    const req={mode:'duel',kind:'static',zone:p.id,slots:p.slots,power:p.power,
      team,bg:p.bg,enemies:[{id:p.id,level:p.level,rank:p.elite,shiny:true,hpMult:p.hpMult*scale}],
      env:{time:p.time,weather:p.weather??'clear',allowCapture:false,shinyDex,maxSteps:1}};
    // runOnce creates an idle duel synchronously, returning a promise for its report.
    // Keep the original synchronous pruning API; validate all reports before returning data.
    const previous=A.state.battle;
    pending.push(engine.runOnce(req,p.firstSeed,false).then(r=>{
      assert(r.failReason==='maxSteps'&&r.totalTurns===0&&r.steps===1,'Duel advanced during initialization');
    }));
    const adv=A.state,b=adv.battle;
    assert(!adv.zone&&b&&b!==previous&&b.kind==='static'&&b.zone===p.id&&b.turn===0&&!b.queue?.length);
    assert.equal(b.enemies.length,1);assert.equal(b.enemies[0].hp,p.bossHp);
    // The active custom node, not the global forecast, determines damage modifiers.
    adv.nodes[adv.node].weather=p.weather;
    b.slots=ids.length;b.allies=[];b.hpPower=p.hpPower;
    Object.assign(b.enemies[0],{elite:p.elite,rage:0,rageMax:C.LEGEND_ZONE.RAGE});
    const teamMons=G.teamMons();assert.deepEqual(Array.from(teamMons,m=>m.id),ids);
    for(const mon of teamMons)assert.equal(mon.hp,Math.floor(G.statsOf(mon).hp*C.HP_LEVEL_MAX));
    // A lone static opponent initially selects one ally. The engine assigns all six
    // positions in its own order and then constructs the speed queue on first action.
    const sends=A.step();
    assert(sends.length===ids.length&&sends.every(ev=>ev.type==='send'&&ev.side==='ally'));
    assert(b.turn===0&&!b.queue.length&&b.allies.length===ids.length&&new Set(b.allies).size===ids.length);
    baseline=G.S;
  }
  function trial(ids,metas,raw,seed){
    const builds=normalizeBuildsShiny(metas,raw),key=lineupKey(ids,builds);
    if(last!==key){prepare(ids,metas,builds);last=key;}
    assert(G.S===baseline&&Number.isSafeInteger(seed));
    return G.sandbox(structuredClone(baseline),()=>{
      const b=A.state.battle;
      engine.setSeed(seed);
      // Real openings instantiate one opponent after seeding. Consume that same
      // draw through makeMon; no seed search or precomputed opponent order.
      G.makeMon(p.id,p.level,{shiny:true});
      let turns=0;
      for(let steps=2;steps<=6000;steps++){
        const before=b.turn,events=A.step();
        if(steps===2)assert.equal(b.turn,1,'Missing initial action queue');
        // The initial queue belongs to turn zero on the native battleStart step.
        if(!A.state.battle&&events.some(e=>['attack','victory','defeat'].includes(e.type)))turns++;
        else if(steps>2&&b.turn>before)turns+=b.turn-before;
        const result=zoneStepOutcome(events,true);
        if(!result){assert(A.state.battle,'Missing battle settlement');continue;}
        const meter=events.find(e=>e.type==='meter');
        assert(meter?.boss===p.id&&meter.rows?.length&&meter.won===result.cleared&&turns>0,
          'Unexpected settlement: '+events.map(e=>e.type));
        assert(!events.some(e=>['zoneShut','zoneOver','noTeam','battleStart'].includes(e.type)));
        // Capture resolution can recalculate max HP after the last hit. Only opening
        // HP is a combat metric. A fled event requires a matching losing meter.
        if(meter.bossHp!==p.bossHp)assert(result.cleared&&meter.bossHp>0&&events.some(e=>e.type==='capture'));
        if(events.some(e=>e.type==='fled'))assert(!result.cleared&&!meter.won);
        const ko=meter.rows.filter(r=>r.ko).length;
        const totalDmg=meter.rows.reduce((sum,r)=>sum+(r.dealt||0)+(r.dot||0),0);
        return {cleared:result.cleared,totalTurns:turns,steps,ko,bossHp:p.bossHp,totalDmg};
      }
      throw Error('Unfinished fixed encounter: '+p.id+' seed '+seed);
    });
  }
  return {p,trial,settle:()=>Promise.all(pending.splice(0))};
}
export const sample=r=>[+r.cleared,r.totalTurns,r.steps,r.ko,r.bossHp];
