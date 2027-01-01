import test from 'node:test';
import assert from 'node:assert/strict';
import {raidTypes,worldEligible,isArceus,normalForms,typeFactor,strongTypes,revealedTypes,
  captureWindow,nextStep,feedbackBoost,raidDay,eliteReward} from '../docs/.vitepress/theme/utils/worldBossRules.mjs';
import {nextAttack,shieldHit,raidPower} from '../docs/.vitepress/theme/utils/worldBossShield.mjs';
import {pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {worldKey,worldRequest,solveWorld} from '../docs/.vitepress/theme/utils/worldBossBox.mjs';
import {worldReplay} from '../docs/.vitepress/theme/utils/worldBossReplay.mjs';
import {guideShield,guideCapture,receiveWorldTeam,shieldSample} from '../docs/.vitepress/theme/utils/worldBossTransfer.mjs';
import {captureModel} from '../docs/.vitepress/theme/utils/worldBossCapture.mjs';
import teams from '../docs/.vitepress/data/world-teams.json' with {type:'json'};
const mon=(id,key=0)=>({id,key,rank:0,level:100,shiny:false,source:'box',away:false});
const forms=[493,...Array.from({length:17},(_,i)=>49301+i)].map(mon);
const context={sinnoh:true,open:true,bar:1,forms:0,caught:true,underground:true,tier:0};

test('all 18 forms in both colors are banned in every phase and transfer',()=>{
  assert.equal(raidTypes.length,18);
  for(const base of forms)for(const shiny of [false,true]){
    const m={...base,shiny};
    assert.ok(isArceus(m.id));
    for(const phase of ['shield','capture','second','elite','shiny'])assert.ok(!worldEligible(m,phase,null));
    assert.equal(guideShield(493,[m],2),null);
    assert.equal(guideCapture(493,{key:'small',team:[m]}),null);
    assert.throws(()=>captureModel({bossId:493},[m]),/INVALID_PARTY/);
    assert.throws(()=>shieldHit([m]),/INVALID_PARTY/);
    for(const mode of ['worldCatch','worldboss']){
      const request={...guideShield(493,[mon(25)],100),mode};
      request.team[0].id=m.id;request.team[0].shiny=shiny;
      const store={getItem:()=>JSON.stringify({version:1,request}),removeItem(){}};
      assert.deepEqual(receiveWorldTeam('?from=team',()=>store),{error:'invalid'});
    }
  }
  const box=pickBox({mons:forms});
  assert.equal(solveWorld({phase:'shield',box,revision:1}).status,'empty');
  assert.throws(()=>worldRequest({phase:'capture',box,revision:1}),/RULE_MISMATCH/);
});
test('the 18-form exception counts owned regular forms, including temporary assignments',()=>{
  const almost=forms.slice(1);
  assert.equal(normalForms([...almost,almost[1],{...forms[0],shiny:true},{...forms[0],source:'loan'}]),17);
  assert.equal(normalForms([...almost,{...forms[0],source:'under'}]),18);
  assert.equal(nextStep({...context,forms:17,caught:false}),'capture');
  const full={...context,forms:18,caught:false,bar:0};
  assert.equal(nextStep(full),'capture');
  assert.equal(nextStep({...full,bar:''}),'wait');
  assert.equal(nextStep({...full,caught:true}),'wait');
  assert.equal(nextStep({...full,open:false}),'closed');
  assert.equal(nextStep({...full,sinnoh:false}),'sinnoh');
  assert.equal(nextStep({...context,forms:18,caught:false}),'second');
  assert.equal(nextStep({...context,forms:18,caught:false,bar:4}),'elite');
});
test('admission checks current raid, Sinnoh, underground and five tiers',()=>{
  for(const [patch,key] of [[{sinnoh:false},'sinnoh'],[{open:false},'closed'],[{bar:0},'wait'],
    [{bar:3,underground:false},'second'],[{bar:4,underground:false},'underground'],
    [{bar:4,tier:5},'shiny'],[{bar:4,tier:5,shiny:true},'done']])assert.equal(nextStep({...context,...patch}),key);
  const types=['ground','steel','water'];
  assert.throws(()=>eliteReward(6,types),/INVALID_TIER/);
  for(let n=1;n<=5;n++){
    assert.equal(nextStep({...context,bar:4,tier:n-1}),'elite');
    assert.deepEqual(eliteReward(n,types),{kind:n===5?'shiny':'gem',choices:types});
    assert.deepEqual(eliteReward(n,types.slice(0,2)).choices,[]);
  }
});
test('no hidden or repeated types, defensive weakness uses the Pokémon not moves',()=>{
  const all=['grass','water','ghost'];
  for(let bar=0;bar<=4;bar++)assert.deepEqual(revealedTypes(all,bar),all.slice(0,bar));
  assert.deepEqual(revealedTypes(['water',null,'fire'],3),['water']);
  assert.deepEqual(revealedTypes(['water','water','ice'],3),['water']);
  assert.deepEqual(strongTypes('normal'),['fighting']);
  assert.equal(typeFactor(6,'grass'),1.5); // Fire + Flying, never 2.25
  assert.equal(typeFactor(25,'ground'),1);
  assert.throws(()=>shieldHit([mon(25)],{type:'hidden'}),/UNKNOWN_BAR/);
});
test('deadline is 24/48 hours from first fall, including DST and exact boundary',()=>{
  const start=Date.parse('2026-03-28T15:15Z');
  for(const broken of [false,true]){
    const end=start+(broken?48:24)*3600000;
    assert.equal(captureWindow(start,broken,start-1).open,false);
    assert.deepEqual(captureWindow(start,broken,end-1),{broken,end,open:true});
    assert.equal(captureWindow(start,broken,end).open,false);
  }
  for(const stamp of ['2026-03-29T16:00Z','2026-10-25T17:00Z']){
    const n=Date.parse(stamp);
    assert.equal(raidDay(n),stamp.slice(0,10));
    assert.notEqual(raidDay(n-1),raidDay(n));
  }
});
test('strict feedback cutoffs and first day default',()=>{
  assert.deepEqual([0,24,25,39,40].map(n=>feedbackBoost(1,n,100)),[2,2,1.5,1.5,1]);
  assert.deepEqual([49,50,79,80].map(n=>feedbackBoost(2,n,100)),[2,1.5,1.5,1]);
  assert.equal(feedbackBoost(0,0,100),1);assert.equal(feedbackBoost(1,0,0),1);
});
test('four corrected attackers, duration and slot rounding, no feedback on second shield',()=>{
  assert.deepEqual([184,289,308,660].map(id=>raidPower(mon(id))),[185,205,205,195]);
  const team=[mon(6),mon(25,1)],first=shieldHit(team,{boost:2}),second=shieldHit(team,{type:'grass',boost:2});
  assert.throws(()=>shieldHit([mon(6),mon(25)]),/INVALID_PARTY/);
  assert.equal(first.seconds,second.seconds);
  assert.deepEqual(second.slots.map(r=>r.mul),[1.5,1]);
  assert.equal(second.expected,shieldHit(team,{type:'grass'}).expected);
  for(const rows of Object.values(teams.shield)){
    assert.equal(rows.length,3);
    assert.equal(new Set(rows.flatMap(r=>r.order)).size,rows.flatMap(r=>r.order).length);
    for(const {order,expected} of rows){
      const result=shieldHit(order.map(k=>({...mon(Math.abs(k),k),rank:5,shiny:k>0})));
      if(order.includes(289))assert.ok(result.expected<expected);
      else assert.ok(Math.abs(result.expected-expected)<1e-6);
    }
  }
});
test('per-shield ledger follows identities through bar changes and caps at three',()=>{
  const ms=[25,25,25,25,493,49301].map(mon),used=[];
  for(const type of ['water','ground','ice']){
    const {slots}=nextAttack(ms,used,{type});
    assert.deepEqual(slots.map(r=>r.m.key),[used.length]);used.push([slots[0].m.key]);
  }
  assert.equal(nextAttack(ms,used,{type:'fire'}),null);
  assert.equal(nextAttack(ms,[]).slots[0].m.key,0);
  assert.equal(nextAttack([{...mon(25),source:'under'}, {...mon(6),source:'daycare'}],[]),null);
});
test('two colors, one Mega, fusion exclusions and Sinnoh side',()=>{
  const candidates=[25,25,71501,72481,643,64602].map(mon);candidates[1].shiny=true;
  const result=nextAttack(candidates,[],{type:'water'});
  assert.equal(result.slots.length,4);
  assert.equal(result.slots.filter(r=>r.m.id===25).length,2);
  assert.equal(worldEligible(mon(6),'elite','sinnoh'),false);
  assert.equal(worldEligible(mon(6),'second','sinnoh'),true);
});
test('new keys isolate old reports and the current simulator accepts matching Slaking stats',()=>{
  const q=worldRequest({revision:2,box:pickBox({mons:[mon(289)]})});
  assert.ok(worldKey(q).includes('0.6.401/facbf5cb7b'));
  const r={status:'complete',phase:'shield',bossId:493,revision:2,teams:[{order:['2:0']}]};
  const replay=worldReplay(q,worldKey(q),r,shieldSample(500,0));
  assert.deepEqual(replay.team.map(m=>m.id),[289]);
  assert.equal(replay.mode,'worldboss');
  assert.equal(worldReplay(q,'old',r,shieldSample(500,0)),null);
});
