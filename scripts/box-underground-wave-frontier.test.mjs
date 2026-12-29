import assert from 'node:assert/strict';
import test from 'node:test';
import {example} from './box-underground-example.mjs';
import {createUndergroundSolver} from '../docs/.vitepress/theme/utils/undergroundBoxSolver.mjs';
import {shortlistRosters,waveFrontier} from '../docs/.vitepress/theme/utils/undergroundBoxRosters.mjs';
import {waveContext as context,planWaves,balancedRoster,themes} from '../docs/.vitepress/theme/utils/undergroundBoxDay.mjs';
import {loanPool} from '../docs/.vitepress/theme/utils/undergroundLoanPool.mjs';
import {tripMembers} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import {lootModel,geodeValue} from '../docs/.vitepress/theme/utils/undergroundBoxLoot.mjs';

// Archived deterministic six-cave wave frontiers, independent of live refresh policies.
const waveContext=initial=>context(initial,themes.slice(0,6));
const opening=['volcanic','ancient','galleries','crystal'];
const initial={bays:opening.map(theme=>({theme})),now:0,trips:[],used:new Set(),eq:0,wave:0};
const modes=['income','easy'];
const group=rows=>Map.groupBy(rows,t=>t.theme);
const ten=()=>Array.from({length:10},(_,i)=>{
  const resources=['a'+i,'b'+i];
  return {resources,order:[...resources,'guest'+i],theme:['volcanic','ancient','dark','flooded'][i%4],
    fromFloor:1,eq:7000,minutes:i===1?200:300,shards:7000,geodeEq:0,geodes:[0,0,0,0,0]};
});
const summary=plan=>[plan.count,plan.eq,plan.minutes];

test('a faster start with the same three members makes the tenth trip feasible',t=>{
  const rows=ten(),quick={...rows[0],fromFloor:75,eq:6900,shards:6900,minutes:200};
  const waves=waveContext(initial),options={waves,window:1440,limit:10,width:32};
  const without=planWaves(initial,group(rows),options);
  assert.deepEqual(summary(without),[9,63000,1400]);
  const all=[...rows,quick];
  const {finalists}=shortlistRosters(all,waves.profiles(10),10,6400,false);
  for(const easy of [false,true]){
    const control=planWaves(initial,group(all),{...options,easy});
    const real=planWaves(initial,group(finalists),{...options,easy});
    t.diagnostic(JSON.stringify({easy,without:summary(without),shortlist:summary(real),control:summary(control)}));
    assert.deepEqual(summary(control),[10,69900,1400]);
    assert.deepEqual(summary(real),summary(control));
    assert.equal(real.trips.find(t=>t.fromFloor===75).order[0],'a0');
    assert.equal(real.visits,5);
  }
  assert.deepEqual(summary(planWaves(initial,group(finalists),{...options,window:1500})),[10,70000,1500]);
});

const template=id=>loanPool().find(m=>m.id===id&&!m.shiny);
function stock(n=4){
  const q=example(n,4);
  q.box.shinyDex=[];q.night=false;q.target.starts=[1,75];
  q.target.themes=opening;
  q.context={simulation:true,snapshot:'new-day',borrowTier:4};
  q.box.mons=[94,130,212,248,282,609].slice(0,n).map(id=>({...template(id),level:35,rank:0,source:'box',away:false}));
  return q;
}
// Only the battle histogram is synthetic. Use real eligibility, candidate
// generation, independent seed panels, payouts, waves and loan allocation.
function fixture(t,score,templates=[149,373]){
  const seen=[];
  const solver=createUndergroundSolver({loanPool:()=>templates.map(template),workerFactory:()=>({
    terminate(){},postMessage(msg){
      const {team,target,fromFloor,seed,runs:n}=msg.input;
      const guest=team.find(m=>m.source==='loan')?.id;
      const pair=team.filter(m=>m.source!=='loan').map(m=>+m.key.split(':')[1]).sort().join();
      const floor=score(target,pair,guest,fromFloor,seed)??fromFloor;
      seen.push({target,pair,guest,fromFloor,seed,n,floor});
      const result={seed,n,counts:{[floor]:n},exits:0,turns:0,damage:0,wins:0};
      queueMicrotask(()=>this.onmessage({data:{...msg,result}}));
    }
  })});
  t.after(()=>solver.dispose());
  return {run:q=>solver.start(q).result,seen};
}
test('an already borrowed trip can change both guest and starting floor',async t=>{
  const q=stock(),{run,seen}=fixture(t,(theme,pair,guest,start)=>{
    if(theme==='volcanic'&&pair==='0,2'&&guest===149&&start===1)return 180;
    if(theme==='volcanic'&&pair==='0,2'&&guest===373&&start===75)return 250;
    if(theme==='ancient'&&pair==='1,3'&&guest===149&&start===1)return 190;
  });
  q.target.starts=[1,25,75];
  const r=await run(q);
  t.diagnostic(JSON.stringify({coverage:r.coverage,computed:r.computed,swaps:seen.filter(x=>x.floor===250)}));
  for(const mode of modes){
    const plan=r[mode],chosen=plan.trips.find(x=>x.theme==='volcanic');
    assert.equal(plan.count,2);
    assert.equal(chosen.loan.id,373);assert.equal(chosen.fromFloor,75);
    assert.equal(chosen.meanFloor,250);
    assert.equal(tripMembers(q.box,chosen).find(m=>m.source==='loan').id,373);
    assert.equal(plan.visits,1);
    assert.equal(new Set(plan.trips.flatMap(t=>t.order)).size,6);
  }
  assert.deepEqual([...new Set(seen.filter(x=>x.floor===250).map(x=>x.seed))],[r.seeds.screen,r.seeds.verify]);
});

test('retain a middle trade-off, not only extremes, and exclude dominated starts',()=>{
  const rows=ten(),base=rows[0];
  const middle={...base,fromFloor:50,order:base.order.toReversed(),eq:6970,minutes:240};
  const fastest={...base,fromFloor:75,eq:6900,minutes:200};
  const dominated={...base,fromFloor:25,eq:6940,minutes:250};
  const waves=waveContext(initial);
  const {finalists}=shortlistRosters([...rows,dominated,middle,fastest],waves.profiles(10),10,6400,true);
  assert(!finalists.includes(dominated));
  assert(finalists.includes(middle)&&finalists.includes(fastest));
  for(const [window,eq,from] of [[1400,69900,75],[1440,69970,50],[1500,70000,1]]){
    const day=planWaves(initial,group(finalists),{waves,limit:10,width:32,window});
    assert.equal(day.eq,eq);assert.equal(day.minutes,window);
    const selected=day.trips.find(t=>t.order.includes('a0'));
    assert.equal(selected.fromFloor,from);
    if(from===50)assert.deepEqual(selected.order,middle.order);
  }
});

test('a short window selects the faster starting floor for the visible three-guest wave',async t=>{
  const q=stock(6);
  q.windowMinutes=155;
  const {run,seen}=fixture(t,(theme,pair,id,start)=>{
    if(!id)return;
    if(theme==='volcanic'&&pair==='0,2')return 200;
    if(theme==='ancient'&&pair==='1,5'&&start===1)return 100;
    if(theme==='galleries'&&pair==='3,4'&&start===1)return 190;
  },[149]);
  const r=await run(q),value=lootModel();
  assert.deepEqual(r.income.trips.map(t=>[t.theme,t.fromFloor,t.meanFloor]),
    [['volcanic',75,200],['ancient',1,100],['galleries',1,190]]);
  assert.equal(r.income.trips[2].start,0);
  assert.equal(r.income.visits,1);
  assert.equal(r.easy.visits,1);
  assert(r.easy.trips.every(t=>opening.includes(t.theme)));
  assert.equal(r.income.today.scheduled.count,3);
  assert.equal(r.income.eq,r.easy.eq);
  for(const mode of modes){
    const plan=r[mode];
    assert.equal(plan.count,3);
    assert(plan.minutes<=q.windowMinutes);
    assert.equal(new Set(plan.trips.map(t=>t.loan.owner)).size,3);
    for(const trip of plan.trips){
      assert.equal(trip.trials,100);
      const v=value(trip.fromFloor,{n:1,counts:{[trip.meanFloor]:1}});
      assert.equal(trip.shards,v.shards*1.15);
      assert.equal(trip.geodeEq,geodeValue(v.geodes));
    }
  }
  assert(seen.some(x=>x.pair==='0,2'&&x.fromFloor===75&&x.seed===r.seeds.verify));
  const wide=await run({...q,windowMinutes:480});
  assert.equal(wide.income.trips.find(t=>t.theme==='volcanic').fromFloor,1);
  assert(wide.income.eq>r.income.eq);
});

test('a new loan that only wins screening cannot displace the verified plan',async t=>{
  const q=stock();
  q.target.starts=[1,25,75];
  const {run,seen}=fixture(t,(theme,pair,guest,start,seed)=>{
    if(theme==='volcanic'&&pair==='0,2'&&guest===149&&start===1)return 180;
    if(theme==='volcanic'&&pair==='0,2'&&guest===373&&start===75)return seed===13001?250:76;
    if(theme==='ancient'&&pair==='1,3'&&guest===149&&start===1)return 190;
  });
  const r=await run(q);
  assert(seen.some(x=>x.floor===76&&x.seed===r.seeds.verify));
  for(const mode of modes){
    const trip=r[mode].trips.find(t=>t.theme==='volcanic');
    assert.equal(trip.loan.id,149);assert.equal(trip.fromFloor,1);assert.equal(trip.meanFloor,180);
  }
  const limited=await run({...q,budget:{maxCandidates:2}});
  assert(!limited.coverage?.swapScreened);
});

test('a weak loan at the owned start can unlock a second trip at a different floor',async t=>{
  const q=stock();
  q.target.starts=[1,25,75];
  const {run,seen}=fixture(t,(cave,pair,id,start)=>{
    if(cave==='volcanic'&&!id&&pair==='0,1,2'&&start===1)return 200;
    if(cave==='volcanic'&&id&&pair==='0,2')return start===75?350:100;
    if(cave==='ancient'&&id&&pair==='1,3'&&start===1)return 100;
  },[149]);
  const r=await run(q);
  const own=await run({...q,context:{...q.context,borrowTier:undefined}});
  assert.equal(own.income.count,1);
  assert.equal(r.income.count,2);
  assert(r.income.eq>own.income.eq);
  assert.equal(r.income.trips.find(t=>t.theme==='volcanic').fromFloor,75);
  assert(seen.some(x=>x.floor===350&&x.seed===r.seeds.verify));
});

test('the same start frontier applies without a loan and accounts for an active prefix',()=>{
  const rows=ten().map(({resources,...row})=>row);
  const quick={...rows[0],fromFloor:75,eq:6900,shards:6900,minutes:200};
  const active={...initial,now:30,wave:1,used:new Set(['old-a','old-b','old-c']),
    trips:[{...rows[0],order:['old-a','old-b','old-c'],theme:'galleries',
      wave:0,start:0,minutes:40,end:40,claim:40,slot:2,protected:true}],eq:7000};
  const waves=waveContext(active);
  // A lone pending return cannot promise a new cave. Only the three idle
  // caves are known. No earlier claim may be inferred from projectedNext.
  const options={waves,width:32,window:1440,limit:10};
  const pool=[...rows.slice(0,9),quick,{...rows[0],order:['old-a','a1','b2'],minutes:1,eq:1e6}];
  const plan=planWaves(active,group(pool),options);
  assert.equal(plan.trips[0].protected,true);
  assert.equal(plan.trips[1].start,40);
  assert.equal(plan.count,10);
  assert.equal(new Set(plan.trips.flatMap(x=>x.order)).size,30);
  assert(plan.minutes<=options.window);
  assert(plan.trips.some(x=>x.fromFloor===75));
});

test('a different owner pair or a different real lender is not dominated',()=>{
  const [one]=ten();
  const speed={...one,order:['a0','b0','next'],eq:6900,minutes:200};
  const real={...one,order:['a0','b0','other'],quota:{limit:1,owner:'one'},eq:6400};
  const second={...real,order:['a0','b0','third'],quota:{limit:1,owner:'two'},eq:6000};
  const pair={...one,resources:['b0','c0'],order:['b0','c0','guest0'],eq:6300};
  const rows=[one,speed,real,second,pair];
  assert.deepEqual(waveFrontier([...rows,{...speed,eq:6500,minutes:240}]),rows);
});

test('the time-balanced reserve is optional and still needs legal owners and lender credits',()=>{
  const waves=waveContext(initial),options={waves,limit:10,window:720,width:32};
  const visible=[...opening,'dark','flooded',...opening];
  const rows=ten().map((t,i)=>({...t,theme:visible[i]}));
  const fast=rows.map(t=>({...t,eq:6000,minutes:240}));
  const impossible={...fast[0],order:['a0','b0','a9'],resources:['a0','b0','a9'],eq:9000};
  const reserve=balancedRoster(waves,[impossible,...rows,...fast],options);
  assert.equal(reserve.length,10);
  assert(!reserve.includes(impossible));
  assert.equal(planWaves(initial,group(reserve),options).count,10);
  assert(!balancedRoster(waves,fast.map(t=>({...t,quota:{owner:'same',limit:3}})),options));
  // The even split must not constrain the more lucrative main search.
  const mixed=planWaves(initial,group([...rows,...fast]),{...options,window:840});
  assert(mixed.eq>reserve.reduce((s,t)=>s+t.eq,0));
});
