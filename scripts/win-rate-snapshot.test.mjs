import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { simulatorImport } from './simulator-snapshot.mjs';
import reference from '../docs/.vitepress/data/simulator/win-reference.json' with {type:'json'};
import {bossOnly as legacyBossOnly,winModel as legacyModel} from '../docs/.vitepress/theme/utils/winModes.mjs';

// Run the same import mapping as Vite in this test process. The entry points
// are intentionally different from the other consumers of the combat code.
test('simulator worker and editor share the verified table set and leave guide teams on their own rules', async t => {
  const hooks=registerHooks({resolve(source,context,next){
    return next(simulatorImport(source,context.parentURL)??source,context);
  }});
  t.after(()=>{hooks.deregister();delete globalThis.self;});
  const editor=new URL('../docs/.vitepress/theme/components/WinRateView.vue',import.meta.url);
  const load=path=>import(new URL(simulatorImport(path,editor.href),editor));
  const {winModel,bossOnly,defaultMember}=await load('../utils/winModes.mjs');
  assert.ok(bossOnly && winModel.includes(reference.sha256) && winModel.endsWith(':active'));
  assert.equal(legacyBossOnly,false);
  assert.notEqual(winModel,legacyModel);
  assert.equal(simulatorImport('./winRate.mjs','/theme/utils/eliteBox.mjs'),undefined);
  const {pityCounter}=await load('../utils/captureClock.mjs');
  assert.equal(pityCounter('zone',150),'legTries');
  assert.equal(pityCounter('mega',71501),'mc');
  const {teamSimulation}=await load('../utils/teamSimulation.mjs');
  const q={mode:'elite',encounter:'zone',tier:0,target:150,night:false,autoSwitch:true,
    seed:2026,runs:100,team:[{...defaultMember(248),ban:[]}],zoneApproach:true};
  assert.equal(teamSimulation({version:1,request:q}).request.zoneApproach,true);
  const messages=[];
  globalThis.self={postMessage:m=>messages.push(m)};
  await import('../docs/.vitepress/theme/utils/winRate.worker.mjs');
  const send=(request,model=winModel)=>{
    self.onmessage({data:{model,request}});
    assert.ok(messages.every(m=>m.model===winModel));
    return messages.pop();
  };
  assert.equal(send(q,legacyModel).error,'model');
  assert.equal(send(q).error,true);
  const {wins,turns,...request}=reference.samples.find(row=>row.target===150&&row.tier===0&&row.team.length===6);
  assert.equal(wins,92);
  const {result}=send(request);
  assert.equal(result.n,100);
  assert.equal(result.wins,wins);
});

test('Elite and bulk earnings use separate workers even when the Box revision is unchanged',async t=>{
  const {createRecommendationClient}=await import('../docs/.vitepress/theme/utils/boxTeam/recommendationClient.mjs');
  const models=[];
  const client=createRecommendationClient({workerFactory(model){
    models.push(model);
    return {terminate(){},postMessage({id}){this.onmessage({data:{id,result:{status:'complete'}}});}};
  }});
  t.after(()=>client.dispose());
  for(const eliteModel of [undefined,'verified','verified',undefined]){
    const request={mode:'elite',revision:1,context:{eliteModel}};
    assert.equal((await client.start(request).result).status,'complete');
  }
  assert.deepEqual(models,[undefined,'verified',undefined]);
});
