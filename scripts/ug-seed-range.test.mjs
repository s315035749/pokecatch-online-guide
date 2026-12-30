import assert from 'node:assert/strict';
import test from 'node:test';
import { sample, mockWave } from './ug-seed-play.fixture.mjs';
import { startSeedDay, readWave, confirmTrip, collectWave, waveInput, refreshOptions } from '../docs/.vitepress/theme/utils/ugSeedUi.mjs';
import { summarize, combine, forecast, scenarioScreen, dailyTotals } from '../docs/.vitepress/theme/utils/ugSeedRange.mjs';

function setup(sent=0,count=4){
  const input=sample(sent),initial=startSeedDay(input);
  const rows=readWave(input,initial,mockWave(waveInput(input,initial))).slice(0,count);
  const pending=rows.reduce((s,row)=>confirmTrip(input.seed,s,row),initial);
  return {input,pending,rows};
}
test('aggregate direct geodes once and parallel time once per wave, including fractional bonus',()=>{
  const {rows}=setup();
  const w=summarize(rows);
  assert.deepEqual(w.geodes,[8,0,4,12,1]);
  assert.equal(w.ms,4440000);
  assert.equal(w.candy,21*1.15+20+19+18);
  assert.equal(w.shards,18*1.15+19+20+21);
  assert.equal(combine([w,w]).ms,8880000);
  assert.equal(combine([w,w]).floors,2516);
  assert.equal(combine([w,w]).geodes[4],2);
});
test('each launched bay samples all eight eligible caves once. Unsent bays stay fixed',()=>{
  for(let n=1;n<=4;n++){
    const {pending}=setup(0,n);
    const screens=Array.from({length:8},(_,i)=>scenarioScreen(pending,i,0));
    assert.equal(new Set(screens.map(s=>[...s].sort().join())).size,8);
    for(const shown of screens)collectWave(pending,shown);
    for(const {slot} of pending.pending)
      assert.deepEqual(screens.map(s=>s[slot]).sort(),refreshOptions(pending).sort());
  }
});
test('only completed paths contribute. Later screens use the same seeds, reservations and time limit',async()=>{
  const {pending,input}=setup(),before=structuredClone(pending);
  let i=0;
  const events=[];
  const result=await forecast(input,pending,args=>{
    assert.equal(args.seed,input.seed);
    assert.equal(args.used.length,args.sent*3-1);
    assert.equal(args.priorLoans.length,1);
    assert.deepEqual(args.plates,['fire','water']);
    assert.deepEqual(args.trips,[]);
    if(args.sent===4)i++;
    if(i===2&&args.sent===8)throw Error('DAY_LIMIT');
    if(i===5)throw Error('NO_SEED_TEAM');
    const wave=mockWave(args,[2,0,3,1],[]);
    wave.trips[0].seedResult.geodes[4]=i;
    return {...wave,stats:{predictCalls:10}};
  },p=>events.push(p));
  assert.equal(result.calls,130);
  assert.deepEqual(result.paths.map(t=>t.geodes[4]),[2,6,8,12,14,16]);
  for(const t of result.paths){
    assert.equal(t.count,6);
    assert.deepEqual(t.geodes.slice(0,4),[12,0,6,18]);
    assert.equal(t.candy,119);
    assert.equal(t.shards,115);
    assert.equal(t.ms,4440000+4080000);
  }
  assert.equal(events.length,8);
  assert.deepEqual(events,Array.from({length:8},(_,i)=>({done:i+1,total:8})));
  assert.deepEqual(pending,before);
  await assert.rejects(forecast(input,pending,()=>{throw Error('bad seed')},()=>{}),/bad seed/);
});
test('daily totals wait for the final sample, keep all geode tiers at zero Supreme and preserve fractional amounts',()=>{
  const {rows}=setup();
  const now=summarize(rows.map(row=>({...row,geodes:[1,2,3,4,0]})));
  const tail=summarize(rows.slice(0,2).map(row=>({...row,geodes:[0,1,0,3,0]})));
  const range={paths:[tail],done:1};
  assert.deepEqual(dailyTotals(now,false,range),[]);
  assert.deepEqual(dailyTotals(now,false,{failed:true}),[]);
  assert.deepEqual(dailyTotals(now,false,{finished:true,paths:[]}),[]);
  const [total]=dailyTotals(now,false,{...range,finished:true});
  assert.deepEqual(total.geodes,[4,10,12,22,0]);
  assert.equal(total.candy,now.candy+tail.candy);
  assert.equal(total.shards,now.shards+tail.shards);
  assert.deepEqual(dailyTotals(now,true,range),[now]);
});
test('no completed refresh routes gives no quote, never seven zeroes',async()=>{
  const {pending,input}=setup();
  const result=await forecast(input,pending,()=>{throw Error('NO_SEED_TEAM')},()=>{});
  assert.deepEqual(result,{paths:[],calls:0});
});
