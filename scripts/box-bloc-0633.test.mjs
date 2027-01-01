import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import data from '../docs/.vitepress/data/win-targets.json' with {type:'json'};
import {pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {profile} from '../docs/.vitepress/theme/utils/blocBoxCandidates.mjs';
import {strategy} from '../docs/.vitepress/theme/utils/blocBox.mjs';
import {flavors,lootTable,rewards} from '../docs/.vitepress/theme/utils/blocBoxRewards.mjs';
import {requestContext} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {boxSimulation} from '../docs/.vitepress/theme/utils/boxTeam/simulationLink.mjs';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {createRecommendationClient} from '../docs/.vitepress/theme/utils/boxTeam/recommendationClient.mjs';
import {summarize} from '../docs/.vitepress/theme/utils/boxTeam/statistics.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';

function request(id,flavor){
  return {mode:'bloc',target:{id,flavor},context:{simulation:true},revision:7,
    box:pickBox({mons:[{id:72001,level:100,rank:5,shiny:true,taste:{up:{atk:25},h:'spe'},
      ban:['hyperspace-fury','wild-charge']}]}),
    quality:'quick',seeds:{scout:97000000,screen:97010000,verify:97020000}};
}

test('Pokéblock teams keep the distinct R5 form count through simulation without fielding locked helpers',()=>{
  const q=request(317,'all');
  const mon=(id,rank=5)=>({id,rank,level:100});
  q.box=pickBox({mons:[mon(493),{...mon(493),shiny:true},mon(49301,4),mon(49302)],
    lastTick:51,pension:{mons:[{mon:mon(49303),sup:true,at:50}]}});
  const {stock}=requestContext(q);
  assert.deepEqual(stock.members.map(m=>m.id),[493,493,49301,49302]);
  assert.deepEqual(stock.heldSupports.map(m=>m.id),[49303]);
  const link=boxSimulation(q,{order:['7:0'],selected:{first:123,n:100}});
  assert.equal(link.team[0].arceusR5,3);
  assert.equal(teamSimulation({version:1,request:link}).request.team[0].arceusR5,3);
});

test('manual targets cover all bosses and all six reward schedules without a date',()=>{
  assert.equal(data.bloc.bosses.length,16);
  assert.ok(strategy.includes('/'+data.version+'/'+data.build+'/'));
  for(const id of data.bloc.bosses)for(const flavor of [...flavors,'all']){
    const q=request(id,flavor),scope=requestContext(q);
    assert.equal(scope.status,'ready');
    assert.deepEqual(scope.target,q.target);
    const table=lootTable(scope.target),mixed=flavor==='all';
    assert.equal(table.findIndex(r=>r.rainbow>=3),mixed?7:8);
    assert.equal(table.at(-1).rainbow,mixed?5:3);
    for(const r of table)for(const color of flavors)
      assert.equal(r.colors[color],mixed?r.blocks/5:color===flavor?r.blocks:0);
  }
  assert.equal(requestContext(request(297,'hp')).status,'invalid');
  assert.equal(requestContext(request(72001,'all')).status,'invalid');
});

test('timed scout follows current signature moves and the neutral fallback under immunity',()=>{
  const inspect=(id,level,boss,ban=[])=>profile({id,level,ban,shiny:false,rank:0,shinyBonus:0},
    {id:boss,flavor:'all'});
  assert.equal(inspect(72001,100,518).attack,'hyperspace-fury');
  assert.equal(inspect(717,100,214).attack,'oblivion-wing');
  assert.equal(inspect(72001,100,518,['hyperspace-fury']).edit.change.restore[0],'hyperspace-fury');
  const p=inspect(172,30,450);
  assert.equal(p.attack,'shock-wave');
  assert.equal(p.edit,undefined);
  const banned=inspect(172,30,450,['shock-wave']);
  assert.ok(p.output>banned.output);
  assert.deepEqual(banned.edit.change.restore,['shock-wave']);
});

// Use the actual recommendation worker with its local compute slot. It
// retains the solver between messages just as a warm browser tab does.
test('background cache, imported bans and simulation agree on the retained sample',async t=>{
  const exits=[];
  const url=new URL('../docs/.vitepress/theme/utils/boxTeam/recommend.worker.mjs',import.meta.url);
  function workerFactory(){
    const w=new Worker("const {parentPort:p}=require('node:worker_threads');"+
      "globalThis.self={postMessage:m=>p.postMessage(m)};import("+JSON.stringify(url.href)+
      ").then(()=>p.on('message',data=>self.onmessage({data})))",{eval:true,execArgv:[]});
    exits.push(new Promise(resolve=>w.once('exit',resolve)));
    const api={postMessage:m=>w.postMessage(m),terminate:()=>w.terminate()};
    w.on('message',data=>api.onmessage({data}));
    w.on('error',err=>api.onerror(err));
    return api;
  }
  const client=createRecommendationClient({workerFactory,limit:1});
  t.after(async()=>{client.dispose();await Promise.all(exits);});
  const input=request(518,'all'),before=structuredClone(input);
  async function check(q,cached){
    const result=await client.start(q).result;
    assert.equal(result.status,'complete',result.reason);
    assert.equal(result.strategy,strategy);
    assert.equal(result.scout.computed===0,cached);
    assert.equal(result.final.computed===0,cached);
    const plan=result.recommended;
    const replay=JSON.parse(JSON.stringify(boxSimulation(q,plan)));
    assert.deepEqual([replay.target,replay.flavor,replay.seed,replay.runs],
      [q.target.id,q.target.flavor,97020000,100]);
    assert.equal(Object.hasOwn(replay,'date'),false);
    assert.equal(replay.team[0].id,72001);
    assert.equal(replay.team[0].h,'spe');
    assert.deepEqual(replay.team[0].up,{atk:25});
    assert.deepEqual(replay.team.map(m=>m.ban),plan.bans);
    assert.deepEqual(rewards(lootTable(q.target),summarize(replay,[simulateBatch(replay)])),plan.selected);
    return plan;
  }
  const first=await check(input,false);
  assert.deepEqual(first.changes.flatMap(c=>c.restore),['hyperspace-fury']);
  const again=await check(input,true);
  assert.deepEqual(again.selected,first.selected);
  const open=structuredClone(input);
  open.box.mons[0].ban=[];
  assert.deepEqual((await check(open,true)).changes,[]);
  await check(request(518,'def'),false);
  await check(request(297,'def'),false);
  await check({...input,revision:8},false);
  assert.deepEqual(input,before);
});
