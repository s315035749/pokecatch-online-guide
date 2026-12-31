import test from 'node:test';
import assert from 'node:assert/strict';
import {seedRules} from '../docs/.vitepress/theme/utils/ugSeedExport.mjs';
import {startSeedDay,readWave,waveInput,confirmTrip,collectWave,refreshOptions} from '../docs/.vitepress/theme/utils/ugSeedUi.mjs';
import {waveCandidates} from '../docs/.vitepress/theme/utils/ugSeedPlanner.mjs';
import {hasFaces} from '../docs/.vitepress/theme/utils/ugSeedRules.mjs';
import {searchSeedWave} from '../docs/.vitepress/theme/utils/ugSeedSearch.mjs';
import {sample,mockWave} from './ug-seed-play.fixture.mjs';

// No tickets, RNG, browser workers or combat. A mocked envelope must still
// obey the real dispatch boundaries, even on paths which have no proposals.
function fixture(){
  const x=sample();
  const state=startSeedDay(x),args=waveInput(x,state);
  return {x,state,args,wave:mockWave(args,[0],[])};
}
test('the received wave and the next confirmation require the current export build',()=>{
  const {x,state,wave}=fixture();
  const row=readWave(x,state,wave)[0];
  for(const change of [{build:'other'},{game:'0.6.399'},{version:0}]){
    const seed={...x.seed,...change};
    assert.throws(()=>startSeedDay({...x,seed}),/IMPORT/);
    assert.throws(()=>readWave({...x,seed},state,wave),/SEED_VERSION/);
    assert.throws(()=>confirmTrip(seed,state,row),/SEED_VERSION/);
  }
  assert.equal(state.sent,0);
  assert.equal(x.seed.game,seedRules.game);
});

test('an invalid build fails at the worker boundary, even with no work left',async t=>{
  const saved=globalThis.self;
  globalThis.self={};
  t.after(()=>{if(saved===undefined)delete globalThis.self;else globalThis.self=saved;});
  const {seedHandler}=await import('../docs/.vitepress/theme/utils/ugSeed.worker.mjs');
  const {args,wave}=fixture(),out=[];
  const receive=seedHandler(item=>out.push(item),()=>assert.fail('unexpected evaluation'));
  for(const extra of [{loanCycle:{base:wave.trips,count:0}},{forecastState:{sent:10}},{box:{}}])
    await receive({data:{...args,...extra,seed:{...args.seed,build:'unknown'}}});
  assert.deepEqual(out,Array.from({length:3},()=>({error:'SEED_VERSION'})));
});

test('actual occupancy is rechecked on a supplied queue before any pricing',async()=>{
  for(const reason of ['daycare','under','factory']){
    const {x,args,state,wave}=fixture();
    if(reason==='factory')x.box.factoryIndices=[0];
    else x.box.mons[0].source=reason;
    let calls=0;
    await assert.rejects(searchSeedWave({...args,trips:wave.trips,predict:()=>{calls++;}}),
      /OCCUPIED/);
    assert.equal(calls,0);
    assert.throws(()=>readWave(x,state,wave),/OCCUPIED/);
  }
});

test('a whole four-team wave is confirmed in optimized click order and only then reveals new bays',async()=>{
  const {x,state,args}=fixture();
  const trips=mockWave(args,[0,1,2,3],[]).trips;
  const goal=[3,1,0,2];
  const predict=({row,team,theme,plates})=>{
    const slot=args.shown.indexOf(theme),i=row.n-x.seed.n;
    const exact=slot===goal[i]&&team.every((m,k)=>m.index===3*slot+k);
    return {floor:151,cleared:150,geodes:[0,0,0,0,Number(exact)],shards:1,candy:2,
      plates:slot===3&&!plates.includes('water')?['water']:[],ms:1000+slot};
  };
  const solution=await searchSeedWave({...args,trips,predict});
  assert.equal(solution.geodes[4],4);
  const rows=readWave(x,state,solution);
  assert.deepEqual(rows.map(r=>r.slot),goal);
  assert.deepEqual(rows.map(r=>r.number),[1,2,3,4]);
  assert.throws(()=>confirmTrip(x.seed,state,rows[1]),/ORDER/);
  const sent=rows.reduce((s,row)=>confirmTrip(x.seed,s,row),state);
  assert.deepEqual(sent.shown,args.shown);
  const next=collectWave(sent,refreshOptions(sent).slice(0,4));
  assert.equal(next.elapsed,1003);
  assert.equal(next.used.length,12);
  assert.deepEqual(next.plates,['fire','water']);
  const fresh=waveCandidates(waveInput(x,next));
  assert.ok(fresh.every(t=>t.order.every(k=>!next.used.includes(+k.split(':')[1]))));
});

test('current export enforces its own rest profile before pricing and on wave return',async()=>{
  const {x,args,state}=fixture();
  const trips=mockWave(args,[0,1],[]).trips;
  for(const [i,id] of [[0,493],[3,49301]]){
    Object.assign(x.box.mons[i],{id,shiny:false,ban:[]});
    trips[i/3].bans[0]=[];
  }
  const fresh=waveCandidates({...args,trips});
  const modern=hasFaces(seedRules);
  assert.equal(fresh!==trips,modern);
  if(modern){
    assert.throws(()=>readWave(x,state,{trips}),/OCCUPIED/);
    await assert.rejects(searchSeedWave({...args,trips,predict:()=>assert.fail('priced a locked team')}),/REUSED_TODAY/);
    x.box.mons[3].shiny=true;
  }
  const rows=readWave(x,state,{trips});
  assert.equal(rows.length,2);
  const sent=confirmTrip(x.seed,state,rows[0]);
  const next=collectWave(sent,[refreshOptions(sent)[0],...sent.shown.slice(1)]);
  assert.deepEqual(next.used,[0,1,2]);
  x.box.mons[3].shiny=false;
  const pending={...trips[1],seedResult:{...trips[1].seedResult,plates:[]}};
  if(modern)assert.throws(()=>readWave(x,next,{trips:[pending]}),/OCCUPIED/);
  else assert.equal(readWave(x,next,{trips:[pending]}).length,1);
});
