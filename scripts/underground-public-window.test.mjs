import test from 'node:test'
import assert from 'node:assert/strict'
import data from '../docs/.vitepress/data/underground-public.json' with {type:'json'}
import {publicDay,clock,timing,restore,selection,scheduleId} from '../docs/.vitepress/theme/utils/undergroundPublic.mjs'
import {tally} from '../docs/.vitepress/theme/utils/undergroundPublicPolicy.mjs'

const screen='0,1,3,4',minute=1310
const fixture={columns:[{},{}],stepMs:2800}
const one=[0,0,0,0,0,1,0]
const column=(k,ticks)=>({k,train:ticks,test:ticks,loan:0,fit:one,paid:one})
const fixed=(ticks,k=0)=>column(k,Array(32).fill(ticks))

test('at midnight the whole last wave misses the cut, including an exact fractional-minute tie',()=>{
  const summer=clock(Date.parse('2030-07-04T20:00:18Z'))
  const winter=clock(Date.parse('2030-01-04T21:00:18Z'))
  assert.equal(summer.minute,1320.3);assert.equal(winter.minute,summer.minute)
  // 2,565 ticks of 2.8 s end at local midnight. Minutes alone lose the tie.
  for(const held of [true,false])for(const delta of [-1,0,1]){
    const meter=tally(fixture,[1,1],summer.minute+delta/60000,held)
    meter.record([fixed(1200)],0,1,0)
    meter.record([fixed(1365,1)],1,1,1)
    const totals=meter.result()
    assert.equal(totals.geodes[4],2)
    assert.equal(totals.paid.geodes[4],delta<0?2:1)
    assert.equal(totals.late,Number(delta>=0))
  }
})

test('the timetable and exact dispatch ticks agree after three waves and a delayed return',()=>{
  const waves=[1501,1513,2986].map(t=>t*2800/60000)
  for(const delta of [-1,0,1]){
    const at=1160+delta/60000
    const result=timing(waves,0,at)
    assert.equal(result.overnight,delta>=0)
    assert.equal(Math.round(result.times[2].end*60000),86400000+delta)
  }
  const late=timing([45,90,30],1,1315,1410)
  assert.equal(late.times[2].at,1410);assert(late.overnight)
})

test('joint collection depends on the slowest trip per draw, not mean minutes or the product used for nomination',()=>{
  const ticks=Array.from({length:32},(_,i)=>i<16?1000:3000)
  for(const overlap of [true,false]){
    const second=ticks.map((_,j)=>ticks[(j-7+(overlap?0:16))&31])
    const meter=tally(fixture,[2],minute,false)
    meter.record([column(0,ticks),column(1,second)],0,1,0)
    const row=meter.result()
    assert.equal(row.paid.geodes[4],overlap?1:0)
    assert.equal(row.late,overlap ? .5 : 1)
  }
})

test('an unstarted plan uses its actual start. A saved prefix cannot pick up a different policy',()=>{
  const day='2030-07-04',id=scheduleId(56,1,'A',screen,minute)
  const record={day,revision:data.revision,id,wave:1,sent:null,refreshes:[['crystal','frozen','meteor','lush']],done:false}
  assert.equal(selection(data,id).minute,minute)
  assert.notEqual(id,scheduleId(56,1,'A',screen,minute+5))
  assert.equal(restore(data,record,day).id,id)
  assert(id.startsWith('p7:'))
  for(const old of ['p5:','p6:'])assert.equal(restore(data,{...record,id:id.replace('p7:',old)},day),'mismatch')
  assert.equal(restore(data,record,'2030-07-05'),'expired')
})

test('late openings add whole policies to both arms. Display-only changes cannot influence nominations or the choice',()=>{
  const altered={...data,panels:data.panels.map(([train])=>[train,Array(32).fill(100000)]),
    columns:data.columns.map(c=>({...c,shards:0,candy:0,geodes:[0,0,0,0,0]}))}
  const select=(d,arm)=>publicDay(d,56,arm,screen,1,minute)
  const free=select(data,'A'),owned=select(data,'C')
  assert.deepEqual(free.compared.filter(c=>c.arm==='C'),owned.compared)
  for(const [arm,p] of [['A',free],['C',owned]]){
    const changed=select(altered,arm)
    assert.deepEqual(changed.compared,p.compared)
    assert.equal(p.branches,select(data,arm).branches)
    const names=p.compared.filter(r=>r.source.policy==='deadline'&&r.arm===arm).map(r=>r.source.rhythm)
    assert(names.includes('442'));assert(names.some(x=>x[0]!=='4'))
    assert(p.compared.some(r=>r.source.policy==='refresh'))
    assert(p.compared.some(r=>r.source.rhythm==='2332'))
    assert.equal(p.easy.shape.join(''),'442');assert.equal(p.easy.branches.paths,4900)
    for(const [day,other] of [[p,changed],[p.easy,changed.easy]]){
      assert.deepEqual(day.branches.nodes,other.branches.nodes)
      assert.deepEqual(day.fitPaid,other.fitPaid);assert.equal(other.paid.geodes[4],0)
      assert.equal(day.count,10);assert.equal(day.missing,0)
      if(arm==='C')assert.equal(day.loans,0)
      const eligible=p.compared.filter(c=>day===p||c.source.rhythm==='442')
      assert(eligible.some(c=>c.source===day.source&&c.fitPaid===day.fitPaid))
      assert(day.fitPaid.geodes[4]>Math.max(...eligible.filter(c=>c.source.policy!=='deadline').map(c=>c.fitPaid.geodes[4])))
    }
  }
})
