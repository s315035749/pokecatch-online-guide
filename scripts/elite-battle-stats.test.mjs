import assert from 'node:assert/strict';
import test from 'node:test';
import {example,nodeSolver} from './box-elite-example.mjs';
import {pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {assess} from '../docs/.vitepress/theme/utils/eliteBox.mjs';
import {createScheduler} from '../docs/.vitepress/theme/utils/boxTeam/scheduler.mjs';
import {boxSimulation} from '../docs/.vitepress/theme/utils/boxTeam/simulationLink.mjs';
import {summarize} from '../docs/.vitepress/theme/utils/boxTeam/statistics.mjs';
import {defaultMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {fight} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {randomStream} from '../docs/.vitepress/theme/utils/winFloors.mjs';
import {prepare,simulate,simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';

const fields=['n','wins','rate','interval','exits','avgDamage','avgTurns','winTurns','avgWinTurns','min','max','damage','alive',
  'avgFainted','total','turns','avgCleared','avgStage','catchRate','catchChance','catchIn100','attempts',
  'steps','avgSteps','directDefeats'];
function check(stats,q){
  const direct=simulate(q);
  for(const key of fields)assert.deepEqual(stats[key],direct[key],key);
  assert.deepEqual([stats.first,stats.last],[q.seed,q.seed+q.runs-1]);
  assert.equal(stats.damage.reduce((s,x)=>s+x,0),stats.total);
  assert.equal(stats.alive.length,q.team.length);
  assert.equal(stats.avgFainted,stats.alive.reduce((s,x)=>s+(q.runs-x),0)/q.runs);
}
const input={mode:'elite',target:150,tier:0,night:false,autoSwitch:true,seed:891001,runs:100,
  team:[248,94,212,47,442,130].map(id=>({...defaultMember(id),rank:5,shiny:true,shinyBonus:20}))};

test('unequal blocks preserve whole-attempt extrema, slots, survival and capture fields',()=>{
  for(const spec of [
    {encounter:'zone',team:[defaultMember(25),{...defaultMember(25),shiny:true,rank:4}]},
    {encounter:'roam',target:243},{encounter:'mega',target:71501},
    {encounter:'chroma',target:386,forme:38602},{encounter:'chroma',target:64903},
    {encounter:'chapterRaid',target:70181,shinyFoe:false},
    {encounter:'chapterRaid',target:74481,shinyFoe:true,autoSwitch:false},
    {tier:3,target:71501},{tier:5,target:150},{encounter:'league',target:'kanto',tier:1}
  ]){
    const q={...input,...spec};
    const parts=[[0,1],[1,26],[27,73]].map(([offset,runs])=>simulateBatch({...q,seed:q.seed+offset,runs}));
    const original=structuredClone(parts);
    const merged=summarize(q,parts);
    assert.equal(typeof parts[0].damage,'number');
    assert.deepEqual(merged,summarize(q,[simulateBatch(q)]));
    check(merged,q);
    if(q.encounter&&q.encounter!=='league'){
      assert.ok(merged.avgSteps>0);
      assert.ok(Number.isInteger(merged.directDefeats));
    }else assert.deepEqual([merged.catchRate,merged.avgSteps,merged.directDefeats],[0,undefined,undefined]);
    merged.damage[0]++;
    assert.deepEqual(parts,original);
  }
});

test('the real worker selects the accepted restoration, or keeps the original ban',async t=>{
  const solver=nodeSolver();
  t.after(()=>solver.close());
  for(const tier of [1,2]){
    const q={...example({tier,autoSwitch:tier===1}),mode:'elite',...tier===2&&{maxOrders:3}};
    const {plans:[plan]}=await solver.start(q).result;
    const accepted=tier===1;
    assert.deepEqual(plan.proposed,[{key:'21:2',restore:['megahorn']}]);
    assert.equal(plan.decision,accepted?'improved':'retain');
    assert.deepEqual(plan.selected,accepted?plan.adjusted:plan.baseline);
    const req=boxSimulation(q,plan);
    assert.deepEqual(req.team.find(m=>m.id===589).ban,accepted?[]:['megahorn']);
    assert.deepEqual([req.seed,req.runs],[23001,100]);
    check(plan.selected,req);
    assert.deepEqual(q.box.mons[2].ban,['megahorn']);
  }
});

test('accepted disable uses only its verification stream, with no replay or tie contamination',async t=>{
  const calls=[];
  const scheduler=createScheduler({events:null,workerFactory:()=>({terminate(){},postMessage(data){
    const {input}=data;
    calls.push([input.seed,input.runs]);
    queueMicrotask(()=>this.onmessage({data:{...data,result:simulateBatch(input)}}));
  }})});
  t.after(()=>scheduler.dispose());
  const q={...example(),mode:'elite',seeds:{screen:13011,verify:23001},
    order:[2,8,6,3,5,4].map(i=>'21:'+i),changes:[{key:'21:2',disable:['x-scissor']}]};
  const run=async()=>assess((await scheduler.start(q).result).plans[0]);
  const plan=await run();
  assert.deepEqual(calls,[[13011,10],[13011,10],[23001,100],[23001,100]]);
  assert.deepEqual(plan.changes,q.changes);
  assert.deepEqual([plan.baseline.wins,plan.selected.wins],[1,20]);
  const req=boxSimulation(q,plan);
  assert.deepEqual(req.team[0].ban,['megahorn','x-scissor']);
  check(plan.selected,req);
  const {paired:[{linear,binary}]}=await scheduler.paired(q,[{seed:8100001,runs:100}]).result;
  for(const [batch] of [linear,binary]){
    assert.equal(batch.outcomes.length,100);
    assert.equal(batch.party,undefined);
  }
  const count=calls.length;
  assert.deepEqual((await run()).selected,plan.selected);
  assert.equal(calls.length,count);
});

test('Unova League counts one final state per run, in formation order despite auto-switch',async t=>{
  const solver=nodeSolver();
  t.after(()=>solver.close());
  const q={...example(),mode:'elite',target:{id:'unova',tier:1,encounter:'league'},night:true,
    context:{simulation:true},maxOrders:3,quality:'standard'};
  const {plans:[plan]}=await solver.start(q).result;
  const req=boxSimulation(q,plan);
  assert.notDeepEqual(plan.opening,plan.order);
  assert.equal(req.runs,1000);
  check(plan.selected,req);
  const model=prepare(req),alive=req.team.map(()=>0),damage=req.team.map(()=>0);
  assert.equal(model.groups.length,6);
  let fallen=0;
  for(let i=0;i<req.runs;i++){
    const end=fight(model,randomStream(req.seed+i));
    fallen+=end.alive.filter(v=>!v).length;
    for(const [slot,value] of end.damage.entries()){
      alive[slot]+=Number(end.alive[slot]);
      damage[slot]+=value;
    }
  }
  assert.deepEqual(plan.selected.alive,alive);
  assert.deepEqual(plan.selected.damage,damage);
  assert.equal(plan.selected.avgFainted,fallen/req.runs);
});

test('blocked entry has no plan, while a legal zero stays zero even with no damage',async t=>{
  const solver=nodeSolver();
  t.after(()=>solver.close());
  const blocked=await solver.start({...example(),context:{unlocked:false,eliteBest:0}}).result;
  assert.equal(blocked.status,'locked');
  assert.equal(blocked.plans,undefined);
  const q={...example(),mode:'elite',target:{id:150,tier:5},box:pickBox({mons:[{id:25,level:1}]}),
    context:{simulation:true},seeds:{screen:13001,verify:23501}};
  const {outcome,plans:[plan]}=await solver.start(q).result;
  const s=plan.selected;
  assert.equal(outcome,'zero-wins');
  assert.deepEqual([s.winTurns,s.avgWinTurns],[0,null]);
  assert.deepEqual([s.n,s.wins,s.rate,s.min,s.max,s.avgDamage,s.damage,s.alive,s.avgFainted],
    [100,0,0,0,0,0,[0],[0],1]);
  check(s,boxSimulation(q,plan));
  assert.throws(()=>simulateBatch({...input,tier:1,team:[]}),/Invalid party/);
  assert.throws(()=>summarize(input,[]),/Missing battle samples/);
  assert.throws(()=>summarize(input,[{seed:23501,n:0}]),/Missing battle samples/);
});

test('older blocks do not fabricate member results or missing direct defeats',()=>{
  const q={...input,encounter:'chroma',runs:50};
  const a=simulateBatch(q),b=simulateBatch({...q,seed:q.seed+50});
  const {party,directDefeats,winTurns,...legacy}=b;
  const old=summarize(q,[a,legacy]);
  assert.equal(old.n,100);
  assert.equal(old.avgSteps,(a.steps+b.steps)/100);
  for(const key of ['damage','alive','avgFainted','min','max','directDefeats','winTurns','avgWinTurns'])assert.equal(old[key],undefined);
  const short=simulateBatch({...q,seed:b.seed,team:q.team.slice(0,2)});
  assert.throws(()=>summarize(q,[a,short]),/Mismatched party slots/);
});

test('a live three-way speed tie keeps the paired review separate from both finalists',async t=>{
  const mons=[589,72141,623,617,150,135].map((id,i)=>({id,level:100,rank:i>=4?1:3,shiny:true,
    taste:i<3?{up:{atk:25},h:'spa'}:{up:{spa:25},h:'atk'}}));
  const q={revision:7,box:pickBox({autoSwitch:false,mons}),mode:'elite',target:{id:150,tier:1},
    night:false,context:{unlocked:true,eliteBest:0}};
  const solver=nodeSolver();
  t.after(()=>solver.close());
  const {plans,tieImpact}=await solver.start(q).result;
  assert.equal(tieImpact.n,100);
  for(const plan of plans){
    assert.deepEqual([plan.selected.first,plan.selected.n,plan.selected.multiTieRuns],[23001,100,100]);
    check(plan.selected,boxSimulation(q,plan));
  }
  const noReview=await solver.start({...q,budget:{tieSamples:0}}).result;
  assert.deepEqual(noReview.plans,plans);
});

test('win-only rounds merge integer totals across uneven blocks and skip exits',()=>{
  const q={...input,encounter:'zone'};
  const blocks=[{seed:1,n:7,wins:1,exits:2,turns:16,winTurns:10,damage:100},
    {seed:8,n:3,wins:3,exits:0,turns:60,winTurns:60,damage:300}];
  const stats=summarize(q,blocks);
  assert.deepEqual([stats.n,stats.wins,stats.winTurns,stats.avgWinTurns,stats.avgTurns],[10,4,70,17.5,7.6]);
  const batch=simulateBatch({...q,perSeed:true});
  const wins=batch.trials.filter(t=>t.win);
  assert.equal(batch.winTurns,wins.reduce((sum,t)=>sum+t.turns,0));
  assert.equal(simulateBatch({...q,tieRule:'binary'}).winTurns,undefined);
});
