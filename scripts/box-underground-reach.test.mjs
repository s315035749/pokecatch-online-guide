import test from 'node:test';
import assert from 'node:assert/strict';
import {nextScreens,screenKey,themeKeys} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs';
import {branchGraph,branchTable} from '../docs/.vitepress/theme/utils/undergroundBoxBranches.mjs';
import {fromOriginal} from '../docs/.vitepress/theme/utils/undergroundBoxDynamic.mjs';
import {tripDepth,planDepth} from '../docs/.vitepress/theme/utils/undergroundBoxReach.mjs';

const trip=(theme,floor)=>({theme,fromFloor:1,terminal:{[floor-1]:1},trials:1});
const fixed=(...trips)=>({trips,count:trips.length});
const exact=(count,mean,low=mean,high=mean)=>({count,mean,low,high,estimated:false});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' vs '+b);

test('map each observation before averaging, including first defeat, cap and explicit stop',()=>{
  assert.deepEqual(tripDepth({fromFloor:150,terminal:{149:1}}),{mean:150,estimated:false});
  // 150, 160, 160, 160. Applying the stop to the mean instead gives 158.
  assert.equal(tripDepth({fromFloor:150,toFloor:160,terminal:{149:1,159:1,160:2}}).mean,157.5);
  assert.equal(tripDepth({distribution:{min:998,counts:[2,0,2]}}).mean,999.5);
  assert.equal(tripDepth({clock:Float64Array.of(1024+998,4096+1000)}).mean,999.5);
  assert.deepEqual(tripDepth({meanFloor:288.8}),{mean:289.8,estimated:true});
  assert.deepEqual(tripDepth({terminal:{},meanFloor:149}),{mean:150,estimated:true});
  assert.equal(tripDepth({trials:10,terminal:{149:9},meanFloor:149}),null);
});

test('short owned and legacy plans use the real count, never invent a floor',async()=>{
  const one=trip('dark',90);
  assert.deepEqual(await planDepth(fixed({protected:true},one,{meanFloor:30.01})),{
    ...exact(2,(90+31.01)/2),estimated:true
  });
  assert.equal(await planDepth(fixed()),null);
  assert.equal(await planDepth(fixed({protected:true,meanFloor:50})),null);
  assert.equal(await planDepth(fixed(one,{fromFloor:150})),null);
  assert.equal(await planDepth({...fixed(one),count:2}),null);
  assert.equal(await planDepth({...fixed(one),conditional:true}),null);
  assert.deepEqual(await planDepth(fixed({terminal:{0:1,40:1}},{terminal:{0:1,40:1}})),exact(2,21));
});

// Draw one of eight replacements. On one screen finish immediately, on
// each of the other seven draw one of eight again (57 leaves in total).
function unequal(){
  const nodes=new Map();
  function visit(screen,offset,early=false){
    const id=nodes.size,children=[];
    const trips=screen.slice(0,early?2:1).map(k=>trip(k,early?120:30));
    nodes.set(id,{trips,offset,screen,children});
    if(offset+trips.length<3)for(const [i,s] of nextScreens(screen,[screen[0]]).entries())
      children.push(visit(s,offset+1,!offset&&!i));
    return id;
  }
  return {count:3,branches:{root:visit(themeKeys.slice(0,4),0),nodes,remaining:3}};
}
test('unequal paths use conditional draws, not the number of leaves',async()=>{
  const plan=unequal(),before=structuredClone(plan);
  // P90 must select 90. Treating all 57 leaves equally would give 30.
  assert.deepEqual(await planDepth(plan),exact(3,37.5,30,90));
  const step={graph:plan.branches,cursor:1};
  assert.deepEqual(await planDepth({count:2},{step}),exact(2,120));
  assert.deepEqual(plan,before);
  plan.branches.nodes.delete(1);
  assert.equal(await planDepth(plan),null);
});

test('a duplicated edge cannot stand in for the missing refresh on restored cards',async()=>{
  const plan=unequal();
  const root=plan.branches.nodes.get(0);
  root.children[0]=root.children[1];
  assert.equal(await planDepth(plan),null);
});

function table(opening,sizes,value,compact=true){
  const count=sizes.reduce((n,k)=>n+k);
  const graph=branchGraph(opening,count,(state,w)=>state.screen.slice(0,sizes[w]).map(theme=>({theme})),compact);
  const decisions=graph.layers.map((layer,w)=>layer.map((s,i)=>s.sent.map(k=>value(k,w,i))));
  return {count,branches:branchTable(graph,decisions)};
}
test('exact threshold crossings and manual refreshes on compact and path-indexed plans',async()=>{
  for(const compact of [true,false]){
    const plan=table(['dark','ancient'],[1,1],(k,w,i)=>trip(k,w?(i+1)*10:100),compact);
    assert.deepEqual(await planDepth(plan),exact(2,77.5,55,95));
    const screen=nextScreens(plan.branches.opening,['dark'])[3];
    assert.deepEqual(await planDepth(plan,{state:{refreshes:[screen]}}),exact(1,40));
    assert.equal(await planDepth(plan,{state:{refreshes:[screen],done:true}}),null);
    const broken=compact?plan.branches.byWave[1]:plan.branches.nodes;
    delete broken[screenKey(screen)];
    assert.equal(await planDepth(plan),null);
  }
});
test('a partial draw excludes collected trips and conditions only on filled bays',async()=>{
  const plan=table(['dark','ancient'],[2,1],(k,w)=>trip(k,w?themeKeys.indexOf(k)+1:200));
  assert.deepEqual(await planDepth(plan,{state:{refreshes:[['flooded','']]}}),exact(1,1));
});
test('same visible screen reached through different prefixes keeps each distinct team',async()=>{
  const plan=table(['dark'],[1,1,1],(theme,w,i)=>({...trip(theme,10+i),order:['member:'+i]}),false);
  const first=await planDepth(plan,{state:{refreshes:[['flooded'],['dark']]}});
  const other=await planDepth(plan,{state:{refreshes:[['ancient'],['dark']]}});
  assert.notEqual(first.mean,other.mean);
  const copy=structuredClone(plan);
  copy.branches.nodes['0/3'].trips[0]=trip('dark',500);
  assert.equal((await planDepth(copy,{state:{refreshes:[['flooded'],['dark']]}})).mean,500);
  assert.deepEqual(await planDepth(plan,{state:{refreshes:[['flooded'],['dark']]}}),first);
});
test('compact combinations agree with direct enumeration including repeated screens',async()=>{
  const plan=table(['flooded','dark'],[2,2,2,1],(k,w,i)=>trip(k,1+i+w));
  const graph=fromOriginal(plan),values=[];
  function visit(id,sum){
    const {trips,children}=graph.nodes.get(id);
    for(const t of trips)sum+=Number(Object.keys(t.terminal)[0])+1;
    if(!children.length)values.push(sum/7);
    for(const child of children)visit(child,sum);
  }
  visit(graph.root,0);
  values.sort((a,b)=>a-b);
  const result=await planDepth(plan);
  near(result.mean,values.reduce((x,y)=>x+y)/values.length);
  for(const [key,p] of [['low',.1],['high',.9]])near(result[key],values[Math.ceil(values.length*p)-1]);
});
test('one bay eight trips stays compact, can abort, and does not cache a partial result',async()=>{
  const plan=table(['dark'],Array(8).fill(1),k=>trip(k,80));
  assert.equal(plan.branches.paths,19487171);
  const controller=new AbortController();
  controller.abort();
  assert.equal(await planDepth(plan,{signal:controller.signal}),null);
  assert.deepEqual(await planDepth(plan),exact(8,80));
});

test('a pending calculation can be interrupted before another report is shown',async t=>{
  const plan=table(['dark','ancient'],[2,2,2,1],k=>trip(k,50));
  const controller=new AbortController();
  let now=0;
  t.mock.method(performance,'now',()=>now+=10);
  const pending=planDepth(plan,{signal:controller.signal});
  controller.abort();
  const replacement=await planDepth(fixed(trip('dark',150)));
  assert.equal(await pending,null);
  assert.deepEqual(replacement,exact(1,150));
});

test('a newly priced plan omits both historical and currently protected members',async()=>{
  const plan=table(['dark','ancient'],[2,1],(theme,w)=>!w&&theme==='dark'
    ?{theme,protected:true,order:['7:0','7:1','7:2']}
    :{...trip(theme,w?180:150),order:w?['7:6','7:7','7:8']:['7:3','7:4','7:5']});
  plan.prefix=[{protected:true,meanFloor:998}];
  assert.deepEqual(await planDepth(plan),exact(2,165));
  assert.deepEqual(await planDepth(fixed(...plan.prefix,...plan.branches.nodes[''].trips)),exact(1,150));
});
