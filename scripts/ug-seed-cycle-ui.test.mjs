import test from 'node:test';
import assert from 'node:assert/strict';
import { createRenderer, h, nextTick, shallowReactive } from 'vue';
import { sample, mockWave } from './ug-seed-play.fixture.mjs';
import { kindOf, mockAnswer, mockMenus } from './ug-seed-cycle-fixture.mjs';
import { summarize, combine } from '../docs/.vitepress/theme/utils/ugSeedRange.mjs';
import { readMenus, readSelection, guestCounts } from '../docs/.vitepress/theme/utils/ugSeedUiCycle.mjs';
import { startSeedDay, waveInput } from '../docs/.vitepress/theme/utils/ugSeedUi.mjs';
import { useSeedWave, spentKey } from '../docs/.vitepress/theme/utils/ugSeedUiSession.mjs';

const flush = () => new Promise(ok => setImmediate(ok));
const view = createRenderer({
  createElement:() => ({}), insert() {}, remove() {}, parentNode() {}, nextSibling() {}
});

// Mount the real composition functions. Deferred replies deliberately ignore abort.
function mount(t, { sent=0, friendship=80, loanCount=3, guests, slots }={}) {
  const storage = new Map(), events = new Map();
  const env = {
    window: { setInterval:()=>1, clearInterval() {}, addEventListener:(k,f)=>events.set(k,f), removeEventListener() {} },
    document: { addEventListener() {}, removeEventListener() {} },
    localStorage: { getItem:k=>storage.get(k), setItem:(k,v)=>storage.set(k,v) }
  };
  const before = Object.fromEntries(Object.keys(env).map(k=>[k,globalThis[k]]));
  Object.assign(globalThis, env);
  const calls = [], queue = new Map();
  const request = sample(sent);
  const props = shallowReactive({ ...request, friendship, focus:'stones', loanCount, runWave(args) {
    const kind = kindOf(args);
    calls.push({ kind, args });
    const reply = mockAnswer(args, slots, guests);
    const wait = queue.get(kind);
    if (!wait) return Promise.resolve(reply);
    queue.delete(kind);
    Object.assign(wait, { args, reply });
    return wait.promise;
  } });
  let ui;
  const app = view.createApp({ setup() { ui = useSeedWave(props); return () => h('div'); } });
  app.mount({});
  t.after(() => { app.unmount(); Object.assign(globalThis, before); });
  function hold(kind) {
    const job = Promise.withResolvers();
    queue.set(kind, job);
    return job;
  }
  const args = kind => calls.filter(c=>c.kind === kind).map(c=>c.args);
  const guestsNow = () => ui.rows.value.map(r=>r.members.find(m=>m.source==='loan')?.id);
  return { ...ui, props, calls, args, hold, guestsNow, storage, events };
}

for (const settings of [{loanCount:0}, {friendship:null}, {guests:[]}]) {
  test('no menu request with ' + JSON.stringify(settings), async t => {
    assert.deepEqual(guestCounts, [1,3,5,10]);
    const s = mount(t, settings);
    await s.calculate();
    assert.deepEqual(s.calls.map(c=>c.kind), ['main','range']);
    assert.equal(s.cycle.phase.value, '');
    assert.deepEqual(s.cycle.menus.value, []);
    for (const {args} of s.calls) {
      assert.ok(!('loanCount' in args || 'loanCycle' in args));
    }
  });
}

test('a proposal waits for guest options and the final forecast before dispatch', async t => {
  const s = mount(t);
  const menu = s.hold('prepare');
  const day = s.hold('range');
  await s.calculate();
  assert.equal(s.calculation.value.stage,'guests');
  assert.equal(s.cycle.phase.value,'loading');
  assert.deepEqual(s.rows.value.map(r=>r.slot),[2,0]);
  assert.deepEqual(s.guestsNow(),[448,448]);
  const {base,count} = menu.args.loanCycle;
  assert.equal(count,3);
  assert.equal(base[0].seedResult.n,1201);
  assert.equal(base[1].slot,0);
  assert.deepEqual(base[0].bans,[['ember'],[],[]]);
  assert.equal(s.storage.size,0);
  s.sendWave(2);
  assert.equal(s.state.value.sent,0);
  menu.resolve(menu.reply);
  await flush();
  for (const done of [0,5,8]) {
    day.args.onProgress({done,total:8});
    assert.deepEqual(s.calculation.value,{stage:'day',progress:{done,total:8}});
    await s.sendWave(2);
    assert.equal(s.storage.size,0);
    assert.equal(s.state.value.sent,0);
  }
  day.resolve(day.reply);
  await flush();
  assert.equal(s.calculation.value,null);
  assert.equal(s.range.value.paths.length,8);
  await s.sendWave(2);
  assert.equal(s.state.value.sent,2);
  assert.equal(s.filling.value,true);
  assert.equal(s.storage.get(spentKey),'77');
  assert.deepEqual(s.cycle.menus.value,[]);
  assert.equal(s.args('range').length,1);
  await s.cycle.advance(0);
  assert.equal(s.args('change').length,0);
});

for (const [kind,stage] of [['main','wave'],['prepare','guests'],['range','day']]) {
  test('cancelling during ' + stage + ' drops the proposal and ignores late replies', async t => {
    const s = mount(t,{loanCount:kind==='prepare'?3:0});
    const stale = s.hold(kind);
    const first = s.calculate();
    await flush();
    assert.equal(s.calculation.value.stage,stage);
    s.cancel();
    assert.ok(stale.args.signal.aborted);
    assert.equal(s.calculation.value,null);
    assert.deepEqual(s.rows.value,[]);
    assert.equal(s.storage.size,0);
    assert.equal(s.state.value.sent,0);
    await s.calculate();
    await flush();
    const ready = s.range.value;
    assert.ok(ready.finished);
    stale.args.onProgress({done:5,total:8});
    stale.resolve(stale.reply);
    await first;
    await flush();
    assert.equal(s.range.value,ready);
    assert.equal(s.calculation.value,null);
  });
}

test('the final two teams need no forecast', async t => {
  const s = mount(t,{sent:8,loanCount:0});
  await s.calculate();
  assert.equal(s.rows.value.length,2);
  assert.equal(s.args('range').length,0);
  assert.equal(s.calculation.value,null);
});

test('forecast failure ends the wait and a new attempt can finish', async t => {
  const s = mount(t,{loanCount:0});
  const day = s.hold('range');
  await s.calculate();
  day.reject(new Error('untrusted'));
  await flush();
  assert.equal(s.calculation.value,null);
  assert.deepEqual(s.range.value,{failed:true});
  await s.calculate();
  await flush();
  assert.ok(s.range.value.finished);
});

test('a new guest waits for its own daily totals; confirmed teams keep their bay inputs', async t => {
  const s = mount(t);
  await s.calculate();
  await flush();
  const day = s.hold('range');
  await s.cycle.advance(0);
  assert.equal(s.calculation.value.stage,'day');
  day.resolve(day.reply);
  await flush();
  assert.equal(s.calculation.value,null);
  const partial = s.hold('range');
  await s.sendWave(1);
  assert.equal(s.filling.value,true);
  assert.equal(s.calculation.value,null);
  s.draws.value[2]='industrial';
  const next = s.hold('range');
  await s.collect();
  await flush();
  assert.equal(s.history.value.length,1);
  assert.ok(partial.args.signal.aborted);
  assert.equal(s.calculation.value.stage,'day');
  next.resolve(next.reply);
  await flush();
  assert.equal(s.calculation.value,null);
});

test('each array index cycles independently and a changed first plate reprices the unchanged second trip', async t => {
  const s = mount(t, {loanCount:1});
  await s.calculate();
  await flush();
  const base = s.args('prepare')[0].loanCycle.base;
  const before = structuredClone(base);
  const old = s.rows.value;
  const change = s.hold('change');
  const switching = s.cycle.advance(0);
  assert.equal(s.range.value,null);
  assert.equal(s.cycle.switching.value,0);
  assert.equal(s.rows.value,old);
  assert.deepEqual(s.guestsNow(),[448,448]);
  s.sendWave(1);
  s.sendWave(2);
  await s.cycle.advance(1);
  assert.equal(s.state.value.sent,0);
  assert.equal(s.storage.size,0);
  assert.equal(s.args('change').length,1);
  assert.equal(change.args.loanCycle.selected[0].seedResult.floor,201);
  change.resolve(change.reply);
  await switching;
  assert.deepEqual(s.guestsNow(),[68,448]);
  assert.deepEqual(s.cycle.indices.value,[1,0]);
  assert.deepEqual(s.rows.value.map(r=>r.floor),[355,313]);
  assert.deepEqual(s.rows.value.map(r=>r.geodes[4]),[1,2]);
  const wave = summarize(s.rows.value);
  assert.equal(wave.ms,4800000);
  assert.equal(wave.geodes[4],3);
  assert.ok(Math.abs(wave.shards-79*1.15)<1e-9 && Math.abs(wave.candy-63*1.15)<1e-9);
  const forecast = s.args('range').at(-1);
  assert.deepEqual(forecast.forecastState.plates,['fire','ice','grass']);
  assert.deepEqual(forecast.forecastState.pending,[{slot:2,ms:4800000},{slot:0,ms:4080000}]);
  assert.equal(forecast.loanCycle,undefined);
  assert.equal(forecast.initialTrips,undefined);
  assert.equal(s.state.value.sent,0);
  await s.cycle.advance(1);
  assert.deepEqual(s.guestsNow(),[68,68]);
  await s.cycle.advance(0);
  assert.deepEqual(s.guestsNow(),[448,68]);
  await s.cycle.advance(1);
  assert.deepEqual(s.cycle.indices.value,[0,0]);
  assert.deepEqual(s.rows.value,old);
  assert.deepEqual(base,before);
  for (const a of s.args('change')) {
    assert.equal(a.loanCycle.base,base);
    assert.equal(a.loanCycle.count,undefined);
    assert.deepEqual(a.loanCycle.selected.map(t=>t.slot),[2,0]);
  }
  assert.equal(s.args('main').length,1);
  assert.equal(s.args('prepare').length,1);
});

test('changing only the count retires stale changes and keeps the current team, including across off/on', async t => {
  const s = mount(t,{friendship:0});
  await s.calculate();
  await s.cycle.advance(0);
  await s.cycle.advance(0);
  assert.deepEqual(s.guestsNow(),[59,448]);
  const stale = s.hold('change');
  const done = s.cycle.advance(1);
  s.props.loanCount = 1;
  await flush();
  assert.ok(stale.args.signal.aborted);
  stale.resolve(stale.reply);
  await done;
  assert.deepEqual(s.cycle.indices.value,[-1,0]);
  assert.deepEqual(s.guestsNow(),[59,448]);
  s.props.loanCount = 0;
  await nextTick();
  assert.deepEqual(s.cycle.menus.value,[]);
  assert.deepEqual(s.guestsNow(),[59,448]);
  const slow = s.hold('prepare');
  s.props.loanCount = 5;
  await nextTick();
  s.props.loanCount = 10;
  await flush();
  assert.ok(slow.args.signal.aborted);
  slow.resolve(slow.reply);
  await flush();
  assert.deepEqual(s.cycle.indices.value,[2,0]);
  assert.deepEqual(s.cycle.menus.value.map(m=>m.length),[10,10]);
  assert.deepEqual(s.args('prepare').map(a=>a.loanCycle.count),[3,1,5,10]);
  assert.equal(s.args('main').length,1);
  s.props.loanCount = 1;
  await flush();
  await s.cycle.advance(0);
  assert.deepEqual(s.guestsNow(),[448,448]);
});

test('preparation failure, rejected change, invalid wave and explicit cancel all preserve the displayed choice', async t => {
  const s=mount(t);
  const fail = s.hold('prepare');
  await s.calculate();
  fail.reject(new Error('untrusted'));
  await flush();
  assert.equal(s.cycle.phase.value,'failed');
  assert.equal(s.error.value,'');
  const old = s.rows.value;
  await s.cycle.prepare();
  const ready = s.range.value;
  for (const action of ['fail','cancel','wrong-team','time-limit']) {
    const change = s.hold('change');
    const task = s.cycle.advance(0);
    if (action==='fail') change.reject(new Error('untrusted'));
    else {
      if (action==='cancel') s.cycle.cancelChange();
      if (action==='wrong-team') change.reply.trips[0].loan.id=59;
      if (action==='time-limit') change.reply.trips[0].seedResult.ms=86400000;
      change.resolve(change.reply);
    }
    await task;
    assert.equal(s.rows.value,old);
    assert.deepEqual(s.cycle.indices.value,[0,0]);
    assert.equal(s.cycle.phase.value,action==='cancel'?'':'rejected');
    assert.equal(s.range.value,ready);
    assert.equal(s.args('range').length,1);
    assert.equal(s.error.value,'');
  }
  s.sendWave(2);
  assert.equal(s.state.value.sent,2);
});

test('a stale range, its progress, or a new import cannot overwrite the new wave', async t => {
  const s = mount(t);
  const stale = s.hold('range');
  await s.calculate();
  await flush();
  stale.args.onProgress({values:[99],done:1});
  const task = s.cycle.advance(0);
  assert.ok(stale.args.signal.aborted);
  assert.equal(s.range.value,null);
  await task;
  stale.args.onProgress({values:[99],done:2});
  stale.resolve(stale.reply);
  await flush();
  assert.deepEqual(s.range.value.paths.map(p=>p.geodes[4]),[3,4,3,3,4,5,5,4]);
  const change = s.hold('change');
  const done = s.cycle.advance(0);
  Object.assign(s.props,sample(8,91));
  await nextTick();
  assert.ok(change.args.signal.aborted);
  change.resolve(change.reply);
  await done;
  assert.equal(s.state.value.sent,8);
  assert.equal(s.rows.value.length,0);
  assert.equal(s.range.value,null);
  assert.equal(s.cycle.menus.value.length,0);
});

test('a partial confirmation commits only that prefix, with changed plates, clocks, day locks and guests', async t => {
  const s = mount(t);
  await s.calculate();
  await s.cycle.advance(0);
  s.sendWave(1);
  s.sendWave(2);
  assert.deepEqual(s.draws.value,['volcanic','dark','','ancient']);
  assert.equal(s.args('range').at(-1).forecastState.sent,1);
  assert.deepEqual(s.state.value.plates,['fire','ice']);
  assert.deepEqual(s.state.value.used,[0,1]);
  assert.equal(s.state.value.guests.length,1);
  s.draws.value[2]='industrial';
  await s.collect();
  const a = s.args('main').at(-1);
  assert.equal(a.elapsedMs,4800000);
  assert.deepEqual(a.used,[0,1]);
  assert.equal(a.priorLoans.length,1);
  assert.deepEqual(a.plates,['fire','ice']);
  assert.equal(s.rows.value[0].n,1202);
  assert.equal(combine([...s.history.value,summarize(s.rows.value)]).ms,4800000+4080000);
  const change=s.hold('change');
  const task=s.cycle.advance(0);
  s.editBays();
  assert.ok(change.args.signal.aborted);
  s.draws.value[2]='meteor';
  await s.collect();
  change.resolve(change.reply);
  await task;
  assert.equal(s.rows.value[0].theme,'meteor');
  assert.equal(s.state.value.elapsed,4800000);
  assert.equal(s.history.value.length,1);
});

test('menu and result must preserve slots, departure order, original partners and bans', () => {
  const input=sample(), state=startSeedDay(input), args=waveInput(input,state);
  const {trips:base}=mockWave(args,[2,0],[0]);
  const {menus}=mockMenus({base,count:3});
  assert.equal(readMenus(base,3,menus),menus);
  for (const change of [
    a=>a.reverse(), a=>a[0][0].slot++, a=>a[0][0].dispatchOrder=1,
    a=>a[0][0].fromFloor=100, a=>a[0][0].seedResult.n++,
    a=>a[0][0].order.reverse(), a=>a[0][0].bans[0]=[], a=>a[0][0].loan.id=448,
    a=>a[0][1].loan.id=a[0][0].loan.id, a=>a[1].push(a[0][0]), a=>a[0].push(a[0][0])
  ]) {
    const copy=structuredClone(menus);
    change(copy);
    assert.throws(()=>readMenus(base,3,copy),RangeError);
  }
  const selected=base.with(0,menus[0][0]);
  for (const change of [
    a=>a.reverse(), a=>a[0].loan.id=59, a=>a[0].order[0]='77:10', a=>a[0].bans[0]=[],
    a=>a[0].loan.shiny=true, a=>a[0].loanShinyBonus=10, a=>a.pop()
  ]) {
    const copy=structuredClone(selected);
    change(copy);
    assert.throws(()=>readSelection(input,state,selected,{trips:copy}),RangeError);
  }
});
