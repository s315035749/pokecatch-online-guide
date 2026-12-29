import assert from 'node:assert/strict';
import test from 'node:test';
import {guideSettings,receiveTeam,teamSimulation,teamSimulationKey} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {tripRequest,publicDay} from '../docs/.vitepress/theme/utils/undergroundPublic.mjs';
import {boxTripRequest} from '../docs/.vitepress/theme/utils/undergroundSimulation.mjs';
import {statsOf} from '../docs/.vitepress/theme/utils/winStats.mjs';
import {simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';
import data from '../docs/.vitepress/data/underground-public.json' with {type:'json'};
import rules from '../docs/.vitepress/data/box-rules.json' with {type:'json'};

const transfer=request=>teamSimulation({version:1,request}).request;
function consume(request){
  const store=new Map([[teamSimulationKey,JSON.stringify({version:1,request})]]);
  const read=()=>receiveTeam('?from=team',()=>({getItem:k=>store.get(k)??null,removeItem:k=>store.delete(k)}));
  const result=read();
  assert.equal(store.size,0);
  assert.deepEqual(read(),{error:'expired'});
  return result;
}
const industrial=()=>tripRequest(data.members,data.columns[1332]);

test('the elapsed-time industrial opening keeps the selected loan and never invents one for owned trips',()=>{
  const plan=publicDay(data,31,'A','7,8,10,11',0,0);
  for(const policy of [plan,plan.easy]){
    assert.equal(policy.minute,0);
    assert.ok(policy.branches.nodes[''].trips.includes(1332));
  }
  const q=industrial();
  assert.deepEqual([q.target,q.fromFloor,q.team.map(m=>m.id)],['industrial',150,[483,72081,643]]);
  assert.deepEqual(q.team.map(m=>m.source),[undefined,'loan',undefined]);
  assert.deepEqual(consume(q).request,q);
  for(const trip of data.columns){
    const sent=tripRequest(data.members,trip);
    assert.deepEqual(transfer(sent),sent);
  }
});

test('synthetic Box passes the borrower Dex, moves and one role only, including a protected trip',()=>{
  const member=id=>({id,level:100,rank:5,shiny:true,up:{atk:25},h:'spa',ban:[]});
  const loan={...member(72081),key:'copy',owner:'synthetic',points:80,sb:20,regionOk:true,usedToday:false,away:false};
  const pool=rules.pools[rules.regions[loan.id]];
  const stock={mons:[member(212),member(445)],shinyDex:pool.slice(0,Math.ceil(pool.length*.5))};
  const trip={theme:'industrial',fromFloor:150,order:['1:0','loan:1:synthetic:copy','1:1'],loan,trials:100,changes:[]};
  const replay={seed:23001,night:false};
  const sent=boxTripRequest(stock,trip,replay);
  assert.equal(sent.team[1].shinyBonus,10);
  assert.equal(sent.team[1].source,'loan');
  assert.deepEqual(boxTripRequest(stock,{...trip,protected:true,replay},null),sent);
  assert.equal(boxTripRequest(stock,{...trip,protected:true},replay),null);
  const noisy=structuredClone(sent);
  Object.assign(noisy.team[1],{uid:'hidden',key:'hidden',loanKey:'hidden',owner:'hidden',index:2,friend:{},points:80,
    sb:20,usedToday:false,inventory:{},hp:1,statMult:3});
  Object.assign(noisy.team[0],{source:'box',uid:'other'});
  const {request}=consume(noisy);
  assert.deepEqual(request,sent);
  assert.deepEqual(statsOf(request.team[1]),statsOf(sent.team[1]));
  assert.notDeepEqual(statsOf(request.team[1]),statsOf({...sent.team[1],shinyBonus:20}));
  const {team,...knobs}=structuredClone(request);
  team[1].level=97;team.unshift(team.splice(1,1)[0]);
  const edited={...guideSettings(request,knobs,true),team};
  assert.equal(transfer(edited).team[0].source,'loan');
  assert.equal(edited.team[0].level,97);
  assert.deepEqual(request,sent);
});

test('reject illegal loans, duplicate slots and competing Megas before discarding private keys',()=>{
  for(const edit of [
    a=>a[0].source='loan',
    a=>a[1].id=150,
    a=>a[1].id=151,
    a=>a[1].id=90125,
    a=>a[0].id=72481,
    a=>a[1].id=a[2].id,
    a=>a[1].key=a[2].key='same',
    a=>a.pop()
  ]){
    const q=industrial();edit(q.team);assert.deepEqual(consume(q),{error:'invalid'});
  }
  const q=industrial();
  const party=q.team.map((m,i)=>({...m,id:[212,72081,445][i]}));
  const elite={mode:'elite',target:150,tier:1,runs:100,seed:301,autoSwitch:true,night:false,team:party};
  assert.throws(()=>transfer(elite),RangeError);
  party[1].eliteGuest=true;
  assert.deepEqual(consume(elite).request,elite);
  assert.throws(()=>transfer({...elite,mode:'candy',target:'water',date:'2026-12-22',fromFloor:1}),RangeError);
  const plain=industrial();
  delete plain.team[1].source;
  assert.deepEqual(transfer({...plain,team:plain.team.map(m=>({...m,eliteGuest:true}))}),plain);
});

test('an Underground role is not an Elite flag and leaves standard combat unchanged',()=>{
  const sent=industrial();
  const q=transfer(sent);
  assert.equal(q.team[1].source,'loan');
  assert.equal('eliteGuest' in q.team[1],false);
  const owned=structuredClone(q);delete owned.team[1].source;
  const replay=input=>simulateBatch({...input,runs:3,perSeed:true});
  assert.deepEqual(replay(q),replay(owned));
});
