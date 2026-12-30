import test from 'node:test';
import assert from 'node:assert/strict';
import base from '../docs/.vitepress/data/elite-cards.json' with {type:'json'};
import training from '../docs/.vitepress/data/elite-measured.json' with {type:'json'};
import study from '../docs/.vitepress/data/elite-target-cost.json' with {type:'json'};
import {cardsFor, reviewedTable} from '../docs/.vitepress/theme/utils/eliteCards.mjs';
import {measuredTable} from '../docs/.vitepress/theme/utils/eliteMeasured.mjs';
import {matchesStudy, cards, goals, candidates, choose, details, recheck} from '../docs/.vitepress/theme/utils/eliteTargetCost.mjs';

const rows=candidates(study);
test('F63 attaches only to Zapdos I day group 9396 with the signed roster in order',()=>{
  const table=reviewedTable(measuredTable(base,training),study.version);
  const {groups,history}=cardsFor(table,{id:145,tier:1},'small',false);
  const first=groups[0][0];
  const applies=(b,s='elite/145/1',v='0.6.351')=>matchesStudy(study,s,b.id,b,v);
  assert.equal(first.id,9396);
  assert.equal(applies(first),true);
  for(const b of [...groups.slice(1).map(g=>g[0]),...history.get(first.id),
    {...first,night:true},{...first,measured:'0.6.342'},{...first,training:false}])assert.ok(!applies(b));
  assert.ok(!applies(first,'elite/145/2')&&!applies(first,'elite/145/1','0.6.35'));
  const team=first.request.team;
  for(const members of [team.toReversed(),...[{ban:['x']},{shiny:false},{eliteGuest:false}].map(delta=>[{...team[0],...delta},...team.slice(1)])])
    assert.ok(!applies({...first,request:{team:members}}));
});

test('F63 published subset keeps the six actual slots, card, feeding and regional cost',()=>{
  assert.equal(rows.length,103);
  assert.deepEqual(cards.map(c=>rows.filter(r=>r.card===c).length),[27,1,1,1,1,1,41,30]);
  for(const row of rows) {
    assert.equal(row.n,1000);
    const {team,gems,dex,meals}=details(study,row);
    assert.deepEqual(team.map(m=>m.id),[76,72481,55501,248,462,445]);
    assert.ok(team.every(m=>m.shiny&&!m.ban.length&&m.shinyBonus>=6));
    assert.equal(team.filter(m=>m.eliteGuest).length,Number(row.card!==null));
    if(row.card!==null)assert.deepEqual([team[0].shinyBonus,team[0].rank,team[0].level,team[0].feeds],[row.card,5,100,16]);
    assert.equal(dex.length,row.card===null?4:3);
    assert.equal(dex.reduce((sum,r)=>sum+r.add,0),row.cost[0]);
    assert.equal(row.cost[1],0);
    assert.equal(meals.length,row.cost[2]);
    assert.equal(meals.flatMap(m=>m.steps).reduce((sum,s)=>sum+s.count,0),row.cost[3]);
    assert.equal(gems.reduce((sum,g)=>sum+g.count,0),row.cost[4]);
    assert.ok(!('request' in row));
  }
});

test('winning costs follow all seven goals independently for both loan endpoints and ownership',()=>{
  for(const [c,wins,stones] of [
    [8,[30,121,300,505,778,906,954],[2,3,5,21,75,75,75]],
    [20,[24,104,272,523,760,909,958],[1,2,3,4,12,45,75]],
    [null,[29,112,288,504,758,924,967],[6,10,34,69,90,90,90]]
  ]){
    const best=goals.map(g=>choose(rows,g,c).styles[0].row);
    assert.deepEqual(best.map(b=>b.wins),wins);
    assert.deepEqual(best.map(b=>b.cost[4]),stones);
    assert.ok(best.every(b=>b.cost[0]===0));
  }
  for(const [c,expected] of [[8,[505,695,624]],[20,[523,611,514]],[null,[504,557,511]]]){
    const {styles}=choose(rows,50,c);
    assert.deepEqual(styles.map(s=>s.kind),['budget','lower','gems']);
    assert.deepEqual(styles.map(s=>s.row.wins),expected);
    assert.ok(styles[0].row.lower<50 && styles[1].row.lower>=50);
  }
});

test('exact targets, missing tests, partial loan coverage and actual zero wins are distinct',()=>{
  for(const x of ['',NaN,-1,100.01])assert.equal(choose(rows,x,8).status,'invalid');
  assert.equal(choose(rows,2,6).status,'untested');
  assert.equal(choose([{card:8,n:0}],0,8).status,'untested');
  assert.equal(choose(rows,0,8).styles[0].row.wins,0);
  assert.equal(choose(rows,50.5,8).styles[0].row.wins,505);
  assert.notEqual(choose(rows,50.50001,8).styles[0].row.wins,505);
  assert.equal(choose(rows,100,8).best.wins,997);
  assert.equal(choose(rows,100,20).styles[0].row.wins,1000);
  assert.equal(choose(rows,49.1,14).styles[0].row.wins,491);
  assert.equal(choose(rows,49.11,14).status,'below');
});

test('a synthetic tie uses each cost component before XP, rate and winning turns',()=>{
  const option={card:8,n:1000,wins:550,turns:5500,lower:45,cost:[0,0,0,0,0,1,1]};
  for(let i=0;i<option.cost.length;i++){
    const more={...option,wins:900,cost:option.cost.map((v,k)=>k===i?v+1:k>i?0:v)};
    assert.equal(choose([more,option],50,8).styles[0].row,option);
  }
  const quick={...option,turns:5100};
  assert.equal(choose([option,quick],50,8).styles[0].row,quick);
});

test('first-clear XP uses Kalos for every rank, excluding the starting XP at Lv.5',()=>{
  assert.deepEqual(study.xp,{region:'kalos',multiplier:1.35,start:5,chapter:101});
  const selected=(pct,card)=>choose(rows,pct,card).styles[0].row;
  assert.deepEqual(selected(50,8).cost.slice(-2),[2323962708,1949884313]);
  const fixed=selected(50,20);
  assert.deepEqual(fixed.cost,[0,0,0,0,4,822972559,448894164]);
  assert.notEqual(fixed.cost[5],Math.floor(609609237*1.35));
  assert.deepEqual(selected(50,null).cost.slice(-2),[7182308157,6733414083]);
  assert.deepEqual(selected(75,null).cost.slice(-2),[9328584042,8879689968]);
  assert.equal(fixed.cost[5]-fixed.cost[6],5*74815679);
});

test('only the six signed choices receive the matching independent sample, never as extra wins',()=>{
  const expected=[[8,50,505,1507],[8,75,778,2358],[20,50,523,1548],[20,75,760,2284],
    [null,50,504,1502],[null,75,758,2292]];
  assert.equal(study.notes.length,6);
  for(const [card,goal,original,fresh] of expected){
    const {styles}=choose(rows,goal,card),row=styles[0].row;
    const check=recheck(study,row,goal);
    assert.deepEqual([row.wins,row.n,check.wins,check.n],[original,1000,fresh,3000]);
    assert.equal(check.verdict,fresh===2358?'pass':'uncertain');
    assert.equal(recheck(study,row,goal-0.1),undefined);
    assert.equal(recheck(study,{...row,lead:5},goal),undefined);
    assert.equal(recheck(study,{...row,slot:1},goal),undefined);
    assert.equal(recheck(study,{...row,card:10},goal),undefined);
    for(const s of styles.slice(1))assert.equal(recheck(study,s.row,goal),undefined);
    for(const [i,mutated] of [[0,0],[1,99],[2,10],[3,1]]){
      const training=structuredClone(row.training);
      training[3][i]=mutated;
      assert.equal(recheck(study,{...row,training},goal),undefined);
    }
  }
  assert.equal(rows.flatMap(r=>[50,75].filter(g=>recheck(study,r,g))).length,6);
});

test('the independent alternate loan cannot displace a fixed-card or owned result',()=>{
  const alt=study.alternative;
  assert.deepEqual([alt.id,alt.goal,alt.card,alt.slot,alt.wins,alt.n,alt.verdict],['L20move',50,20,1,580,1000,'pass']);
  assert.deepEqual(alt.ci.map(t=>t.toFixed(2)),['54.92','61.02']);
  assert.deepEqual(alt.order,[1,0,3,4,5,2]);
  const {team,dex,gems,meals}=details(study,alt);
  assert.deepEqual(team.filter(m=>m.eliteGuest).map(m=>m.id),[72481]);
  assert.deepEqual(team.map(m=>m.rank),[1,5,0,1,1,0]);
  assert.deepEqual(team.map(m=>m.shinyBonus),[6,20,6,6,6,6]);
  assert.ok(team.every(m=>m.level===100 && m.shiny && !m.ban.length));
  assert.equal(team[alt.lead].feeds,16);
  assert.deepEqual(team[1].up,{atk:25});
  assert.equal(team[1].h,'spa');
  assert.deepEqual(meals,[]);
  assert.deepEqual(dex.map(d=>[d.region,d.need,d.add]),[['kanto',44,0],['unova',42,0],['johto',29,0],['sinnoh',28,0]]);
  assert.deepEqual(gems.map(g=>[g.types[0],g.tier,g.count]),[['rock',1,1],['rock',2,1],['electric',1,1]]);
  assert.deepEqual(alt.cost,[0,0,0,0,3,710749018,336670623]);
  assert.deepEqual([8,20,null].map(c=>choose(rows,50,c).styles[0].row.cost[4]),[21,4,69]);
  assert(!rows.some(r=>JSON.stringify(r.training)===JSON.stringify(alt.training)));
});
