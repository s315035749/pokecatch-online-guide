import test from 'node:test';
import assert from 'node:assert/strict';
import {powerFactor,liveAttack,cureOnHit} from '../docs/.vitepress/theme/utils/winCombatPower.mjs';
import {validFaces,defaultMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {best,finisher,selectFace} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {formBonus,withFormCount} from '../docs/.vitepress/theme/utils/winStats.mjs';
import {shieldFactor} from '../docs/.vitepress/theme/utils/winTimed.mjs';
import {referenceFeatures,verifyReferenceBuild} from './reference-build.mjs';

const hp=(n,status='')=>({mon:{max:480},hp:n,status});
const stat={burn:['atk',.75],sleep:['def',.75]};
const low=[[1,200],[4,150],[9,100],[16,80],[32,40],[48,20]];
const move=(power,hpRule,condition)=>({power,hpRule,condition,accuracyPct:100,accuracy:1,burn:.75});

test('HP bands use floor(48 * fraction), including both sides of every threshold',()=>{
  for(const [n,p] of [[1,200],[19,200],[20,150],[49,150],[50,100],[99,100],[100,80],
    [169,80],[170,40],[329,40],[330,20],[480,20]]){
    assert.equal(powerFactor(move(40,{low}),hp(n),hp(480))*40,p);
  }
  assert.equal(powerFactor(move(40,{low})),.5);
  assert.equal(powerFactor(move(150,{user:true}),hp(1),hp(480)),1/150);
  assert.equal(powerFactor(move(150,{user:true}),hp(120),hp(480)),.25);
  assert.equal(powerFactor(move(120,{foe:true}),hp(120),hp(240)),.5);
});

test('The chosen attack can change without a status change. Cached comparison stays at full HP',()=>{
  const mon={level:100,max:480,stats:{atk:100,def:100}};
  const option=m=>{
    const x={move:m,physical:true,stab:false,climate:1,eff:1};
    x.ordered=liveAttack(mon,mon,x,1,stat);
    return x;
  };
  const weak=option(move(40,{low})),normal=option(move(80));
  const opts={damage:[weak,normal],main:normal,variableHp:true,userMax:480};
  assert.equal(best(opts,hp(480),hp(300)),normal);
  assert.equal(best(opts,hp(1),hp(300)),weak);
  assert.equal(finisher(opts,hp(1),hp(144),1),weak);
  assert.equal(finisher(opts,hp(1),hp(145),1),undefined);
  assert.equal(finisher(opts,hp(480),hp(144),1),undefined);
  assert.equal(opts.main,normal);
});

test('Brine uses <= half, Facade restores burned attack, and confusion alone does not count',()=>{
  const brine=move(65,null,{half:true}),facade=move(70,null,{self:['burn','poison','paralysis'],fullAtk:true});
  assert.equal(powerFactor(brine,hp(1),hp(240)),2);
  assert.equal(powerFactor(brine,hp(1),hp(241)),1);
  assert.equal(powerFactor(facade,hp(2,'burn'),hp(2)),2/.75);
  assert.equal(powerFactor(facade,hp(2,'poison'),hp(2)),2);
  assert.equal(powerFactor(facade,hp(2,'confusion'),hp(2)),1);
  const poison=move(65,null,{foe:['poison']});
  assert.equal(powerFactor(poison,hp(2),hp(3,'poison'),true),2);
  assert.equal(powerFactor(poison,hp(2),hp(3,'burn'),true),1);
});

test('Curing attacks do not seek the bonus but receive it on contact with a surviving target',()=>{
  for(const status of ['sleep','paralysis']){
    const m=move(70,null,{foe:[status],cure:true}),foe=hp(24,status);
    assert.equal(powerFactor(m,hp(40),foe,true),1);
    assert.equal(powerFactor(m,hp(40),foe),2);
    assert.equal(cureOnHit(m,foe,0),undefined);
    assert.equal(foe.status,status);
    assert.equal(cureOnHit(m,hp(0,status),24),undefined);
    assert.equal(cureOnHit(m,foe,8),status);
    assert.equal(foe.status,'');
    assert.equal(powerFactor(m,hp(40),foe),1);
  }
});

test('Owned R5 forms count once per ID, not per color. Shield type uses the member types',()=>{
  const rule={ids:[493,...Array.from({length:17},(_,i)=>49301+i)],perForm:.01,all:.2};
  const m={id:493,rank:5,arceusR5:17};
  const roster=[493,493,49301,49302].map((id,i)=>({id,rank:i===3?4:5,shiny:i===1}));
  assert.deepEqual(withFormCount(roster,rule).map(m=>m.arceusR5),[2,2,2,2]);
  assert.equal(roster[0].arceusR5,undefined);
  assert.equal(formBonus(m,false,rule),.17);
  assert.equal(formBonus({...m,arceusR5:18},false,rule),.2);
  assert.equal(formBonus({...m,source:'loan'},false,rule),0);
  assert.equal(formBonus(m,true,rule),0);
  assert.equal(formBonus({...m,id:289},false,rule),0);
  assert.equal(shieldFactor(25,'water',1.5),1.5);
  assert.equal(shieldFactor(25,'ground',1.5),1);
});

test('Reference features require the exact version, build and digest as a tuple',()=>{
  const ref={version:'0.6.40',build:'4e68b45bee',sha256:'279cf4daccc126b521cc522d9eab0b46a28fc6f61db3fe986e8ccc383f02138b'};
  assert.ok(referenceFeatures(ref).tradeMarket);
  assert.throws(()=>referenceFeatures({...ref,version:'0.6.354'}));
  assert.throws(()=>referenceFeatures({...ref,build:'94ea9c5723'}));
  assert.throws(()=>verifyReferenceBuild('not an engine',ref),/Unknown reference/);
});

test('An eligible Arceus changes only beyond the incumbent bonus, keeping HP share and slot',()=>{
  const rule={ids:[493,49301,49302]};
  const fire=defaultMember(49301),water=defaultMember(49302);
  const base={...defaultMember(493),arceusR5:0,arceusFaces:[fire,water]};
  assert.ok(validFaces(base,rule));
  for(const face of [{...fire,shiny:true},{...fire,away:true},{...fire,source:'loan'},
    {...fire,rank:5},defaultMember(289),defaultMember(493)]){
    assert.equal(validFaces({...base,arceusFaces:[face]},rule),false);
  }
  const current={max:200,value:1},other={max:150,value:1.05};
  const member={index:2,hp:50,status:'burn',mon:current,faces:[current,other]};
  const enemy={mon:{against:face=>face,options:[]}};
  selectFace(member,[enemy],false);
  assert.equal(member.mon,current);
  other.value=1.06;
  selectFace(member,[enemy],false);
  assert.equal(member.mon,other);
  assert.equal(member.hp,38);
  assert.equal(member.status,'burn');
  assert.equal(enemy.mon.options[2],other);
});
