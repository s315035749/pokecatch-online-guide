import {test} from 'node:test';
import assert from 'node:assert/strict';
import core from '../docs/.vitepress/data/core-lineups.json' with {type:'json'};
import ug from '../docs/.vitepress/data/underground-public.json' with {type:'json'};

test('nine starters, two fixed rosters and separate optional comparisons',()=>{
  const {initial,small,strong,starter,options}=core;
  assert.equal(initial.length,9);
  assert.equal(starter.catches.length,new Set(starter.catches.map(c=>c.id)).size);
  assert.equal(starter.catches.length+starter.stones,starter.score);
  assert.deepEqual([starter.score,starter.total],[281,371]);
  for(const c of starter.catches)assert(c.ids.every(i=>initial.includes(i)||i===c.loan));
  for(const p of [small,strong]){
    const legends=p.captures.map(r=>r.id);
    const owned=[...initial,...p.more,...legends,...p.other];
    assert.equal(legends.length,22);
    assert.equal(owned.length,p.count);
    assert.equal(new Set(owned).size,p.count);
    assert(core.all.every(i=>owned.includes(i)));
    assert.deepEqual(new Set(starter.hits),new Set(starter.catches.filter(r=>legends.includes(r.id)).map(r=>r.id)));
    for(const r of p.captures){
      assert(r.ids.every(i=>owned.includes(i)||i===r.loan));
      assert.equal(r.blue,r.ids.some(i=>p.more.includes(i)&&i!==r.loan));
      if(p.focus.includes(r.id))assert(r.n>=1000&&r.wins<=r.n);
    }
  }
  assert.deepEqual([small.count,strong.count],[39,41]);
  assert.equal(core.blue.length,17);
  for(const {before,after,mon} of core.blue){
    assert(small.more.includes(mon));
    assert.equal(after.loan,before.loan);
    const slot=after.ids.indexOf(mon);
    assert(initial.includes(before.ids[slot]));
    assert.deepEqual(before.ids.with(slot,mon),after.ids);
    assert(after.wins>before.wins&&before.n===after.n);
  }
  for(const r of options){
    assert(r.after.wins>r.before.wins&&r.before.n===r.after.n);
    assert.deepEqual(r.plus,r.swaps.map(x=>x.mon));
    assert(r.plus.every(id=>r.after.ids.includes(id)&&!small.more.includes(id)&&!core.all.includes(id)));
    assert(r.swaps.every(s=>s.wins<r.after.wins));
  }
});

test('the final roster and reward match the shipped Underground schedules',()=>{
  const days=Object.entries(ug.days).filter(([key])=>key.startsWith('growth/A/')).map(([,day])=>day);
  assert.equal(days.length,15);
  const seen=new Set();
  for(const d of days){
    assert.equal(d.trips.length,10);
    assert([8,9].includes(d.loans));
    const owned=d.trips.flatMap(k=>ug.trips[k].ids.filter((_,i)=>i!==ug.trips[k].guest));
    assert.equal(owned.length,new Set(owned).size);
    owned.forEach(id=>seen.add(id));
  }
  assert.deepEqual(new Set(core.all),seen);
  assert.equal(+((days.reduce((s,d)=>s+d.eq,0))/days.length).toFixed(2),core.eq);
});
