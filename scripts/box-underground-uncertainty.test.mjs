import test from 'node:test';
import assert from 'node:assert/strict';
import {nodeSolver,example} from './box-underground-example.mjs';
import {competingPairs,recheckPair} from '../docs/.vitepress/theme/utils/undergroundBoxUncertainty.mjs';
import {createUndergroundSolver} from '../docs/.vitepress/theme/utils/undergroundBoxSolver.mjs';

const guest=(theme,resources,eq,fromFloor=1)=>({
  theme,resources,order:['template',...resources],eq,fromFloor,minutes:100
});
test('pairs require two admitted counterparts, distinct owners and overlapping uncertainty',()=>{
  const a=guest('crystal',['u','v'],105),b=guest('ancient',['x','y'],105);
  const x=guest('crystal',['y','x'],100),y=guest('ancient',['u','v'],100);
  const low={...x,eq:99,fromFloor:25};
  const compare=(rows,margin)=>competingPairs(rows,[a,b],()=>margin);
  assert.equal(compare([x,y],1).length,0);
  assert.equal(compare([x],10).length,0);
  assert.equal(compare([x,{...y,theme:'dark'}],10).length,0);
  const [pair]=compare([x,{...x,eq:99,order:['x','template','y']},low,y],10);
  assert.deepEqual(pair.left,[x,low]);
  assert.deepEqual(pair.right,[y]);
  // The new starts have to beat the same owners on the larger panel.
  const updated=t=>t===low?{...low,eq:112}:t;
  assert.deepEqual(recheckPair(pair,updated,()=>0),[updated(low),y]);
  assert.deepEqual(recheckPair(pair,t=>t,()=>0),[]);
  assert.equal(competingPairs([x,y],[a,{...b,resources:['x','v']}],()=>20).length,0);
});

test('alternate assignments remain bounded even when the same template fits every pair',()=>{
  const anchors=['crystal','ancient','volcanic','dark'].map((c,i)=>guest(c,['a'+i,'b'+i],120));
  const rows=anchors.flatMap(a=>anchors.flatMap(b=>[1,50,100].map(f=>guest(a.theme,b.resources,118,f))));
  const pairs=competingPairs(rows,anchors,()=>5);
  assert.equal(pairs.length,2);
  assert(pairs.every(p=>p.left.length===2&&p.right.length===2));
});

test('quick rechecks both partner assignments before locking the four-owner day',async t=>{
  const q=example(4,4);
  q.context={simulation:true,snapshot:'new-day',borrowTier:4};
  q.target.themes=['volcanic','ancient','galleries','crystal'];
  q.night=false;
  const solver=nodeSolver();
  t.after(()=>solver.close());
  const result=await solver.start(q).result;
  assert.equal(result.status,'partial');
  assert.equal(result.missingTrips,8);
  const own=await solver.start({...q,context:{...q.context,borrowTier:undefined}}).result;
  assert.equal(result.coverage.packs.filter(n=>n===2).length,3);
  assert(result.coverage.guestFinalists>=6*4);
  for(const mode of ['income','easy']){
    const plan=result[mode];
    assert.equal(plan.visits,1);
    assert.equal(plan.count,2);
    assert.equal(own[mode].count,1);
    assert.equal(new Set(plan.trips.flatMap(t=>t.order)).size,6);
    assert.deepEqual(plan.trips.flatMap(t=>t.experienceKeys).sort(),['12:0','12:1','12:2','12:3']);
    assert(plan.trips.every(t=>q.target.themes.includes(t.theme)&&t.clock.length===100));
    assert(plan.trips.every(t=>t.loan&&t.trials===100&&t.fb===.15));
  }
  assert.equal((await solver.start(q).result).computed,0);
});

test('standard and deep verify all reachable caves before assigning the visible wave',async t=>{
  for(const quality of ['standard','deep']){
    const q=example(6,4);
    q.context.simulation=true;q.box.underground.best=1;
    q.night=false;q.quality=quality;q.windowMinutes=1440;
    const blocks=[];
    const solver=createUndergroundSolver({workerFactory:()=>({
      terminate(){},postMessage(message){
        const {team,target,seed,runs:n}=message.input;
        const group=team.map(m=>m.key.split(':')[1]).sort().join();
        const lead=group==='0,1,2';
        const floor=lead&&target==='flooded'?(seed===13001?210:1):
          lead&&target==='volcanic'?160:group==='3,4,5'&&target==='ancient'?120:1;
        if(lead&&target==='flooded'&&seed>=23001)blocks.push(seed);
        const result={seed,n,counts:{[floor]:n},wins:0,turns:0,damage:0,exits:0};
        queueMicrotask(()=>this.onmessage({data:{...message,result}}));
      }
    })});
    t.after(()=>solver.dispose());
    const result=await solver.start(q).result;
    assert.equal(result.coverage.finalists,20*4);
    assert.equal(blocks.length,quality==='standard'?10:100);
    assert(result.income.trips.every(t=>t.trials===(quality==='standard'?1000:10000)));
    assert.deepEqual(result.income.trips.map(t=>t.theme).sort(),['ancient','volcanic']);
  }
});
