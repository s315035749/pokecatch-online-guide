import assert from 'node:assert/strict';
import test from 'node:test';
import {example} from './box-underground-example.mjs';
import {requestContext,orderedTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {boxMatchups} from '../docs/.vitepress/theme/utils/undergroundBoxMatchups.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {undergroundMatchups} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {fullWindow,projectBranches} from '../docs/.vitepress/theme/utils/undergroundBoxProjection.mjs';
import {createRecommendationSolver} from '../docs/.vitepress/theme/utils/boxTeam/recommendations.mjs';

function input(){
  const scope=requestContext({...example(3,1),mode:'underground'});
  const {team,condition}=orderedTeam(scope,{order:scope.stock.members.map(m=>m.key)});
  return {...condition,team,boxClock:true,perSeed:true,underTiming:true,runs:16,seed:444080001};
}

test('adjacent starts and permutations reuse only static pairs, preserving ties, colours and per-trial timing',()=>{
  const q=input(),[a,b,c]=q.team;
  const other={...b,id:a.id,shiny:!a.shiny,ban:[]};
  const lookup=boxMatchups();
  let table;
  for(const [team,fromFloor] of [[[a,other,c],1],[[c,other,a],25],[[other,a,c],50],[[a,c,other],1]]){
    const request={...q,team,fromFloor};
    const actual=simulateBatch(request,undefined,model=>{
      const current=lookup(model);
      if(table)assert.equal(current,table);
      table=current;
      return current;
    });
    assert.deepEqual(actual,simulateBatch(request,undefined,undergroundMatchups()));
  }
  assert(table.size>0);
  for(const change of [{target:'dark'},{night:!q.night},{team:[a,{...other,level:99},c]},
    {team:[a,other,{...c,ban:['tackle']}]},{team:[a,other,{...c,source:'loan'}]}]){
    const request={...q,team:[a,other,c],fromFloor:1,...change};
    const before=lookup({condition:{...q,team:[a,other,c],fromFloor:1}});
    assert.notEqual(lookup({condition:request}),before);
  }
});

test('full-window projection preserves paired maxima and exact deadline rounding',()=>{
  const trip=(theme,ms)=>({theme,trials:2,terminal:{1:1,2:1},clock:ms.map((v,i)=>v*1024+i+1)});
  const a=trip('flooded',[60000,120000]),b=trip('dark',[180000,60000]);
  const bound=fullWindow([[[{row:a},{row:b}]]],1);
  assert(bound>3);assert.equal(fullWindow([[[{row:{}}]]],1),Infinity);
  const plan={count:2,branches:{opening:['flooded','dark'],nodes:{'':{trips:[a,b]}}}};
  const endpoint=(_,f)=>({eq:f,candy:f,shards:0,geodeEq:0,geodes:[0,0,0,0,0],scores:[f]});
  const full=projectBranches(plan,bound,endpoint);
  assert.equal(full.complete,2);
  assert.deepEqual(projectBranches(plan,bound,endpoint,undefined,true),full);
  const exact=projectBranches(plan,3,endpoint);
  assert.equal(exact.complete,1);assert(exact.scheduled.candy<full.full.candy);
});

test('a cached full day cannot hide a late tail when the nomination stays valid',async t=>{
  const now=Date.parse('2026-12-28T22:45:00Z');
  t.mock.timers.enable({apis:['Date'],now});
  const q=example(3,4);
  q.mode='underground';q.target.starts=[1];delete q.windowMinutes;
  q.context={simulation:true,snapshot:'new-day',goal:{stones:[2,4],candy:true},undergroundExpires:now+15*60000};
  const solver=createRecommendationSolver('underground',{workerFactory:()=>({
    terminate(){},postMessage(msg){
      const {seed,runs:n}=msg.input;
      const clock=Array.from({length:n},(_,i)=>(i%2?12:2)*60000*1024+190);
      const result={seed,n,counts:{190:n},exits:0,turns:0,damage:0,wins:0,totalDurationMs:7*60000*n,clock};
      queueMicrotask(()=>this.onmessage({data:{...msg,result}}));
    }
  })});
  t.after(()=>solver.dispose());
  const run=focus=>solver.start({...q,undergroundFocus:focus}).result;
  const first=await run('stones');
  t.mock.timers.tick(60000);
  const hot=await run('balanced');
  assert.equal(hot.income.today.remaining,14);assert(hot.coverage.panelsReused);
  assert.deepEqual(hot.coverage.comparisons,first.coverage.comparisons);
  t.mock.timers.tick(120000);
  const late=await run('candy');
  assert(late.coverage.panelsReused);assert.equal(late.computed,0);
  assert.equal(late.income.today.remaining,12);
  assert.equal(late.income.today.complete,late.income.today.n/2);
  assert(late.income.today.scheduled.candy<late.income.today.full.candy);
});
