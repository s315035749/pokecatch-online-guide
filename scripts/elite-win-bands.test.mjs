import assert from 'node:assert/strict';
import base from '../docs/.vitepress/data/elite-cards.json' with {type:'json'};
import measured from '../docs/.vitepress/data/elite-measured.json' with {type:'json'};
import study from '../docs/.vitepress/data/elite-target-cost.json' with {type:'json'};
import grid from '../docs/.vitepress/data/elite-grid.json' with {type:'json'};
import {stageTarget} from './import-elite-training.mjs';
import {measuredTable} from '../docs/.vitepress/theme/utils/eliteMeasured.mjs';
import {reviewedTable,replayAvailable} from '../docs/.vitepress/theme/utils/eliteCards.mjs';
import {eligibleTraining,publicTeams,winTiers} from '../docs/.vitepress/theme/utils/eliteWinTabs.mjs';
import {canRaise,winBand,winBands} from '../docs/.vitepress/theme/utils/eliteWinBands.mjs';
const table=reviewedTable(measuredTable(base,measured),study.version);
const view=s=>publicTeams(table,stageTarget(s),s.endsWith('/repeat'),study,study.version,grid);
import test from 'node:test';

const eq=assert.deepEqual;
const row=(wins,rank=0,bonus=6)=>({
  wins,n:1000,measured:study.version,lead:0,night:false,
  cost:[0,0,0,0,rank,rank*10,rank],
  request:{team:[76,72481,55501,248,462,445].map((id,i)=>({
    id,shiny:true,level:100,rank:i===2?rank:0,shinyBonus:i===0?8:bonus,eliteGuest:i===0,ban:[]
  }))}
});
function group(rows,first){
  const tiers=winTiers(rows);
  return {tiers,initial:tiers.find(t=>t.options.includes(first))};
}

test('win rate boundaries use exact counts including the upper band endpoints',()=>{
  for(const n of [200,1000,1500]){
    for(const [i,pct] of [20,50,80].entries()){
      const cut=n*pct/100;
      eq([-1,0,1].map(delta=>winBand({wins:cut+delta,n})),[i,i+1,i+1]);
    }
  }
  eq(winBand({wins:799999,n:1000000}),2);
  eq(winBand({wins:1000,n:1000}),3);
});

test('a band can use a tied non-first option without mutating the full selector',()=>{
  const a=row(100),b=row(400,1,16),c=row(400,2),d=row(450,3);
  const path=group([a,b,c,d],a);
  const before=structuredClone(path);
  const [low,mid]=winBands(path);
  eq([low.index,mid.index],[0,1]);
  assert.equal(mid.anchor.build,c);
  eq(mid.points.map(p=>p.build),[d,c]);
  eq(mid.anchor.tier.options,[b,c]);
  eq(path,before);
});

test('cost precedence is lexicographic within the starter panel and missing prices stay unknown',()=>{
  const a=row(120),b=row(310,2),c=row(320,1),d=row(340,3),e=row(390);
  c.cost[2]=1;
  d.cost=b.cost;
  delete e.cost;
  const bands=winBands(group([a,b,c,d,e],a));
  assert.equal(bands[1].anchor.build,d);
  const [only]=winBands(group([e,b],e));
  eq(only.points.map(p=>p.build),[e]);
});

test('same offer, team, order, region and growing taste are required, without inferring a lead',()=>{
  const a=row(510,1),b=row(610,2);
  a.request.team[1].up={atk:3};a.request.team[1].h='spa';
  b.request.team[1].up={atk:4};b.request.team[1].h='spa';
  assert(canRaise(a,b));
  for(const change of [
    r=>r.wins=a.wins,r=>r.measured='other',r=>r.night=true,r=>r.planningOnly=true,
    r=>r.cost=null,r=>r.cost[2]=null,r=>r.lead=null,r=>r.requirements={extra:[144]},
    (r,t)=>t[0].shinyBonus=10,(r,t)=>t[0].rank=3,(r,t)=>t[0].eliteGuest=false,
    (r,t)=>t[1].level=99,(r,t)=>t[1].h='spe',(r,t)=>t[1].up={spe:8},
    (r,t)=>t[1].up.atk=2,(r,t)=>t[2].rank=0,(r,t)=>t[3].shinyBonus=4,
    (r,t)=>t[2].ban=['x'],(r,t)=>t.reverse(),(r,t)=>t[4].id=77
  ]){
    const bad=structuredClone(b);
    change(bad,bad.request.team);
    assert(!canRaise(a,bad),String(change));
  }
  assert(!canRaise(a,{...a,wins:600}));
  const lower=row(600,2,8),higher=row(700,2,10);
  assert(canRaise(lower,higher));
  assert(!canRaise(higher,{...lower,wins:750}));
});

test('a long monotone chain keeps both ends and the pinned middle on repeated reads',()=>{
  const rows=Array.from({length:9},(_,i)=>row(505+30*i,Math.floor(i/2),6+2*Math.floor(i/3)));
  rows.forEach((b,i)=>b.request.team[3].rank=Math.ceil(i/2));
  const path=group(rows,rows[3]);
  const [band]=winBands(path);
  eq(band.points.length,5);
  assert.equal(band.points[0].build,rows[8]);
  assert.equal(band.points.at(-1).build,rows[0]);
  assert(band.points.includes(band.anchor));
  assert.equal(band.anchor.build,rows[3]);
  eq(winBands(path),[band]);
});

test('Zapdos I 9396 keeps 52 original rates, both ties, gated ownership and separate alternate loan',()=>{
  const card=view('elite/145/1').cards[0];
  eq([card.group,card.condition.id],[9396,76]);
  const [main,own,other]=card.variants;
  eq(card.variants.map(v=>[v.needsOwn,v.guest,v.tiers.length]),[[false,76,52],[true,undefined,27],[true,72481,1]]);
  eq([0,1,2,3].map(i=>main.tiers.filter(t=>winBand(t)===i).length),[1,8,15,28]);
  const bands=winBands(main);
  eq(bands.map(b=>b.anchor.tier.label),['12.1%','30%','50.5%','89.6%']);
  eq(bands[2].points.map(p=>p.tier.label),['77.8%','69.5%','50.5%']);
  eq(bands[2].points[1].tier.options.map(b=>b.request.team[0].shinyBonus),[8,20]);
  eq(bands[3].points[0].tier.options.length,2);
  eq(bands[3].points[0].build.request.team[0].shinyBonus,8);
  eq(winBands(own).length,4);
  eq(winBands(other).map(b=>b.points.map(p=>p.tier.label)),[['58%']]);
});

test('all paths retain the exact initial option and source records, with one descending series per band',()=>{
  let scenes=0,cards=0,paths=0,options=0;
  for(const stage of Object.keys(table.plans.small)){
    scenes++;
    const result=view(stage);
    cards+=result.cards.length;
    for(const c of result.cards)for(const path of c.variants){
      paths++;
      const bands=winBands(path);
      eq(bands.map(b=>b.index),[...new Set(path.tiers.map(winBand))]);
      const pinned=bands.find(b=>b.index===winBand(path.initial));
      assert.equal(pinned.anchor.build,path.initial.options[0]);
      options+=path.tiers.reduce((sum,t)=>sum+t.options.length,0);
      for(const {points,index,anchor} of bands){
        assert(points.includes(anchor) && points.length<=5);
        for(const [i,{tier,build}] of points.entries()){
          assert(path.tiers.includes(tier) && tier.options.includes(build));
          assert.equal(winBand(tier),index);
          if(i>0)assert(canRaise(build,points[i-1].build));
          for(const b of tier.options){
            assert.equal(b.n*tier.wins,b.wins*tier.n);
            assert.equal(b.measured,path.version);
            assert(eligibleTraining(b.request.team));
            assert(!replayAvailable(table,study.version,b));
          }
        }
      }
    }
  }
  eq([scenes,cards,paths,options],[617,11917,17540,41779]);
});
