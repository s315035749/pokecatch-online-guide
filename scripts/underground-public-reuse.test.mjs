import assert from 'node:assert/strict';
import test from 'node:test';
import data from '../docs/.vitepress/data/underground-public.json' with {type:'json'};
import {goalFromMask,publicDay,rewards} from '../docs/.vitepress/theme/utils/undergroundPublic.mjs';
import {publicClient} from '../docs/.vitepress/theme/utils/undergroundPublicClient.mjs';
import {compactReport,extraLane,loadPlans} from '../docs/.vitepress/theme/utils/undergroundPublicResponse.mjs';

const screen='0,1,3,4';
const input={screen,mask:24,arm:'A',side:0};
const mixed={...input,mask:56,side:1};
const bays=['volcanic','dark','flooded','ancient'];

test('a live opening shares nominations across candy switches but never accepts a superseded plan or range',()=>{
  const workers=[],seen=[];
  const c=publicClient(data.revision,()=>{
    const worker={
      calls:[],
      postMessage(job,ports=[]){
        if(job.type==='retire')return this.send({type:'retired'});
        this.calls.push(job);for(const p of ports)p.close();
      },
      terminate(){this.dead=true;},
      send(fields){this.onmessage({data:{revision:data.revision,...fields}});}
    };
    workers.push(worker);
    return worker;
  });
  const choose=q=>c.request(q,x=>seen.push(x),assert.fail);
  choose(input);
  const worker=workers[0],first=worker.calls[0];
  choose(mixed);
  assert.equal(workers.length,3);
  assert(!worker.dead);
  worker.send({id:first.id,choices:'old'});
  worker.send({id:first.id,error:'superseded'});
  worker.send({id:worker.calls.at(-1).id,choices:'mixed'});
  c.range({id:'g56'},{variant:'easy',bays,refreshes:[],done:false},()=>seen.push('stale range'));
  const range=worker.calls.at(-1);
  choose({...input,arm:'C'});
  worker.send({...range,answer:{status:'complete'}});
  choose({...input,mask:16});
  choose({...mixed,mask:48,side:2});
  assert.equal(workers.length,3);
  worker.send({id:worker.calls.at(-1).id,choices:'single'});
  assert.deepEqual(seen,['mixed','single']);
  choose({...input,screen:'0,4,6,11'});
  assert.equal(workers.length,6);
  assert(workers.slice(0,3).every(w=>w.dead));
  worker.send({id:workers[3].calls[0].id,choices:'wrong screen'});
  c.stop();
  assert(workers.every(w=>w.dead));
  assert.deepEqual(seen,['mixed','single']);
});

test('regular goals can revisit either candy state without keeping a different opening or reward set',()=>{
  const workers=[];
  const client=publicClient(data.revision,()=>{
    const w={postMessage(job){
      if(job.type==='retire')this.onmessage({data:{type:'retired'}});
    },terminate(){this.dead=true;}};
    workers.push(w);return w;
  });
  for(const mask of [31,63,31])client.request({...input,mask},assert.fail,assert.fail);
  assert.equal(workers.length,1);
  client.request({...input,mask:7},assert.fail,assert.fail);
  assert(workers[0].dead);
  client.request({...input,screen:'0,1,3',mask:7},assert.fail,assert.fail);
  assert(workers[1].dead);
  client.stop();
});

test('one set of training ports preserves each original finalist and every packed branch in both directions',async t=>{
  const key='0,4,6,11';
  const requested=[];
  const ports=['C','A'].map(arm=>{
    const {port1,port2}=new MessageChannel();
    t.after(()=>{port1.close();port2.close();});
    extraLane(data,key,arm,port1);
    port1.on('message',index=>requested.push(arm+'/'+index));
    return port2;
  });
  const read=await loadPlans(data,{...mixed,screen:key},ports);
  const examples=new Map();
  for(const mask of [56,24,48,16,24,56]){
    for(const arm of ['A','C'])for(const side of mask>32?[1,2,0]:[0]){
      const choices=await read({arm,side,mask});
      const row=choices[arm+side];
      const {easy,...income}=publicDay(data,mask,arm,key,side,0);
      assert.equal(row.id,income.id);
      assert.deepEqual(row,{...compactReport(income),easy:compactReport(easy)});
      assert.equal(Object.keys(choices).length,mask>32?4:2);
      if(arm==='A'&&(mask===24||mask===56&&side===1))examples.set(mask,row);
    }
  }
  // The new proposal wins both training comparisons on this opening.
  // They can use the same map, but must keep distinct storage identities.
  const stone=examples.get(24),withCandy=examples.get(56);
  for(const field of ['fitPaid','paid']){
    const score=row=>rewards(goalFromMask(24),row[field]).map(x=>x.n);
    const [a,b]=score(stone),[c,d]=score(withCandy);
    assert.deepEqual([a,b],[c,d]);
    assert.deepEqual([a,b].map(x=>x.toFixed(5)),field==='fitPaid'?['4.25198','45.30778']:['4.23775','45.17982']);
  }
  assert.notEqual(stone.id,withCandy.id);
  assert.deepEqual(stone.branches,withCandy.branches);
  assert.equal(withCandy.easy.source.policy,'joint');
  assert.equal(withCandy.easy.source.bias,0);
  assert(requested.length>0);
  assert.equal(new Set(requested).size,requested.length);
});

test('compact and ordinary opening readers also separate mask, priority and ownership',async ()=>{
  for(const key of ['3','1,3','0,1,3','0,1,3,4']){
    const read=await loadPlans(data,{screen:key,mask:31});
    for(const [mask,arm,side] of [[31,'C',0],[63,'A',2],[63,'C',1],[31,'A',0]]){
      const choices=await read({arm,mask,side});
      const {easy,...income}=publicDay(data,mask,arm,key,side,0);
      assert.deepEqual(choices[arm+side],{...compactReport(income),easy:compactReport(easy)});
    }
  }
});

test('revisiting a finalist reuses only its unobserved range and issues a fresh ticket',async t=>{
  const posted=[];
  globalThis.self={postMessage:message=>posted.push(message)};
  t.after(()=>{delete globalThis.self;});
  await import('../docs/.vitepress/theme/utils/undergroundPublic.worker.mjs?reuse');
  let serial=0;
  const choose=async settings=>{
    await self.onmessage({data:{...settings,id:++serial},ports:[]});
    const reply=posted.shift();
    assert(!reply.error,reply.error);
    return reply.choices[settings.arm+settings.side].id;
  };
  const ask=async (planId,query={})=>{
    await self.onmessage({data:{type:'range',requestId:++serial,planId,variant:'income',bays,refreshes:[],done:false,...query}});
    const out=posted.shift();
    assert.equal(out.requestId,serial);
    return out.answer;
  };
  const id=await choose(mixed);
  const a=await ask(id);
  assert.equal(a.status,'complete');
  assert(!a.hit);
  const own=await choose({...mixed,arm:'C'});
  assert.equal((await ask(id)).status,'unavailable');
  assert(!(await ask(own)).hit);
  assert.equal(await choose(mixed),id);
  const b=await ask(id);
  assert(b.hit);
  assert.notEqual(a.ticket,b.ticket);
  assert.deepEqual(a.total,b.total);
  assert(!(await ask(id,{variant:'easy'})).hit);
  const partial=await ask(id,{refreshes:[['crystal','dark','','']]});
  assert(!partial.hit);
  assert.equal(partial.paths,45360);
  assert(!(await ask(id,{bays:bays.toReversed()})).hit);
  await self.onmessage({data:{type:'pin'}});
  const full=await ask(id,{refreshes:[['crystal','dark','galleries','lush']]});
  assert.equal(full.left,7);
  assert.equal(full.paths,2072);
});
