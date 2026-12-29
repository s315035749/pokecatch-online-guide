import assert from 'node:assert/strict';
import test from 'node:test';
import {themeKeys,screenKey,nextScreens} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs';
import {initialBranch,branchView,editBranch,advanceBranch,previousBranch,boxRouteIdentity} from '../docs/.vitepress/theme/utils/undergroundBranchView.mjs';

const opening=themeKeys.slice(-4);
test('equal Box totals cannot carry observations into different borrowing or opening conditions',()=>{
  const plan={sizes:[4,4,2],eq:40,today:{remaining:190},branches:{paths:4900}};
  const report={revision:12,quality:'quick',focus:'stones',goal:{stones:[3,4],candy:true},income:plan};
  const request={midnight:1798498800000,report,target:{themes:opening,starts:[1]},night:true};
  const key=patch=>boxRouteIdentity({...request,...patch},'income');
  assert.equal(key(),key(structuredClone(request)));
  assert.equal(new Set([key(),...[0,1,2,3,4].map(borrowTier=>key({borrowTier}))]).size,6);
  for(const other of [{night:false},{midnight:request.midnight+86400000},
    {target:{...request.target,starts:[1,25]}},{target:{...request.target,themes:opening.toReversed()}},
    {report:{...report,focus:'candy'}},{report:{...report,goal:{stones:[4],candy:true}}}]){
    assert.notEqual(key(),key(other));
  }
});
const node=keys=>({trips:keys.map((theme,i)=>({theme,minutes:i+1}))});

test('all 4900 prefixes select only the observed lineup, mapped to the real bays',()=>{
  const nodes={'':node(opening)};
  const policy={opening,nodes};
  assert.equal(screenKey(opening),'8,9,10,11');
  const bays=opening.toReversed();
  const start=initialBranch();
  const read=state=>branchView(policy,bays,10,state);
  const first=read(start);
  assert.deepEqual(first.trips.map(t=>t.theme),bays);
  const waiting=advanceBranch(first,start);
  assert.equal(read(waiting).trips.length,0);
  assert.deepEqual(read(waiting).refresh.options,themeKeys.slice(0,8));
  let paths=0;
  for(const second of nextScreens(opening)){
    const prefix=screenKey(second);
    nodes[prefix]=node(second);
    let state=waiting;
    for(const [i,theme] of second.toReversed().entries())state=editBranch(read(state),state,i,theme);
    const mid=read(state);
    assert.deepEqual(mid.trips.map(t=>t.theme),second.toReversed());
    assert.deepEqual(previousBranch(state),start);
    const pending=advanceBranch(mid,state);
    assert.deepEqual(previousBranch(pending),state);
    for(const third of nextScreens(second)){
      nodes[prefix+'/'+screenKey(third)]=node([third[2],third[0]]);
      const choice={refreshes:[...state.refreshes,third.toReversed()],done:false};
      const end=read(choice);
      assert.equal(end.collected,8);
      assert.equal(end.all.length,10);
      assert.deepEqual(end.trips.map(t=>t.slot),[1,3]);
      const finished=advanceBranch(end,choice);
      assert.equal(read(finished).collected,10);
      assert.deepEqual(previousBranch(finished),choice);
      paths++;
    }
  }
  assert.equal(paths,4900);
  assert.equal(Object.keys(nodes).length,4971);
  assert.equal(read(editBranch(read(waiting),waiting,0,opening[0])).invalid,true);
  assert.equal(read({...waiting,refreshes:[['lush','lush','','']]}).invalid,true);
  assert.equal(read({...waiting,refreshes:[['','',null,'']]}).invalid,true);
  assert.deepEqual(read(start),first);
});

test('short rosters, byWave, partial waves and missing rows never invent a sent trip',()=>{
  const bays=['meteor','crystal'];
  const branches={opening:bays,byWave:[{'2,11':node(['crystal'])},{'6,11':node(['lush'])}]};
  const read=state=>branchView(branches,bays,2,state);
  const state=initialBranch();
  const next=advanceBranch(read(state),state);
  assert.deepEqual(read(next).bays,['meteor','']);
  assert.equal(read(editBranch(read(next),next,0,'dark')).invalid,true);
  assert.equal(read(editBranch(read(next),next,1,'dark')).invalid,true);
  const ok=read(editBranch(read(next),next,1,'lush'));
  assert.equal(ok.last,true);
  assert.equal(ok.trips[0].slot,1);
  assert.equal(branchView(branches,bays,1,state).last,true);
  assert.equal(branchView(branches,['dark','meteor'],1,state).invalid,true);
});

test('column zero stays addressable and a later screen cannot supply an earlier trip',()=>{
  const branches={opening:['dark'],nodes:{'':{trips:[0]}}};
  const row=branchView(branches,['dark'],1,initialBranch(),k=>[{theme:'dark'}][k]);
  assert.equal(row.trips[0].sourceKey,0);
  assert.equal(branchView(branches,['dark'],1,initialBranch(),()=>({theme:'crystal'})).invalid,true);
});

test('partial dispatch retains the original bay numbers over all 28 successors and a fourth wave',()=>{
  const bays=opening.toReversed();
  const table={opening,nodes:{'':node([bays[3],bays[1]])}};
  const read=s=>branchView(table,bays,10,s);
  const initial=initialBranch(), first=read(initial), wait=advanceBranch(first,initial);
  assert.deepEqual(first.trips.map(t=>[t.slot,t.start,t.end,t.claim]),[[1,0,2,2],[3,0,1,2]]);
  const screens=nextScreens(bays,first.trips.map(t=>t.theme));
  assert.equal(screens.length,28);
  for(const screen of screens){
    const added=screen.filter(k=>!bays.includes(k));
    const state=editBranch(read(wait),wait,1,added[1]);
    assert.deepEqual(read(state).bays,[bays[0],added[1],bays[2],'']);
    assert.equal(read(state).trips.length,0);
    const filled=editBranch(read(state),state,3,added[0]);
    const key=screenKey(screen);
    assert.equal(read(filled).invalid,true);
    table.nodes[key]=node(screen);
    const mid=read(filled);
    assert.deepEqual(mid.trips.map(t=>t.slot),[0,1,2,3]);
    assert.equal(mid.trips[0].start,2);
    const third=nextScreens(screen)[0];
    const prefix=key+'/'+screenKey(third);
    table.nodes[prefix]=node(third.slice(1));
    const next={refreshes:[...filled.refreshes,third],done:false};
    const last=nextScreens(third,third.slice(1))[0];
    table.nodes[prefix+'/'+screenKey(last)]=node([third[0]]);
    const final={refreshes:[...next.refreshes,[third[0],...last.filter(k=>k!==third[0])]],done:false};
    assert.deepEqual(read(final).waves.map(w=>w.trips.length),[2,4,3,1]);
    assert.equal(read(final).last,true);
    assert.deepEqual(previousBranch(final),next);
    assert.deepEqual(read(previousBranch(next)),mid);
  }
});

test('one repeated guest template can use ten independent dispatch sources',()=>{
  const second=themeKeys.slice(0,4);
  const prefix=screenKey(second);
  const plan={opening,nodes:{'':{trips:[0,1,2,3]},[prefix]:{trips:[4,5,6,7]},
    [prefix+'/'+screenKey(opening)]:{trips:[0,1]}}};
  const view=branchView(plan,opening.toReversed(),10,{refreshes:[second,opening],done:false},
    (key,ordinal)=>({theme:[...opening,...second][key],minutes:2,guest:1,template:42,owner:ordinal}));
  assert.deepEqual(view.all.map(t=>t.owner),[3,2,1,0,4,5,6,7,8,9]);
  assert.equal(new Set(view.all.map(t=>t.template)).size,1);
});
