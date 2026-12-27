import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {bookmark,bookmarkVersion,parseBox,pickBox,undergroundDepth,undergroundStarts} from '../docs/.vitepress/theme/utils/box.mjs';
import {inventory,requestContext,orderedTeam} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {conditions,freshDay,restoreDispatch,afterVisit} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import {createUndergroundSolver} from '../docs/.vitepress/theme/utils/undergroundBoxSolver.mjs';
import {initialState,checkDay} from '../docs/.vitepress/theme/utils/undergroundBoxDay.mjs';
import {multiplier} from '../docs/.vitepress/theme/utils/undergroundBoxLoot.mjs';
import {boxTripRequest} from '../docs/.vitepress/theme/utils/undergroundSimulation.mjs';
import {assumedFriends,prefixScope} from '../docs/.vitepress/theme/utils/undergroundBoxLoans.mjs';

const save=under=>({mons:[1,4,7,25,94,149].map(id=>({id,level:100})),under:{extra:3,slots:[],...under}});
const parse=input=>parseBox(JSON.stringify(input));
const themes=['dark','ancient','flooded','volcanic'];

test('bookmark, raw save and compact backup keep historical depth separate from the reset record',async()=>{
  const input=save({top:180,best:0,rec:1,sent:7});
  let file;
  runInNewContext(decodeURIComponent(bookmark.slice('javascript:'.length)),{
    location:{origin:'https://pokecatch-online.app'},Blob,setTimeout(){},
    localStorage:{getItem:()=>JSON.stringify(input)},URL:{createObjectURL(blob){file=blob;}},
    document:{createElement:()=>({click(){}})}
  });
  const box=parseBox(await file.text());
  assert.deepEqual(box.underground,{extra:3,slots:4,top:180,best:0});
  const compact=parse(pickBox(input));
  assert.deepEqual(box,{...compact,bookmarkVersion});
  assert.deepEqual(parse(input),{...compact,boxSource:'save'});
  assert.deepEqual(parse(box),box);
  for(const top of [-1,1.5,1001,'180',true,null,{}]){
    const raw=save({best:1,top});
    assert.throws(()=>parse(raw),/Invalid Box/);
    assert.throws(()=>parse(pickBox(raw)),/Invalid Box/);
  }
});

test('every start threshold follows the deeper record, including best-only files and stale saved forms',()=>{
  const starts=[1,25,50,75,100,150];
  for(const n of [0,1,24,25,49,50,74,75,99,100,149,150,180,1000]){
    const expected=starts.filter(f=>f===1||f<=n);
    for(const pair of [{best:0,top:n},{best:n,top:0},{best:n}]){
      const box=parse(save(pair));
      assert.equal(box.underground.top,pair.top);
      assert.equal(undergroundDepth(box.underground),n);
      assert.deepEqual(undergroundStarts(box.underground),expected);
      assert.deepEqual(inventory(3,box).underground.starts,expected);
      const form={...freshDay(box),simulation:true,themes};
      assert.equal(form.highest,Math.max(n,1));
      for(const highest of [1,150]){
        const {target}=conditions({...form,highest},box);
        assert.deepEqual(target.starts,expected);
        assert.equal(target.maxTrips,10);
      }
    }
  }
  assert.equal(multiplier(150),1.2*1.3);
});

test('solver admission and a restored first wave use the same start list without running a battle',async t=>{
  const solver=createUndergroundSolver({workerFactory:()=>assert.fail('unexpected worker')});
  t.after(()=>solver.dispose());
  const revision=3,order=['3:0','3:1','3:2'];
  const trip={slot:0,wave:0,start:0,end:25,claim:25,eq:0,theme:themes[0],fromFloor:150,order,
    trials:100,replay:{seed:23001,night:false}};
  const pending={revision,now:0,trips:[trip]};
  for(const [progress,allowed] of [[{top:180,best:50},true],[{top:50,best:180},true],
    [{best:150},true],[{top:149,best:50},false],[{best:0},false]]){
    const box=parse(save(progress));
    const saved={revision,pending,form:{...freshDay(box),highest:1,themes,simulation:true}};
    const {form}=restoreDispatch(saved);
    const {target,context}=conditions(form,box);
    const q={revision,box,mode:'underground',target,context,budget:{maxCandidates:0}};
    const scope=requestContext(q);
    const team=orderedTeam(scope,trip);
    assert.equal(scope.status,'ready');
    const result=await solver.start(q).result;
    if(allowed){
      assert.equal(team.condition.fromFloor,150);
      assert.equal(result.reason,'BUDGET_EXHAUSTED');
      assert.equal(result.checked,0);
      for(const prefix of [form.resume,afterVisit(form.resume,[0],30)]){
        const state=initialState(scope,themes,7027,prefix);
        assert.deepEqual([...state.used],order);
        assert.equal(state.trips[0].protected,true);
        assert.equal(state.trips[0].fromFloor,150);
        const link=boxTripRequest(box,state.trips[0]);
        assert.equal(link.fromFloor,150);
        assert.deepEqual(link.team.map(m=>m.id),[1,4,7]);
        assert.equal(checkDay(scope,[...state.trips,{...trip,wave:1,start:30,end:55,claim:55}]),'REUSED_TODAY');
      }
    }else{
      assert.equal(team.reason,'CLOSED_START');
      assert.equal(result.reason,'INVALID_PREFIX');
      const forced={...q,target:{...target,starts:[150]}};
      assert.equal((await solver.start(forced).result).reason,'INVALID_TARGET');
    }
  }
});

test('F150 reservations still distinguish ten copies of a guest and enforce daily usage',()=>{
  assert.equal(assumedFriends,30);
  const box=parse({...save({top:180,best:0}),mons:Array.from({length:20},(_,i)=>({id:i+1,level:100}))});
  const scope=requestContext({revision:7,box,mode:'underground',target:{themes},context:{simulation:true}});
  const trips=Array.from({length:10},(_,i)=>{
    const slot=i%4,wave=Math.floor(i/4),start=wave*30;
    const loan={owner:'assumed_'+(i+1),key:'guest_'+(i+1),id:149,level:100,rank:5,shiny:false,
      up:{},h:'',ban:[],regionOk:true,usedToday:false,away:false};
    return {slot,wave,start,end:start+25,claim:start+30,theme:themes[slot],fromFloor:150,
      loan,borrowTier:4,order:['7:'+2*i,'7:'+(2*i+1),'loan:7:'+loan.owner+':'+loan.key]};
  });
  const check=()=>checkDay(prefixScope(scope,trips),trips);
  assert.equal(check(),null);
  for(const i of [1,2,3]){
    const trip=trips[i];
    trip.loan.owner=trips[0].loan.owner;
    trip.order[2]='loan:7:'+trip.loan.owner+':'+trip.loan.key;
    assert.equal(check(),i===3?'LOAN_QUOTA':null);
  }
  trips[3].loan=trips[0].loan;
  trips[3].order[2]=trips[0].order[2];
  assert.equal(check(),'REUSED_TODAY');
});
