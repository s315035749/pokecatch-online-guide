import assert from 'node:assert/strict';
import test from 'node:test';
import base from '../docs/.vitepress/data/elite-cards.json' with {type:'json'};
import measured from '../docs/.vitepress/data/elite-measured.json' with {type:'json'};
import study from '../docs/.vitepress/data/elite-target-cost.json' with {type:'json'};
import grid from '../docs/.vitepress/data/elite-grid.json' with {type:'json'};
import {extraOwned,trainingKey} from '../docs/.vitepress/theme/utils/eliteGrid.mjs';
import {sourceTeams,rosterKey,winTiers} from '../docs/.vitepress/theme/utils/eliteWinTabs.mjs';
import {reviewedTable,replayAvailable} from '../docs/.vitepress/theme/utils/eliteCards.mjs';
import {measuredTable} from '../docs/.vitepress/theme/utils/eliteMeasured.mjs';
import {qualified} from '../docs/.vitepress/theme/utils/eliteCore.mjs';
import {stageTarget} from './import-elite-training.mjs';
import {compileGrid,registrations,sources} from './import-elite-grid.mjs';
import {verifyBatch} from './elite-grid-receipts.mjs';
import {withGrid} from '../docs/.vitepress/theme/utils/eliteGrid.mjs';

const raw=measuredTable(base,measured);
const table=reviewedTable(raw,study.version);
// These receipt checks include archived training below the public minimum.
const cards=(s,g=grid,version=study.version)=>sourceTeams(table,stageTarget(s),s.endsWith('/repeat'),study,version,g).cards;
const eq=assert.deepEqual;
const configs=c=>c.variants.flatMap(v=>v.tiers.flatMap(t=>t.options));
function signature(b){
  const team=b.request.team;
  return JSON.stringify([b.measured,b.night,b.n,b.wins,b.turns,b.lead,team.map(m=>[m.id,m.shiny,!!m.eliteGuest]),trainingKey(team)]);
}
function example(group=9396){
  const {stage,night,rows}=grid.groups[group];
  const [version,ids,lead,n,wins,turns,cost]=rows[0],team=ids.map(i=>grid.members[i]);
  const slot={stage,group,night,team};
  const [build,app]=sources[version];
  return {slot,row:{...slot,measured:version,build,app,lead,n,wins,turns,cost,evidence:'archive/rows#1'}};
}
test('FORMAT binds the ordered battle to its multiset, stage, gate and original version',()=>{
  const {slot,row}=example();
  const ingest=b=>compileGrid([slot],[{...row,...b}]);
  const a=ingest({});
  eq(compileGrid([slot],[row,row]),a);
  assert.throws(()=>compileGrid([slot],[row,{...row,wins:row.wins-1}]),/reassigned/);
  assert.throws(()=>compileGrid([slot],[row,{...row,evidence:'second',wins:row.wins-1}]),/conflicting/);
  for(const key of ['evidence','uid','seed','archive/rows'])assert(!JSON.stringify(a).includes(key));
  const [build,app]=sources['0.6.353'];
  const newer=ingest({measured:'0.6.353',build,app});
  eq(Object.keys(newer.sources),['0.6.353']);
  for(const delta of [{stage:'elite/145/2'},{group:0},{night:true},{build},{app},{evidence:''},{lead:6},
    {cost:row.cost.with(4,900)},{wins:19,n:1000},{n:100},{turns:null},{team:row.team.slice(1)}])
    assert.throws(()=>ingest(delta));
  for(const delta of [{shiny:false},{shinyBonus:7},{source:'owned'},{ban:['tackle']},{id:73761}])
    assert.throws(()=>ingest({team:row.team.with(0,{...row.team[0],...delta})}));
  const shuffled=ingest({team:row.team.toReversed(),lead:5-row.lead});
  eq(shuffled.members.map(m=>m.id),row.team.toReversed().map(m=>m.id));
  for(const stage of ['roam/145/0','elite/145/5/repeat'])
    assert.throws(()=>compileGrid([{...slot,stage}],[{...row,stage}]),/permission/);
  const zero=example(0);
  assert.equal(compileGrid([zero.slot],[zero.row]).groups[0].rows.length,1);
  assert.throws(()=>compileGrid([zero.slot],[{...zero.row,n:1000,wins:499}]),/score/);
});
test('roster supply is signed and counted once, regional totals exclude independent loan cards',()=>{
  const m=id=>({id,shiny:true,shinyBonus:6});
  eq(extraOwned([m(248),m(72481),m(248),{...m(76),eliteGuest:true},m(76),{...m(376),shiny:false}])
    .map(b=>[b.id,b.shiny]),[[248,true],[76,true],[376,false]]);
  const loan={...m(445),eliteGuest:true,shinyBonus:20};
  assert.equal(registrations([m(462),loan]),0);
  assert.equal(registrations([m(462),{...loan,shinyBonus:8}]),0);
  assert.equal(registrations([462,445].map(id=>({...m(id),shinyBonus:20}))),91-28);
  assert.throws(()=>registrations([m(462),{...loan,eliteGuest:false}]),/shared/);
});
test('isolated schema fixture adds a version path to a non-pilot card only, without replay permission',()=>{
  const {slot,row}=example(10496);
  const [build,app]=sources['0.6.353'];
  // In-memory decoder example only. It never enters a generated table.
  const fixture=compileGrid([slot],[{...row,measured:'0.6.353',build,app,evidence:'fixture#1'}]);
  const result=cards(slot.stage,fixture,'0.6.353');
  eq(result.filter(c=>c.variants.some(v=>v.version==='0.6.353')).map(c=>c.group),[slot.group]);
  const path=result.find(c=>c.group===slot.group).variants.find(v=>v.version==='0.6.353');
  assert(!replayAvailable(table,'0.6.353',path.initial.options[0]));
  assert(!cards('elite/716/2',fixture,'0.6.353').some(c=>c.variants.some(v=>v.version==='0.6.353')));
  eq(grid.sources['0.6.353'],sources['0.6.353']);
  assert(!grid.groups[slot.group].rows.some(([v])=>v==='0.6.353'));
});
test('cost ties compare only equal exact rates and prefer less Dex before other costs',()=>{
  const a={wins:20,n:200,cost:[0,0,1,10,6,555,3],request:{team:[{rank:1}]}};
  const b={...a,wins:100,n:1000,cost:[1,0,0,0,0,5,0],request:{team:[{rank:0}]}};
  eq(winTiers([b,a])[0].options,[a,b]);
});
test('all 617 scenes retain every previous measurement at the correct version and exact loan slot',()=>{
  let count=0,previous=0,current=0,added=0;
  const historical=reviewedTable(raw,'0.6.353');
  assert(historical);
  assert(!reviewedTable(base,'0.6.353'));
  assert(!reviewedTable(raw,'unknown'));
  for(const s of Object.keys(table.plans.small)){
    const old=cards(s,null),next=cards(s,grid,'0.6.353');
    const byGroup=new Map(next.map(c=>[c.group,c]));
    eq([next.length,byGroup.size],[old.length,old.length]);
    const rank=c=>c.extra*3+['regular','legend','unknown'].indexOf(c.category);
    eq(next.map(rank),next.map(rank).sort((a,b)=>a-b));
    for(const c of old){
      const newer=byGroup.get(c.group);
      count++;
      eq(newer.key,c.key);
      assert(!newer.variants[0].needsOwn);
      const signatures=new Set(configs(newer).map(signature));
      eq(signatures.size,configs(newer).length);
      for(const b of configs(c)){
        assert(signatures.has(signature(b)),s+'/'+b.id);
        previous++;
      }
      added+=signatures.size-configs(c).length;
      for(const v of newer.variants){
        assert(v.visible.includes(v.initial));
        eq(new Set([...v.visible,...v.more]).size,v.tiers.length);
        if(s.endsWith('/repeat')||s.startsWith('roam/'))assert(!v.guest);
        for(const t of v.tiers)for(const b of t.options){
          current++;
          assert(!replayAvailable(historical,'0.6.353',b));
          assert(qualified(stageTarget(s),b));
          eq(v.version,b.measured);
          eq(rosterKey(s,b.night,b.request.team),c.key);
          eq(b.request.team.filter(m=>m.eliteGuest).map(m=>m.id),v.guest?[v.guest]:[]);
          if(t.options.length>1)assert.equal(b.cost.length,7);
        }
      }
    }
  }
  eq([count,previous,current,added],[12350,35675,49764,14089]);
});
test('a receipt cannot be rebound to a different order, guest or lead, or signed by its submitter',()=>{
  const {slot,row}=example();
  const ingest=(...rows)=>compileGrid([slot],rows);
  const reversed={...row,lead:5-row.lead,team:row.team.toReversed()};
  assert.throws(()=>ingest(row,reversed),/reassigned/);
  const other={...row,team:row.team.map(m=>({...m,eliteGuest:undefined,source:undefined,shinyBonus:6})),
    cost:[0,0,1,16,20,row.cost[5]+1,10]};
  assert.throws(()=>ingest(row,other),/reassigned/);
  for(const swapped of [reversed,other])assert.throws(()=>verifyBatch('rows.json','unreviewed',[swapped]),/unreviewed/);
  const grouped=ingest(row);
  const old={...row,request:{team:row.team},lead:1};
  assert.throws(()=>withGrid(grouped,slot.stage,{id:row.group,night:row.night},[old]),/Conflicting/);
  assert.throws(()=>ingest({...row,cost:row.cost.with(5,0)}),/XP/);
  assert.throws(()=>ingest({...row,cost:row.cost.with(3,1)}),/feeding/);
  assert.throws(()=>ingest({...row,team:row.team.with(0,{...row.team[0],ban:['not-a-move']})}),/disabled move/);
});
test('approved 353 rows retain separate loan identities, progress, version and availability',()=>{
  const rows=Object.values(grid.groups).filter(g=>!['elite/145/3','elite/145/4'].includes(g.stage)).flatMap(g=>g.rows).filter(([v])=>v==='0.6.353');
  assert.equal(rows.length,262);
  assert(rows.every(r=>r[3]===1000));
  const [one,two]=cards('elite/145/1');
  assert(!one.variants.some(v=>v.version==='0.6.353'));
  eq(two.variants.map(v=>[v.version,v.guest,v.extra.map(m=>m.id),v.needsOwn,v.initial.label]),[
    ['0.6.35',697,[409],false,'11%'],['0.6.353',697,[409],false,'10.6%'],
    ['0.6.353',409,[697],true,'68.4%'],['0.6.353',undefined,[697,409],true,'53.8%']]);
  for(const s of ['elite/151/5/repeat','roam/245/0']){
    const added=cards(s).flatMap(c=>c.variants).filter(v=>v.version==='0.6.353');
    assert(added.length&&added.every(v=>!v.guest));
  }
});
test('Zapdos III adds six results per day card without borrowing the previous stage or reusing a lead',()=>{
  const stage='elite/145/3',all=cards(stage);
  eq(all.map(c=>c.group),Array.from({length:20},(_,i)=>6316+i));
  for(const c of all){
    const paths=c.variants.filter(v=>v.version==='0.6.353');
    const original=c.variants[0];
    assert.notEqual(original.version,'0.6.353');
    eq(paths.map(v=>[v.needsOwn,v.tiers.length]),[[false,4],[true,1],[true,1]]);
    eq(paths[0].guest,original.guest);
    assert(paths[1].guest&&paths[1].guest!==original.guest);
    assert(!paths[2].guest);
    for(const v of paths.slice(1))assert(v.extra.some(m=>m.id===c.condition.id&&m.shiny));
    const records=paths.flatMap(v=>v.tiers.flatMap(t=>t.options));
    eq(records.length,6);
    for(const b of records){
      eq(b.n,1000);eq(b.night,false);
      eq(b.request.team.map(m=>m.id),records[0].request.team.map(m=>m.id));
      assert(!replayAvailable(table,study.version,b));
    }
    eq(records.map(b=>b.request.team.find(m=>m.eliteGuest)?.shinyBonus??0).sort((a,b)=>a-b),[0,8,20,20,20,20]);
  }
  const first=all[0].variants.find(v=>v.version==='0.6.353');
  eq(first.tiers.map(t=>[t.label,t.options[0].lead]),[['10.1%',0],['59.9%',0],['64.2%',1],['98.7%',0]]);
  for(const s of ['elite/145/2','elite/145/4'])assert(cards(s).every(c=>c.group<6316||c.group>6335));
});
test('49.8% and 49.9% remain eligible for a regular stage, never round up to 50%',()=>{
  for(const [group,wins,loan] of [[6318,498,464],[6334,499,undefined]]){
    const c=cards('elite/145/3').find(x=>x.group===group);
    const v=c.variants.find(x=>x.version==='0.6.353'&&x.guest===loan);
    const t=v.tiers.find(t=>t.wins===wins);
    eq(t.label,wins/10+'%');
    eq(t.n,1000);
    assert(qualified(stageTarget('elite/145/3'),t));
    assert(!qualified(stageTarget('chroma/145/0'),t));
    if(loan)eq(t.options[0].request.team.find(m=>m.eliteGuest).shinyBonus,8);
  }
});
test('Zapdos IV retains the actual lead per lineup even when the loan card stays at +20%',()=>{
  const all=cards('elite/145/4');
  eq(all.map(c=>c.group),Array.from({length:20},(_,i)=>4776+i));
  const changed=[],sameBonus=[];
  for(const c of all){
    const paths=c.variants.filter(v=>v.version==='0.6.353');
    const original=c.variants[0];
    eq(original.version,'0.6.35');
    eq(paths.map(v=>[v.needsOwn,v.tiers.length]),[[false,4],[true,1],[true,1]]);
    eq(paths[0].guest,original.guest);
    assert(paths[1].guest&&paths[1].guest!==original.guest);
    assert(!paths[2].guest);
    for(const v of paths.slice(1))assert(v.extra.some(m=>m.id===original.guest&&m.shiny));
    const added=paths.flatMap(v=>v.tiers.flatMap(t=>t.options));
    eq(added.length,6);
    const slots=original.initial.options[0].request.team.map(m=>m.id);
    for(const b of added){
      eq([b.n,b.night],[1000,false]);
      eq(b.request.team.map(m=>m.id),slots);
      assert(!replayAvailable(table,study.version,b));
    }
    const first=added.slice(0,4),loan=b=>b.request.team.find(m=>m.eliteGuest);
    eq(first.map(b=>loan(b).shinyBonus).sort((a,b)=>a-b),[8,20,20,20]);
    eq(loan(added[4]).shinyBonus,20);
    assert(!loan(added[5]));
    if(new Set(first.map(b=>b.lead)).size>1)changed.push(c.group);
    if(new Set(first.filter(b=>loan(b).shinyBonus===20).map(b=>b.lead)).size>1)sameBonus.push(c.group);
  }
  eq(changed,[4776,4777,4779,4780,4781,4783,4784,4786,4787,4788,4791,4792,4794,4795]);
  eq(sameBonus,[4777,4788,4794]);
  const card=all[0];
  eq(card.condition.id,76);
  eq(card.variants.slice(1).flatMap(v=>v.tiers.map(t=>[v.guest,t.label,t.wins,t.options[0].lead])),[
    [76,'10.4%',104,0],[76,'54.2%',542,0],[76,'71.7%',717,1],[76,'97.5%',975,0],
    [72481,'56.7%',567,1],[undefined,'67.8%',678,1]
  ]);
});
test('Zapdos IV proof cannot credit a different guest, order, tier or score',()=>{
  const group=4776,{stage,night,rows}=grid.groups[group];
  const [build,app]=sources['0.6.353'];
  const batch=rows.filter(([v])=>v==='0.6.353').map(([measured,ids,lead,n,wins,turns,cost])=>({
    stage,group,night,measured,build,app,team:ids.map(i=>grid.members[i]),lead,n,wins,turns,cost,evidence:'trial#0'
  }));
  const [first]=batch,roster=[{stage,group,night,team:first.team}];
  for(const other of [...batch.slice(1),{...first,team:first.team.toReversed(),lead:5},{...first,wins:first.wins+1}])
    assert.throws(()=>compileGrid(roster,[first,other]),/reassigned receipt/);
  assert.throws(()=>compileGrid(roster,[{...first,stage:'elite/145/3'}]),/stage/);
});
test('conditional ownership, sources and versions stay separate across multiple bosses',()=>{
  const [first,second]=cards('elite/145/1');
  eq(first.variants.map(v=>[v.guest,v.needsOwn,v.initial.label]),[[76,false,'50.5%'],[undefined,true,'50.4%'],[72481,true,'58%']]);
  assert.equal(configs(first).length,100);
  eq(second.variants[0].extra.map(m=>m.id),[409]);
  const x=cards('chroma/716/0')[0];
  eq(x.variants.map(v=>[v.version,v.guest,v.initial.label]),[
    ['0.6.35',70031,'57.7%'],['0.6.351',70031,'74.5%'],['0.6.35',undefined,'63.7%'],['0.6.351',undefined,'74.5%']]);
  assert.equal(x.condition.id,70031);
  assert.equal(cards('chroma/649/0').find(c=>c.group===1360).variants[0].version,'0.6.341');
});
