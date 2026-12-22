import assert from 'node:assert/strict';
import test from 'node:test';
import {battlePlan,defaultMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {prepare,simulate,simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {fight} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {randomStream} from '../docs/.vitepress/theme/utils/winFloors.mjs';
import {summarize} from '../docs/.vitepress/theme/utils/boxTeam/statistics.mjs';

const ids=[248,94,212,47,442,130];
const team=ids.map(id=>({...defaultMember(id),rank:5,shiny:true,shinyBonus:20}));
const base={mode:'elite',team,night:false,tier:0,seed:891001,runs:100};
const cases=[
  {encounter:'zone',target:150,team:ids.map(id=>({...defaultMember(id),rank:2}))},
  {encounter:'roam',target:243,night:true},
  {encounter:'mega',target:71501},
  {encounter:'chroma',target:381},
  {encounter:'chapterRaid',target:70181,shinyFoe:false},
  {encounter:'chapterRaid',target:70181,shinyFoe:true,autoSwitch:false},
  {encounter:'chapterRaid',target:74481,shinyFoe:false},
  {encounter:'league',target:'kanto',tier:1},
  {encounter:'league',target:'unova',tier:5,autoSwitch:false}
];

test('Box challenge battles match the standalone model, reports and per-seed wins',()=>{
  for(const spec of cases){
    const box={...base,...spec};
    const {encounter:mode,...rest}=box;
    const direct={...rest,mode};
    const model=prepare(direct),wrapped=prepare(box);
    assert.equal(wrapped.mode,mode);
    assert.equal(wrapped.condition.mode,'elite');
    assert.equal(wrapped.tier,model.tier);
    assert.equal(wrapped.groups.length,model.groups.length);
    if(mode==='league')assert.ok(wrapped.groups.length>=5&&wrapped.groups.every(g=>g.heal));
    if(mode==='chapterRaid')assert.equal(wrapped.groups[0].team[0].shiny,spec.shinyFoe||spec.target===74481);
    const report=simulate(direct);
    assert.deepEqual(simulate(box),report);
    const batch=simulateBatch({...box,tieRule:'linear'});
    assert.deepEqual(batch.outcomes,Array.from({length:base.runs},(_,j)=>
      Number(fight(model,randomStream(base.seed+j)).win)));
    assert.deepEqual([batch.wins,batch.damage,batch.turns,batch.exits],
      [report.wins,report.total,report.turns,report.exits]);
    assert.equal(summarize(box,[batch]).rate,report.rate);
  }
});

test('Ordinary and chapter encounters use beingOf. Restricted encounters keep Elite team limits',()=>{
  const mon=id=>defaultMember(id);
  for(const {encounter,target,tier,shinyFoe} of [...cases,{target:150,tier:1}]){
    const q={...base,encounter,target,tier:tier??0,shinyFoe};
    for(const pair of [[mon(25),{...mon(25),shiny:true}],[mon(150),mon(151)]]){
      const run=()=>prepare({...q,team:pair});
      if(['zone','roam','chapterRaid'].includes(encounter))assert.doesNotThrow(run);
      else assert.throws(run,/Invalid party/);
    }
    for(const pair of [[25,25],[643,64602],[70031,70061]])
      assert.throws(()=>prepare({...q,team:pair.map(mon)}),/Invalid party/);
  }
});

test('Only the new encounter contract changes routing. No implicit form change',()=>{
  assert.equal(prepare({...base,target:386,tier:1}).foes[0].id,38603);
  assert.equal(prepare({...base,target:386,encounter:'zone'}).foes[0].id,386);
  for(const extra of [{encounter:'duel'},{encounter:'zone',tier:1},{encounter:'chroma',tier:5},
    {encounter:'league',target:'kanto'},{encounter:'chapterRaid',target:70181,shinyFoe:1},
    {encounter:'zone',forme:38601},{target:386,tier:1,forme:38604},{tier:0}]){
    assert.throws(()=>simulateBatch({...base,target:150,...extra}),/Invalid encounter/);
  }
});

test('Multi-way ties in ordinary captures still produce paired win traces',()=>{
  const party=[589,72141,623,617,150,135].map((id,i)=>({...defaultMember(id),rank:i<4?3:0,shiny:true}));
  const q={...base,target:150,encounter:'zone',autoSwitch:false,team:party};
  for(const tieRule of ['linear','binary']){
    const batch=simulateBatch({...q,tieRule});
    assert.equal(batch.multiTieRuns,q.runs);
    assert.equal(batch.outcomes.reduce((n,x)=>n+x),batch.wins);
  }
});

const drives=[64901,64902,64903,64904];
test('Box uses the correct Unova ace and Genesect drive without changing standalone targets',()=>{
  for(const tier of [1,2,3,4,5]){
    const q={...base,target:'unova',tier,encounter:'league'};
    const roster=input=>battlePlan(input).groups.map(g=>g.team.map(m=>m.id));
    const day=roster(q),night=roster({...q,night:true});
    assert.equal(day[4].at(-1),643);
    assert.equal(night[4].at(-1),644);
    assert.deepEqual(night,day.map(team=>team.map(id=>id===643?644:id)));
    assert.deepEqual(roster({...q,mode:'league',night:true}),day);
    assert.deepEqual(roster(q),day);
  }
  for(const target of drives){
    const q={...base,encounter:'chroma',target};
    const model=prepare(q);
    assert.deepEqual([model.foes[0].id,model.tier,model.catchRate],[target,5,0.01]);
    assert.ok(model.groups[0].team[0].shiny);
    assert.equal(simulate(q).wins,simulateBatch(q).wins);
    assert.throws(()=>prepare({...q,mode:'chroma'}),/Invalid encounter/);
  }
});

test('Explicit Deoxys forms and shiny Genesect drives use original multipliers and combat results',
  {skip:process.env.BOX_TEAM_NATIVE!=='1'},async()=>{
  const {createEngine}=await import('../../sim/core/engine.mjs');
  const engine=await createEngine({autoUpdate:false});
  const zones=engine.g.LegendZones;
  const env={time:'2026-12-20T12:00:00+08:00',daytime:'day',weather:'clear',
    allowXp:false,allowCapture:false,bossOnly:true,shinyDex:0,maxSteps:6000};
  const party=ids.map(id=>({...defaultMember(id),rank:2}));
  async function compare(target,foeId,i,seed){
    const elite=Math.min(5,i),chroma=i===6?2:0;
    const q={...base,team:party,target,forme:target===386?foeId:undefined,tier:chroma?0:elite,
      ...i===0?{encounter:'zone'}:chroma?{encounter:'chroma'}:{}};
    const group=battlePlan({...q,team:[defaultMember(25)]}).groups[0];
    const {hp,power}=elite?zones.eliteKnobs(target,foeId,elite,chroma):zones.knobs(target,foeId);
    assert.deepEqual([group.team[0].id,group.team[0].hpPower,group.power],[foeId,hp,power]);
    const game=await engine.runOnce({mode:'zone',target,foeId,team:party,zoneAttempt:true,elite,chroma,env},seed,true);
    assert.ok(game.meter?.rows.length);
    const actual=fight(prepare(q),randomStream(seed));
    const damage=new Map(game.meter.rows.map(r=>[r.uid,r.dealt]));
    assert.equal(actual.win,game.cleared);
    assert.deepEqual(actual.damage,party.map((_,j)=>damage.get('sim_'+(j+1))??0));
  }
  for(const forme of [386,38601,38602,38603])for(let i=0;i<=6;i++)await compare(386,forme,i,170001+i);

  // A direct trial bypasses admission. Exercise startZone separately with
  // synthetic ownership and the base form's shiny capture recorded.
  const {Game,Adventure}=engine.g;
  Game.S.elite={649:{cx:{caught:true}}};
  for(const id of [649,...drives]){
    Game.registerDex(id,false,'unova');
    Game.S.mons.push(Game.makeMon(id,100));
  }
  for(const id of drives){
    assert.equal(zones.chromaStage(id),2);
    assert.ok(Adventure.startZone(id,6));
    const {foe,elite,chroma}=Game.S.adv.zone;
    assert.deepEqual([foe,elite,chroma],[id,5,2]);
  }
  for(const id of drives)await compare(id,id,6,170001+id);
});

test('Unova league reaches the same opponent as the original game by day and night',
  {skip:process.env.BOX_TEAM_NATIVE!=='1'},async()=>{
  const {createEngine}=await import('../../sim/core/engine.mjs');
  const engine=await createEngine({autoUpdate:false});
  for(const night of [false,true]){
    const q={...base,encounter:'league',target:'unova',tier:1,night};
    const ace=prepare(q).groups.find(g=>g.gymId===82).team.at(-1).id;
    const env={time:night?'2026-12-20T23:00:00+08:00':'2026-12-20T12:00:00+08:00',
      daytime:night?'night':'day',weather:'clear',allowXp:false,allowCapture:false,shinyDex:10,maxSteps:6000};
    const game=await engine.runOnce({mode:'league',target:q.target,tier:q.tier,team,env},171002,true);
    assert.ok(game.trace.some(line=>line.includes(engine.getMonName(ace))));
    assert.equal(fight(prepare(q),randomStream(171002)).win,game.cleared);
  }
});
