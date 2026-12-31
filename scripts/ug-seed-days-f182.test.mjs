import assert from 'node:assert/strict';
import test from 'node:test';
import {attachReserve,initialRecord,countForm,advance,recordEvent,materialize} from '../docs/.vitepress/theme/utils/ugSeedDays.mjs';
import {decodeTrip,packTrip,encodeTrip,expandTrip} from '../docs/.vitepress/theme/utils/ugSeedPack.mjs';
import {dayMaterial,parisDay,seedRules} from '../docs/.vitepress/theme/utils/ugSeedExport.mjs';

const shown=seedRules.themes.slice(0,4);
const yesterday='2026-12-30',today='2026-12-31',later='2027-01-02';
const make=(sent=0,count=30)=>initialRecord({version:1,build:seedRules.build,game:seedRules.game,script:seedRules.script,day:yesterday,n:100+sent,sent,plates:[]},42,count);
const send=(log,n)=>recordEvent(log,{sent:log.confirmed+n,pending:Array(n).fill({}),plates:['steel']},'send');
const collect=log=>recordEvent(log,{sent:log.confirmed,pending:[],plates:['steel']},'collect');
const next=(log,n,day=today)=>advance(log,day,n,shown,true);

test('default ten, user overrides and sent offsets, including yesterday without trips',()=>{
  for(let sent=0;sent<=9;sent++){
    const initial=make(sent);
    assert.equal(countForm(initial,today).value,10);
    for(let total=sent;total<=10;total++){
      const out=next(initial,total);
      assert.equal(out.n,100+total);
      assert.equal(out.sent,0);
      assert.equal(out.confirmed,0);
      assert.equal(next(out,total),out);
    }
    assert.throws(()=>next(initial,sent-1),/COUNTER/);
  }
  for(const v of [11,1.2,null,'',NaN])assert.throws(()=>next(make(),v),/COUNTER/);
});
test('confirmed dispatches take precedence, recall keeps count, days skipped use additional trips only',()=>{
  const start=make(5),prior=send(start,3);
  assert.equal(countForm(prior,today).value,8);
  assert.equal(countForm(prior,today).pending,true);
  assert.throws(()=>advance(prior,today,8,shown,false),/VERIFY/);
  const closed=collect(prior);
  assert.equal(next(closed,8).n,108);
  assert.equal(next(closed,9).n,109);
  assert.equal(next(closed,10).n,110);
  assert.deepEqual(next(closed,8).plates,['steel']);
  assert.equal(countForm(closed,later).value,'');
  assert.equal(next(closed,0,later).n,108);
  assert.equal(next(closed,12,later).n,120);
  assert.throws(()=>next(closed,23,later),/COUNTER/);
  assert.throws(()=>send(prior,1),/STALE/);
  assert.throws(()=>next(recordEvent(closed,{sent:8,pending:[],plates:[]},'mismatch'),8),/STALE/);
});
test('screen and coverage failures never borrow a day or modify the old seed',()=>{
  const seed=make(8,12),copy=structuredClone(seed);
  const day=next(seed,10);
  assert.equal(day.n,110);
  assert.deepEqual(seed,copy);
  assert.throws(()=>next(day,10,'2027-01-01'),/EMPTY/);
  assert.throws(()=>advance(seed,today,10,Array(4).fill(shown[0]),true),/SCREEN/);
  assert.throws(()=>countForm({...seed,build:'other'},today),/VERSION/);
  assert.throws(()=>countForm(seed,'2026-12-28'),/DATE/);
  assert.throws(()=>countForm(send(day,1),today),/STALE/);
  assert.throws(()=>next(make(0,19),10),/EMPTY/);
  assert.throws(()=>materialize(day,[],{}),/MISSING/);
});
test('Paris transitions count calendar days regardless of 23 or 25 hours',()=>{
  for(const [a,b,h] of [['2027-03-27T23:00Z','2027-03-28T22:00Z',23],['2027-10-30T22:00Z','2027-10-31T23:00Z',25]]){
    assert.equal(Date.parse(b)-Date.parse(a),h*3600000);
    assert.equal(countForm({...make(),day:parisDay(Date.parse(a))},parisDay(Date.parse(b))).value,10);
  }
});
test('the finite encoding preserves all 53 bits and has strict shape and padding',()=>{
  const row=dayMaterial({since:1800,id:'offline'},442);
  const raw=packTrip(row),text=encodeTrip(raw);
  assert.equal(raw.length,138495);
  assert.deepEqual(expandTrip(decodeTrip(text),442),row);
  for(const invalid of [null,'',text.slice(1),'?'+text.slice(1),text.slice(0,-1)+'B']){
    assert.throws(()=>decodeTrip(invalid),/INVALID_RESERVE/);
  }
  const source={version:1,game:seedRules.game,build:seedRules.build,script:seedRules.script};
  const seed={...source,n:441,rows:[{}]},box={undergroundSeed:seed};
  const valid={...source,first:442,rows:[text]};
  for(const change of [{script:undefined},{script:'/bundle/app.other.js'},{game:'0.6.354'},{build:'94ea9c5723'},{first:443},{version:4},{extra:'private'},{rows:Array(70).fill(text)},{rows:['no']}]){
    attachReserve({undergroundReserve:{...valid,...change}},box);
    assert.equal(box.undergroundReserve,undefined);
  }
  attachReserve({undergroundReserve:valid},box);
  assert.deepEqual(box.undergroundReserve[0],raw);
  assert.equal(JSON.stringify(box),JSON.stringify({undergroundSeed:seed}));
});
test('arrival order must not change the plate list relative to a fresh export',()=>{
  const record=recordEvent(make(),{sent:1,plates:['steel','poison','electric','fire'],pending:[{}]},'send');
  assert.deepEqual(record.plates,['fire','electric','poison','steel']);
});
