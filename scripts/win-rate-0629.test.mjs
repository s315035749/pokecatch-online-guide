import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {battlePaths} from './win-battle-source.mjs';
import test from 'node:test';
import {verifyReferenceBuild} from './reference-build.mjs';
import {pinBattleClock} from './win-battle-rules.mjs';
import {fight} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {candyFloor,floorDates,factoryRewards,randomStream,towerFloor} from '../docs/.vitepress/theme/utils/winFloors.mjs';
import {defaultMember,sameBuild} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {prepare,simulate} from '../docs/.vitepress/theme/utils/winRate.mjs';
import db from '../docs/.vitepress/data/win-rules.json' with {type:'json'};
import targets from '../docs/.vitepress/data/win-targets.json' with {type:'json'};
import refs from '../docs/.vitepress/data/win-reference.json' with {type:'json'};

const day='2026-12-20';
const party=(rank=0,bonus=null)=>[248,94,212,47,442,130].map(id=>({
  ...defaultMember(id),rank,shiny:bonus!==null,shinyBonus:bonus??0
}));
const config=(mode,target,extra={})=>({mode,target,team:party(),night:false,date:day,seed:630000,runs:100,...extra});

const snapshots={
  '0.6.401':{build:'facbf5cb7b',sha256:'95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336'},
  '0.6.32':{build:'d26d21e3d6',sha256:'a209244c0ee7265284ae49e44d7bfd1a301a923fc2432ec23890ff89291ccbf5'},
  '0.6.33':{build:'85caf67db8',sha256:'b88fc5fa8a885616082db9fe458ee8b8216ec60a9ee9bbd3775764d9929c3dad'},
  '0.6.342':{build:'89eb0ac82c',sha256:'9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b'},
  '0.6.341':{build:'2211e63b0a',sha256:'69ed3ef6022f3442df2b899b8e1384fe3d2a2f35f79162f29a229f4ecad91bb2'},
  '0.6.332':{build:'e2057e16bb',sha256:'c66a5bfb2905558a9461b7262ca97c0689b6693031aa5c8d346c11de140b5734'}
};
const snapshot=snapshots[db.version];
const current401=db.version==='0.6.401';
const updated=['0.6.33','0.6.332','0.6.341','0.6.342','0.6.401'].includes(db.version);
test('Build, inherited moves, multi-hit power and opponent data match the pinned snapshot',()=>{
  assert.ok(snapshot,'Missing combat regression baseline for '+db.version);
  assert.equal(db.sha256,snapshot.sha256);
  for(const data of [targets,db,refs]){
    assert.equal(data.version,db.version);
    assert.equal(data.build,snapshot.build);
    if(current401||['0.6.332','0.6.341','0.6.342'].includes(db.version))assert.equal(data.sha256,snapshot.sha256);
  }
  if(current401){
    assert.ok(sameBuild);
    assert.equal(db.battle.activeRage,true);
    assert.deepEqual(refs.hp[37],[212,247,242,219,259,435]);
    assert.equal(targets.gyms.find(g=>g.id===37).power,1.05);
  }
  assert.deepEqual([73031,73081].map(id=>db.stats[id].base.atk),updated?[147,140]:[105,100]);
  assert.equal(db.moves['oblivion-wing'].power,updated?150:80);
  if(updated){
    assert.equal(db.battle.jointSwitch,true);
    assert.equal(db.battle.scopedNight,true);
    assert.equal(db.moves['hyperspace-fury'].power,105);
    assert.deepEqual(targets.extraZones.find(x=>x.id===73821).damage,{water:1.1,fire:.9,grass:.75});
  }
  assert.deepEqual([db.rageTeam,targets.raid.aura],[true,1]);
  assert.equal(Object.keys(db.stats).length,910);
  assert.equal(db.immunity.paralysis.length,55);
  assert.deepEqual(db.immunity.paralysis.toSorted((a,b)=>a-b),Object.keys(db.stats).map(Number).filter(id=>db.stats[id].types.includes('electric')));
  assert.deepEqual([targets.tower.above,targets.raid.size,targets.raid.lent,targets.raid.legends],[10,2,4,1]);
  const pidgeot=targets.chapterRaids.find(row=>row.id===70181);
  assert.deepEqual([pidgeot.hp,pidgeot.power],current401?[5.9,.731]:[7.4,.896]);
  assert.ok(db.stats[248].learn.some(([level,key])=>level===59&&key==='rock-blast'));
  assert.ok(Math.abs(db.moves['rock-blast'].power-77.5)<1e-10);
  assert.equal(targets.raid.bosses.length,667);
  assert.equal(targets.chapterRaids.length,10);
  assert.equal(targets.shinyTargets.length,68);
  const ditto=prepare(config('duel',149,{team:[defaultMember(132)],enemies:[defaultMember(149)]}));
  assert.ok(ditto.pairs[0][0].out.damage.some(x=>x.move.key==='outrage'));
  assert.equal(ditto.allies[0].id,132);
});

test('All routes end with the scaled gym where applicable, including Misty and the doubles gym',()=>{
  assert.equal(targets.gyms.length,97);
  assert.equal(targets.chapters.length,102);
  for(const chapter of targets.chapters){
    const routes=db.chapterRoutes[chapter.id];
    assert.equal(routes.length,12);
    assert.equal('routes' in chapter,false);
    const gym=targets.gyms.find(g=>g.id===chapter.id);
    for(const route of routes){
      assert.ok(route.length>0);
      assert.deepEqual(route.at(-1)[3].map(([id,lv])=>[id,lv]),chapter.team);
      if(!gym)continue;
      const [kind,,,foes]=route.at(-1);
      assert.equal(kind,'gym');
      assert.deepEqual(foes.map(([id,lv])=>[id,lv]),gym.team);
      assert.deepEqual(foes.map(m=>m[2]),refs.hp[gym.id]);
    }
  }
  const misty=prepare(config('gym',2));
  assert.deepEqual(misty.foes.map(m=>[m.id,m.level,m.max]),[[120,21,139],[54,22,176],[121,24,207]]);
  assert.equal(prepare(config('gym',40)).groups[0].slots,2);
  assert.equal(prepare(config('chapter',40)).groups.at(-1).slots,2);
  assert.deepEqual(targets.leagues.map(r=>r.chapters.length),[5,5,5,5,6,5]);
  assert.ok(prepare(config('league','kanto',{tier:3})).groups.every(g=>g.heal));
});

test('Normal, roaming, Mega, shiny captures including the first win have distinct conditions',()=>{
  const rate=(mode,id,q)=>prepare(config(mode,id,q)).catchRate;
  assert.equal(rate('zone',150),3/255);
  assert.equal(rate('roam',243),0.04);
  assert.equal(rate('roam',243,{masterBall:true}),1);
  assert.equal(rate('mega',71501),0.01);
  assert.equal(rate('chroma',150,{firstClear:true}),0.01);
  assert.equal(rate('chroma',150),0.01);
  const chroma=prepare(config('chroma',150));
  assert.equal(chroma.foes[0].max,current401?12851:40851);
  if(current401){
    assert.equal(chroma.groups[0].team[0].shinyBonus,15);
    assert.equal(chroma.foes[0].stats.hp,744);
  }
  const world=prepare(config('worldCatch',493));
  assert.equal(world.burst,'judgment');
  assert.equal(world.groups[0].team[0].hpPower,3.9);
  assert.equal(world.catchRate,0.01);
  const hp=team=>prepare(config('zone',150,{team})).foes[0].max;
  assert.ok(hp(party(2))>hp(party()));
  assert.equal(hp(party(2,18)),hp(party()));
});

test('The tower keeps Sunday in UTC when the factory has already reached Monday in Paris',()=>{
  assert.deepEqual(floorDates(new Date('2026-12-20T23:30:00Z')),{tower:'2026-12-20',candy:'2026-12-21'});
  assert.deepEqual(floorDates(new Date('2026-07-12T22:30:00Z')),{tower:'2026-07-12',candy:'2026-07-13'});
});

test('Tower follows the UTC week and candy uses daily teams, reward floors and camps',()=>{
  const tower=towerFloor(50,day);
  assert.deepEqual(tower.team.map(m=>m.id),current401?[474,242,103]:[474,143,103]);
  assert.deepEqual(towerFloor(50,'2026-12-14'),tower);
  assert.notDeepEqual(towerFloor(50,'2026-12-21'),tower);
  assert.deepEqual(candyFloor(59,day,'fire').map(m=>m.id),[655,631,609,59,323,555]);
  const q=config('candy','fire',{fromFloor:59,toFloor:61});
  const groups=prepare(q).groups;
  assert.equal(groups[1].team.length,0);
  assert.equal(groups[2].heal,true);
  const rest=simulate({...q,fromFloor:60,toFloor:60});
  assert.deepEqual([rest.wins,rest.avgDamage,rest.avgStage],[100,0,1]);
});

test('Underground rerolls every route, heals before the guard, and shares only immutable matchup data',()=>{
  const q=config('underground','dark',{team:party(2).slice(0,3),seed:949000,fromFloor:146,toFloor:150,runs:1000});
  const plan=prepare(q);
  assert.equal(plan.variants,1000);
  assert.deepEqual(plan.foes.map(m=>m.id),[407,71,262,248,73,452]);
  const guard=plan.groups.at(-1);
  assert.ok(guard.guard&&guard.heal&&guard.end);
  assert.deepEqual([guard.team[0].rank,guard.team[0].statMult,guard.monsters[0].max],[2,2,1817]);
  assert.notDeepEqual(plan.foes.map(m=>m.id),prepare(q,100).foes.map(m=>m.id));
  assert.deepEqual(prepare(q,100).groups.map(g=>g.team),prepare({...q,seed:q.seed+100}).groups.map(g=>g.team));
  const deep=prepare({...q,fromFloor:400,toFloor:400});
  assert.equal(deep.groups.length,4);
  assert.equal(deep.groups.at(-1).team[0].statMult,3);
  const cache=new Map();
  prepare(q,0,cache);
  const next=prepare(q,1,cache);
  assert.deepEqual(fight(next,randomStream(5)),fight(prepare(q,1),randomStream(5)));
});

test('Timed modes use native damage totals, independent of the chosen threshold',()=>{
  const shield=config('worldboss',493,{team:party(1),boost:1,targetDmg:115000,seed:835000});
  const r=simulate(shield);
  assert.deepEqual([r.total,r.wins],[11209765,38]);
  assert.equal(simulate({...shield,targetDmg:1}).total,r.total);
  const shiny=bonus=>simulate({...shield,team:party(1,bonus).map(m=>({...m,taste:'atk',tastePct:bonus}))});
  assert.deepEqual(shiny(0).damage,shiny(20).damage);
  const team=[534,71501,620,68,286,214,106,448,297,57].map(id=>({...defaultMember(id),rank:2}));
  const bloc=config('bloc',143,{team,flavor:'atk',targetStep:8,seed:834000});
  const result=simulate(bloc);
  assert.equal(result.total,83035042);
  assert.equal(simulate({...bloc,targetStep:1}).total,result.total);
});

test('Pokéblock runs distinguish team knockouts from surviving the timer and vary the opening move',()=>{
  const weak=config('bloc',143,{team:[defaultMember(1,1)],flavor:'atk',seed:2026});
  const {bloc:r}=simulate(weak);
  assert.equal(r.knockouts,100);
  assert.equal(r.cap,13);
  assert.deepEqual([r.low,r.high,r.median,r.blocks,r.rainbow],[0,0,0,0,0]);
  assert.equal(r.rows[0].ko,100);
  assert.deepEqual(r.moves,[['crunch',36],['earthquake',33],['body-slam',31]]);
  assert.deepEqual(simulate(weak).bloc,r);
  assert.equal(r.lowest.firstKo,5);
  assert.equal(r.lowest.finish.knocked,1);
  const weekend=config('bloc',143,{team:[534,71501,620,68,286,214,106,448,297,57].map(id=>({...defaultMember(id),rank:2})),flavor:'all'});
  const result=simulate(weekend),b=result.bloc;
  assert.equal(b.cap,17);
  assert.equal(b.rows.reduce((n,x)=>n+x.ended,0),100);
  assert.equal(b.rows.reduce((n,x)=>n+x.ko,0),b.knockouts);
  assert.equal(b.rows.reduce((n,x)=>n+x.stage*x.ended,0),result.stage);
  assert.ok(b.knockouts<100);
  assert.equal(b.highest.turns,150);
  assert.deepEqual([b.lowest.total,b.highest.total],[result.min,result.max]);
  assert.equal(simulate(config('worldboss',493,{boost:1,targetDmg:50000})).bloc,undefined);
});

const {cacheDir}=battlePaths();
const app=join(cacheDir,'app.js');
test('Local engine replay matches wins and every party member’s damage meter on five boss encounters',{
  skip:!existsSync(app)&&'requires the local game cache'
},async t=>{
  const bytes=readFileSync(app);
  // These damage meters refer to the public tables. A simulator-only upgrade
  // leaves them pinned to the previous release. Still reject unknown inputs.
  if(current401&&verifyReferenceBuild(bytes).version==='0.6.41'){
    const {default:sim}=await import('../docs/.vitepress/data/simulator/win-rules.json',{with:{type:'json'}});
    verifyReferenceBuild(bytes,sim);
    return t.skip('Public damage meters require the 0.6.401 cache. The installed engine matches the 0.6.41 simulator.');
  }
  const identity=verifyReferenceBuild(bytes,targets);
  assert.equal(db.sha256,snapshot.sha256);
  assert.equal(identity.sha256,db.sha256);
  const {createEngine,setChapterRaidTrialProfile}=await import('../../sim/core/engine.mjs');
  const engine=await createEngine({autoUpdate:false,cacheDir,indexStoryForSimulation:false});
  const {g}=engine;
  await t.test('a backwards reference date pins the weekly opponent even with a steady clock',()=>{
    pinBattleClock(g,'2026-12-27T12:00:00+08:00');
    const z=g.LegendZones.get(386);
    assert.equal(g.LegendZones.eliteFoe(z),386);
    const time=pinBattleClock(g);
    assert.equal(g.Clock.now(),Date.parse(time));
    if(g.Clock.steady)assert.equal(g.Clock.steady(),Date.parse(time));
    assert.equal(g.LegendZones.eliteFoe(z),38603);
    assert.equal(targets.zones.find(row=>row.id===386).eliteId,38603);
  });
  g.Game.load();
  await t.test('every level and inherited move matches the active engine, including old bans',()=>{
    const dex=Object.values(g.Game.DEX);
    assert.equal(dex.length,910);
    for(const p of dex)assert.deepEqual(db.stats[p.id].learn,Array.from(p.learnAll,([l,k])=>[l,k]),String(p.id));
    for(const level of [27,28,68,69,100])for(const ban of [[],['hypnosis'],['dark-void']]){
      const m={...defaultMember(491,level),ban};
      const keys=Array.from(g.Game.learnOf(m)).filter(([l,k])=>l<=level&&!g.CONFIG.MOVE_BLACKLIST.includes(k)&&g.MOVES[k]).map(x=>x[1]);
      const model=prepare(config('duel',491,{team:[m],enemies:[m]}));
      assert.deepEqual(model.allies[0].moves.map(x=>x.key),keys);
      assert.deepEqual(model.groups[0].monsters[0].moves.map(x=>x.key),keys);
    }
  });
  if(updated){
    const tower=[248,94,212,47,442,130,445,149].map(id=>defaultMember(id));
    const cases=[
      ['underground','flooded',23007,1,400,[12,26,25].map(id=>defaultMember(id,70))],
      ['tower','normal',82722013,51,80,tower],
      ['candy','fire',1270077,1,2,[{...defaultMember(64602),rank:5}]],
      // Water Factory, floor 66. Exeggutor, Kingdra and Qwilfish have 231 speed.
      ['candy','water',109030103,1,120,[103,462,289,74481,130].map(id=>({...defaultMember(id),rank:5})),'2027-02-20',false]
    ];
    for(const [mode,target,seed,fromFloor,toFloor,team,date='2026-12-21',autoSwitch=true] of cases){
      await t.test(mode+' matches every native attack and cleared floor on seed '+seed,async()=>{
        const ug=mode==='underground';
        const q=config(mode,target,{team,seed,fromFloor,toFloor,date,autoSwitch,runs:1});
        const {Game:G,Adventure:A}=g,{step,startTower}=A,{setDice}=G;
        const expected=[],actual=[],ids=new Map();
        let sandbox=false;
        // Dispatch draws the route first. The site starts a separate stream at sandbox entry.
        if(ug)G.setDice=x=>{
          if(!sandbox){engine.setSeed(seed^0x80000000);sandbox=true}
          return setDice(x);
        };
        else A.startTower=(...args)=>{
          G.S.autoSwitch=autoSwitch;
          // Start at the first trainer's name, after the world map is initialized.
          if(mode==='tower'){A.ensure();engine.setSeed(seed)}
          return startTower(...args);
        };
        A.step=()=>{
          const before=A.state.battle;
          const events=step(),battle=A.state.battle??before;
          if(battle)for(const m of [...G.teamMons(),...battle.enemies])ids.set(m.uid,m.id);
          for(const e of events)if(e.type==='attack')expected.push([ids.get(e.uid),ids.get(e.target),e.move.key,e.damage??0]);
          return events;
        };
        try{
          const env={time:date+'T12:00:00Z',daytime:'day',weather:ug?'storm':'clear',
            allowXp:false,allowCapture:false,shinyDex:0,badges:'all'};
          const req={mode,team,fromFloor,env,...(ug?{theme:target}:{type:target,date,maxFloors:toFloor})};
          pinBattleClock(g,env.time);
          const native=await engine.runOnce(req,seed,false);
          const model=prepare(q);
          model.trace=(a,b,m,n)=>actual.push([a.mon.id,b.mon.id,m.key,n]);
          const result=fight(model,randomStream(ug?seed^0x80000000:seed));
          assert.ok(expected.length>0);
          assert.deepEqual(actual,expected);
          assert.equal(fromFloor-1+result.stage,native.maxFloorCleared);
          if(mode==='candy'&&target==='water'){
            assert.equal(model.turnTrial.multi,true);
            assert.equal(result.stage,78);
          }
          if(ug)assert.deepEqual([native.steps,native.maxFloorCleared,result.turns],[207,49,96]);
        }finally{
          A.startTower=startTower;A.step=step;G.setDice=setDice;
        }
      });
    }
  }
  await t.test('Pokéblock damage, stage, KO move and rewards match the offline weekday and weekend plans',async()=>{
    const team=[534,71501,620,68,286,214,106,448,297,57].map(id=>({...defaultMember(id),rank:2}));
    await engine.runOnce({mode:'bloc',team,taste:'atk',target:143,env:{
      time:pinBattleClock(g),weather:'clear',daytime:'day',allowXp:false
    }},834000,false);
    const mons=g.Game.teamMons();
    for(const flavor of ['atk','all']){
      const q=config('bloc',143,{team,flavor,seed:834000});
      const r=simulate(q);
      let blocks=0,rainbow=0,ko=0,total=0;
      for(let j=0;j<q.runs;j++){
        const seed=1+Math.floor(randomStream(q.seed+j)()*2147483646);
        const plan=g.BlocBoss.plan(mons,{boss:q.target,taste:flavor},seed);
        blocks+=plan.got;rainbow+=plan.rb;total+=plan.dmg;
        if(plan.allKo)ko++;
        for(const sample of [r.bloc.lowest,r.bloc.highest]){
          if(sample.trial!==j+1)continue;
          assert.deepEqual([sample.total,sample.stage,sample.hpLeft,sample.turns],[plan.dmg,plan.step,plan.pct,plan.dur]);
          if(plan.allKo)assert.equal(sample.finish.move,plan.events.at(-1)[2]);
        }
      }
      assert.deepEqual([r.total,r.bloc.knockouts,r.bloc.blocks,r.bloc.rainbow],[total,ko,blocks/q.runs,rainbow/q.runs]);
    }
  });
  await t.test('All factory rewards and tower BP match the local game schedule',()=>{
    const rewards=factoryRewards();
    const {candy,tower,scheduledLimit}=targets;
    assert.equal(rewards.length,scheduledLimit/candy.reward);
    for(let floor=1;floor<=scheduledLimit;floor++){
      assert.equal(g.Tower.bpOf(floor),tower.bp+(floor%tower.bossEvery===0?tower.bossBp:0));
      if(floor%candy.reward)continue;
      const {sb,candy:[id,n]}=g.CandyRun.stepOf(floor);
      assert.deepEqual(rewards[floor/candy.reward-1],
        [floor,sb,id==='exp-candy-xl'?n:0,id==='exp-candy-big'?n:0]);
    }
  });
  await t.test('Candy Factory starts at 1 and continues from the reward on 200 to a fight on 201',()=>{
    assert.deepEqual([...g.CONFIG.CANDY_RUN.STARTS],[1]);
    assert.equal(g.CandyRun.floorNode(200).type,'candy');
    const next=g.CandyRun.floorNode(201);
    assert.equal(next.type,'trainer');
    const groups=prepare(config('candy','fire',{fromFloor:200,toFloor:201})).groups;
    assert.equal(groups[0].team.length,0);
    assert.equal(groups[1].heal,true);
    assert.equal(groups[1].team.length,next.team.length);
    assert.equal(groups[1].team[0].statMult,next.statMult);
  });
  for(const [mode,target,rank,bonus,seed,tier=0] of [
    ['zone',150,0,null,630000],['elite',150,3,16,631000,1],['chroma',150,5,20,632000],
    ['chroma',381,5,20,651000],['chapterRaid',70181,3,0,653000]
  ]){
    const q=config(mode,target,{seed,team:party(rank,bonus),tier});
    const req={mode:'zone',team:q.team,target,zoneAttempt:true,elite:mode==='chroma'?5:tier,
      chroma:mode==='chroma'?2:0,env:{time:day+'T12:00:00+08:00',daytime:'day',weather:'clear',
        allowXp:false,allowCapture:false,bossOnly:true,shinyDex:(bonus??0)/2,maxSteps:6000}};
    if(mode==='chapterRaid'){
      const raid=g.MegaChapters.RAIDS.find(r=>r.mega===target);
      setChapterRaidTrialProfile(g);
      Object.assign(req,{foeId:target,target:g.MegaChapters.zoneId(raid.key),rollIndex:0});
    }
    pinBattleClock(g,req.env.time);
    const native=await engine.runOnce(req,seed,true);
    const browser=fight(prepare(q),randomStream(seed));
    assert.ok(native.meter?.rows.length,mode+' battle must start');
    assert.equal(browser.win,native.cleared);
    const damage=Object.fromEntries(native.meter.rows.map(r=>[r.uid,r.dealt]));
    assert.deepEqual(browser.damage,q.team.map((m,i)=>damage['sim_'+(i+1)]??0),mode+' '+target);
  }
});
