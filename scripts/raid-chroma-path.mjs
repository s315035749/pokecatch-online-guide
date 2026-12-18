// Offline only. Reach each encounter through the game's own progression APIs.
import assert from 'node:assert/strict';
import { createEngine, zoneStepOutcome } from '../../sim/core/engine.mjs';
import { tasteSteps } from './elite-frontier.mjs';
import { buildShinyDexReqs, createShinyDexApplier, normalizeBuildsShiny } from './shiny-dex-helper.mjs';

export const raidBases = new Map([[73821,382],[77191,719],[71502,150],[73841,384],[73811,381],[73831,383],[71501,150],[73801,380]]);
const setupSeed = 8960031;

export function selectRouteTeam(bucket, rules) {
  const rows = [...bucket.top10, ...bucket.squads.flatMap(s => s.variants.map(v => ({...v, ids:v.orderIds ?? s.ids})))];
  const row = rows.find(r => rules.every(rule => rule.eligible(r.ids,r.monBuilds)));
  assert(row,'No legal prerequisite lineup');
  return {ids:row.ids, builds:row.monBuilds};
}

function asTeam(ids, metas, builds, reg, steps) {
  return ids.map((id,i) => {
    const b=builds[i], m=metas[i], step=steps[b.t];
    const taste=b.t ? {h:m.dump, up:{[m.mainOff]:step.n},sw:{},n:step.k} : undefined;
    return {id,reg,level:100,rank:b.r,shiny:!!b.s,taste};
  });
}

function chapterCatch(g,id) {
  const {Game:G,Adventure:A,Roaming:R}=g;
  const wild=id===703;
  if(wild) G.setKeep(id,true);
  const chapter=()=>{
    if(wild)return 88; // Reflection Cave
    assert(R,'Roaming unavailable');
    const region=g.LegendZones.get(id).region;
    if(!g.STORY.regionUnlocked(region,A.state)) {
      throw Object.assign(new Error('Roaming map closed: '+region+' #'+id),{code:'ROAMING_CLOSED'});
    }
    const list=R.update();
    assert(Array.isArray(list),'Public roaming map: '+Object.keys(R).join(','));
    const entry=list.find(v=>v.id===id);
    assert(Number.isInteger(entry?.ch),'No active roaming location for '+id+': '+JSON.stringify(list));
    return entry.ch;
  };
  let steps=0,encounters=0,attempts=0,location=chapter();
  assert(A.setChapter(location));
  while(!G.owns(id)&&steps++<35000){
    if(A.state.pending)throw Error('Pending choice in chapter '+location);
    const evs=A.step();
    for(const ev of evs){
      if(ev.type==='battleStart' && ev.enemy.id===id)encounters++;
      if(ev.type==='capture')attempts++;
    }
    if(!wild && !G.owns(id) && evs.some(e=>e.type==='chapterEnd'||e.type==='fled'||e.type==='capture'&&e.roam)){
      const next=chapter();
      if(next!==location){location=next;assert(A.setChapter(location));}
    }
  }
  assert(G.owns(id)&&encounters>0,'Chapter catch failed for '+id+' after '+encounters+' encounters');
  return {id,location,steps,encounters,attempts};
}

function baseCatch(g,id){
  const {Adventure:A,LegendZones:L,Game:G}=g;
  assert(!G.owns(id),'Unexpected ownership before capture: '+id);
  if(id===703||L.get(id).roam)return chapterCatch(g,id);
  assert.equal(L.state(L.get(id)),'open','Base unavailable: '+id);
  assert(A.startZone(id),'Could not enter '+id);
  let encounters=0,attempts=0,steps=0;
  while(!G.owns(id)&&A.state.zone&&steps++<50000){
    assert(!A.state.pending);
    const events=A.step();
    for(const ev of events){
      if(ev.type==='battleStart'&&ev.enemy.id===id)encounters++;
      if(ev.type==='capture')attempts++;
      assert.notEqual(ev.type,'zoneShut');
    }
  }
  if(A.state.zone)A.leaveZone();
  assert(G.owns(id)&&encounters>0&&attempts>0,'Base catch failed: '+id+' encounters='+encounters+' attempts='+attempts);
  return {id,encounters,attempts,steps};
}

export function battle(g,id,stage,expected) {
  const {Adventure:A,Game:G}=g;
  assert(A.startZone(id,stage),'Entry refused: '+id+'/'+stage);
  assert.deepEqual(Array.from(G.activeTeam(),uid=>G.getMon(uid).id),expected,'Lineup changed');
  const adv=A.state;
  let steps=0,turns=0,startHp,seen=0,meter;
  while(steps++<6000){
    assert(adv.zone && !adv.pending,'Zone exited before resolution');
    const before=adv.battle?.turn??0, active=!!adv.battle;
    const events=A.step();
    const after=A.state.battle?.turn??0;
    if(after>before)turns+=after-before;
    else if(active&&!A.state.battle&&events.some(e=>['attack','victory','defeat'].includes(e.type)))turns++;
    for(const e of events){
      if(e.type==='zoneShut')throw Error('zoneShut: '+id+'/'+stage);
      if(e.type==='battleStart'){
        seen++;
        assert.equal(e.enemy.id,id);
        assert.equal(A.state.battle?.elite, stage===7?1:stage===6?5:stage);
        assert.equal(A.state.battle?.chroma||0,stage===6?2:0);
        startHp=e.enemy.hp;
      }
      if(e.type==='meter')meter=e;
    }
    const outcome=zoneStepOutcome(events,true);
    if(!outcome)continue;
    assert(seen===1&&startHp>0&&turns>0&&meter?.boss===id&&meter.bossHp>0&&meter.rows?.length,'Invalid battle '+JSON.stringify({id,stage,turns,startHp,hp:meter?.bossHp,types:events.map(e=>e.type)}));
    // The meter calculates maxHp at settlement. A capture can change it.
    // Only the opening event measures the HP the party actually faced.
    assert.equal(meter.won,outcome.cleared);
    const captured=events.some(e=>e.type==='capture');
    if(meter.bossHp!==startHp)assert(captured && outcome.cleared,'Unexplained HP drift');
    if(adv.zone)A.leaveZone();
    const ko=meter.rows.filter(r=>r.ko).length;
    const totalDmg=meter.rows.reduce((n,r)=>n+(r.dealt||0)+(r.dot||0),0);
    return {cleared:outcome.cleared,totalTurns:turns,bossHp:startHp,meterHp:meter.bossHp,captureEvent:captured,steps,ko,totalDmg};
  }
  throw Error('No result: '+id+'/'+stage);
}

export async function openRoute(spec,routeTeam,metas) {
  const id=spec.foeId,base=raidBases.get(id);
  assert(base && spec.zoneId===id && spec.elite===5 && spec.chroma===2);
  const eng=await createEngine({autoUpdate:false,indexStoryForSimulation:true});
  const {g}=eng,{Game:G,LegendZones:L,MegaRaid:M}=g;
  G.load();
  assert.equal(eng.manifest.build,'c3fc96bd86');
  const steps=tasteSteps(g.TASTES), {ids,builds}=routeTeam;
  const team=asTeam(ids,metas,builds,L.get(base).region,steps);
  const shinyDex=Object.fromEntries(Object.entries(buildShinyDexReqs(metas,builds)??{}).map(([r,v])=>[r,v/10]));
  const env={time:spec.time,weather:spec.weather??'clear',allowCapture:true,shinyDex};
  const chapter=await eng.runOnce({mode:'chapter',target:g.STORY.CHAPTERS.length,team,env},setupSeed,false);
  assert(chapter.cleared,'Chapter: '+chapter.failReason);
  assert.equal(M.boss(),id);
  assert.equal(M.why(id),'base');
  assert(!M.capDone(id)&&L.eliteBest(id)===0);
  const required=[...(base===384?[383,382]:base===719?[703]:[]),base];
  const catches=required.map(target=>baseCatch(g,target));
  assert.equal(M.why(id),null);
  const stages=[];
  for(const stage of [7,1,2,3,4,5]){
    assert.equal(M.nextStep(id),stage);
    let attempts=0,wins=0,first;
    while(M.nextStep(id)===stage && attempts++<(stage===7?2000:100)){
      const b=battle(g,id,stage,ids);
      first??=b;
      wins+=Number(b.cleared);
    }
    assert(wins>0&&M.nextStep(id)!==stage,'Stage not completed: '+id+'/'+stage);
    assert(M.capDone(id));
    assert.equal(L.eliteBest(id),stage===7?0:stage);
    stages.push({stage,attempts,wins,first});
  }
  function ready(){
    assert(G.owns(base)&&M.boss()===id&&M.capDone(id)&&L.eliteBest(id)===5&&M.nextStep(id)===6&&L.chromaStage(id)===2,'Not ready for '+id);
  }
  ready();
  const proof={id,base,time:spec.time,setupSeed,routeTeam,catches,stages};
  const applyDex=createShinyDexApplier(g);
  // A sandbox holds one battle only. The qualifying captures and victories come
  // from the untouched original session, including all captured party members.
  function trial(ids,metas,raw,seed){
    ready();
    const builds=normalizeBuildsShiny(metas,raw);
    const sample=structuredClone(G.S);
    return G.sandbox(sample,()=>{
      ready();
      applyDex(metas,builds);
      const uids=asTeam(ids,metas,builds,spec.region,steps).map((input,i)=>{
        const m=G.makeMon(input.id,input.level,{shiny:input.shiny});
        m.uid='chroma_'+i;
        m.reg=input.reg;
        m.rank=input.rank;
        if(input.taste)m.taste=input.taste;
        m.hp=G.maxHp(m);
        sample.mons.push(m);
        return m.uid;
      });
      const roster=G.zoneTeam(id);
      roster.splice(0,roster.length,...uids);
      ready();
      eng.setSeed(seed);
      return battle(g,id,6,ids);
    });
  }
  return {proof,trial};
}
