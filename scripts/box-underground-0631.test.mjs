import test from 'node:test';
import {route} from './box-underground-path.mjs';
import assert from 'node:assert/strict';
import {example,nodeSolver} from './box-underground-example.mjs';
import {supportsLoot,lootVersion,lootModel} from '../docs/.vitepress/theme/utils/undergroundBoxLoot.mjs';
import {freshDay,conditions,dispatchPreview} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import {inventory,requestContext,version,reportAlgorithm} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {checkDay,themes} from '../docs/.vitepress/theme/utils/undergroundBoxDay.mjs';
import targets from '../docs/.vitepress/data/win-targets.json' with {type:'json'};
import rules from '../docs/.vitepress/data/win-rules.json' with {type:'json'};

test('only matching reviewed rewards, combat fingerprints and starts are enabled',()=>{
  const old={version:'0.6.292',build:'34d9d7d808',sha256:'34dfb8a4eba87dd27d7867a9cc76f1f2ac8f91eb69828ced0bff134444d98919'};
  assert.equal(lootVersion,targets.build);
  assert(supportsLoot({...targets,...old},old));
  assert(supportsLoot(targets,rules));
  assert(!supportsLoot(targets,old));
  for(const field of ['version','build','sha256'])assert(!supportsLoot(targets,{...rules,[field]:'unknown'}));
  for(const patch of [{guard:9},{starts:[1,25,50,100,150]},{starts:['1',25,50,75,100,150]}])
    assert(!supportsLoot({...targets,underground:{...targets.underground,...patch}},rules));
  const value=lootModel();
  for(const f of targets.underground.starts){
    assert.equal(value(f,{n:1,counts:{[f-1]:1}}).eq,0);
    assert(value(f,{n:1,counts:{[f]:1}}).shards>0);
  }
});
function opening(slots){
  const q=example(30,slots),form={...freshDay(q.box),simulation:true,returned:true,themes:q.target.themes};
  return {...q,...conditions(form,q.box),windowMinutes:1440,mode:'underground'};
}
test('simulation includes returning and Factory members while respecting region even with saved settings',()=>{
  const q=opening(2),m=q.box.mons;
  m[1].source='daycare';m[2].source='under';m[3].source='under';m[3].away=true;
  q.box.factoryIndices=[0];
  const stock=inventory(q.revision,q.box);
  for(const returnedBeforeStart of [false,true,null]){
    const request={...q,context:{...q.context,returnedBeforeStart}};
    const preview=dispatchPreview(stock,request);
    assert.deepEqual([preview.available,preview.excluded],[29,{REGION:1}]);
    assert.equal(preview.issue,null);
    assert(!requestContext(request).byKey.get('12:1'));
  }
});
test('daily maxima, same-day reservations, refresh strategy and report identity',async t=>{
  const solver=nodeSolver();t.after(()=>solver.close());
  for(const [i,n] of [8,9,10,10].entries()){
    const slots=i+1,q=opening(slots);
    q.box.mons.forEach(m=>{m.rank=0;m.level=26;});
    const result=await solver.start(q).result;
    assert.equal(result.status,'complete');
    assert.equal(result.rules,version+'/'+reportAlgorithm('underground')+'/'+rules.build);
    assert.equal(result.lootVerified,false);
    assert.equal(result.forecast,'refresh-branches');
    assert.equal(result.conditional,false);
    const scope=requestContext({...q,target:{...q.target,themes}});
    for(const plan of [result.income,result.easy]){
      const trips=route(plan);
      assert.equal(plan.count,n);assert.equal(checkDay(scope,trips),null);
      assert.equal(plan.trips.length,plan.sizes[0]);
      assert.equal(new Set(trips.flatMap(t=>t.order)).size,3*n);
      assert.equal(plan.returns.at(-1),plan.minutes);assert.equal(plan.returns.length,plan.visits);
      assert(plan.minutes<=1440&&plan.returns[0]>0);
      assert(Math.abs(plan.eq-plan.shards-plan.geodeEq)<1e-8);
      const conflict=structuredClone(trips);
      conflict.at(-1).order[0]=conflict[0].order[0];
      assert.equal(checkDay(scope,conflict),'REUSED_TODAY');
    }
    assert(result.easy.visits<=result.income.visits);
    const again=await solver.start(q).result;
    assert(again.cached);assert.equal(again.computed,0);
    assert.deepEqual(again.income,result.income);
    t.diagnostic(JSON.stringify({slots,n,forecast:result.forecast,computed:result.computed,
      plans:[result.income,result.easy].map(({visits,minutes,eq,shards,geodes})=>({visits,minutes,eq,shards,geodes}))}));
  }
});
