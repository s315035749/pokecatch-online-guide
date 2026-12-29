import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseTaste,tasteSelection,singleLevels,splitLevels,displayedBoost,tasteText,overTasteCap} from '../docs/.vitepress/theme/utils/tasteOptions.mjs';
import {defaultMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {tasteBoost,statsOf} from '../docs/.vitepress/theme/utils/winStats.mjs';
import {teamSimulation} from '../docs/.vitepress/theme/utils/teamSimulation.mjs';
import {parseBox,boxMembers} from '../docs/.vitepress/theme/utils/box.mjs';
import {prepare} from '../docs/.vitepress/theme/utils/winRate.mjs';

const form=defaultMember(248);
const pair={...form,taste:'',up:{atk:8.244602,spa:8},h:'spe'};
const label=m=>tasteText(m,k=>k);
const pick=(m,changes)=>Object.entries(changes).reduce((member,[key,value])=>chooseTaste(member,key,value),m);

test('The game rounds the multiplier before formatting. Equal labels never identify a choice',()=>{
  assert.deepEqual(singleLevels.map(displayedBoost),[10,10.9,11.8,12.6,13.4,14.2,14.9,15.6,16.2,16.8,17.4,17.9,18.4,18.9,19.3,19.7,20]);
  assert.equal(displayedBoost(19),displayedBoost(singleLevels[10]));
  assert.equal(tasteSelection({up:{atk:19},h:'spe'}).level,-1);
  assert.equal(tasteSelection({up:{atk:singleLevels[10]},h:'spe'}).level,10);
  assert.equal(label({...form,taste:'atk',tastePct:9.24999,penalty:'spe'}),'atk +9.3% / spe −20%');
});

test('Dropdown choices produce a legal two-boost profile and preserve exact raw values in a transfer',()=>{
  const member=pick(form,{first:'atk',hate:'spe',level:16,second:'spa',step:7});
  assert.deepEqual(member.up,pair.up);
  assert.equal(member.h,'spe');
  assert.equal(label(member),'atk +9.2% / spa +9% / spe −20%');
  assert.equal(label({...member,up:{spa:8,atk:8.244602}}),label(member));
  assert.deepEqual(Object.values(member.up).map(n=>Number((tasteBoost(n)*100).toFixed(4))),[9.248,9.0112]);
  const request={mode:'elite',tier:1,target:150,runs:100,seed:1,night:false,autoSwitch:true,team:[member]};
  assert.deepEqual(teamSimulation({version:1,request}).request,request);
  assert.equal(label(chooseTaste(member,'second','')),'atk +20% / spe −20%');
  const off=chooseTaste(member,'first','');
  assert.equal(label(off),'');
  assert.ok(!off.up&&!off.h&&!off.tasteEdits);
});

test('Every two-stat choice maps back to the same selection, including reversed Box order',()=>{
  assert.equal(splitLevels.flat().length,288);
  for(const [level,steps] of splitLevels.entries())for(const [step,[x,y]] of steps.entries()){
    const member=pick(form,{first:'def',hate:'spa',level,second:'spd',step});
    assert.deepEqual(member.up,{def:x,spd:y});
    assert.ok(x>0&&y>0&&tasteBoost(x)+tasteBoost(y)<=0.20000002);
    assert.equal(overTasteCap(member),false);
    assert.deepEqual(tasteSelection({...member,up:{spd:y,def:x}}),{first:'def',second:'spd',hate:'spa',level,step});
  }
  assert.equal(tasteSelection(pick(pair,{step:23,level:0})).step,8);
});

test('Unlisted imports keep both exact values and unrelated settings when a stat changes',()=>{
  const source={...pair,up:{def:2.14456,spa:8.4621},ban:['foul-play'],shiny:true,shinyBonus:6};
  assert.equal(tasteSelection(source).step,-1);
  const updated=pick(source,{first:'spd',hate:'atk'});
  assert.deepEqual(updated,{...source,up:{spd:2.14456,spa:8.4621},h:'atk'});
  assert.deepEqual(source.up,{def:2.14456,spa:8.4621});
  assert.equal(label(chooseTaste(source,'first','')),'');
  const percentage={...form,taste:'atk',tastePct:10.91,penalty:'spa'};
  assert.equal(label(chooseTaste(percentage,'first','def')),'def +10.9% / spa −20%');
  assert.equal(chooseTaste(percentage,'hate','spe').tastePct,10.91);
  const noHate=chooseTaste({...form,up:{atk:25},h:''},'second','spa');
  assert.equal(noHate.h,'');
  assert.equal(tasteSelection(noHate).second,'spa');
});

test('Box to guide to prepared fighter uses raw points even when a rounded label changes the attack stat',()=>{
  const source={id:248,level:47,rank:0,shiny:false,taste:{up:pair.up,h:pair.h}};
  const [imported]=boxMembers(parseBox(JSON.stringify({mons:[source]})));
  const loan={...defaultMember(409),eliteGuest:true,source:'loan',ban:[]};
  const transfer=team=>teamSimulation({version:1,request:{mode:'elite',tier:1,target:638,runs:100,
    seed:59001,night:false,autoSwitch:true,team}}).request;
  const q=transfer([loan,imported]);
  const edited=pick(q.team[1],{step:12,hate:'def',level:8});
  const restored=pick(edited,{level:16,step:7,hate:'spe'});
  const again=transfer([chooseTaste(q.team[0],'first','def'),restored]);
  assert.deepEqual(again.team.map(m=>m.id),[409,248]);
  assert.equal(again.team[0].source,'loan');
  assert.ok(again.team[0].eliteGuest);
  assert.deepEqual(again.team[1],q.team[1]);
  assert.deepEqual(again.team[1].up,{atk:8.244602,spa:8});
  assert.equal(prepare(again).allies[1].stats.atk,142);
  assert.equal(statsOf({...imported,tasteEdits:{atk:9.2,spa:9}}).atk,141);
});

test('both boosts share a cap, exclusions hold and an unknown import never silently becomes full',()=>{
  assert.ok(overTasteCap({...pair,up:{atk:25,spa:25}}));
  assert.ok(overTasteCap({...pair,up:{atk:25,spa:0.001}}));
  for(const [key,value] of [['first','spa'],['second','spe'],['hate','atk']])
    assert.throws(()=>chooseTaste(pair,key,value),RangeError);
  const custom={...pair,up:{atk:2.14456,spa:8.4621}};
  const one=chooseTaste(custom,'second','');
  assert.deepEqual(one.up,{atk:2.14456});
  assert.throws(()=>chooseTaste(one,'second','spa'),RangeError);
  assert.deepEqual(pick(one,{level:16,second:'spa',step:7}).up,pair.up);
  assert.deepEqual(pick(pair,{step:13,second:'def',first:'spd'}).up,
    {spd:splitLevels[16][13][0],def:splitLevels[16][13][1]});
});

test('a guide with raw and percentage fields keeps both until the feed amount changes',()=>{
  const source={...form,taste:'atk',tastePct:10.91,up:{atk:10.0377},h:'spa'};
  const next=pick(source,{first:'def',hate:'spe'});
  assert.deepEqual(next,{...source,up:{def:10.0377},taste:'def',penalty:'spe',h:'spe'});
  const dual=pick(next,{second:'spa',step:4});
  assert.equal(dual.taste,'');
  assert.equal(dual.tastePct,undefined);
  assert.deepEqual(dual.up,{def:splitLevels[1][4][0],spa:splitLevels[1][4][1]});
});
