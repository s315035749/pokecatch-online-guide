import test from 'node:test';
import assert from 'node:assert/strict';
import {publicClient} from '../docs/.vitepress/theme/utils/undergroundPublicClient.mjs';

const one={mask:24,side:0,arm:'A',screen:'0,1,3,4'};
const other={...one,screen:'0,4,6,11'};
const mixed={...one,mask:56,side:1};
const primary={id:'chosen'};
const range={variant:'income',bays:['volcanic','dark','flooded','ancient'],refreshes:[],done:false};

// Deterministic event-loop model. terminate() alone does not stop an
// in-progress synchronous callback. Only finish() releases that lane.
function rig(){
  const workers=[],busy=new Set(),accepted=[],errors=[];
  let peak=0;
  function start(){
    const w={
      sent:[],terminations:0,
      postMessage(job,ports=[]){
        for(const p of ports)p.close();
        this.sent.push(job);
        if(job.type==='retire'||job.type==='pin')return;
        busy.add(this);
        peak=Math.max(peak,busy.size);
      },
      terminate(){this.terminations++;},
      reply(data){this.onmessage({data:{revision:'r',...data}});},
      finish(){
        busy.delete(this);
        assert.equal(this.sent.at(-1).type,'retire');
        this.reply({type:'retired'});
        assert.equal(this.terminations,1);
      },
      crash(){
        busy.delete(this);
        this.onerror(Error('failed load'));
      },
      deliver(value){
        const last=this.sent.at(-1);
        const {id,requestId,planId,variant}=last;
        if(last.type==='range')this.reply({type:'range',requestId,planId,variant,answer:value});
        else this.reply({id,choices:value});
      }
    };
    workers.push(w);
    return w;
  }
  function mount(){
    const client=publicClient('r',start);
    return {
      ...client,
      choose:input=>client.request(input,v=>accepted.push(v),e=>errors.push(e.message)),
      ask:q=>client.range(primary,q,v=>accepted.push(v))
    };
  }
  return {mount,workers,accepted,errors,peak:()=>peak,live:()=>busy.size};
}

for(const last of [0,1,2]){
  test('a replacement waits for the old synchronous group, last lane '+last,()=>{
    const rigging=rig(),{workers,accepted,errors}=rigging;
    const c=rigging.mount();
    c.choose(other);
    const first=workers.slice();
    const stale=workers[0].sent[0].id;
    c.stop();
    c.choose(one);
    c.choose({...mixed,side:2});
    c.choose(mixed);
    assert.equal(rigging.peak(),3,'overlapping nomination groups');
    assert.equal(workers.length,3);
    first[0].reply({id:stale,choices:'wrong screen'});
    first[1].reply({error:'stale helper'});
    for(const [i,w] of first.entries())if(i!==last)w.finish();
    assert.equal(workers.length,3);
    assert.equal(rigging.live(),1);
    first[last].finish();
    assert.equal(workers.length,6);
    assert.equal(rigging.peak(),3);
    const next=workers[3];
    assert.deepEqual(next.sent,[{...mixed,id:4}]);
    assert.deepEqual(workers.slice(4).map(w=>w.sent[0].lane),['C','A']);
    first[0].reply({id:4,choices:'retired'});
    first[0].onerror(Error('late error'));
    next.reply({id:stale,choices:'old answer'});
    next.deliver('latest');
    assert.deepEqual(accepted,['latest']);
    assert.deepEqual(errors,[]);
    c.stop();
    workers.slice(3).forEach(w=>w.finish());
    assert.equal(rigging.live(),0);
  });
}

test('replace twice without hiding, then unmount before drain: no ghost launch',()=>{
  const {mount,workers,accepted}=rig(),c=mount();
  c.choose(one);
  c.choose(other);
  c.choose(one);
  c.stop();
  assert.equal(workers.length,3);
  workers.forEach(w=>w.finish());
  assert.equal(workers.length,3);
  assert.deepEqual(accepted,[]);
});

test('component remount observes the old group even if the old owner stops again',()=>{
  const {mount,workers,accepted,peak}=rig(),before=mount();
  before.choose(one);
  before.stop();
  const after=mount();
  after.choose(other);
  before.stop();
  assert.equal(workers.length,3);
  workers[2].finish();
  workers[1].finish();
  assert.equal(workers.length,3);
  workers[0].finish();
  assert.equal(workers.length,6);
  workers[3].deliver('new mount');
  assert.deepEqual(accepted,['new mount']);
  assert.equal(peak(),3);
  after.stop();
  workers.slice(3).forEach(w=>w.finish());
});

test('pin keeps the coordinator, re-entry restores only the final range after all retirements',()=>{
  const {mount,workers,accepted,peak}=rig(),c=mount();
  c.choose(mixed);
  const coordinator=workers[0];
  coordinator.deliver('primary');
  c.ask(range);
  const prior=coordinator.sent.at(-1);
  c.pin();
  assert.equal(coordinator.sent.at(-1).type,'pin');
  c.stop();
  const latest={...range,variant:'easy',refreshes:[['meteor','dark','hideout','ancient']]};
  c.ask(range);
  c.ask(latest);
  coordinator.reply({...prior,answer:'retired'});
  assert.equal(workers.length,3);
  coordinator.finish();
  workers[1].finish();
  assert.equal(workers.length,3);
  workers[2].finish();
  assert.equal(workers.length,4);
  const fresh=workers[3];
  assert.deepEqual(fresh.sent,[{type:'range',requestId:4,planId:primary.id,...latest,restore:primary}]);
  fresh.reply({...prior,answer:'late'});
  fresh.deliver('current range');
  assert.deepEqual(accepted,['primary','current range']);
  assert.equal(peak(),3);
  c.stop();
  fresh.finish();
});

test('an in-flight range blocks a new opening; pending snapshot is superseded by a selection',()=>{
  const {mount,workers,accepted,peak}=rig(),c=mount();
  c.ask(range);
  c.choose(other);
  c.stop();
  c.ask(range);
  c.choose(mixed);
  assert.equal(workers.length,1);
  workers[0].finish();
  assert.equal(workers.length,4);
  assert.equal(workers[1].sent[0].mask,56);
  workers[1].deliver('chosen');
  c.ask(range);
  workers[1].deliver('fresh');
  assert.deepEqual(accepted,['chosen','fresh']);
  assert.equal(peak(),3);
  c.stop();
  workers.slice(1).forEach(w=>w.finish());
});

test('one failed helper does not release the other two, and a late startup error unblocks retry',()=>{
  const {mount,workers,errors,accepted,peak}=rig(),c=mount();
  c.choose(one);
  workers[1].crash();
  assert.equal(workers[1].terminations,1);
  assert.deepEqual(errors,['failed load']);
  c.choose(other);
  assert.equal(workers.length,3);
  workers[0].finish();
  assert.equal(workers.length,3);
  workers[2].crash();
  assert.equal(workers.length,6);
  workers[3].deliver('retry');
  assert.deepEqual(errors,['failed load']);
  assert.deepEqual(accepted,['retry']);
  assert.equal(peak(),3);
  c.stop();
  workers.slice(3).forEach(w=>w.finish());
});

test('retiring old work across many intent changes preserves only the last request',()=>{
  for(const order of [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]){
    const {mount,workers,accepted,errors,peak}=rig(),c=mount();
    c.choose(one);
    c.choose({...mixed,side:2});
    assert.equal(workers.length,3);
    c.choose(other);
    for(const i of order){
      for(let k=0;k<12;k++){
        c.choose(k%2?mixed:other);
        c.stop();
        c.choose({...mixed,arm:'C'});
      }
      assert.equal(workers.length,3);
      workers[i].finish();
      workers[i].reply({type:'retired'});
    }
    assert.equal(workers.length,6);
    assert.equal(workers[3].sent.length,1);
    assert.deepEqual(workers[3].sent[0],{...mixed,id:75,arm:'C'});
    workers[3].deliver('C');
    assert.deepEqual(accepted,['C']);
    assert.deepEqual(errors,[]);
    c.stop();
    workers.slice(3).forEach(w=>w.finish());
    assert.equal(peak(),3);
  }
});

test('range errors resolve the latest request and do not release working peers early',()=>{
  const {mount,workers,accepted,errors,peak}=rig(),c=mount();
  c.choose(mixed);
  workers[0].deliver('plan');
  c.ask(range);
  c.ask({...range,variant:'easy'});
  workers[0].onmessageerror(Error('deserialize'));
  assert.deepEqual(accepted,['plan',{status:'unavailable'}]);
  c.choose(one);
  workers[2].finish();
  workers[1].finish();
  assert.equal(workers.length,3);
  workers[0].finish();
  assert.equal(workers.length,6);
  workers[3].deliver('recovered');
  assert.equal(accepted.at(-1),'recovered');
  assert.deepEqual(errors,[]);
  assert.equal(peak(),3);
  c.stop();
  workers.slice(3).forEach(w=>w.finish());
});

test('partial launch failure drains already created Workers before another attempt',()=>{
  const workers=[],errors=[];
  let blocked=true;
  const client=publicClient('r',()=>{
    if(blocked&&workers.length===2)throw Error('helper unavailable');
    const worker={postMessage(job,ports=[]){
      for(const p of ports)p.close();
      this.last=job;
    },terminate(){this.stopped=true;}};
    workers.push(worker);
    return worker;
  });
  client.request(mixed,assert.fail,e=>errors.push(e.message));
  assert.deepEqual(errors,['helper unavailable']);
  assert.deepEqual(workers.map(w=>w.last.type),['retire','retire']);
  blocked=false;
  client.request(other,assert.fail,assert.fail);
  const ack=w=>w.onmessage({data:{type:'retired'}});
  ack(workers[1]);
  assert.equal(workers.length,2);
  ack(workers[0]);
  assert.equal(workers.length,5);
  client.stop();
  workers.slice(2).forEach(ack);
  assert(workers.every(w=>w.stopped));
});

test('the production Worker acknowledges retirement and closes without waiting for a helper port',async t=>{
  const result=[];
  globalThis.self={postMessage:m=>result.push(m),close:()=>result.push('closed')};
  t.after(()=>{delete globalThis.self;});
  await import('../docs/.vitepress/theme/utils/undergroundPublic.worker.mjs?retire');
  await self.onmessage({data:{type:'retire'},ports:[]});
  assert.deepEqual(result,[{type:'retired'},'closed']);
});
