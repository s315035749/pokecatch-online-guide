import test from 'node:test';
import assert from 'node:assert/strict';
import { example, nodeSolver } from './box-underground-example.mjs';
import { route } from './box-underground-path.mjs';
import { simulate, simulateBatch } from '../docs/.vitepress/theme/utils/winRate.mjs';
import { battlePlan, validMember } from '../docs/.vitepress/theme/utils/winModes.mjs';
import { moveOptions, partyIssue } from '../docs/.vitepress/theme/utils/boxTeam/party.mjs';
import { boxMembers } from '../docs/.vitepress/theme/utils/box.mjs';

test('a defeated loan stops digging like the same owned member in 0.6.351',()=>{
  const team=[[64602,false,'spa'],[598,true,'atk'],[74451,true,'atk']].map(([id,shiny,stat])=>({
    id,shiny,shinyBonus:shiny?20:0,level:100,rank:5,up:{[stat]:25},h:stat==='spa'?'atk':'spa',taste:'',ban:[]
  }));
  const play=()=>simulateBatch({mode:'underground',target:'flooded',fromFloor:150,night:false,team,
    runs:1,seed:154000014,perSeed:true,underTiming:true}).trials[0];
  const owned=play();
  team[1].source='loan';
  const borrowed=play();
  assert.deepEqual([owned.aliveAfter[163],borrowed.aliveAfter[163]],[2,2]);
  assert.deepEqual([borrowed.stage,borrowed.underSteps],[365,2325]);
  assert.deepEqual(borrowed,owned);
});
import { afterVisit, commitWave, conditions, freshDay } from '../docs/.vitepress/theme/utils/undergroundBoxPage.mjs';
import { boxTripRequest, dailyTripRequest, pushTripRequest } from '../docs/.vitepress/theme/utils/undergroundSimulation.mjs';
import { createPartyPlanner, lineup } from '../docs/.vitepress/theme/utils/undergroundAlternatives.mjs';
import { reviewedSchedule } from '../docs/.vitepress/theme/utils/undergroundProjection.mjs';
import dex from '../docs/.vitepress/data/box-rules.json' with { type: 'json' };
import base from '../docs/.vitepress/data/underground-daily-batches.json' with { type: 'json' };
import review from '../docs/.vitepress/data/underground-review.json' with { type: 'json' };
import loadouts from '../docs/.vitepress/data/underground-daily-loadouts.json' with { type: 'json' };
import cards from '../docs/.vitepress/data/underground-daily-alternatives.json' with { type: 'json' };
import rules from '../docs/.vitepress/data/underground-party-options.json' with { type: 'json' };
import reserves from '../docs/.vitepress/data/underground-reserves.json' with { type: 'json' };
import full from '../docs/.vitepress/data/underground-full.json' with { type: 'json' };

const json = value => JSON.parse(JSON.stringify(value));
function compare(q, trip, night, runs, seed) {
  assert.deepEqual([q.mode,q.target,q.fromFloor,q.autoSwitch,q.night,q.runs,q.seed],
    ['underground',trip.theme,trip.fromFloor,true,night,runs,seed]);
  const result = simulate(json(q));
  assert.equal(result.n, runs);
  assert.equal(result.exits, trip.exits);
  assert.ok(Math.abs(result.depth.mean - trip.meanFloor) < 1e-9);
}

test('both plans replay verified observations on actual refreshes and prior waves across clocks', async t => {
  const solver = nodeSolver();
  t.after(() => solver.close());
  const q = example(9,2);
  q.box.shinyDex = Object.values(dex.pools).flat();
  Object.assign(q.box.mons[0], { up:{ atk:13, spa:7 }, h:'spd' });
  const original = structuredClone(q.box);
  const stock = { mons:boxMembers(q.box) };
  const form = { ...freshDay(q.box), themes:q.target.themes, unlocked:true, night:true };
  const solve = () => solver.start(json({ ...q, ...conditions(form,q.box) })).result;
  const first = await solve();
  const initial = { night:true, seed:first.seeds.verify };
  assert.equal(first.easy.trips.length,2);
  assert.ok(first.easy.branches.paths>1);
  for (const plan of [first.income, first.easy]) {
    assert.equal(plan.count, 3);
    const observed=route(plan);
    assert.equal(observed.length,plan.count);
    assert.ok(observed.every(trip=>!trip.conditional));
    for (const trip of observed) {
      const request = boxTripRequest(stock,trip,initial);
      compare(request,trip,true,100,23001);
      assert.deepEqual(request.team.map(m=>m.id),trip.order.map(k=>q.box.mons[k.split(':')[1]].id));
      for (const member of request.team) {
        assert.equal(member.shinyBonus, member.shiny ? 20 : 0);
        assert.ok(!('key' in member || 'source' in member || 'index' in member));
      }
    }
  }
  const sent = commitWave(first.easy,form.themes,q.revision,0,null,initial);
  assert.equal(sent.trips.length, 2);
  form.resume = afterVisit(json(sent),[0],45);
  form.themes[0] = 'ancient';
  form.night = false;
  q.quality = 'standard';
  q.seeds = { screen:17001, verify:33001 };
  const next = await solve();
  const replay = { night:false, seed:next.seeds.verify };
  const resumed=route(next.easy);
  assert.equal(resumed.filter(t=>t.protected).length,2);
  for (const trip of resumed) {
    const req = boxTripRequest(stock,trip,replay);
    if (trip.protected) compare(req,trip,true,100,23001);
    else compare(req,trip,false,1000,33001);
  }
  assert.equal(resumed.filter(t=>!t.protected).length,1);
  const legacy = { ...sent.trips[0] };
  delete legacy.replay;
  assert.equal(boxTripRequest(stock,legacy,replay),null);
  assert.deepEqual(q.box,original);
});

test('only adopted move changes are sent and the simulator can edit a copy', async t => {
  const solver = nodeSolver();
  t.after(()=>solver.close());
  const q = example(3,1);
  q.box.underground.best = 1;
  [73821,1,4].forEach((id,i)=>Object.assign(q.box.mons[i],{id,level:i?10:100,rank:i?0:5,shiny:false}));
  q.box.shinyDex = [];
  const kyogre = q.box.mons[0];
  kyogre.ban = moveOptions(kyogre).filter(k=>k!=='ancient-power');
  q.target.themes = ['volcanic'];
  q.night = false;
  const original = structuredClone(q.box);
  const report = await solver.start(q).result;
  const trip = report.income.trips[0];
  const stock = { mons:boxMembers(q.box) };
  const replay = { night:q.night, seed:report.seeds.verify };
  const req = boxTripRequest(stock,trip,replay);
  compare(req,trip,false,100,23001);
  const member = req.team.find(m=>m.id===73821);
  assert.deepEqual(member.ban,kyogre.ban.filter(k=>k!=='origin-pulse').sort());
  // An accepted final ban list survives removal of the edit explanation.
  const saved = boxTripRequest(stock,{...trip,changes:[]},replay);
  assert.deepEqual(saved.team,req.team);
  const rejected = boxTripRequest(stock,{...trip,changes:[],bans:undefined},replay);
  assert.deepEqual(rejected.team.find(m=>m.id===73821).ban, kyogre.ban);
  member.ban.length = 0;
  req.team.find(m=>m.id===1).up.atk = 16;
  assert.deepEqual(q.box,original);
});

test('deep verification with a non-default seed can be repeated after raising only one rank', async t => {
  const solver = nodeSolver();
  t.after(()=>solver.close());
  const q = example(3,1);
  Object.assign(q,{ quality:'deep', night:false, seeds:{ screen:13001, verify:41001 } });
  q.box.underground.best = 1;
  q.box.mons.forEach(m=>Object.assign(m,{level:30,rank:0}));
  const report = await solver.start(q).result;
  const trip = report.easy.trips[0];
  const req = boxTripRequest({mons:boxMembers(q.box)},trip,{night:q.night,seed:report.seeds.verify});
  compare(req,trip,false,10000,41001);
  const raised = json(req);
  raised.team[0].rank++;
  const improved = simulate(raised);
  assert.equal(improved.n,req.runs);
  assert.ok(improved.depth.mean>trip.meanFloor);
  t.diagnostic(JSON.stringify({ target:req.target, fromFloor:req.fromFloor, seed:req.seed,
    ids:req.team.map(m=>m.id), R0:trip.meanFloor, R1:improved.depth.mean }));
  assert.equal(req.team[0].rank,0);
  // At level 8 the same promotion still fails on F1 for every run.
  const weak = json(req);
  weak.team.forEach(m=>m.level=8);
  assert.equal(simulate(weak).depth.mean,0);
  weak.team[0].rank++;
  assert.equal(simulate(weak).depth.mean,0);
});

function checkPublic(q, ids, night) {
  assert.deepEqual([q.mode,q.autoSwitch,q.night,q.runs,q.seed],['underground',true,night,1000,23001]);
  assert.equal(q.team.length,3);
  assert.deepEqual(q.team.map(m=>m.shiny ? m.id : -m.id),ids);
  assert.equal(partyIssue(q.mode,q.team),null);
  assert.ok(q.team.every(m=>validMember(m) && m.taste && m.penalty && m.level===100 && m.rank===5 &&
    m.shinyBonus===(m.shiny?20:0) && m.tastePct===20 && m.penaltyPct===20 && m.ban.length===0));
  battlePlan(q);
}

test('the selected daily variant, signed replacements and full lineups preserve all three slots', t => {
  const planner = createPartyPlanner(cards,rules);
  const { profiles } = reviewedSchedule(base,review);
  let n = 0;
  function check(cave, ids, members=rules.members) {
    const q = dailyTripRequest(cave,150,ids,members);
    assert.equal(q.target,cave);
    assert.equal(q.fromFloor,150);
    checkPublic(q,ids,false);
    n++;
    return q;
  }
  for (const team of profiles.fourWaves.teams) check(team.key,team.ids,loadouts.members);
  for (const {id,key,ids} of profiles.allRobust.teams) {
    assert.deepEqual(planner.current(id,{}),ids);
    check(key,ids);
    const team = cards.teams[id];
    for (const choice of team.choices) {
      const selected = lineup(team,choice);
      const saved = { [id]:planner.encode(id,selected) };
      assert.deepEqual(planner.current(id,saved),selected);
      check(key,selected);
    }
    for (const combo of Object.keys(rules.extra[id] ?? {})) check(key,combo.split(',').map(Number));
  }
  for (const slot of reserves.slots) {
    const team = reserves.teams[slot.team];
    for (const op of slot.choices) check(team.cave,team.ids.map((id,i)=>i===slot.position?op.id:id));
  }
  for (const plan of reserves.plans) plan.ids.forEach((ids,i)=>check(reserves.teams[i].cave,ids));
  const selected = planner.current('A', {A:planner.encode('A',[-483,-64601,70031])});
  assert.deepEqual(selected,[-483,-64601,70031]);
  const request = dailyTripRequest(cards.teams.A.cave,150,selected,rules.members);
  assert.equal(simulate(json(request)).n,1000);
  t.diagnostic(n+' daily and substitute rows');
});

test('push cards and per-start comparisons use the actual cave, order and start', t => {
  let n = 0;
  for (const theme of full.themes) {
    for (const name of Object.keys(theme).filter(k=>k.startsWith('maxPush'))) {
      for (const team of theme[name]) {
        const request = pushTripRequest(theme.key,team);
        assert.equal(request.fromFloor,team.bestPushFromFloor);
        assert.equal(request.target,theme.key);
        checkPublic(request,team.ids,true);
        for (const row of team.r5.byFromFloor) {
          const q = pushTripRequest(theme.key,team,row.fromFloor);
          assert.deepEqual(q,{ ...request, fromFloor:row.fromFloor });
          checkPublic(q,team.ids,true);
          n++;
        }
      }
    }
  }
  const theme = full.themes[0];
  assert.equal(simulate(pushTripRequest(theme.key,theme.maxPushWithLegendTeams[0])).n,1000);
  t.diagnostic(n+' push start rows');
});
