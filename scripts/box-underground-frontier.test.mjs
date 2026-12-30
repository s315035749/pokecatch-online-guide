import test from 'node:test';
import assert from 'node:assert/strict';
import {example} from './box-underground-example.mjs';
import {createRecommendationSolver} from '../docs/.vitepress/theme/utils/boxTeam/recommendations.mjs';
import {loanPool} from '../docs/.vitepress/theme/utils/undergroundLoanPool.mjs';
import {chooseGoal,goalModel,rewardFrontier} from '../docs/.vitepress/theme/utils/undergroundBoxGoals.mjs';
import {selectBranchPlans} from '../docs/.vitepress/theme/utils/undergroundBoxPolicy.mjs';

const goal={stones:[3,4],candy:true};
const modes=['candy','stones','balanced'];
const day=(id,scores,candy,errors=[0,0],loans=0,layout=[4,4,2])=>({
  id,branches:{},layout,visits:layout.length,minutes:120,count:10,dayCount:10,expectedLoans:loans,
  today:{scheduled:{scores,candy,errors}}
});
test('a less precise and strictly worse plan cannot survive at the expense of its dominator',()=>{
  const top=day('top',[10,1],1),better=day('better',[9,8],8),noisy=day('noisy',[8,7],7,[2,0]);
  const rows=[top,noisy,better];
  assert.deepEqual(rewardFrontier(goal,rows),[top,better]);
  for(const order of [rows,rows.toReversed()]){
    assert.equal(chooseGoal(goal,order,false,'stones'),top);
    assert.equal(chooseGoal(goal,order,false,'candy'),better);
    assert.equal(chooseGoal(goal,order,false,'balanced'),better);
  }
  const late=day('late',[2,1],3);
  late.goalTotals={scores:[500,500],candy:500,errors:[0,0]};
  for(const mode of modes)assert.equal(chooseGoal(goal,[late,better],false,mode),better);
  const lower=day('overlap',[9.99,9],6,[.02,0]);
  assert.equal(chooseGoal(goal,[top,lower],false,'stones'),lower);
  const sugar=day('sugar',[8,7],20,[2,0]);
  assert.equal(chooseGoal(goal,[top,better,sugar],false,'stones'),top);
  assert.equal(chooseGoal(goal,[top,better,sugar],false,'candy'),sugar);
});

test('the same complete plans compete with the owned and easy floors on a common scale',()=>{
  const own=day('owned',[8,1],8),a=day('guest',[8.2,2],7.9,[0,0],3);
  const b=day('split',[9,3],7.95,[0,0],2,[2,4,4]),c=day('slow',[7,1],7,[0,0],10);
  const rows=[a,own,c,b];
  for(const mode of modes){
    const {income,easy}=selectBranchPlans(goal,rows,4,mode);
    assert.equal(easy,mode==='candy'?own:a);
    assert.equal(income,mode==='candy'?own:b);
    assert(!income.layout.includes(1));
  }
});

// Four physical owners, two repeatable guest templates, four visible caves.
// Pilot sugar prefers F1. The second sample reverses that order. Formations
// and bans within a pairing are deliberately equivalent in this fixture.
test('mixed and pure-stone nominations recover the missed start and match enumeration',async t=>{
  const q=example(4,4),pool=[149,373].map(id=>loanPool().find(m=>m.id===id&&!m.shiny));
  q.box.shinyDex=[];q.box.underground.best=150;
  q.box.mons=[94,130,212,248].map(id=>({...loanPool().find(m=>m.id===id&&!m.shiny),level:35,rank:0,source:'box',away:false}));
  q.mode='underground';q.night=false;q.windowMinutes=1440;q.target.starts=[1,150];
  q.context={simulation:true,snapshot:'new-day',borrowTier:4,goal};
  const score=(cave,team,guest,start,pilot)=>{
    if(!guest)return 165;
    if(start===1)return pilot?260:190;
    if(cave==='flooded'&&team.join()==='0,2'&&guest===149)return 270;
    if(cave==='volcanic'&&team.join()==='1,3'&&guest===373)return 268;
    return 220;
  };
  let blocks=0;
  const solver=createRecommendationSolver('underground',{loanPool:()=>pool,workerFactory:()=>({
    terminate(){},postMessage(msg){
      const {team,target,seed,runs:n,fromFloor}=msg.input;
      const keys=team.filter(m=>m.source!=='loan').map(m=>Number(m.key.split(':')[1])).sort();
      const f=score(target,keys,team.find(m=>m.source==='loan')?.id,fromFloor,seed===13001);
      blocks++;
      const result={seed,n,counts:{[f]:n},exits:0,turns:0,damage:0,wins:0,
        totalDurationMs:60000*n,clock:Array(n).fill(60000*1024+f)};
      queueMicrotask(()=>this.onmessage({data:{...msg,result}}));
    }
  })});
  t.after(()=>solver.dispose());
  const {endpoint}=goalModel(goal,{}),all=[];
  function value(cave,team,guest,start){
    const t=endpoint({fromFloor:start,fb:.15},score(cave,team,guest,start,false));
    return [...t.scores,t.candy];
  }
  for(let i=0;i<4;i++)for(let j=i+1;j<4;j++)for(const a of pool)for(const b of pool)
    for(const c of q.target.themes)for(const d of q.target.themes)if(c!==d)
      for(const s of q.target.starts)for(const u of q.target.starts){
        const x=value(c,[i,j],a.id,s),y=value(d,[0,1,2,3].filter(k=>k!==i&&k!==j),b.id,u);
        all.push(x.map((v,k)=>v+y[k]));
      }
  assert.equal(all.length,1152);
  const max=all[0].map((_,i)=>Math.max(...all.map(x=>x[i])));
  let previous,sent;
  for(const focus of ['candy','balanced','stones']){
    const events=[];
    const r=await solver.start({...q,undergroundFocus:focus},e=>events.push(e)).result;
    assert.equal(r.focus,focus);assert(!r.cached);assert(!('preferences' in r));
    assert(events.every(e=>!e.provisional&&!e.income&&!e.easy));
    if(focus==='stones'){
      assert(!r.coverage.panelsReused);
      assert(!r.passes.some(p=>p.name==='candy'));
    }else if(previous){
      assert.equal(blocks,sent);assert.equal(r.computed,0);assert(r.coverage.panelsReused);
      assert.deepEqual(r.coverage.comparisons,previous);
    }
    previous=r.coverage.comparisons;sent=blocks;
    for(const p of [r.income,r.easy]){
      assert.equal(p.count,2);assert(p.trips.every(t=>t.fromFloor===150));
      assert.equal(new Set(p.trips.flatMap(t=>t.order)).size,6);
      assert.deepEqual(p.trips.map(t=>t.loan.id),[149,373]);
      const v=p.today.scheduled;
      const selected=previous[p.policyIndex].scheduled;
      if(focus==='stones'){
        assert.deepEqual(v.scores,selected.scores);
        assert.equal(selected.candy,0);
      }else assert.deepEqual(v,selected);
      assert([...v.scores,v.candy].every((x,i)=>Math.abs(x-max[i])<1e-8));
    }
  }
  const other=await solver.start({...q,seeds:{screen:14001,verify:24001}}).result;
  assert(!other.coverage.panelsReused);assert(blocks>sent);
});

test('a later focus change prices the actual deadline and renews nominations at a wave boundary',async t=>{
  const now=Date.parse('2026-12-28T22:45:00Z');
  t.mock.timers.enable({apis:['Date'],now});
  const q=example(3,4);
  q.mode='underground';q.box.underground.best=150;q.target.starts=[1,150];delete q.windowMinutes;
  // This legacy expiry case needs a genuinely mixed objective on all three passes.
  q.context={simulation:true,snapshot:'new-day',goal:{stones:[2,4],candy:true},undergroundExpires:now+15*60000};
  const solver=createRecommendationSolver('underground',{workerFactory:()=>({
    terminate(){},postMessage(msg){
      const {seed,runs:n,fromFloor}=msg.input;
      const f=fromFloor===1?180:290,ms=(fromFloor===1?5:12)*60000;
      const result={seed,n,counts:{[f]:n},exits:0,turns:0,damage:0,wins:0,
        totalDurationMs:ms*n,clock:Array(n).fill(ms*1024+f)};
      queueMicrotask(()=>this.onmessage({data:{...msg,result}}));
    }
  })});
  t.after(()=>solver.dispose());
  const run=focus=>solver.start({...q,undergroundFocus:focus}).result;
  const before=await run('stones');
  assert.equal(before.income.trips[0].fromFloor,150);
  t.mock.timers.tick(60000);
  const hot=await run('balanced');
  assert.equal(hot.income.today.remaining,14);assert(hot.coverage.panelsReused);
  t.mock.timers.tick(120000);
  const next=await run('candy');
  assert.equal(next.income.today.remaining,12);assert(!next.coverage.panelsReused);
  assert.equal(next.income.trips[0].fromFloor,1);
  const late=next.coverage.comparisons.find(x=>x.full.candy>0&&x.scheduled.candy===0);
  assert(late);
});
