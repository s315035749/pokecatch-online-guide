import assert from 'node:assert/strict';
import test from 'node:test';
import {pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import rules from '../docs/.vitepress/data/box-rules.json' with {type:'json'};
import {createRecommendationSolver} from '../docs/.vitepress/theme/utils/boxTeam/recommendations.mjs';
import {computeBlock} from '../docs/.vitepress/theme/utils/boxTeam/computeBlock.mjs';
import {orderedTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {summarize} from '../docs/.vitepress/theme/utils/boxTeam/statistics.mjs';
import {createEliteSolver} from '../docs/.vitepress/theme/utils/eliteBox.mjs';
import {eliteScope} from '../docs/.vitepress/theme/utils/eliteBoxGate.mjs';
import {battleDetails} from '../docs/.vitepress/theme/utils/eliteBoxCandidates.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';

const workerFactory=()=>({terminate(){},postMessage(data){
  queueMicrotask(()=>computeBlock(data,value=>this.onmessage({data:value})));
}});
const options={events:null,workerFactory};
const make=()=>createRecommendationSolver('elite',options);
const dex=Object.fromEntries(Object.values(rules.pools).flat().map(id=>[id,{shiny:1}]));
const pair=[['confuse-ray','supersonic'],[]];
function input(bans=[[],[]]){
  const mons=[226,303].map((id,i)=>({id,level:100,rank:5,shiny:true,ban:bans[i],
    taste:{up:{[i?'atk':'spa']:25},h:i?'spa':'atk'}}));
  return {mode:'elite',revision:72,quality:'quick',night:false,box:pickBox({mons,dex,autoSwitch:true}),
    context:{simulation:true},target:{id:382,tier:0,encounter:'zone'},eliteMoveTrial:true};
}
const comparison=r=>r.plans.map(({order,opening,bans,counts,selected})=>({order,opening,bans,counts,selected}));

test('disabled by default, no league trial, admission and order budgets remain binding',async t=>{
  const solver=make();t.after(solver.dispose);
  const q=input();delete q.eliteMoveTrial;
  const old=await solver.start(q).result;
  assert.equal(old.status,'complete');assert.ok(old.pilot.edits>0);
  assert.equal('moveTrial' in old,false);
  assert.deepEqual((await solver.start({...q,eliteMoveTrial:false}).result).plans,old.plans);
  const league=await solver.start({...input(),target:{id:'sinnoh',tier:2,encounter:'league'},maxOrders:1}).result;
  assert.equal(league.status,'complete');assert.equal('moveTrial' in league,false);
  assert.equal((await solver.start({...input(),maxOrders:0}).result).reason,'BUDGET_EXHAUSTED');
  const locked={...input(),target:{id:150,tier:1},context:{unlocked:false}};
  assert.equal((await solver.start(locked).result).status,'locked');
});

test('cold open, imported and shuffled bans yield the same ordered teams, paired decision and battle reports',async()=>{
  let first;
  for(const bans of [[[],[]],[['tackle'],['fairy-wind']],[['supersonic'],['crunch']]]){
    const solver=make(),q=input(bans),copy=structuredClone(q);
    try{
      const r=await solver.start(q).result;
      assert.equal(r.status,'complete');assert.equal(r.pilot.edits,0);
      const p=r.plans[0],row=r.moveTrial.teams[0];
      assert.deepEqual(row.bans,pair);assert.deepEqual(p.bans,pair);
      assert.deepEqual(p.order,['72:0','72:1']);
      const gain=keys=>row.decision.find(x=>JSON.stringify(x.bans[0])===JSON.stringify(keys)&&!x.bans[1].length).value;
      assert.ok(gain(pair[0])>gain([]));
      for(const move of pair[0])assert.ok(gain([move])<=gain([]));
      const {scope}=eliteScope(q);
      for(const plan of r.plans){
        const {condition,team}=orderedTeam(scope,{order:plan.order,changes:plan.changes});
        assert.deepEqual(team.map(m=>m.ban),plan.bans);
        assert.deepEqual(battleDetails(scope,plan).opening,plan.opening);
        const block=simulateBatch({...condition,team,seed:23001,runs:100});
        assert.deepEqual(summarize(condition,[block]),plan.selected);
      }
      first??=r;
      assert.deepEqual(comparison(r),comparison(first));
      assert.deepEqual(r.moveTrial.teams,first.moveTrial.teams);
      assert.deepEqual(q,copy);
    }finally{solver.dispose();}
  }
});

test('progress, same-prefix upgrade, replay, custom seed isolation, revision and cancellation',async t=>{
  const solver=createEliteSolver(options);t.after(solver.dispose);
  const q=input([['tackle'],['fairy-wind']]),events=[];
  const cancel=solver.start(q,e=>{if(e.phase==='moves')cancel.cancel();});
  assert.equal((await cancel.result).status,'cancelled');
  const quick=await solver.start(q,e=>{if(e.phase==='moves')events.push(e);}).result;
  assert.deepEqual(quick.plans[0].bans,pair);
  assert.equal(events[0].done,0);assert.equal(events.at(-1).step,'complete');
  assert.equal(events.at(-1).done,quick.moveTrial.computed);
  assert.ok(events.every((e,i)=>e.done<=e.total&&(!i||events[i-1].done<=e.done)));
  assert.equal(quick.moveTrial.upperBound,2700);
  const up=await solver.start({...q,quality:'standard'}).result;
  assert.equal(up.moveTrial.teams.length,2);
  assert.equal(up.moveTrial.upperBound,10200);
  assert.equal(up.moveTrial.reused,quick.moveTrial.computed);
  assert.ok(up.moveTrial.computed+up.moveTrial.reused<=up.moveTrial.upperBound);
  const deep=await solver.start({...q,quality:'deep'}).result;
  assert.equal(deep.moveTrial.upperBound,34200);
  assert.equal(deep.moveTrial.reused,up.moveTrial.computed+up.moveTrial.reused);
  assert.ok(deep.moveTrial.teams.every(t=>t.panels.every(p=>p.runs<=2000)));
  assert.equal(deep.plans[0].selected.n,10000);
  const repeat=await solver.start(q).result;
  assert.equal(repeat.moveTrial.computed,0);assert.deepEqual(repeat.plans,quick.plans);
  const shifted=await solver.start({...q,seeds:{screen:4100001,verify:4100101}}).result;
  assert.ok(shifted.moveTrial.seed>4110100);
  const fresh=await solver.start({...q,revision:73}).result;
  assert.equal(fresh.moveTrial.reused,0);
  solver.clear();assert.equal((await solver.start(q).result).moveTrial.reused,0);
});

test('live Elite I triple still triggers held-out tie review, with separate exhaustion state',async t=>{
  const solver=make();t.after(solver.dispose);
  const mons=[589,72141,623,617,150,135].map((id,i)=>({id,level:100,rank:i>=4?1:3,shiny:true,
    taste:i<3?{up:{atk:25},h:'spa'}:{up:{spa:25},h:'atk'}}));
  const q={...input(),box:pickBox({autoSwitch:false,mons}),target:{id:150,tier:1},context:{unlocked:true,eliteBest:0}};
  const r=await solver.start(q).result;
  assert.equal(r.status,'complete');assert.equal(r.tieImpact.n,100);
  assert.deepEqual(r.tieImpact.reference.order,r.plans[0].order);
  assert.deepEqual(r.tieImpact.reference.bans,r.plans[0].bans);
  const capped=await solver.start({...q,budget:{tieSamples:0}}).result;
  assert.equal(capped.tieImpact.state,'unverified');assert.deepEqual(capped.plans,r.plans);
});
