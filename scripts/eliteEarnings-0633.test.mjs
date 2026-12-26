import assert from 'node:assert/strict';
import test from 'node:test';
import {pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import * as earnings from '../docs/.vitepress/theme/utils/eliteEarnings.mjs';
import {createEarningsRun} from '../docs/.vitepress/theme/utils/eliteEarningsRun.mjs';

const base={id:384,kind:'boss',region:'hoenn'};
const plan={selected:{wins:80,n:100},quality:'quick'};
const results=Object.fromEntries([0,1,2,3,4,5].map(t=>['384/'+t,plan]));
test('unknown clear record cannot be counted as a playable advance',()=>{
  const old=pickBox({mons:[{id:384,level:100}]});
  const r=earnings.summarize({...base,...earnings.progressFor(old,base)},results,50);
  assert.equal(r.advance,false);assert.equal(r.ready.length,0);
  assert.equal(r.stages.every(s=>s.state==='unknown'),true);
});
test('historical paid tiers, opening conditions and current progress are independent',()=>{
  const log=pickBox({adv:{badges:['Forêt']},dex:{384:{caught:true}},seen:{},mons:[{id:384,level:100}],
    elite:{384:{t:5,r:{t:3},got:{1:'gem',2:'gem',3:'gem',4:'gem',5:'frame'}}}});
  const ready=earnings.ladderProgress(base,log,new Set([384]),{night:false});
  const projected=earnings.summarize(ready,results,50);
  assert.equal(projected.advance,true);assert.equal(projected.ready.length,0);
  assert.equal(projected.stages[3].entry,'open');assert.equal(projected.stages[4].entry,'later');
  assert.equal(projected.stages[3].state,'claimed');
  log.eliteProgress.zones[384].best=5;
  const again=earnings.summarize(earnings.ladderProgress(base,log,new Set([384]),{}),results,50);
  assert.equal(again.stages[4].entry,'replay');assert.equal(again.advance,false);
  const now=earnings.ladderProgress({...base,id:483},log,new Set([483]),{night:true});
  assert.equal(now.open,false);
  const unknown=earnings.ladderProgress(base,{...log,eliteProgress:{zones:{},leagues:{}}},new Set([384]),{});
  assert.equal(unknown.open,undefined);assert.equal(earnings.summarize(unknown,results,50).advance,false);
  const mega=earnings.ladderProgress({kind:'mega',id:73821},log,new Set([382]),{tuesday:true});
  assert.equal(mega.gate,'kalos');
});
test('legacy earnings cache cannot survive a rule change, workers are not a rule change',async()=>{
  const input={revision:3,linkTo:null,night:false,forme:386};
  let calls=0;
  const s=createEarningsRun({read:(mode,k)=>{calls++;if(JSON.parse(k)[0]==='earnings-2')return {results};}});
  await s.restore(input);assert.equal(s.count.value,0);await s.restore({...input,workers:3});assert.equal(calls,3);
});
test('IV rewards and V replay access respect the ladder, time and rotation',()=>{
  const log=pickBox({mons:[{id:483,level:100},{id:382,level:100}],adv:{badges:['Forêt','Maître Kalos']},
    dex:{483:{caught:true}},seen:{},elite:{483:{t:3},73821:{t:3,mc:{caught:true}}}});
  const held=new Set([483,382]);
  const check=(id,day)=>earnings.summarize(earnings.ladderProgress(earnings.ladders.find(m=>m.id===id),log,held,day),
    {[id+'/4']:plan},50);
  const day=check(483,{night:false}),night=check(483,{night:true});
  assert(day.advance);assert.equal(day.ready[0].tier,4);assert.equal(day.ready[0].gem,'steel:3');
  assert.equal(night.advance,false);assert.equal(night.stages[3].entry,'blocked');assert.equal(night.ready.length,0);
  const tuesday=check(73821,{tuesday:true});
  assert.equal(tuesday.stages[3].gem,'water:4');assert.equal(tuesday.stages[3].entry,'unknown');
  assert.equal(tuesday.ready.length,0);assert.equal(check(73821,{tuesday:false}).stages[3].entry,'blocked');
  log.eliteProgress.zones[73821].best=5;
  assert.equal(check(73821,{tuesday:true}).stages[4].entry,'cleared');
});
