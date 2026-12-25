import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {bookmark,boxMembers,parseBox,pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {inspectTeam,inventory,version} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {parseLoans} from '../docs/.vitepress/theme/utils/boxTeam/loans.mjs';
import {findMembers} from '../docs/.vitepress/theme/utils/winSearch.mjs';
import {dexImageState} from '../docs/.vitepress/theme/utils/pokedexBox.mjs';
import {towerOrder,towerRoster,statsOf} from '../docs/.vitepress/theme/utils/winStats.mjs';
import {defaultMember,validMember} from '../docs/.vitepress/theme/utils/winModes.mjs';
import {prepare,simulateBatch,simulate} from '../docs/.vitepress/theme/utils/winRate.mjs';
import {loanPool} from '../docs/.vitepress/theme/utils/undergroundLoanPool.mjs';
import {supportsLoot,lootModel,withFriendBonus} from '../docs/.vitepress/theme/utils/undergroundBoxLoot.mjs';
import targets from '../docs/.vitepress/data/win-targets.json' with {type:'json'};
import rules from '../docs/.vitepress/data/box-rules.json' with {type:'json'};

// The separate data commit provides both the new form and native rule lists.
const test32=rules.version==='0.6.313'?test.skip:test;
const parse=x=>parseBox(JSON.stringify(x));
const special=[17201,90025,90125,90225];
const gift={id:90125,level:30,uid:'gift',ban:['powder-snow']};
const raw={mons:[{id:25,level:100},gift,{id:172,level:100,uid:'pichu'}],road:['gift'],under:{best:50,slots:[]},
  candy:{run:{mons:[{src:'pichu'}]}},dex:{90125:{caught:1}},seen:{90125:true},seenShiny:{}};
const tower={mode:'tower',target:'normal',date:'2026-12-25',night:false,fromFloor:1,toFloor:1,seed:63201,runs:100};
const card={owner:'a',key:'gift',id:90125,level:30,rank:0,shiny:false,up:{},h:'',ban:[],points:80,regionOk:true,usedToday:false,away:false};

test32('Christmas Pikachu survives raw, compact and bookmark imports with offsets, stats and exact portrait',async()=>{
  let file;
  runInNewContext(decodeURIComponent(bookmark.slice('javascript:'.length)),{
    location:{origin:'https://pokecatch-online.app'},Blob,setTimeout(){},localStorage:{getItem:()=>JSON.stringify(raw)},
    URL:{createObjectURL(blob){file=blob;}},document:{createElement:()=>({click(){}})}
  });
  for(const box of [parse(raw),parse(pickBox(raw)),parseBox(await file.text())]){
    assert.deepEqual(box.mons.map(m=>m.id),[25,90125,172]);
    assert.deepEqual(box.underground.assignments.road,[1]);assert.deepEqual(box.factoryIndices,[2]);
    const stock=inventory(7,box);
    assert.deepEqual(stock.members.map(m=>m.key),['7:0','7:1','7:2']);
    const m=stock.members[1];assert.equal(m.level,30);assert.deepEqual(m.ban,['powder-snow']);
    assert.deepEqual(statsOf(m),{hp:67,atk:41,def:35,spa:47,spd:41,spe:62});
    assert.deepEqual([25,90125,90225].map(dexImageState(box.dexDisplay)),['unknown','caught','unknown']);
    assert(!rules.pools.kanto.includes(90125));
  }
  assert.deepEqual(rules.unique,special);assert.deepEqual(rules.noShiny,[90125,90225]);
  for(const name of ['#90125','圣诞皮卡丘','Holiday Pikachu'])assert.equal(findMembers(name)[0].id,90125);
  assert.deepEqual(parse({mons:[gift]}).mons.map(m=>m.id),[90125]);
});

test('legacy Box, unknown IDs, invalid levels and unknown moves keep their original contract',()=>{
  const old=pickBox({mons:[{id:25,level:65},{id:17201,shiny:true,level:55}]});
  delete old.ownedOnly;delete old.linkTo;
  assert.deepEqual(parse(old),old);
  for(const patch of [{id:999999},{level:101},{ban:['unknown']}]){
    assert.throws(()=>parse({mons:[...old.mons.map(({id,level})=>({id,level})),{id:25,level:50,...patch}]}),/Invalid Box/);
  }
});

test32('Tower skips unique before ranking, with separate counts for away, low and duplicate members',()=>{
  const team=[17201,90025,90225,25,172,25,149,130].map(id=>defaultMember(id));
  team[3].source='under';team[4].source='daycare';team[6].away=true;team[7].level=30;
  const roster=towerRoster(team,40);
  assert.deepEqual([...towerOrder(roster,40)].map(r=>r.index),[3,4]);
  assert.deepEqual([roster.uniqueExcluded,roster.excluded,roster.duplicates,roster.low],[3,1,1,1]);
});

test32('Tower excludes all four unique forms on opening and resumed floors, without renumbering owned rows',()=>{
  const team=[...special,25,172].map(id=>defaultMember(id));
  for(const floor of [1,40]){
    const roster=towerRoster(team,floor);
    assert.deepEqual(roster.eligible.map(r=>r.index),[4,5]);assert.equal(roster.uniqueExcluded,4);
    assert.deepEqual([...towerOrder(towerRoster(team.slice(0,4),floor),floor)],[]);
  }
  const result=simulate({...tower,team});
  assert.deepEqual(result.ready,[0,0,0,0,100,100]);
  assert.deepEqual(result.damage.slice(0,4),[0,0,0,0]);
  const ordinary=simulate({...tower,team:team.slice(4)});
  assert.equal(result.wins,ordinary.wins);assert.deepEqual(result.damage.slice(4),ordinary.damage);
  const empty=simulate({...tower,team:team.slice(0,4)});
  assert.deepEqual(empty.ready,[0,0,0,0]);assert.equal(empty.wins,0);assert.equal(empty.levelStops,100);
});

test32('Tower restriction does not leak to My Box dispatch, an explicit loan or manual battles',()=>{
  const box=parse({mons:[{id:25,level:100},{id:130,level:100},gift],under:{best:1,slots:[]}});
  const q={mode:'underground',revision:7,box,target:{themes:['flooded']},context:{snapshot:'new-day',unlocked:true,useLoans:true},loans:[card]};
  for(const third of ['7:2','loan:7:a:gift']){
    const r=inspectTeam({...q,order:['7:0','7:1',third]});
    assert.equal(r.status,'ready',r.reason);assert.deepEqual(r.team.map(m=>m.id),[25,130,90125]);
    assert.deepEqual(r.team[2].ban,third==='7:2'?gift.ban:[]);
    assert.equal(simulateBatch({...r.condition,team:r.team,runs:1,seed:63201}).n,1);
  }
  const member=boxMembers(box)[2];
  assert(prepare({mode:'duel',target:25,night:false,team:[member],enemies:[defaultMember(25)]}));
});

test32('only the permitted colors are generated or accepted in a friend card',()=>{
  const pool=loanPool(),colors=id=>pool.filter(m=>m.id===id).map(m=>m.shiny);
  for(const id of [90225,90125]){
    assert.throws(()=>parseLoans([{...card,id,shiny:true}]),/INVALID_LOANS/);
    assert(!validMember({...defaultMember(id),shiny:true}));
    assert.throws(()=>parse({mons:[{...gift,id,shiny:true,ban:[]}]}),/Invalid Box/);
  }
  assert.deepEqual(colors(90125),[false]);assert.deepEqual(colors(17201),[false,true]);
  for(const id of [90025,17201])assert.equal(parseLoans([{...card,id,shiny:true}])[0].shiny,true);
});

test32('the verified build enables loot with a new cache key and does not boost geodes',()=>{
  const meta={version:'0.6.32',build:'d26d21e3d6',sha256:'a209244c0ee7265284ae49e44d7bfd1a301a923fc2432ec23890ff89291ccbf5'};
  assert(supportsLoot({...targets,...meta},meta));
  assert(!supportsLoot({...targets,...meta},{...meta,sha256:'wrong'}));
  assert(version.endsWith('/'+rules.version+'/'+rules.build));
  if(rules.version===meta.version)assert.equal(rules.build,meta.build);
  const own=lootModel()(1,{n:1,counts:{99:1}}),paid=withFriendBonus(own,.15);
  assert(own.geodeEq>0);assert.deepEqual(paid.geodes,own.geodes);assert.equal(paid.shards,own.shards*1.15);
  assert.equal(paid.eq,paid.shards+own.geodeEq);assert.equal(withFriendBonus(own,0),own);
});
