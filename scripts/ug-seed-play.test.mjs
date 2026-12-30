import assert from 'node:assert/strict';
import test from 'node:test';
import { reactive } from 'vue';
import { sample, mockWave } from './ug-seed-play.fixture.mjs';
import {
  startSeedDay, seedDay, waveInput, readWave, confirmTrip, waveTime, nextNumber,
  refreshBays, refreshOptions, collectWave, correctBays
} from '../docs/.vitepress/theme/utils/ugSeedUi.mjs';

function setup(sent = 0, overrides = {}) {
  const input = { ...sample(sent), ...overrides };
  const state = startSeedDay(input);
  const args = waveInput(input, state, new AbortController().signal, () => {});
  return { input, state, args, wave:mockWave(args) };
}

test('an empty first menu still asks the injected planner with the selected context', () => {
  const { input, args, state, wave } = setup();
  assert.equal(args.seed, input.seed);
  assert.equal(args.box, input.box);
  assert.deepEqual(args.trips, []);
  assert.deepEqual(args.goal, {stones:[3,4], candy:true});
  assert.equal(args.focus, 'stones');
  assert.equal(args.signal.aborted, false);
  const { trips } = waveInput({ ...input, initialTrips:wave.trips, night:true }, state);
  assert.deepEqual(trips, wave.trips);
  trips[0].order.reverse();
  assert.notDeepEqual(trips, wave.trips);
  assert.deepEqual(waveInput({...input, initialTrips:wave.trips, revision:23}, state).trips, []);
  args.shown.reverse();
  assert.deepEqual(input.seed.shown, state.shown);
});

test('version, day, visible bays and unused ticket sequence are checked before dispatch', () => {
  const { input } = setup();
  for (const patch of [{version:0}, {build:'other'}, {day:'2000-01-01'}, {rows:[]},
    {shown:Array(4).fill('dark')}, {used:[31]}, {used:[1,1]}])
    assert.throws(() => startSeedDay({...input, seed:{...input.seed,...patch}}), /IMPORT|EXPIRED/);
  assert.equal(seedDay(new Date('2026-06-22T22:00:00Z')), '2026-06-23');
  assert.equal(seedDay(new Date('2026-12-22T22:59:59Z')), '2026-12-22');
  const locked = structuredClone(input);
  locked.box.underground.extra = 2;
  assert.throws(()=>startSeedDay(locked),/IMPORT/);
  locked.box.underground.extra = 3;
  locked.box.eliteProgress = {access:{underground:false}};
  assert.throws(()=>startSeedDay(locked),/IMPORT/);
});

test('reactive currentWave rows stay transferable and independent of planner writes', () => {
  const {input,state,wave}=setup();
  const initialTrips=reactive(wave.trips).map(t=>({...t}));
  const goal=reactive({stones:[3,4],candy:true});
  const args=waveInput({...input,initialTrips,goal},state);
  assert.deepEqual(structuredClone(args.trips),wave.trips);
  assert.deepEqual(structuredClone(args.goal),{stones:[3,4],candy:true});
  args.trips[0].order.reverse();
  assert.notDeepEqual(wave.trips[0].order,args.trips[0].order);
});

test('departure order is not bay order and no preview mutates the import', () => {
  const { input, state, wave } = setup();
  const before = structuredClone(input);
  const rows = readWave(input,state,wave);
  assert.deepEqual(rows.map(t=>t.slot), [2,0,3,1]);
  assert.deepEqual(rows.map(t=>t.number), [1,2,3,4]);
  assert.deepEqual(rows[0].members.map(m=>m.id), [6,9,448]);
  assert.deepEqual(rows[0].members[0].restore,['scratch']);
  assert.deepEqual(rows[0].members[0].ban,['ember']);
  assert.equal(rows[0].members[0].shinyBonus,20);
  assert.equal(rows[0].members[1].shinyBonus,0);
  assert.deepEqual(input,before);
  assert.deepEqual(state.used,[]);
  assert.throws(()=>confirmTrip(input.seed,state,rows[1]), /ORDER/);
  const next = confirmTrip(input.seed,state,rows[0]);
  assert.throws(()=>confirmTrip(input.seed,next,rows[0]), /ORDER/);
  assert.deepEqual(next.used,[0,1]);
  assert.deepEqual(next.plates,['fire','water']);
  assert.throws(()=>waveInput(input,next), /WAIT/);
});

test('partial send holds unvisited bays and does not consume other members or plates', () => {
  const { input, state, wave } = setup();
  wave.trips[1].seedResult.plates = ['ice'];
  const rows = readWave(input,state,wave);
  const active = confirmTrip(input.seed,state,rows[0]);
  assert.deepEqual(refreshBays(active), ['volcanic','dark','','ancient']);
  assert.equal(refreshOptions(active).length,8);
  for (const key of ['flooded','dark','garbage',''])
    assert.throws(()=>collectWave(active,['volcanic','dark',key,'ancient']), /DRAW/);
  assert.throws(()=>collectWave(active,['volcanic','industrial','crystal','ancient']), /DRAW/);
  const next = collectWave(active,['volcanic','dark','industrial','ancient']);
  const corrected = correctBays(next,['volcanic','dark','meteor','ancient']);
  assert.equal(corrected.elapsed,rows[0].ms);
  assert.deepEqual(corrected.used,[0,1]);
  assert.deepEqual(corrected.plates,['fire','water']);
  assert.equal(corrected.sent,1);
  assert.equal(corrected.shown[2],'meteor');
  assert.throws(()=>collectWave(corrected,corrected.shown), /WAIT/);
  const args = waveInput({...input,initialTrips:wave.trips},corrected);
  assert.deepEqual(args.trips,[]);
  assert.deepEqual(args.shown,corrected.shown);
  const t = readWave(input,corrected,mockWave(args,[2]))[0];
  const again = confirmTrip(input.seed,corrected,t);
  assert.throws(()=>correctBays(again,corrected.shown),/WAIT/);
  assert.equal(collectWave(again,input.seed.shown).shown[2],'flooded');
});

test('all visible bays can be refilled in actual order, time adds the slowest team once per wave', () => {
  const { input, state, wave } = setup();
  const rows = readWave(input,state,wave);
  const sent = rows.reduce((s,t)=>confirmTrip(input.seed,s,t),state);
  assert.throws(()=>collectWave(sent,['lush','lush','industrial','frozen']),/DRAW/);
  const next = collectWave(sent,['lush','meteor','industrial','frozen']);
  assert.equal(next.elapsed, Math.max(...rows.map(t=>t.ms)));
  const again = readWave(input,next,mockWave(waveInput(input,next)));
  assert.equal(again[0].n, input.seed.n+4);
  const held = again.reduce((s,t)=>confirmTrip(input.seed,s,t),next);
  assert.equal(collectWave(held,input.seed.shown).elapsed, 2*waveTime(rows));
});

test('importing after eight or nine departures ends exactly at ten without requesting another cave', () => {
  for (const sent of [8,9]) {
    const { input,state,wave } = setup(sent);
    const rows = readWave(input,state,wave);
    assert.equal(rows.length,10-sent);
    assert.equal(rows[0].n,input.seed.n);
    const done = collectWave(rows.reduce((s,t)=>confirmTrip(input.seed,s,t),state),[]);
    assert.equal(done.sent,10);
    assert.equal(nextNumber(input.seed,done),input.seed.n+10-sent);
    assert.throws(()=>waveInput(input,done), /WAIT/);
  }
});

test('unknown, duplicated or stale results fail as a whole before confirmation', () => {
  const {input,state,wave} = setup();
  const invalid = [
    a=>a[0].seedResult.n++, a=>a[0].slot=1, a=>a[1].theme='dark', a=>a[1].order[0]='88:3',
    a=>a[1].order[0]=a[0].order[0], a=>a[1].order[0]=a[1].order[1],
    a=>a[0].fromFloor=200, a=>a[0].bans[0]=['not-a-move'], a=>a[0].bans[2]=['tackle'],
    a=>a[0].seedResult.plates=['fire'], a=>a[1].seedResult.plates=['water'],
    a=>a[0].seedResult.geodes.pop(), a=>a[0].seedResult.floor=149, a=>a[0].seedResult.ms=-1,
    a=>delete a[1].seedResult, a=>a[0].loan.id=150, a=>a[0].loan.id=9,
    a=>a[0].loan.away=true, a=>a[0].borrowTier=0
  ];
  for (const change of invalid) {
    const copy=structuredClone(wave);
    change(copy.trips);
    assert.throws(()=>readWave(input,state,copy), RangeError, String(change));
  }
  assert.throws(()=>readWave(input,state,{trips:[]}),/EMPTY/);
  assert.deepEqual(state.used,[]);
});

test('day lock applies after collection and excludes other busy members', () => {
  const {input,state,wave} = setup();
  const held = confirmTrip(input.seed,state,readWave(input,state,wave)[0]);
  const next = collectWave(held,['volcanic','dark','lush','ancient']);
  const duplicate = mockWave(waveInput(input,next),[0]);
  duplicate.trips[0].order[0]='77:0';
  assert.throws(()=>readWave(input,next,duplicate), /OCCUPIED/);
  for (const change of [box=>box.mons[0].away=true,box=>box.mons[0].source='under',box=>box.factoryIndices=[0]]) {
    const copy=structuredClone(input);
    change(copy.box);
    assert.throws(()=>readWave(copy,state,wave),/OCCUPIED/);
  }
});

test('friendship affects only the indicated guest trip and never multiplies the raw geodes', () => {
  for (const [friendship,pct] of [[0,0],[1,3],[15,6],[40,10],[80,15],[undefined,0]]) {
    const {input,state,wave} = setup(0,{friendship});
    const rows = readWave(input,state,wave);
    assert.equal(rows[0].bonus,pct);
    assert.equal(!!rows[0].guest,friendship!==undefined);
    assert.deepEqual(rows[0].geodes,[2,0,1,3,1]);
    assert.deepEqual([rows[0].shards,rows[0].candy],[18,21]);
    assert.equal(rows[1].bonus,0);
    assert.equal(readWave(input,state,mockWave(waveInput(input,state),[0],[]))[0].guest,null);
  }
  const {input,state,wave}=setup();
  assert.throws(()=>readWave({...input,friendship:undefined},state,wave),/GUEST/);
});

test('ten copies of the same template can be used from ten anonymous sources', () => {
  const {input,state}=setup();
  let current=state;
  for (let i=0; i<10; ++i) {
    const row = readWave(input,current,mockWave(waveInput(input,current),[1]))[0];
    const dispatched=confirmTrip(input.seed,current,row);
    const next=refreshBays(dispatched);
    next[1]=i%2 ? 'dark' : 'crystal';
    current=collectWave(dispatched,next);
  }
  assert.equal(new Set(current.guests.map(g=>g.owner)).size,10);
  assert.equal(new Set(current.used).size,20);
});

test('explicit loan identity cannot repeat or exceed three from a single provider', () => {
  const {input,state,args} = setup();
  const output=mockWave(args,[2,0,3,1],[0,1,2,3]);
  for (const trip of output.trips) {
    trip.loan.owner='one';
    trip.order[2]='loan:77:one:'+trip.loan.key;
  }
  assert.throws(()=>readWave(input,state,output),/GUEST/);
  output.trips.pop();
  assert.equal(readWave(input,state,output).length,3);
  output.trips[1].loan.key=output.trips[0].loan.key;
  output.trips[1].order[2]=output.trips[0].order[2];
  assert.throws(()=>readWave(input,state,output),/GUEST/);
});

test('the trip limit uses milliseconds and accepts a defeat at the first floor', () => {
  const {input,state,wave} = setup();
  Object.assign(wave.trips[0].seedResult,{floor:150,cleared:149,ms:0});
  const remaining=86400000-waveTime(wave.trips.map(t=>t.seedResult));
  assert.equal(readWave(input,{...state,elapsed:remaining-1},wave)[0].cleared,149);
  assert.throws(()=>readWave(input,{...state,elapsed:remaining},wave),/LIMIT/);
});

test('initial offers cannot silently restore a prior loan tier or an occupied member', () => {
  const { input, state, wave } = setup();
  const first = { ...input, initialTrips: wave.trips };
  for (const friendship of [undefined,0,40])
    assert.deepEqual(waveInput({...first, friendship}, state).trips, []);
  assert.deepEqual(waveInput(first, {...state, used:[3]}).trips, []);
  assert.deepEqual(waveInput(first, {...state, shown:[...state.shown].reverse()}).trips, []);
  const actual = structuredClone(wave);
  delete actual.trips[0].borrowTier;
  actual.trips[0].loan.points = 15;
  assert.throws(()=>readWave(input,state,actual),/GUEST/);
  actual.trips[0].loan.points = 81;
  assert.equal(readWave(input,state,actual)[0].bonus,15);
});

test('the response uses dispatch settings, assignments and raw floor results, never ordinary means', () => {
  const { input,state,wave }=setup();
  const request={...input,night:true,goal:{stones:[3,4],candy:false},focus:'balanced'};
  const args=waveInput(request,state);
  assert.deepEqual([args.goal,args.focus,args.night],[request.goal,'balanced',true]);
  input.box.underground.assignments={road:[0],raid:[1],drafts:[[0],[],[0],[]]};
  Object.assign(wave.trips[0],{meanFloor:123,minutes:0,candy:300,shards:300});
  Object.assign(wave.trips[0].seedResult,{floor:1000,cleared:1000});
  const team=readWave(input,state,wave)[0];
  assert.deepEqual(team.members[0].notes,{road:true,raid:false,drafts:[1]});
  assert.equal(team.members[1].notes.raid,true);
  assert.deepEqual([team.floor,team.cleared,team.ms,team.candy,team.shards],[1000,1000,3900000,21,18]);
});
