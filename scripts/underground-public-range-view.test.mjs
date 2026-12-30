import {test} from 'node:test';
import assert from 'node:assert/strict';
import data from '../docs/.vitepress/data/underground-public.json' with {type:'json'};
import {publicDay} from '../docs/.vitepress/theme/utils/undergroundPublic.mjs';
import {publicClient} from '../docs/.vitepress/theme/utils/undergroundPublicClient.mjs';
import {compactReport} from '../docs/.vitepress/theme/utils/undergroundPublicResponse.mjs';

const bays=['volcanic','dark','flooded','ancient'];
const query={variant:'income',bays,refreshes:[],done:false};
const input={mask:56,arm:'A',side:1,screen:'0,1,3,4'};
function setup(){
  const workers=[],seen=[];
  const client=publicClient('r',()=>{
    const worker={calls:[],terminate(){this.closed=true;},postMessage(msg,ports=[]){
      if(msg.type==='retire')return this.onmessage({data:{type:'retired'}});
      this.calls.push(msg);
      for(const port of ports)port.close();
    },answer(msg,extra={}){
      const {variant,requestId,planId}=msg;
      this.onmessage({data:{type:'range',requestId,planId,variant,revision:'r',answer:{requestId},...extra}});
    }};
    workers.push(worker);
    return worker;
  });
  const solve=(id,next=input)=>{
    client.request(next,()=>{},assert.fail);
    const owner=workers.at(-3);
    owner.onmessage({data:{id:owner.calls.at(-1).id,choices:{},revision:'r'}});
    return (params=query)=>client.range({id},params,r=>seen.push(r));
  };
  return {client,workers,seen,solve};
}
test('pin retires helpers only, pending prefixes coalesce, late answers never replace current estimates',()=>{
  const {client,workers,seen,solve}=setup();
  const read=solve('A'),owner=workers[0];
  read();
  const first=owner.calls.at(-1);
  client.pin();
  assert.ok(!owner.closed&&workers.slice(1).every(w=>w.closed));
  read({...query,refreshes:[['','dark','','ancient']]});
  read({...query,refreshes:[['crystal','dark','','ancient']]});
  assert.equal(owner.calls.length,3);
  owner.answer(first);
  const now=owner.calls.at(-1);
  assert.equal(now.refreshes[0][0],'crystal');
  assert.equal(now.restore,undefined);
  owner.answer(first);
  assert.deepEqual(seen,[]);
  owner.answer(now);
  assert.deepEqual(seen,[{requestId:now.requestId}]);
  assert.equal(owner.calls.filter(c=>c.mask).length,1);
  client.stop();
});
test('new priority, profile, opening and cancel all invalidate older responses',()=>{
  const {client,workers,seen,solve}=setup();
  const read=solve('A'),owner=workers[0];
  read();
  const old=owner.calls.at(-1);
  const changed=solve('C',{...input,arm:'C',side:0});
  changed({...query,variant:'easy'});
  owner.answer(old);
  assert.deepEqual(seen,[]);
  owner.answer(owner.calls.at(-1),{variant:'income'});
  assert.deepEqual(seen,[{status:'unavailable'}]);
  changed();
  const again=solve('A2',{...input,screen:'0,2,3,4'});
  again();
  assert.ok(owner.closed);
  owner.answer(owner.calls.at(-1));
  const fresh=workers[3];
  client.stop();
  fresh.answer(fresh.calls.at(-1));
  assert.equal(seen.length,1);
  again();
  const restored=workers.at(-1);
  assert.equal(restored.calls[0].restore.id,'A2');
  restored.onerror(Error('range unavailable'));
  assert.equal(seen.at(-1).status,'unavailable');
  assert.ok(restored.closed);
});
test('real coordinator accepts packed graphs without another solve and refuses missing samples',async t=>{
  const output=[];
  globalThis.self={postMessage:data=>output.push(data)};
  t.after(()=>{delete globalThis.self;});
  await import('../docs/.vitepress/theme/utils/undergroundPublic.worker.mjs');
  const {easy,...row}=publicDay(data,56,'A',input.screen,1,0);
  const plan={...compactReport(row),easy:compactReport(easy)};
  let id=0;
  async function ask(values){
    await self.onmessage({data:{...query,type:'range',planId:plan.id,requestId:++id,...values}});
    const msg=output.shift();
    assert.equal(msg.requestId,id);
    return msg.answer;
  }
  const missing=await ask({restore:{...plan,runs:0}});
  assert.equal(missing.status,'unavailable');
  assert.equal(missing.reason,'missing-samples');
  const first=await ask({restore:plan});
  assert.equal(first.paths,124460);
  assert.equal(first.total.paid.supreme.mean.toFixed(6),'4.193356');
  assert.equal(first.total.paid.supreme.p10.toFixed(6),'4.120401');
  assert.equal(first.total.paid.supreme.p90.toFixed(6),'4.255521');
  await self.onmessage({data:{type:'pin'}});
  const fewer=await ask({variant:'easy'});
  assert.equal(fewer.paths,4900);
  assert.equal(fewer.total.paid.supreme.mean.toFixed(5),'4.16007');
  assert.ok((await ask({})).hit);
  assert.equal((await ask({planId:'stale'})).status,'unavailable');
  const wrong=await ask({refreshes:[['crystal','meteor','','ancient']]});
  assert.equal(wrong.status,'unavailable');
  // The new first wave holds Dark only. Ancient was dispatched, so
  // restoring the previous two-trip plan's observation must fail.
  assert.equal((await ask({refreshes:[['crystal','dark','','ancient']]})).status,'unavailable');
  const partial=await ask({refreshes:[['crystal','dark','','']]});
  assert.equal(partial.paths,45360);
  const fixed=await ask({refreshes:[['crystal','dark','galleries','lush']]});
  assert.equal(fixed.paths,2072);
  assert.equal(fixed.remaining.paid.supreme.mean.toFixed(3),'3.002');
  assert.equal(fixed.left,7);
});
