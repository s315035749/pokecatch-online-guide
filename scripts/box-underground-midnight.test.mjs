import test from 'node:test';
import {route} from './box-underground-path.mjs';
import assert from 'node:assert/strict';
import {example,nodeSolver} from './box-underground-example.mjs';
import {goalModel,normalizeGoal,chooseGoal,optimizeGoals} from '../docs/.vitepress/theme/utils/undergroundBoxGoals.mjs';
import {estimateMinutes,lootModel,withFriendBonus} from '../docs/.vitepress/theme/utils/undergroundBoxLoot.mjs';
import {projectVisits} from '../docs/.vitepress/theme/utils/undergroundBoxMidnight.mjs';
import {createUndergroundSolver} from '../docs/.vitepress/theme/utils/undergroundBoxSolver.mjs';
import {afterVisit,commitWave} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import {evaluate} from '../docs/.vitepress/theme/utils/undergroundGoals.mjs';
import {raidWindow} from '../docs/.vitepress/theme/utils/legendaryRaidSchedule.ts';

const value=lootModel(),goal={candy:true,stones:[2,4]},prices=goalModel(goal,{});
function trip(terminal,start=0,fb=0,fromFloor=1){
  const trials=Object.values(terminal).reduce((a,b)=>a+b);
  const raw=withFriendBonus(value(fromFloor,{counts:terminal,n:trials}),fb);
  return {...raw,terminal,trials,fromFloor,fb,start,end:start+raw.minutes,claim:start+raw.minutes};
}
const equal=(a,b)=>assert(Math.abs(a-b)<1e-8,a+' vs '+b);
function projected(p,g,now=0){
  const raw=goalModel(normalizeGoal(g),{}).project(p,now,p.today.remaining);
  for(const k of ['scores','eq','candy'])if(k in p.today.scheduled)
    assert.deepEqual(p.today.scheduled[k],raw.scheduled[k]);
  return raw;
}
function mockSolver(t,model){
  const solver=createUndergroundSolver({workerFactory:()=>({
    terminate(){},
    postMessage(message){
      const {seed,runs:n}=message.input;
      const counts=model(message.input);
      const result={seed,n,counts,wins:0,turns:0,damage:0,exits:0};
      queueMicrotask(()=>this.onmessage({data:{...message,result}}));
    }
  })});
  t.after(()=>solver.dispose());
  return solver;
}

test('Paris midnight follows the actual 23, 24 and 25 hour days and excludes the boundary',()=>{
  for(const [day,hours] of [['2026-03-29',23],['2026-10-25',25],['2026-07-01',24],['2026-12-28',24]]){
    const w=raidWindow(Date.parse(day+'T12:00:00Z'));
    assert.equal(w.expires-w.starts,hours*3600000);
    assert.equal(raidWindow(w.expires-1).day,day);
    assert.notEqual(raidWindow(w.expires).day,day);
    const prefix={now:0,trips:[{slot:0,claim:120,end:120}]};
    const limit=(w.expires-w.starts)/60000;
    assert.equal(afterVisit(prefix,[0],limit,limit),null);
    assert.equal(afterVisit(prefix,[0],limit-1,limit).now,limit-1);
  }
  const t=trip({25:100});
  assert.equal(prices.project({trips:[t]},0,t.minutes).scheduled.count,0);
  assert.equal(prices.project({trips:[t]},0,t.minutes+1e-5).scheduled.count,1);
});

test('the last wave waits for its slowest member; a wave delayed past midnight credits neither trip',()=>{
  const a=trip({20:50,180:50}),b=trip({80:100});
  const claim=a.claim=b.claim=Math.max(a.end,b.end);
  const c=trip({70:100},claim);
  const p=prices.project({trips:[a,b,c]},0,100);
  equal(p.trips[0].claim,(estimateMinutes(1,180)+b.end)/2);
  assert(p.trips[0].claim>claim);
  equal(p.trips[2].start,p.trips[0].claim);
  equal(p.scheduled.count,1);
  assert.deepEqual(projectVisits({trips:[a,b,c]},0,100).scheduled.map(t=>t.n),[50,50,0]);
  assert(!('prompt' in p));
  assert.equal(p.complete,0);
  equal(p.scheduled.candy,prices.price({trips:[trip({20:50,0:50}),trip({80:50,0:50})]},'all').goalTotals.candy);
});

test('the deadline censors high-floor loot, credits the guest once and buys only one selected tier',()=>{
  const a=trip({160:5000,400:5000},0,.15,150);
  const p=prices.project({trips:[a]},0,60);
  const credited=trip({160:5000,149:5000},0,.15,150);
  const expected=evaluate(credited,goal.stones);
  assert.deepEqual(p.scheduled.scores,expected.scores);
  assert.equal(expected.purchaseTier,2);
  assert.equal(expected.exchange[4],0);
  const self=trip(credited.terminal,0,0,150);
  equal(p.scheduled.geodeEq,self.geodeEq);equal(p.scheduled.shards,self.shards*1.15);
  assert(p.scheduled.candy<prices.price({trips:[a]},'all').goalTotals.candy/2);
  const all=goalModel(normalizeGoal(),{}).project({trips:[a]},0,60);
  equal(all.scheduled.eq,credited.eq);
  const candy=goalModel({stones:[],candy:true},{}).project({trips:[a]},0,60);
  equal(candy.scheduled.candy,p.scheduled.candy);
});

test('exclude already claimed trips and preserve pre-histogram active reservations on resume',()=>{
  const a={...trip({15:100}),protected:true,slot:0};
  const b={...trip({45:100}),protected:true,slot:1};
  delete b.terminal;
  const prefix=afterVisit({trips:[a,b],now:0},[0],20);
  const c=trip({55:100},20);
  const late=prices.project({trips:[...prefix.trips,c]},20,35);
  assert.equal(late.total,2);
  assert.equal(late.scheduled.count,1);
  assert.equal(late.scheduled.excluded,1);
  assert.equal(late.scheduled.candy,0);
  const ontime=prices.project({trips:[...prefix.trips,c]},20,70);
  equal(ontime.scheduled.candy,prices.price({trips:[c]},'all').goalTotals.candy);
  assert.equal(ontime.trips[0].claim,20);
});

test('select the faster floor on a short day, reuse panels, keep the full panel and invalidate the clock',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-03-29T21:20:00Z')});
  const solver=mockSolver(t,({fromFloor,runs})=>({[fromFloor===1?200:105]:runs}));
  const q=example(3,1);
  q.target.starts=[1,75];
  const all=await solver.start(q).result;
  assert.equal(all.income.trips[0].fromFloor,1);
  q.context.undergroundExpires=raidWindow(Date.now()).expires;
  for(const g of [undefined,{stones:[],candy:true},{stones:[2,4],candy:false},goal]){
    q.context.goal=g;
    const r=await solver.start(q).result;
    assert.equal(r.income.trips[0].fromFloor,75);
    assert.equal(projected(r.income,q.context.goal).scheduled.count,1);
    assert.equal(r.income.trips[0].trials,100);
    assert.equal((await solver.start(q).result).computed,0);
  }
  t.mock.timers.tick(35*60000);
  const r=await solver.start(q).result;
  assert.equal(r.cached,false);
  assert.equal(projected(r.income,q.context.goal).scheduled.count,0);
  t.mock.timers.tick(6*60000);
  q.context.undergroundExpires=raidWindow(Date.now()).expires;
  const next=await solver.start(q).result;
  assert.equal(next.cached,false);
  assert.equal(next.income.trips[0].fromFloor,1);
  assert.equal(projected(next.income,q.context.goal).scheduled.count,1);
});

test('joint search changes actual teammates, preserves locks and resumes with an active opening',async t=>{
  const solver=mockSolver(t,({team,runs})=>({[team.some(x=>x.key.endsWith(':0'))?250:30]:runs}));
  const q=example(4,4);
  q.target.starts=[1];
  const old=await solver.start(q).result;
  assert(old.income.trips[0].order.includes('12:0'));
  q.context.undergroundExpires=Date.now()+60*60000;
  const r=await solver.start(q).result;
  assert(!r.income.trips[0].order.includes('12:0'));
  assert.equal(projected(r.income,q.context.goal).scheduled.count,1);
  const bigger=example(12,4);
  bigger.target.starts=[1];bigger.context.undergroundExpires=q.context.undergroundExpires;
  const d=await solver.start(bigger).result;
  const prefix=commitWave(d.income,bigger.target.themes,bigger.revision,0);
  bigger.context.undergroundResume=prefix;
  const next=await solver.start(bigger).result;
  assert.equal(next.income.count,4);
  assert.deepEqual(next.income.trips.filter(x=>x.protected).map(x=>x.order),prefix.trips.map(x=>x.order));
  assert.equal(new Set(next.income.trips.flatMap(t=>t.order)).size,12);
});

test('verified whole plans outrank the higher uncensored payout for both goals',()=>{
  const pick=(floor,i)=>{
    const t={...trip({[floor]:10000}),order:[i],wave:0};
    const plan=prices.price({trips:[t],count:1,visits:1,minutes:t.minutes},'mixed');
    return {...plan,today:prices.project(plan,0,115)};
  };
  const a=pick(200,1),b=pick(100,2);
  assert(a.goalTotals.candy>b.goalTotals.candy);
  for(const easy of [true,false])assert.equal(chooseGoal(goal,[a,b],easy),b);
  const clock=projectVisits(b,0,115);
  assert.equal(clock.complete,10000);
});

test('clocked deep search retains all four nominations, independent panels and a single wave deadline',async t=>{
  const solver=mockSolver(t,({runs,seed})=>({[seed<23001?210:220]:runs}));
  const q=example(3,1);
  q.quality='deep';
  q.target.starts=[1];
  q.context.goal=goal;
  q.context.undergroundExpires=Date.now()+30*60000;
  const r=await solver.start(q).result;
  assert.deepEqual(r.passes.map(p=>p.name),['candy','stone-4','stone-2','mixed']);
  assert(r.reused>0);
  for(const p of [r.income,r.easy]){
    const clock=projected(p,goal);
    assert.equal(clock.n,10000);
    assert.deepEqual(p.trips[0].terminal,{220:10000});
    assert(prices.price(p,'mixed').goalTotals.candy>0);
    assert.equal(p.today.scheduled.candy,0);
    assert.equal(clock.complete,0);
    assert(!('prompt' in p.today));
  }
});

test('a late collection in another bay does not mark a still-dispatched trip as received',async t=>{
  const solver=mockSolver(t,({runs})=>({20:runs}));
  const q=example(9,2);
  q.target.starts=[1];
  q.context.undergroundExpires=Date.now()+120*60000;
  const first=await solver.start(q).result;
  const pending=commitWave(first.income,q.target.themes,q.revision,0);
  assert.equal(pending.trips.length,2);
  const [a,b]=pending.trips;
  const now=Math.ceil(Math.max(a.end,b.end))+20;
  q.context.undergroundResume=afterVisit(pending,[a.slot],now);
  const next=await solver.start(q).result;
  const held=next.income.trips.find(x=>x.protected&&x.slot===b.slot);
  assert(held.claim>now);
  assert.equal(projected(next.income,undefined,now).total,next.income.dayCount-1);
  assert.equal(next.income.trips.find(x=>!x.protected&&x.slot===b.slot)?.start<held.claim,false);
});

test('a partial goal winner reports its own count, even when the initial packing was full',async()=>{
  const sample=(count,floor)=>({count,visits:1,minutes:30,trips:Array.from({length:count},(_,i)=>({
    ...trip({[floor]:100}),wave:0,theme:'dark',order:[i*3,i*3+1,i*3+2]
  }))});
  const full=sample(3,10),winner=sample(2,100);
  const ranked=await optimizeGoals({stones:[],candy:true},{},async policy=>{
    const report={status:'complete',missingTrips:0,income:full,easy:full};
    policy.collect(report,false);
    policy.collect(report,false,[winner]);
    return report;
  },{cancelled:false},{maxTrips:3});
  assert.equal(ranked.income.count,2);assert.equal(ranked.easy.count,3);
  assert.equal(ranked.missingTrips,1);assert.equal(ranked.status,'partial');
  assert.equal(ranked.reason,'BUDGET_EXHAUSTED');
});

test('a short night keeps a full, payable owned packing when guests delay the wave',async t=>{
  const now=Date.parse('2026-07-01T21:05:00Z');
  t.mock.timers.enable({apis:['Date'],now});
  const q=example(30,4);
  for(const m of q.box.mons)m.level=Math.floor(m.level/2);
  q.box.underground.best=0;delete q.windowMinutes;
  q.night=true;q.undergroundFocus='stones';q.mode='underground';
  Object.assign(q.target,{slots:4,maxTrips:10,starts:[1]});
  q.context={simulation:true,snapshot:'new-day',returnedBeforeStart:true,undergroundPlan:'fixed-waves-v4',
    goal:{stones:[3,4],candy:true},borrowTier:1,undergroundExpires:raidWindow(now).expires};
  assert.equal(q.context.undergroundExpires-now,55*60000);
  const solver=nodeSolver();t.after(()=>solver.close());
  const events=[];
  const joint=await solver.start(q,e=>events.push(e)).result;
  const own=await solver.start({...q,context:{...q.context,borrowTier:undefined}}).result;
  assert.equal(events.filter(e=>e.phase==='borrow').length,1);
  assert.deepEqual(joint.passes.map(p=>p.name),['stone-4','stone-3']);
  assert(!('fallback' in joint.borrow));
  for(const report of [joint,own]){
    assert.equal(report.status,'complete');assert.equal(report.missingTrips,0);
    for(const mode of ['income','easy']){
      const p=report[mode];
      const dayTrips=route(p);
      assert.equal(p.count,10);assert.equal(dayTrips.length,p.count);
      assert.equal(new Set(dayTrips.flatMap(t=>t.order)).size,30);
      assert(dayTrips.every(t=>t.trials===100&&!t.loan));
      const day=projected(p,q.context.goal);
      assert(day.complete>0&&day.complete<day.n);assert(day.scheduled.count>0&&day.scheduled.count<p.count);
      assert(day.scheduled.scores[1]>0&&day.scheduled.candy>0);
      assert.deepEqual(p.today.scheduled,own[mode].today.scheduled);
      const orders=x=>route(x).map(t=>[t.wave,t.theme,t.order,t.fromFloor,t.changes]);
      assert.deepEqual(orders(p),orders(own[mode]));
    }
  }
});
