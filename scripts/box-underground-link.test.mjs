import test from 'node:test';
import assert from 'node:assert/strict';
import {example,nodeSolver} from './box-underground-example.mjs';
import {pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {capacity,inventory,requestContext} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {freshDay,conditions,dispatchPreview} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';

function start(q){
  const form={...freshDay(q.box),unlocked:true,themes:q.target.themes.slice()};
  const stock=inventory(q.revision,q.box);
  const input=()=>({...q,...conditions(form,q.box),mode:'underground'});
  const check=()=>{
    const state=conditions(form,q.box),preview=dispatchPreview(stock,state);
    const scope=requestContext(input());
    if(scope.status==='ready'){
      const pool=capacity(scope);
      for(const key of Object.keys(pool))assert.equal(preview[key],pool[key],key);
      assert.equal(preview.available+Object.values(preview.excluded).reduce((a,b)=>a+b,0),q.box.mons.length);
    }
    return preview;
  };
  return {form,check,input};
}
function fromGame(regions,to){
  const q=example(regions.length,1);
  q.box=pickBox({mons:regions.map((reg,i)=>({id:i+1,reg,level:90})),link:to?{to}:null,under:{extra:0,best:30}});
  return q;
}
test('legacy 908-member Box stays undecided, then follows the region and return controls',()=>{
  const q=example(908,4);
  delete q.box.linkTo;delete q.box.underground;delete q.windowMinutes;
  for(const m of q.box.mons.slice(-3))m.source='under';
  const original=structuredClone(q.box);
  const {form,check,input}=start(q);
  Object.assign(form,{slots:4,highest:150,returned:true,themes:['flooded','volcanic','crystal','dark']});
  assert.equal(input().target,null);assert.deepEqual(check(),{issue:'link'});
  form.link='sinnoh';
  assert.equal(check().available,0);assert.deepEqual(check().excluded,{REGION:908});
  assert.equal(check().issue,'members');
  form.returned=false;
  assert.deepEqual(check().excluded,{REGION:905,UNDERGROUND_BUSY:3});
  form.link='other';
  assert.equal(check().available,905);assert.equal(check().tripUpperBound,10);
  form.returned=true;
  assert.equal(check().available,908);assert.equal(check().issue,null);
  form.themes[1]='';
  assert.equal(input().target,null);assert.equal(check().available,908);
  assert.equal(check().issue,'settings');
  form.link='sinnoh';
  assert.equal(check().issue,'members');assert.deepEqual(check().excluded,{REGION:908});
  form.link='';
  assert.equal(check().available,undefined);
  assert.deepEqual(q.box,original);
});
test('known link status including null is authoritative even with stale manual values',()=>{
  for(const [to,n] of [['sinnoh',3],['hoenn',4],[null,5]]){
    const q=fromGame(['sinnoh','sinnoh','sinnoh','hoenn','kanto'],to);
    const {form,check,input}=start(q);
    form.link=to==='sinnoh'?'other':'sinnoh';
    assert.equal(check().available,n);assert.equal(input().link,to==='sinnoh'?'sinnoh':'other');
    assert.equal('linkTo' in input().context,false);
    assert.deepEqual(input().target.starts,[1,25]);
  }
  const empty=start(fromGame(['hoenn','kanto','johto'],'sinnoh'));
  assert.equal(empty.check().available,0);assert.equal(empty.check().possible,false);
});
test('return confirmations release only their own occupancy and never bypass region or day care',()=>{
  const q=example(8,1);
  q.box.linkTo='sinnoh';
  q.box.mons.forEach((m,i)=>{
    m.away=i!==1&&i!==3;
    if(i<2)m.source='under';
    if(i===4)m.source='daycare';
  });
  q.box.factoryIndices=[2,3];
  const {check,form}=start(q);
  assert.deepEqual(check().excluded,{UNDERGROUND_BUSY:2,FACTORY_BUSY:2,DAYCARE:1});
  form.returned=true;
  assert.equal(check().available,4);
  assert.deepEqual(check().excluded,{REGION:1,FACTORY_BUSY:2,DAYCARE:1});
  form.released=true;
  assert.equal(check().available,5);assert.deepEqual(check().excluded,{REGION:2,DAYCARE:1});
  const missing=example(3,1);
  missing.box.factoryIndices=[];
  const pending=start(missing);
  assert.equal(pending.check().issue,'factory');
  pending.form.released=true;assert.equal(pending.check().available,3);
});
test('two members, incompatible groups and legal partial stock have different guidance',()=>{
  const two=start(example(2,1));
  assert.equal(two.check().issue,'members');
  const copies=example(3,1);
  copies.box.mons.forEach(m=>Object.assign(m,{id:25,shiny:false}));
  const same=start(copies).check();
  assert.equal(same.available,3);assert.equal(same.groups,1);assert.equal(same.issue,'groups');
  [70031,70061,70091].forEach((id,i)=>copies.box.mons[i].id=id);
  assert.equal(start(copies).check().groups,1);
  const usable=start(example(3,1)).check();
  assert.equal(usable.issue,null);assert.equal(usable.tripUpperBound,1);assert.equal(usable.shortfall,21);
  const partial=start(example(24,2)).check();
  assert.equal(partial.tripUpperBound,8);assert.equal(partial.shortfall,3);
});
test('preflight is an upper bound; valid partial, exhausted budget and proven incompatibility stay distinct',async t=>{
  const solver=nodeSolver();t.after(()=>solver.close());
  const q=fromGame(['kanto','sinnoh','sinnoh','sinnoh'],'sinnoh');
  const {input,check}=start(q);
  assert.equal(check().available,3);
  const noBudget=await solver.start({...input(),budget:{maxCandidates:0}}).result;
  assert.equal(noBudget.reason,'BUDGET_EXHAUSTED');assert.equal(noBudget.status,'not-found');
  const plan=await solver.start(input()).result;
  assert.equal(plan.status,'partial');assert.equal(plan.reason,'INSUFFICIENT_STOCK');
  assert.deepEqual(plan.income.trips[0].order.slice().sort(),['12:1','12:2','12:3']);
  const incompatible=example(3,1);
  [643,64602,25].forEach((id,i)=>incompatible.box.mons[i].id=id);
  const x=start(incompatible);
  assert.equal(x.check().possible,true);
  const rejected=await solver.start(x.input()).result;
  assert.equal(rejected.status,'impossible');assert.equal(rejected.reason,'NO_LEGAL_TEAM');
});
test('same-revision manual change invalidates the old result, identical inputs can reuse it',async t=>{
  const solver=nodeSolver();t.after(()=>solver.close());
  const q=example(6,1);
  delete q.box.linkTo;
  q.box.mons.slice(3).forEach(m=>m.away=true);
  const {form,input}=start(q);
  for(const [link,cache,keys] of [['sinnoh',false,[3,4,5]],['other',false,[0,1,2]],['sinnoh',true,[3,4,5]]]){
    form.link=link;
    const r=await solver.start(input()).result;
    assert.equal(r.cached,cache);
    for(const plan of [r.income,r.easy])assert.deepEqual(plan.trips[0].order.slice().sort(),keys.map(i=>'12:'+i));
  }
});
