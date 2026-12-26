import assert from 'node:assert/strict';
import test from 'node:test';
import db from '../docs/.vitepress/data/win-rules.json' with {type:'json'};
import {turnQueue} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {factoryRewards} from '../docs/.vitepress/theme/utils/winFloors.mjs';
import {compareTies,pairedBlocks,reviewTies} from '../docs/.vitepress/theme/utils/boxTeam/tieImpact.mjs';
import {createScheduler} from '../docs/.vitepress/theme/utils/boxTeam/scheduler.mjs';
import {pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {createEliteSolver} from '../docs/.vitepress/theme/utils/eliteBox.mjs';
import {createCandyBoxSolver} from '../docs/.vitepress/theme/utils/candyBox.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
const workerFactory=()=>({terminate(){},postMessage(data){queueMicrotask(()=>this.onmessage({data:{...data,result:simulateBatch(data.input)}}))}});
const mons=[589,72141,623,617,150,135].map((id,i)=>({id,level:100,rank:i>=4?1:3,shiny:true,taste:i<3?{up:{atk:25},h:'spa'}:{up:{spa:25},h:'atk'}}));
const request={revision:7,box:pickBox({autoSwitch:false,mons}),mode:'elite',target:{id:150,tier:1},night:false,context:{unlocked:true,eliteBest:0}};

const actor=(spe,status='')=>({mon:{stats:{spe}},status});
function measure(team,mask,binary){
  let draws=0;
  const trial={binary,multi:false};
  const queue=turnQueue(team.slice(0,2),team.slice(2),()=>mask&(1<<draws++)?0.25:0.75,trial);
  return {order:queue.map(m=>team.indexOf(m)),draws,multi:trial.multi};
}
test('Only a third active equal speed can change the draws or order',()=>{
  for(const speeds of [[105,100,100,95],[95,100,100,105],[100,105,100,95],[100,100],[100,105,105,100]]){
    const team=speeds.map(x=>actor(x));
    for(let mask=0;mask<64;mask++){
      const sample=measure(team,mask,false);
      assert.equal(sample.multi,false);
      assert.deepEqual(sample,measure(team,mask,true));
    }
  }
  for(const [speeds,a] of [[[100,100,105,100],0],[[105,100,100,100],1]]){
    const counts=[0,0];
    for(let mask=0;mask<64;mask++){
      const pair=[false,true].map(binary=>measure(speeds.map(x=>actor(x)),mask,binary));
      assert.notEqual(pair[0].draws,pair[1].draws);
      pair.forEach((row,i)=>{
        assert.equal(row.multi,true);
        if(row.order.indexOf(a)<row.order.indexOf(3))counts[i]++;
      });
    }
    assert.deepEqual(counts,[40,24]);
  }
  const team=[actor(400,'paralysis'),actor(100),actor(100),actor(200)];
  for(const binary of [true,false]){
    assert.equal(measure(team,0,binary).multi,true);
    assert.equal(measure([...team.slice(1),actor(401,'paralysis')],0,binary).multi,false);
    assert.equal(measure([actor(200),...team.slice(0,3)],1,binary).multi,true);
  }
});

const scores=(linear,binary)=>({linear:[{outcomes:linear,multiTieRuns:100}],binary:[{outcomes:binary}]});
const wins=n=>Array.from({length:100},(_,i)=>Number(i<n));
test('Compare paired gaps independently, distinguish a noisy reversal from a supported one',()=>{
  const top=scores(wins(60),wins(30));
  const compare=rival=>compareTies([{},{}],[top,rival],'rate');
  assert.equal(compare(scores(wins(10),wins(20))).state,'stable');
  const flip=compare(scores(wins(40),wins(50)));
  assert.equal(flip.state,'reversal');
  assert.ok(flip.alternative.comparison.supported);
  assert.equal(flip.reference.changed,30);
  assert.equal(compare(scores(wins(59),wins(31))).alternative.comparison.supported,false);
  assert.equal(compare(top).state,'uncertain');
  const factory=scores([49,50],[49,49]);
  for(const [i,metric] of ['rare','xl','big'].entries()){
    const {reference}=compareTies([{}],[factory],metric);
    assert.equal(reference.effect.delta,factoryRewards().find(r=>r[0]===50)[1+i]/2);
  }
});

test('Independent seeds, separate rules and reusable prefixes with cancellation and reimport',async()=>{
  const seeds={screen:13001,verify:23001};
  const blocks=pairedBlocks('quick',seeds);
  assert.ok(pairedBlocks('deep',{...seeds,verify:blocks[0].seed-10})[0].seed>blocks[0].seed+9990);
  const s=createScheduler({workerFactory,events:null});
  const order=mons.map((_,i)=>'7:'+i);
  const plan={order,changes:[],baseline:{},selected:{},screen:{baseline:{}}};
  const input={...request,quality:'quick',metric:'rate',seeds};
  assert.equal(reviewTies(s,input,[plan],[]),undefined);
  const reserves=[{order:order.toReversed()}];
  const onlyReserve=await reviewTies(s,input,[plan],reserves).result;
  assert.equal(onlyReserve.impact.scope.reserves,1);
  assert.equal(onlyReserve.impact.scope.triggered,1);
  const limited=await reviewTies(s,{...input,budget:{tieSamples:40}},[plan],reserves).result;
  assert.equal(limited.impact.state,'unverified');
  s.clear();
  const run=(quality,rev=7)=>s.paired({...request,revision:rev,order:order.map(k=>k.replace(/^7:/,rev+':'))},
    pairedBlocks(quality,seeds)).result;
  const first=await run('quick');
  const [{linear,binary}]=first.paired;
  assert.equal(first.computed,200);
  assert.equal(linear[0].multiTieRuns,100);
  assert.notDeepEqual(linear[0].outcomes,binary[0].outcomes);
  assert.equal((await run('quick')).computed,0);
  const next=await run('standard');
  assert.equal(next.reused,200);
  assert.equal(next.computed,800);
  assert.deepEqual(next.paired[0].binary[0],binary[0]);
  assert.equal((await run('quick',8)).computed,200);
  const task=s.paired({...request,order},blocks);
  task.cancel();
  assert.equal((await task.result).status,'cancelled');
  assert.equal((await run('quick')).computed,200);
  s.dispose();
});

test('A live triple in Elite triggers extra work without reranking or bypassing admission',async()=>{
  const solver=createEliteSolver({workerFactory,events:null});
  const events=[];
  const r=await solver.start(request,e=>events.push(e)).result;
  assert.equal(r.status,'complete');
  const ties=events.filter(e=>e.phase==='ties');
  assert.equal(ties[0].done,0);
  assert.equal(ties.at(-1).done,ties[0].total);
  assert.equal(r.tieImpact.n,100);
  assert.deepEqual(r.tieImpact.reference.order,r.plans[0].order);
  const fast=await solver.start({...request,budget:{tieSamples:0}}).result;
  assert.equal(fast.tieImpact.state,'unverified');
  assert.deepEqual(fast.plans,r.plans);
  assert.equal((await solver.start(request).result).tieImpact.computed,0);
  const noTeam=structuredClone(request);
  noTeam.box.mons.forEach(m=>m.source='daycare');
  const blocked=await solver.start(noTeam).result;
  assert.equal(blocked.status,'impossible');
  assert.ok(!blocked.tieImpact);
  solver.dispose();
});

test('A Water Factory alternative can trigger the comparison alone or alongside the leader',async()=>{
  const solver=createCandyBoxSolver({workerFactory,events:null});
  const stock=[289,462,103,74481,82,130].map(id=>({id,rank:5,level:100}));
  const x={box:pickBox({autoSwitch:false,mons:stock}),target:{type:'water',date:'2027-02-17'},context:{unlocked:true}};
  try{
    // Native sorting changes the first day's shortlist. Keep the two
    // historical dates and cover both finalists with a separate seed set.
    const modern=['0.6.33','0.6.332'].includes(db.version);
    const cases=[['2027-02-17',true,!modern],['2027-02-20',false,true]];
    if(modern)cases.push(['2027-02-17',true,true,{pilot:109010000,screen:109010100,verify:109011000}]);
    for(const [date,leader,alternative,seeds] of cases){
      const r=await solver.start({...x,target:{...x.target,date},seeds}).result;
      assert.equal(r.status,'complete');
      for(const [i,trigger] of [leader,alternative].entries()){
        const selected=r.finalists[i].selected;
        if(trigger)assert.ok(selected.multiTieRuns>0);
        else assert.equal(selected.multiTieRuns,undefined);
        assert.deepEqual(r.tieImpact.plans[i].order,r.finalists[i].order);
      }
      assert.equal(r.tieImpact.equivalent,leader&&alternative?0:r.tieImpact.n);
      assert.equal(r.tieImpact.n,100);
      assert.equal(r.tieImpact.metric,'rare');
      assert.deepEqual(r.tieImpact.reference.order,r.recommendation.order);
    }
  }finally{solver.dispose();}
});
