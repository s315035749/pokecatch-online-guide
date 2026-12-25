import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import test from 'node:test';
import {verifyReferenceBuild} from './reference-build.mjs';
import {fight} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {candyFloor,floorDates,factoryRewards,randomStream,towerFloor} from '../docs/.vitepress/theme/utils/winFloors.mjs';
import {defaultMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {prepare,simulate} from '../docs/.vitepress/theme/utils/winRate.mjs';
import db from '../docs/.vitepress/data/win-rules.json' with {type:'json'};
import targets from '../docs/.vitepress/data/win-targets.json' with {type:'json'};
import refs from '../docs/.vitepress/data/win-reference.json' with {type:'json'};

const day='2026-12-20';
const party=(rank=0,bonus=null)=>[248,94,212,47,442,130].map(id=>({
  ...defaultMember(id),rank,shiny:bonus!==null,shinyBonus:bonus??0
}));
const config=(mode,target,extra={})=>({mode,target,team:party(),night:false,date:day,seed:630000,runs:100,...extra});

test('Build, inherited moves, multi-hit power and opponent data match the 0.6.32 snapshot',()=>{
  for(const data of [targets,db,refs]){
    assert.equal(data.version,'0.6.32');
    assert.equal(data.build,'d26d21e3d6');
  }
  assert.deepEqual([db.rageTeam,targets.raid.aura],[true,1]);
  assert.equal(Object.keys(db.stats).length,910);
  assert.equal(db.immunity.paralysis.length,55);
  assert.deepEqual(db.immunity.paralysis.toSorted((a,b)=>a-b),Object.keys(db.stats).map(Number).filter(id=>db.stats[id].types.includes('electric')));
  assert.deepEqual([targets.tower.above,targets.raid.size,targets.raid.lent,targets.raid.legends],[10,2,4,1]);
  const pidgeot=targets.chapterRaids.find(row=>row.id===70181);
  assert.deepEqual([pidgeot.hp,pidgeot.power],[7.4,.896]);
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
  assert.equal(prepare(config('chroma',150)).foes[0].max,40851);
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
  assert.deepEqual(tower.team.map(m=>m.id),[474,143,103]);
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

const app=new URL('../../cache/app.js',import.meta.url);
test('Local engine replay matches wins and every party member’s damage meter on five boss encounters',{
  skip:!existsSync(app)&&'requires the local game cache'
},async t=>{
  const identity=verifyReferenceBuild(readFileSync(app),targets);
  // Compare the actual 0.6.32 generation bytes with the local replay engine.
  assert.equal(db.sha256,'a209244c0ee7265284ae49e44d7bfd1a301a923fc2432ec23890ff89291ccbf5');
  assert.equal(identity.sha256,db.sha256);
  const {createEngine,setChapterRaidTrialProfile}=await import('../../sim/core/engine.mjs');
  const engine=await createEngine({autoUpdate:false});
  const {g}=engine;
  g.Game.load();
  await t.test('Pokéblock damage, stage, KO move and rewards match the offline weekday and weekend plans',async()=>{
    const team=[534,71501,620,68,286,214,106,448,297,57].map(id=>({...defaultMember(id),rank:2}));
    await engine.runOnce({mode:'bloc',team,taste:'atk',target:143,env:{
      time:'2026-12-20T12:00:00+08:00',weather:'clear',daytime:'day',allowXp:false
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
    const native=await engine.runOnce(req,seed,true);
    const browser=fight(prepare(q),randomStream(seed));
    assert.ok(native.meter?.rows.length,mode+' battle must start');
    assert.equal(browser.win,native.cleared);
    const damage=Object.fromEntries(native.meter.rows.map(r=>[r.uid,r.dealt]));
    assert.deepEqual(browser.damage,q.team.map((m,i)=>damage['sim_'+(i+1)]??0),mode+' '+target);
  }
});
