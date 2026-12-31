import test from 'node:test';
import assert from 'node:assert/strict';
import {seedUnits} from '../docs/.vitepress/theme/utils/ugSeedEngine.mjs';
import {turnQueue,climbGroups} from '../docs/.vitepress/theme/utils/winCombat.mjs';
import {seedRules} from '../docs/.vitepress/theme/utils/ugSeedExport.mjs';
import {hasFaces,matchesBattle,matchesSeed,restingColours,claimColour} from '../docs/.vitepress/theme/utils/ugSeedRules.mjs';
import {formRoster,formEncounters} from '../docs/.vitepress/theme/utils/ugSeedArceus.mjs';
import {representatives} from '../docs/.vitepress/theme/utils/ugSeedPlanner.mjs';
import {partyIssue} from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import {boxMembers} from '../docs/.vitepress/theme/utils/box.mjs';

const modern={game:'0.6.40',build:'4e68b45bee'};
const legacy={game:'0.6.354',build:'94ea9c5723'};
const current={version:'0.6.40',build:'4e68b45bee',
  sha256:'279cf4daccc126b521cc522d9eab0b46a28fc6f61db3fe986e8ccc383f02138b'};
const older={version:'0.6.342',build:'89eb0ac82c',
  sha256:'9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b'};
const mon=(id,shiny=false,rank=5,source='box')=>({id,shiny,level:100,rank,source,
  up:{},h:'',ban:[],away:false,shinyBonus:0});
const ids=[493,...Array.from({length:17},(_,i)=>49301+i)];
const stock=()=>[mon(493),mon(49301),mon(49301,true),mon(49302,true),mon(6),mon(9)];

test('exact export and combat profiles do not allow mixed tables or an unknown build',()=>{
  const stamp={version:1,game:seedRules.game,build:seedRules.build};
  assert.equal(matchesSeed({...stamp,script:seedRules.script}),true);
  assert.equal(matchesSeed(stamp),false);
  assert.equal(matchesSeed({...stamp,script:'/bundle/app.other.js'}),false);
  assert.equal(matchesSeed({version:1,...(hasFaces(seedRules)?legacy:modern)}),false);
  for(const [rules,db] of [[modern,current],[legacy,older]]){
    assert.equal(matchesBattle(rules,db),true);
    assert.equal(matchesBattle(rules,{...db,sha256:'other'}),false);
    assert.equal(matchesBattle(rules,{...db,build:'other'}),false);
    assert.equal(matchesBattle({...rules,build:'other'},db),false);
  }
  assert.equal(matchesBattle(modern,older),false);
  assert.equal(matchesBattle(legacy,current),false);
});

test('same colour locks all forms across waves, both colours share a single party position',()=>{
  const mons=stock();
  assert.equal(restingColours(mons,[0],legacy),null);
  for(const id of ids){
    const locked=restingColours(mons,[0],modern);
    assert.equal(claimColour(locked,mon(id)),false);
    assert.equal(claimColour(locked,mon(id,true)),true);
    assert.equal(claimColour(locked,mons[3]),false);
    assert.equal(partyIssue('underground',[mon(id),mons[2],mons[4]]),'DUPLICATE_FAMILY');
  }
  const used=[2];
  mons[0].source='under';
  assert.deepEqual([...restingColours(mons,used,modern)],[false,true]);
  assert.deepEqual(used,[2]);
  mons[0].source='box';
  assert.deepEqual([...restingColours(mons,used,modern)],[true]);
  assert.equal(claimColour(restingColours(mons,used,modern),mons[4]),true);
});

test('automatic packing uses one starter per eligible colour and keeps both physical non-Arceus members',()=>{
  const mons=stock(),visible=['flooded','volcanic','industrial','dark'];
  const result=used=>representatives(mons,visible,restingColours(mons,used,modern));
  assert.equal(result([]).length,4);
  assert.deepEqual(result([0]).map(m=>m.shiny),[true,false,false]);
  assert.deepEqual(result([0,2]),mons.slice(4));
  assert.deepEqual(representatives(mons,visible,null),mons);
});

test('distinct R5 IDs count across colours and storage, faces keep their own order and move settings',()=>{
  const mons=stock();
  mons[1].ban=['scratch'];
  mons.push(mon(49303,false,5,'daycare'),mon(49304,false,5,'under'),mon(49305,false,4));
  const box={mons,shinyDex:[]},party=[mons[4],{...mons[0],index:0},mons[5]];
  const get=formRoster(box,modern),before=structuredClone(box);
  assert.equal(get(mons.slice(4,6)),null);
  assert.equal(formRoster(box,legacy)(party),null);
  const {forms}=get(party);
  assert.equal(forms.bonus,0.05);
  assert.deepEqual(forms.faces.map(m=>m.id),[49301,49305]);
  assert.deepEqual(forms.faces[0].ban,['scratch']);
  assert.equal(forms.faces[1].rank,4);
  assert.deepEqual(box,before);
  const full={mons:ids.map(id=>mon(id)),shinyDex:[]};
  assert.equal(formRoster(full,modern)(party).forms.bonus,0.20);
  const shiny={...boxMembers(box)[2],index:2};
  assert.deepEqual(get([shiny]).forms.faces,[boxMembers(box)[3]]);
});

test('face choice precedes automatic entry, carries HP/status, and resets only at camp',()=>{
  const allies=[{id:6,max:90},{id:493,max:100},{id:9,max:80}];
  const faces=[{id:49301,max:53},{id:49302,max:150}];
  const model={allies};
  const prepare=expanded=>function*(){
    assert.deepEqual(expanded.allies,allies.concat(faces));
    yield {heal:false};yield {heal:false};yield {heal:true};
  };
  const groups=formEncounters(model,1,faces,prepare);
  const [a,g,b]=allies.map((mon,index)=>({mon,index,hp:mon.max,status:''}));
  const road=[b,g,a];
  const enter=values=>{
    const field=[a],options=values.map(value=>({value}));
    const foe={mon:{options}};
    model.entry(field,[foe],road);
    assert.deepEqual(options.map(x=>x.value),values);
    assert.equal(foe.mon.options.length,3);
    return [field[0],foe.mon.options[1].value];
  };
  groups.next();
  g.hp=37;g.status='burn';
  assert.deepEqual(enter([2,1,2,3,3]),[g,3]);
  assert.equal(g.mon,faces[0]);
  assert.equal(g.hp,20);
  assert.equal(g.status,'burn');
  groups.next();
  assert.deepEqual(enter([4,3.05,4,3,3.04]),[b,3]);
  assert.equal(g.mon,faces[0]);
  assert.equal(g.hp,20);
  assert.equal(groups.next().value.heal,true);
  assert.equal(g.mon,allies[1]);
  // The common executor heals after reading the camp and before entry.
  g.hp=g.mon.max;g.status='';
  assert.deepEqual(enter([3,3,1,1,1]),[g,3]);
  assert.equal(g.hp,100);
  assert.deepEqual(road,[b,g,a]);
  assert.equal(model.allies.length,3);
});

test('a knocked out form cannot switch and a live one retains at least one HP',()=>{
  const model={allies:[{id:493,max:999},{id:6,max:90},{id:9,max:90}]};
  const face={id:49301,max:40};
  formEncounters(model,0,[face],()=>function*(){});
  const side=model.allies.map((mon,index)=>({mon,index,hp:index?80:0}));
  const field=[side[1]],front=[{mon:{options:[1,2,0,9].map(value=>({value}))}}];
  model.entry(field,front,side);
  assert.equal(side[0].mon.id,493);
  assert.equal(field[0],side[1]);
  side[0].hp=1;
  model.entry(field,front,side);
  assert.equal(side[0].mon,face);
  assert.equal(side[0].hp,1);
});

test('a new face supplies the speed for the opening queue, including a single tie draw',()=>{
  const start={id:493,max:80,stats:{spe:30}},alt={id:49305,max:80,stats:{spe:100}};
  const model={allies:[start,{id:6,max:90},{id:9,max:90}]};
  formEncounters(model,0,[alt],()=>function*(){});
  const side=model.allies.map((mon,index)=>({mon,index,hp:mon.max}));
  const field=[side[1]],front=[{mon:{stats:{spe:80},options:[0,1,2,4].map(value=>({value}))}}];
  model.entry(field,front,side);
  assert.equal(field[0].mon.id,49305);
  assert.equal(turnQueue(field,front,()=>assert.fail('unexpected draw'),{native:true})[0],field[0]);
  front[0].mon.stats.spe=100;
  let draws=0;
  turnQueue(field,front,()=>{draws++;return .75;},{native:true});
  assert.equal(draws,1);
});

test('three entrants and one alternate use actual matchup preparation without entering a fight',()=>{
  const team=[mon(6),mon(493),mon(9)];
  const reserve=mon(49301,false,2);
  const before=seedUnits(team);
  const move=seedUnits([reserve]).allies[0].moves[0].key;
  reserve.ban=[move];
  const model={...seedUnits(team,{bonus:.02,faces:[reserve]}),mode:'underground',
    condition:{night:false},weather:'clear',
    floors:function*(){
      for(const heal of [false,true])yield {kind:'trainer',team:[mon(25)],heal,slots:1};
    }};
  assert.deepEqual(model.allies.map(m=>m.id),[6,493,9]);
  assert.ok(model.allies[1].max>before.allies[1].max);
  assert.equal(model.allies[0].max,before.allies[0].max);
  assert.equal(model.faces.length,1);
  assert.equal(model.faces[0].moves.some(m=>m.key===move),false);
  assert.ok(model.faces[0].max<model.allies[1].max);
  const encounters=formEncounters(model,1,model.faces,climbGroups);
  const road=model.allies.map((mon,index)=>({mon,index,hp:mon.max}));
  let count=0;
  for(const group of encounters){
    const foe=group.monsters[0];
    assert.equal(foe.options.length,4);
    const field=[],front=[{mon:foe}];
    model.entry(field,front,road);
    assert.equal(field.length,1);
    assert.equal(front[0].mon.options.length,3);
    assert.equal(foe.options.length,4);
    count++;
  }
  assert.equal(count,2);
});
