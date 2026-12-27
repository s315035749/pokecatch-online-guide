import assert from 'node:assert/strict';
import test from 'node:test';
import {createBlockComputer} from '../docs/.vitepress/theme/utils/boxTeam/computeBlock.mjs';
import {undergroundMatchups,climbGroups,fight} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {defaultMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {randomStream} from '../docs/.vitepress/theme/utils/winFloors.mjs';
import {prepare,simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {createUndergroundSamples} from '../docs/.vitepress/theme/utils/undergroundBoxSamples.mjs';
import {ranges} from '../docs/.vitepress/theme/utils/boxTeam/statistics.mjs';
import {moveOptions} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import db from '../docs/.vitepress/data/win-rules.json' with {type:'json'};
const team=[72481,212,130].map((id,i)=>({...defaultMember(id),key:'1:'+i,rank:5,ban:[],source:i?'box':'loan'}));
const base={mode:'underground',target:'dark',team,fromFloor:1,autoSwitch:true,night:false,seed:13001,runs:10,perSeed:true};
const change=fields=>({...base,team:team.map((m,i)=>i===1?{...m,...fields}:m)});
const banned=change({ban:[moveOptions(team[1])[0]]});
const variants=[base,banned,base,{...base,team:team.toReversed()},change({up:{atk:25},h:'spa'}),
  change({taste:'atk',tastePct:18}),change({shiny:true,shinyBonus:12}),change({shiny:true,shinyBonus:20}),
  change({rank:0,level:33}),change({id:132}),{...base,night:true},{...base,target:'ancient',fromFloor:350},
  {...base,target:'crystal',fromFloor:75},{...base,target:'galleries',fromFloor:100},
  {...base,target:'flooded',fromFloor:50},{...base,target:'volcanic',fromFloor:150},
  {...base,team:team.map(m=>({...m,source:'box'}))},base];

test('static options only live for one formation, environment and build',()=>{
  const lookup=undergroundMatchups();let last;
  for(const condition of variants){
    const model={condition,weather:'clear'};
    const table=lookup(model);assert.notEqual(table,last);
    assert.equal(lookup({...model,condition:{...condition,seed:23001,runs:100,perSeed:false}}),table);
    last=table;
  }
  const opts={condition:base,weather:'rain'};const rain=lookup(opts);assert.notEqual(last,rain);
  assert.notEqual(lookup({...opts,weatherDamage:{water:1.2}}),rain);
  const normal=lookup(opts),build=db.build;
  try{db.build='different';assert.notEqual(lookup(opts),normal);}finally{db.build=build;}
  const table=lookup(opts);for(let i=0;i<13000;i++)table.set(i,i);
  assert.equal(table.size,12288);assert.equal(table.has(12999),false);
});

test('adjacent, reordered and repeated blocks retain each seed and fresh combat state',()=>{
  const run=createBlockComputer();let block=0;
  for(const [i,input] of variants.entries())for(const seed of [13001,23001,13001]){
    const request={...input,seed},messages=[];
    run({input:structuredClone(request),block:block++,revision:i<10?1:2,jobId:i<5?11:12},r=>messages.push(r));
    assert.deepEqual(messages.at(-1).result,simulateBatch(request));
  }
});

test('fast underground duels preserve every trial, including dispatch time and floor tails',()=>{
  const lookup=undergroundMatchups();
  for(const [i,target] of ['flooded','volcanic','crystal','dark','ancient','galleries'].entries()){
    for(const [j,fromFloor] of [1,50,75,100,150,350].entries()){
      const request={...variants[(i*6+j)%variants.length],target,fromFloor,
        seed:31001+i*1000+j*100,runs:10,night:!!((i+j)%2),underTiming:true};
      assert.deepEqual(simulateBatch(request,undefined,lookup),simulateBatch(request),target+' F'+fromFloor);
    }
  }
});

// Include the route and battle draw streams, health, status and replacements.
function trace(q,formation){
  const model=prepare(q),climb=climbGroups(model,formation),roll=randomStream(q.seed^0x80000000);
  const draws=[],events=[];
  const result=fight(model,()=>{const v=roll();draws.push(v);return v;},climb(0),(g,r,v)=>{
    events.push([g.floor,g.guard,g.heal,g.team,g.offset,r.turns,!!r.exited,v.entryHp,v.active,v.statuses,
      v.enemies.map(x=>[x.hp,x.status,x.age]),v.missedActions,v.finish]);
  });
  return {draws,events,result};
}
test('warm route matches normal replay on changing weather, statuses, draws, guards and enemy indices',()=>{
  const formation=undergroundMatchups();
  for(const q of variants)for(const seed of [23001,23002]){
    const input={...q,seed};assert.deepEqual(trace(input,formation),trace(input));
  }
});

test('workers keep a formation, share tail work and never count out-of-order results as cached',async t=>{
  const pending=[],posted=[],events=[];let serial=0;
  function factory(){
    const slot=serial++;
    return {terminate(){},postMessage(msg){
      const {seed,runs:n,team}=msg.input;posted.push([slot,team[1].ban.length,seed]);
      pending.push(()=>this.onmessage({data:{...msg,result:{seed,n,trials:Array.from({length:n},(_,i)=>({seed:seed+i})),counts:{[seed%50]:n},exits:0,turns:n,damage:0,wins:0}}}));
    }};
  }
  Object.assign(factory,{limit:2,device:{hardwareConcurrency:8,deviceMemory:8}});
  const pool=createUndergroundSamples(factory);t.after(()=>pool.dispose());
  const parts=ranges('deep','screen',{screen:13001});
  const start=()=>pool.scan(1,[base,banned],parts,p=>events.push(p));
  const run=start();assert.deepEqual(posted,[[0,0,13001],[1,1,13001]]);
  // Finish the second worker's queue first, then steal work from the first.
  while(pending.length)pending.pop()();
  const r=await run;assert.deepEqual([r.computed,r.reused,posted.length],[200,0,20]);
  assert.ok(posted.some(([slot,variant])=>slot===1&&variant===0));
  assert.equal(new Set(posted.map(row=>row.slice(1).join('/'))).size,20);
  assert.ok(events.every((e,i)=>e.done===10*(i+1)));const warm=await start();
  assert.deepEqual(warm.stats,r.stats);assert.equal(warm.reused,200);assert.equal(warm.computed,0);
});
