import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sample} from './box-team-fixtures.mjs';
import {capacity,inspectTeam,orderedTeam,requestContext,validateDay} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {createScheduler} from '../docs/.vitepress/theme/utils/boxTeam/scheduler.mjs';
import {prepare,simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';

const key='loan:7:A:1';
const guest=(id,owner='A')=>({id,owner,key:'1',shiny:false,level:99,rank:5,up:{},h:'',ban:[],
  points:80,regionOk:true,usedToday:false,away:false});
function party(ids,...loans){
  const q=sample('underground');
  q.box.mons=ids.map(id=>({...q.box.mons[0],id,level:99,rank:5}));
  return {...q,loans,order:['7:0','7:1',key]};
}
const trip=(order,slot=0)=>({wave:0,slot,order});

// The picker replaces a conflicting member before Underground.canSend runs.
for(const [own,borrowed] of [[72481,72481],[70941,72481],[248,248]]){
  for(const ownShiny of [false,true])for(const shiny of [false,true])for(const reverse of [false,true]){
    const issue=own!==248?'MEGA_LIMIT':ownShiny===shiny?'DUPLICATE_FAMILY':null;
    test('picker '+[own,ownShiny,borrowed,shiny,reverse?'guest first':'owner first'].join(' '),()=>{
      const q=party([own,94],{...guest(borrowed),shiny});
      q.box.mons[0].shiny=ownShiny;
      if(reverse)q.order.reverse();
      const s=requestContext(q),row=orderedTeam(s,q),day=validateDay(s,[trip(q.order)]);
      const team=q.order.map(k=>s.stock.byKey.get(k)??s.loanByKey.get(k));
      const battle=()=>prepare({mode:'underground',night:false,target:'flooded',fromFloor:1,toFloor:1,team});
      assert.deepEqual(inspectTeam(q),row);
      if(issue){
        assert.deepEqual(row,{status:'invalid',reason:issue});
        assert.deepEqual(day,row);
        assert.throws(battle,/Invalid party/);
      }else{
        assert.equal(row.status,'ready');assert.deepEqual(row.team,team);
        assert.equal(day.status,'partial');assert.doesNotThrow(battle);
      }
      assert.equal(capacity(s).possible,!issue);
      assert.equal(capacity(s).tripUpperBound,issue?0:1);
    });
  }
}

test('a Mega can appear on separate trips, while one physical loan can only serve once',()=>{
  const q=party([72481,94,130,212,445,395,462],guest(72481),guest(72481,'B'));
  const s=requestContext(q),other='loan:7:B:1';
  const first=trip(['7:0','7:1','7:2']),second=trip(['7:3','7:4',key],1);
  const third=trip(['7:5','7:6',other],2);
  assert.equal(capacity(s).tripUpperBound,3);
  const day=validateDay(s,[first,second,third]);
  assert.equal(day.status,'partial');assert.equal(day.missingTrips,7);
  assert.deepEqual(day.teams.map(t=>t.team.find(m=>m.id===72481).key),['7:0',key,other]);
  assert.deepEqual(validateDay(s,[second,trip(['7:5','7:6',key],2)]),{status:'invalid',reason:'REUSED_TODAY',key});
  assert.equal(orderedTeam(s,{order:['7:1',key,other]}).reason,'LOAN_LIMIT');
  assert.equal(orderedTeam(s,{order:['7:1',key,key]}).reason,'DUPLICATE_INDIVIDUAL');
});

test('capacity shares the family limit with guests per trip, without reserving a family for the day',()=>{
  const q=party([72481,94],guest(72481),guest(248,'B'));
  const check=()=>capacity(requestContext(q));
  assert.equal(check().tripUpperBound,1);
  q.loans[1].usedToday=true;
  assert.equal(check().possible,false);assert.equal(check().tripUpperBound,0);
  q.context.loanDay='next';assert.equal(check().tripUpperBound,1);
  q.loans[1].away=true;assert.equal(check().possible,false);
  q.box.mons.push({...q.box.mons[1],id:130});
  assert.equal(check().tripUpperBound,1);
  const limited=party([72481,94,94,130],guest(72481),guest(70941,'B'));
  assert.equal(capacity(requestContext(limited)).tripUpperBound,1);
  limited.box.mons[0].id=212;
  assert.equal(capacity(requestContext(limited)).tripUpperBound,2);
  const oneGroup=party([94,94],guest(248),guest(149,'B'));
  assert.equal(capacity(requestContext(oneGroup)).possible,false);
});

test('old imports, pickup, returns, and opt-out keep their existing eligibility checks',()=>{
  const q=party([248,94],guest(149));
  delete q.box.ownedOnly;delete q.box.linkTo;delete q.box.underground;
  assert.deepEqual(inspectTeam(q).missing,['linkTo']);
  q.context.linkTo=null;q.box.mons[0].source='daycare';q.box.mons[1].source='under';
  assert.equal(inspectTeam(q).reason,'DAYCARE');
  q.box.mons[0].source='box';q.context.snapshot='now';q.context.returnedBeforeStart=true;
  assert.equal(inspectTeam(q).reason,'UNDERGROUND_BUSY');
  q.box.mons[0].source='daycare';q.context.simulation=true;
  assert.equal(inspectTeam(q).status,'ready');
  q.context.snapshot='new-day';assert.equal(inspectTeam(q).status,'ready');
  q.context.useLoans=false;assert.equal(inspectTeam(q).reason,'UNKNOWN_MEMBER');
  const disabled=requestContext(q);delete q.loans;
  assert.deepEqual(requestContext(q),disabled);assert.equal(capacity(disabled).possible,false);
});

test('scheduler rechecks a changed guest before any cache hit and skips illegal candidates',async t=>{
  let sent=0;
  const scheduler=createScheduler({workerFactory:()=>({terminate(){},postMessage(msg){
    sent++;queueMicrotask(()=>this.onmessage({data:{...msg,result:simulateBatch(msg.input)}}));
  }})});
  t.after(()=>scheduler.dispose());
  const q=party([248,94,130],{...guest(248),shiny:true});
  const run=()=>scheduler.start(q).result;
  assert.equal((await run()).computed,110);assert.equal((await run()).cached,true);
  const n=sent;q.loans[0].shiny=false;
  assert.equal((await run()).reason,'DUPLICATE_FAMILY');assert.equal(sent,n);
  const good={order:['7:1','7:2',key]};
  const mixed=await scheduler.start({...q,candidates:[q,good]}).result;
  assert.deepEqual(mixed.plans.map(r=>r.order),[good.order]);
  assert.equal(mixed.rejected[0].reason,'DUPLICATE_FAMILY');
  q.box.mons.pop();assert.equal((await run()).reason,'NO_LEGAL_TEAM');
});
