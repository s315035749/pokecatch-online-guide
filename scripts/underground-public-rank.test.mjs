import test from 'node:test'
import assert from 'node:assert/strict'
import {reviewOpening} from '../docs/.vitepress/theme/utils/undergroundPublicRank.mjs'
import {goalFromMask,restore,scheduleId,selection} from '../docs/.vitepress/theme/utils/undergroundPublic.mjs'
import {tally} from '../docs/.vitepress/theme/utils/undergroundPublicPolicy.mjs'

const data={stepMs:2800,training:128,columns:[{},{},{}],revision:'clock-fixture'}
const minute=1440-1000*data.stepMs/60000
const steady=Array.from({length:32},(_,i)=>700+i*5)
const edge=steady.with(-1,999)
const col=(k,train,gem,candy=20,loan=0)=>({k,train,fit:[50,1,1,1,2,gem,candy],loan,trip:{fromFloor:150,error:.01}})
function plan(cols,ks,arm){
  const meter=tally(data,[2,1],minute,false)
  meter.record(ks.map(k=>cols[k]),0,1,0)
  meter.record([col(0,steady,.5)],1,1,2)
  return {...meter.result(),source:{arm}}
}
function candidates(cols){return [plan(cols,[0,2],'A'),plan(cols,[1,2],'C')]}
const review=(cols,goal=56,side=1,n=20)=>{
  const [free,own]=candidates(cols)
  return reviewOpening(free,[own,own],cols,data,minute,goalFromMask(goal),side,n)
}
const base=[col(0,edge,.401,20,1),col(1,steady,.4),col(2,steady,.3)]

test('near the last payable wave, resolve a marginal all-hit lead with an intact lower-risk candidate',()=>{
  const [free,own]=candidates(base)
  assert(free.paid.geodes[4]>own.paid.geodes[4]);assert(!free.laterPaid)
  for(const [mask,side] of [[16,0],[48,0],[56,1],[56,2]]){
    const {row,review:r}=review(base,mask,side)
    assert.deepEqual(row,own);assert.equal(r.decision,'safer');assert.equal(r.status,'unresolved')
    assert.equal(r.comparisons.length,1);const [paired]=r.comparisons
    assert.equal(paired.n,32);assert(paired.min>0);assert(paired.band>paired.rawLead)
    assert(paired.p>r.p);assert(r.scores[0]<free.paid.geodes[4]*r.p)
    assert(paired.scores.every((v,j)=>v>=r.scores[j]))
  }
  assert(review(base,56,1,100).review.comparisons[0].band>review(base,56,1,2).review.comparisons[0].band)
})

test('the review uses timing and trajectories, not a rule preferring the owner or a particular screen',()=>{
  const cols=base.map(c=>({...c,loan:1-c.loan,test:Array(32).fill(100000),paid:Array(7).fill(0)}))
  const [risk,safe]=candidates(cols)
  risk.source.arm='C';safe.source.arm='A'
  const {row,review:r}=reviewOpening(risk,[safe],cols,data,minute,goalFromMask(56),1,20)
  assert.equal(row,safe);assert.equal(r.decision,'safer')
  assert.equal(review(base.with(0,col(0,edge,.55,20,1))).review.decision,'original')
  assert.equal(review(base.with(0,col(0,edge,.401,30,1))).review.decision,'original')
  assert.equal(review(base.with(0,col(0,steady,.401,20,1))).review.decision,'original')
})

test('shared slots cancel in paired draws, identical openings and later receipts are left to the whole-day solver',()=>{
  const cols=base.with(0,col(0,steady,.4)),r=review(cols).review
  assert.equal(r.comparisons[0].se,0);assert.equal(r.status,'unresolved')
  const [a,b]=candidates(base)
  const inspect=(x,y)=>reviewOpening(x,[y],base,data,minute,goalFromMask(56),1,20)
  for(const [x,y] of [[a,{...b,firstKeys:a.firstKeys}],[{...a,laterPaid:true},b],[a,{...b,laterPaid:true}],
    [{...a,paid:{geodes:[0,0,0,0,0]}},b]])assert.deepEqual(inspect(x,y),{row:x})
  const meter=tally(data,[1,1],minute,false)
  meter.record([col(0,Array(32).fill(400),.3)],0,1,0)
  meter.record([col(1,Array(32).fill(599),.4)],1,1,1)
  assert.equal(meter.result().laterPaid,true)
})

test('a volatile common trip is priced once, and one late trip stops the entire wave',()=>{
  const fast=review(base).review
  const slow=review(base.with(2,col(2,edge,.3))).review
  assert(Math.abs(fast.p*fast.p-slow.p)<1e-12)
  assert(slow.scores[0]<fast.scores[0]);assert(slow.comparisons[0].p<1)
  const lost=base.with(2,col(2,Array(32).fill(1000),.3))
  assert.equal(review(lost).row.paid.geodes[4],0);assert(!review(lost).review)
})

test('only free four-bay supreme-family keys change, both identities preserve the saved start',()=>{
  const day='2030-07-04',screen='0,1,3,4'
  for(const mask of [16,48,56])for(const side of mask===16?[0]:[0,1,2]){
    const id=scheduleId(mask,side,'A',screen,minute)
    const own=scheduleId(mask,side,'C',screen,minute)
    assert(id.startsWith('p7:'));assert(own.startsWith('p6:'))
    for(const key of [id,own]){
      const record={day,id:key,wave:1,refreshes:[['lush','meteor','crystal','hideout']],done:false,sent:null,revision:data.revision}
      assert.equal(restore(data,record,day).id,key);assert.equal(selection(data,key).minute,minute)
      assert.equal(restore(data,{...record,id:key.replace(/^p[67]:/,key===id?'p6:':'p7:')},day),'mismatch')
    }
  }
  assert(scheduleId(56,1,'A','0,1,3',minute).startsWith('p3:'))
  assert(scheduleId(31,0,'A',screen,minute).startsWith('p2:'))
})
