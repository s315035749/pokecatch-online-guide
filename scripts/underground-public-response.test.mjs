import assert from 'node:assert/strict';
import test from 'node:test';
import data from '../docs/.vitepress/data/underground-public.json' with {type:'json'};
import {publicDay} from '../docs/.vitepress/theme/utils/undergroundPublic.mjs';
import {themeKeys} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs';
import {publicClient} from '../docs/.vitepress/theme/utils/undergroundPublicClient.mjs';
import {compactReport,extraLane,loadPlans,observedPlan} from '../docs/.vitepress/theme/utils/undergroundPublicResponse.mjs';

const input={screen:'0,1,3,4',mask:56,arm:'A',side:1};
test('latest selection wins even if an old response or error arrives after termination',()=>{
  const workers=[],accepted=[],errors=[];
  const client=publicClient('current',()=>{
    const worker={postMessage(m,ports=[]){
      if(m.type==='retire')return this.reply({type:'retired'});
      this.request=m;for(const p of ports)p.close();
    },
      terminate(){this.stopped=true;},reply(data){this.onmessage({data});}};
    workers.push(worker);
    return worker;
  });
  const choose=q=>client.request(q,x=>accepted.push(x),e=>errors.push(e));
  choose(input);
  assert.equal(workers.length,3);
  const w=workers[0],old=w.request.id;
  choose({...input,arm:'C',side:2});
  assert.equal(workers.length,3);
  w.reply({id:old,revision:'current',choices:'stale'});
  w.reply({id:old,error:'stale'});
  assert.deepEqual([accepted,errors],[[],[]]);
  w.reply({id:w.request.id,revision:'current',choices:'selected'});
  choose({...input,screen:'0,1,2,3',mask:31,side:0});
  assert.ok(workers.slice(0,3).every(x=>x.stopped));
  w.onerror(new Error('old'));
  w.reply({id:workers[3].request.id,revision:'current',choices:'wrong opening'});
  assert.deepEqual(accepted,['selected']);
  workers[3].reply({id:workers[3].request.id,revision:'old',choices:'old build'});
  assert.equal(errors[0].message,'PUBLIC_REVISION');
  assert.ok(workers[3].stopped);
  choose(input);
  workers[5].onerror(new Error('helper'));
  assert.equal(errors[1].message,'helper');
  assert.ok(workers.every(x=>x.stopped));
  choose(input);
  client.stop();
  assert.ok(workers.every(x=>x.stopped));
  assert.deepEqual(accepted,['selected']);
});
test('a blocked Worker reports failure and allows a fresh attempt',()=>{
  let tries=0,error;
  const client=publicClient('r',()=>{tries++;throw Error('blocked');});
  for(let i=0;i<2;i++)client.request(input,assert.fail,e=>{error=e;});
  assert.equal(error.message,'blocked');assert.equal(tries,2);
});

test('packed paths respect zero, reversed bays, two-digit themes and retained prefixes',()=>{
  const nodes={'':{trips:[0,142,1534]},'2,3,10,11':{trips:[42,11]},'2,3,10,11/0,1,2,3':{trips:[0]}};
  const p=compactReport({branches:{nodes,paths:1}});
  const first=['meteor','crystal','hideout','dark'];
  assert.deepEqual(observedPlan(p,[first,['dark','flooded','crystal','volcanic']]).branches.nodes,nodes);
  assert.deepEqual(observedPlan(p,[first,['','','','']]).branches.nodes['2,3,10,11'].trips,[42,11]);
  assert.equal(observedPlan(p,[first,['dark','dark','crystal','volcanic']]).branches.nodes['0,1,2,3'],undefined);
});

test('independent training lanes retain every decision, estimate and finalist of both profiles and three priorities',async t=>{
  const ports=['C','A'].map(mode=>{
    const {port1,port2}=new MessageChannel();
    t.after(()=>{port1.close();port2.close();});
    extraLane(data,input.screen,mode,port1);
    return port2;
  });
  const read=await loadPlans(data,input,ports);
  for(const arm of ['A','C'])for(const side of [1,0,2]){
    const choices=await read({arm,side});
    const expected=publicDay(data,56,arm,input.screen,side,0);
    const actual=choices[arm+side];
    const {easy,...income}=expected;
    assert.deepEqual(actual,{...compactReport(income),easy:compactReport(easy)});
    for(const [key,row] of Object.entries(choices)){
      const original=publicDay(data,56,key[0],input.screen,+key[1],0);
      assert.deepEqual(row.paid,original.paid);assert.deepEqual(row.easy.paid,original.easy.paid);
      if(key!==arm+side)assert.equal(row.branches.pathsIndex,undefined);
    }
    for(const [real,packed] of [[expected,actual],[easy,actual.easy]]){
      const raw=real.branches.nodes,paths=Object.keys(raw);
      for(const k of [paths[1],paths[Math.floor(paths.length/2)],paths.at(-1)]){
        const seen=k.split('/').map(s=>s.split(',').reverse().map(i=>themeKeys[i]));
        assert.deepEqual(observedPlan(packed,seen).branches.nodes[k],raw[k]);
      }
    }
  }
});
test('one to three bays keep their by-wave tables intact',async ()=>{
  for(const screen of ['1','1,3','0,1,3']){
    const read=await loadPlans(data,{...input,screen});
    const result=await read(input);
    const expected=publicDay(data,56,'A',screen,1,0);
    assert.deepEqual(result.A1.branches,expected.branches);
    assert.deepEqual(result.A1.easy.branches,expected.easy.branches);
  }
});
