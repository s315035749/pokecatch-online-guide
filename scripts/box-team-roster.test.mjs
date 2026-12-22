import test from 'node:test';
import assert from 'node:assert/strict';
import {sample} from './box-team-fixtures.mjs';
import {inspectTeam,requestContext,inventory,validateDay} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {partyIssue,moveOptions} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {pickBox,parseBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {prepare,simulateBatch} from '../docs/.vitepress/theme/utils/winRate.mjs';

test('four ordered adapters keep actual colors, forms, stats, indices and moves',()=>{
  for(const mode of ['underground','candy','bloc','elite']){
    const q=sample(mode,{disabled:true,autoSwitch:false});
    const x=inspectTeam(q);
    assert.equal(x.status,'ready');
    assert.equal(x.condition.autoSwitch,mode==='underground');
    assert.deepEqual(x.team.map(m=>m.key),q.order);
    const model=prepare({...x.condition,team:x.team,seed:29201,runs:100,...mode==='underground'&&{toFloor:1}});
    assert.deepEqual(model.allies.map(a=>a.id),q.order.map((_,i)=>q.box.mons[i].id));
    if(mode==='elite'){
      assert.equal(x.team[4].up.spa,25);
      assert.equal(x.team[4].h,'atk');
      assert.equal(x.team[4].shinyBonus,0);
      assert.ok(!model.allies[0].moves.some(m=>m.key==='megahorn'));
    }
  }
});

test('physical copies, color pairs, singleton forms, fused partners and legendary limit',()=>{
  const q=sample('candy');
  q.box.mons[1]={...q.box.mons[0],shiny:true};
  q.order=['7:0','7:1'];
  const {condition,team}=inspectTeam(q);
  assert.doesNotThrow(()=>prepare({...condition,team,toFloor:1}));
  assert.equal(partyIssue('elite',team),'DUPLICATE_FAMILY');
  assert.equal(inspectTeam({...q,order:['7:0','7:0']}).reason,'DUPLICATE_INDIVIDUAL');
  assert.equal(inspectTeam({...q,revision:8}).reason,'UNKNOWN_MEMBER');
  const issue=(...ids)=>partyIssue('bloc',ids.map((id,i)=>({id,shiny:i>0})));
  assert.equal(issue(493,49301),'DUPLICATE_FAMILY');
  assert.equal(issue(643,64602),'TEAM_APART');
  assert.equal(issue(64601,644),'TEAM_APART');
  assert.equal(issue(70061,73821),'MEGA_LIMIT');
  assert.equal(issue(71001,70061),null);
  assert.equal(partyIssue('elite',[{id:150},{id:151}]),'LEGEND_LIMIT');
  for(const [id,id2] of [[643,64602],[70061,73821],[493,49302]]){
    assert.throws(()=>prepare({...condition,team:[{...team[0],id},{...team[1],id:id2}]}),/Invalid party/);
  }
  q.box.mons[1].shiny=false;
  assert.equal(inspectTeam(q).reason,'DUPLICATE_FAMILY');
});

test('admission is separate from legal orders, source and region sides',()=>{
  const q=sample('underground');
  assert.equal(inspectTeam({...q,order:q.order.slice(1)}).reason,'TEAM_SIZE');
  const {condition,team}=inspectTeam(q);
  assert.throws(()=>prepare({...condition,team:team.slice(1)}),/Invalid party/);
  assert.equal(inspectTeam({...q,context:{}}).status,'pending');
  assert.equal(inspectTeam({...q,context:{unlocked:false}}).status,'locked');
  delete q.box.linkTo;
  delete q.box.underground;
  assert.deepEqual(inspectTeam(q).missing,['linkTo']);
  q.context.linkTo='sinnoh';
  assert.equal(inspectTeam(q).reason,'REGION');
  for(const m of q.box.mons)m.away=true;
  assert.equal(inspectTeam(q).status,'ready');
  q.box.mons[0].source='under';
  assert.equal(inspectTeam(q).reason,'UNDERGROUND_BUSY');
  q.context.returned=true;
  assert.equal(inspectTeam(q).status,'ready');
  q.box.mons[0].source='daycare';
  assert.equal(inspectTeam(q).reason,'DAYCARE');
  const elite=sample('elite');
  elite.box.linkTo='kanto';
  assert.equal(inspectTeam(elite).reason,'REGION');
  for(const m of elite.box.mons)m.away=true;
  assert.equal(inspectTeam(elite).status,'ready');
  for(const mode of ['bloc','candy']){
    const input=sample(mode);
    input.box.mons[0].away=true;
    assert.equal(inspectTeam(input).reason,'REGION');
    assert.equal(inspectTeam({...input,order:['7:1']}).status,'ready');
  }
});

test('raw saves project once, keeping factory offsets without identifying fields',()=>{
  const q=sample('underground');
  const raw={mons:[462,130,149,462].map((id,i)=>({id,level:100,uid:'synthetic-'+i})),
    candy:{run:{mons:[{src:'synthetic-0'}]}},
    pension:{mons:[{mon:{id:12,level:70}}]},under:{slots:[{mons:[{id:1,level:50}]}]}};
  const box=parseBox(JSON.stringify(raw));
  assert.deepEqual(box.factoryIndices,[0]);
  assert.ok(!JSON.stringify(box).includes('synthetic'));
  assert.deepEqual(parseBox(JSON.stringify(box)),box);
  assert.deepEqual(box.mons.slice(-2).map(m=>m.source),['under','daycare']);
  delete box.underground;
  assert.equal(inspectTeam({...q,box}).reason,'FACTORY_BUSY');
  assert.equal(inspectTeam({...q,box,order:['7:3','7:1','7:2']}).status,'ready');
  const candy={...sample('candy'),box,order:['7:3']};
  assert.equal(inspectTeam(candy).reason,'FACTORY_RUNNING');
  assert.equal(inspectTeam({...candy,context:{unlocked:true,snapshot:'new-day',factoryRunning:false}}).status,'ready');
  assert.throws(()=>inventory(7,{...box,format:undefined}),/Invalid Box/);
  assert.throws(()=>inventory(7,{...box,factoryIndices:[4]}),/Invalid Box/);
  assert.deepEqual(parseBox(JSON.stringify({mons:[{id:25,level:4}]})).mons.map(m=>m.id),[25]);
});

test('admission distinguishes confirmed, unknown and unavailable members',()=>{
  const q=sample('underground');
  const check=(input,context)=>inspectTeam({...input,context:{...input.context,...context}});
  delete q.box.linkTo;
  q.context.linkTo=null;
  assert.deepEqual(check(q,{linkTo:'unknown'}).missing,['linkTo']);
  assert.deepEqual(check(q,{factoryRunning:true}).missing,['inCandy']);
  assert.deepEqual(check(q,{factoryRunning:'unknown'}).missing,['inCandy']);
  assert.deepEqual(check({...q,night:null},{}).missing,['night']);
  assert.equal(check({...q,night:undefined},{night:true}).condition.night,true);
  assert.equal(check({...q,night:null,mode:'elite'},{}).reason,'INVALID_TARGET');
  assert.equal(check(q,{factoryIndex:0}).reason,'FACTORY_BUSY');
  assert.equal(check(q,{inCandy:['8:0']}).reason,'INVALID_CONTEXT');
  assert.equal(check(sample('candy'),{factoryIndex:8}).reason,'FACTORY_RUNNING');
  assert.equal(check(sample('bloc'),{factoryIndex:0}).status,'ready');
  q.box.mons[0].source='under';
  assert.equal(check(q,{snapshot:'now',returnedBeforeStart:true}).reason,'UNDERGROUND_BUSY');
  assert.equal(check(q,{snapshot:'new-day',returnedBeforeStart:true}).status,'ready');
  assert.equal(check(q,{snapshot:'new-day',returnedBeforeStart:null}).status,'pending');
  assert.equal(check(q,{snapshot:'new-day',returnedBeforeStart:false}).reason,'UNDERGROUND_BUSY');
  const e=sample('elite');
  assert.deepEqual(check(e,{eliteBest:null}).missing,['eliteBest']);
  assert.equal(check(e,{eliteBest:1}).reason,'ALREADY_CLEARED');
  e.target.tier=2;
  assert.equal(check(e,{eliteBest:1,factoryIndex:0}).status,'ready');
  assert.equal(check(e,{eliteBest:0}).reason,'PREVIOUS_TIER');
  e.box.mons.at(-1).source='under';
  assert.equal(check(e,{eliteBest:1}).status,'ready');
  assert.equal(check({...e,order:['7:13']},{eliteBest:1}).reason,'UNDERGROUND_BUSY');
  e.box.mons.pop();
  e.box.shinyDex=[150];
  assert.equal(check(e,{eliteBest:1}).reason,'TARGET_NOT_OWNED');
});

test('underground uses the dispatch switch for both direct batches and matchup keys',()=>{
  const {team,condition}=inspectTeam(sample('underground',{autoSwitch:false}));
  const q={...condition,team,seed:13001,runs:100};
  const cache=new Map();
  const enabled=simulateBatch(q);
  for(const autoSwitch of [false,true]){
    const input={...q,autoSwitch};
    const model=prepare({...input,toFloor:1},0,cache);
    assert.equal(model.condition.autoSwitch,true);
    assert.deepEqual(simulateBatch(input),enabled);
    assert.equal(input.autoSwitch,autoSwitch);
  }
  assert.equal(cache.size,1);
});

test('fresh day capacities omit activity and cannot share a member across trips',()=>{
  for(const extra of [0,1,2,3]){
    const box=pickBox({mons:[{id:1,level:90}],under:{extra,best:50,sent:5,used:{private:1}}});
    assert.deepEqual(inventory(2,box).underground,{slots:extra+1,maxTrips:[8,9,10,10][extra],starts:[1,25,50]});
    assert.ok(!/sent|private|used/.test(JSON.stringify(box)));
    assert.deepEqual(parseBox(JSON.stringify(box)),box);
  }
  const q=sample('underground');
  q.box=pickBox({mons:Array.from({length:30},(_,i)=>({id:i+1,level:90})),under:{extra:2,best:50}});
  const scope=requestContext(q);
  const trips=Array.from({length:10},(_,i)=>({wave:Math.floor(i/3),slot:i%3,
    order:[0,1,2].map(k=>'7:'+(3*i+k))}));
  assert.equal(validateDay(scope,trips).status,'ready');
  trips[9].order[2]='7:0';
  assert.equal(validateDay(scope,trips).reason,'REUSED_TODAY');
  const partial=validateDay(scope,trips.slice(0,9));
  assert.deepEqual([partial.status,partial.missingTrips,partial.shortfall],['partial',1,0]);
  const one=trips[0],two=trips[1];
  assert.equal(validateDay(scope,[one,{...two,order:one.order}]).reason,'REUSED_TODAY');
  assert.equal(validateDay(scope,[one,{...two,slot:one.slot}]).reason,'INVALID_SLOT');
  assert.equal(validateDay(scope,[{...one,slot:3}]).reason,'INVALID_SLOT');
  assert.equal(validateDay(scope,[{...one,wave:-1}]).reason,'INVALID_SLOT');
  assert.equal(validateDay(scope,[{...one,fromFloor:150}]).reason,'CLOSED_START');
  assert.equal(validateDay(scope,[...trips,one]).reason,'TRIP_COUNT');
  const few=requestContext({...q,box:{...q.box,mons:q.box.mons.slice(0,6)}});
  const short=validateDay(few,[one,two]);
  assert.deepEqual([short.status,short.teams.length,short.missingTrips,short.shortfall],['partial',2,8,24]);
  assert.equal(inspectTeam({...q,fromFloor:150}).reason,'CLOSED_START');
  delete q.box.underground;
  assert.ok(inspectTeam({...q,target:{themes:['dark']}}).missing.includes('slots'));
});

test('edits only change effective learned moves on a copy, leaving an attack',()=>{
  const q=sample('bloc',{disabled:true});
  const restore={key:'7:8',restore:['earthquake']};
  const r=inspectTeam({...q,changes:[restore]});
  assert.deepEqual(r.team[8].ban,[]);
  assert.deepEqual(r.baseline[8].ban,['earthquake']);
  assert.deepEqual(q.box.mons[8].ban,['earthquake']);
  const invalid=change=>assert.equal(inspectTeam({...q,changes:[change]}).reason,'INVALID_MOVE');
  invalid({key:'7:0',disable:moveOptions(r.team[0])});
  invalid({key:'7:0',disable:['earthquake']});
  invalid({key:'7:0',disable:['electric-terrain']});
  invalid({key:'7:0',restore:['thunderbolt']});
  q.box.mons[8].level=1;
  invalid(restore);
});
