import test from 'node:test';
import assert from 'node:assert/strict';
import {duplicateBox,member,trained,request,shuffled,solve,path} from './box-underground-small.fixture.mjs';
import {branchTrips} from '../docs/.vitepress/theme/utils/undergroundBoxBranches.mjs';
import {dispatchPreview} from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import {inventory} from '../docs/.vitepress/theme/utils/boxTeam/request.mjs';
import {branchPacks} from '../docs/.vitepress/theme/utils/undergroundBoxCandidates.mjs';

const members=(q,plan)=>path(q,plan).flatMap(t=>t.members);
for(const slots of [3,1,2,4])test(slots+' bays: duplicate reserves must not monopolize both cards',async()=>{
  const box=duplicateBox();
  for(const mons of [box,shuffled(box)]){
    const q=request(slots,mons),{report}=await solve(q);
    const count=[0,8,9,10,10][slots];
    assert.equal(report.status,'complete');
    assert.equal(!!report.dynamic,slots===4);
    assert.equal(report.pool.available,57);
    assert.equal(report.coverage.verifyPerTeam,100);
    for(const card of [report.income,report.easy]){
      const lineup=members(q,card);
      assert.equal(lineup.length,3*count);
      assert.equal(lineup.filter(m=>m.level===100).length,3*count);
      assert.ok(card.minutes<1440);
      if(slots===4)continue;
      const taken=new Set();
      for(const [wave,layer] of card.branches.byWave.entries()){
        const reserved=new Set();
        for(const {trips} of Object.values(layer)){
          assert.equal(trips.length,card.sizes[wave]);
          for(const t of trips){
            assert.equal(t.trials,100);
            for(const k of t.order){
              assert.equal(mons[Number(k.split(':')[1])].level,100);
              assert.ok(!taken.has(k));reserved.add(k);
            }
          }
        }
        assert.equal(reserved.size,3*card.sizes[wave]);
        for(const k of reserved)taken.add(k);
      }
    }
  }
});

test('original packing still wins if its teams score higher',async()=>{
  const q=request(3),{report}=await solve(q,team=>team.some(m=>m.level===16)?300:10);
  assert.deepEqual(report.coverage.packs,[10,10]);
  for(const plan of [report.income,report.easy]){
    assert.equal(members(q,plan).filter(m=>m.level===16).length,24);
  }
});

test('occupied owners stay out and necessary low-level copies keep separate identities',async()=>{
  const mons=[...trained.slice(0,23).map(id=>member(id)),member(16,16),member(16,16)];
  const q=request(1,mons);
  q.context.inCandy=['188:0'];
  const {report}=await solve(q);
  assert.equal(report.pool.available,24);
  for(const plan of [report.income,report.easy]){
    const rows=members(q,plan);
    assert.equal(rows.length,24);
    assert.ok(!rows.some(m=>m.key==='188:0'));
    assert.deepEqual(rows.filter(m=>m.id===16).map(m=>m.key).sort(),['188:23','188:24']);
  }
});

test('same colour Arceus rests across forms, including after collection',async()=>{
  const mons=[member(493,16),member(49301),{...member(49302),shiny:true},...trained.slice(0,7).map(id=>member(id))];
  const q=request(3,mons);
  const {report}=await solve(q);
  assert.equal(report.pool.available,9);
  const preview=dispatchPreview(inventory(q.revision,q.box),q);
  assert.equal(preview.available,9);
  assert.deepEqual(preview.excluded,{ALTERNATE_FORM:1});
  assert.match(request(4,mons).context.undergroundPacking,/rest-colour/);
  const rows=members(q,report.easy);
  assert.deepEqual(rows.filter(m=>m.id>=49300||m.id===493).map(m=>m.id).sort(),[49301,49302]);
  const start=branchTrips(report.easy);
  const sent=start.find(t=>t.order.includes('188:1'));
  const resume=request(3,mons);
  resume.context.undergroundResume={revision:q.revision,now:sent.claim,trips:[sent]};
  const next=await solve(resume);
  assert.ok(!next.pilots.includes('493/16'));
  assert.equal(next.report.easy.dayCount,3);
  assert.ok(members(resume,next.report.easy).every(m=>!sent.order.includes(m.key)));
});

test('borrowed copies keep their own source, while the two owners can come from the stronger slate',async()=>{
  const q=request(3,duplicateBox(),4);
  const {report}=await solve(q,team=>team.some(m=>m.source==='loan')&&team.every(m=>m.level===100)?300:10);
  assert.equal(report.borrow.assumedFriends,30);
  for(const plan of [report.income,report.easy]){
    const rows=path(q,plan);
    assert.equal(rows.length,10);
    const owners=new Set();
    for(const {members} of rows){
      const borrowed=members.filter(m=>m.source==='loan');
      assert.equal(borrowed.length,1);
      assert.equal(borrowed[0].id,289);
      owners.add(borrowed[0].key.split(':')[2]);
      assert.ok(members.every(m=>m.level===100));
    }
    assert.equal(owners.size,10);
    assert.ok(branchTrips(plan).every(t=>t.fb===.15));
  }
});

test('all friendship settings leave an owned alternative when the guest is worse',async()=>{
  for(let tier=0;tier<5;tier++){
    const q=request(1,duplicateBox(),tier);
    const {report}=await solve(q,team=>team.some(m=>m.source==='loan')?1:team.reduce((v,m)=>v+m.level,0));
    assert.equal(report.borrow.tier,tier);
    for(const plan of [report.income,report.easy])assert.ok(members(q,plan).every(m=>m.source!=='loan'&&m.level===100));
  }
});

test('the last departure after pickup cannot reuse dispatched owners or displace a stronger idle trio',async()=>{
  const q=request(1),{report}=await solve(q);
  const sent=path(q,report.easy).slice(0,7);
  const screens=sent.slice(1).map(t=>[t.theme]);
  const trips=branchTrips(report.easy,screens);
  q.context.undergroundResume={revision:q.revision,now:trips.at(-1).claim,trips};
  q.target.themes=['crystal'];
  const {report:next}=await solve(q);
  const locked=new Set(trips.flatMap(t=>t.order));
  assert.equal(locked.size,21);
  for(const plan of [next.income,next.easy]){
    assert.equal(plan.dayCount,8);
    assert.equal(plan.count,1);
    assert.ok(members(q,plan).every(m=>m.level===100&&!locked.has(m.key)));
  }
});

test('a strength challenge needs an omitted stronger individual, not just surplus inventory',()=>{
  const original=trained.map(id=>member(id)),q=request(1,original);
  const args=[inventory(q.revision,q.box).members,8,q.target.themes,[1,25],'standard',false,[]];
  assert.deepEqual(branchPacks(...args,'displaced'),branchPacks(...args,false));
});

test('all grades retain the original pilots and the same full set of starts on the extra slate',()=>{
  const q=request(3),stock=inventory(q.revision,q.box),starts=[1,25,50,75,100,150];
  for(const quality of ['quick','standard','deep']){
    const args=[stock.members,10,q.target.themes,starts,quality,false,[]];
    const [original,spread]=branchPacks(...args,'displaced');
    assert.deepEqual(original,branchPacks(...args,false)[0]);
    assert.equal(spread.length,10);
    for(const seat of spread){
      const entries=Map.groupBy(seat,t=>t.theme);
      assert.equal(entries.size,12);
      for(const rows of entries.values())assert.deepEqual(rows.map(t=>t.fromFloor),starts);
    }
  }
});

test('a busy Arceus blocks its colour until a projected new day with pickup',()=>{
  const q=request(2,[{...member(493),source:'under'},member(49301),{...member(49302),shiny:true},member(9),member(6)]);
  const stock=inventory(q.revision,q.box);
  assert.equal(dispatchPreview(stock,q).available,3);
  q.context.returnedBeforeStart=true;
  assert.equal(dispatchPreview(stock,q).available,4);
});
