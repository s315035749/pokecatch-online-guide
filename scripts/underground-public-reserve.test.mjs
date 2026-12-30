import assert from 'node:assert/strict'
import test from 'node:test'
import data from '../docs/.vitepress/data/underground-public.json' with {type:'json'}
import {caves,publicDay,rewards,goalFromMask,scheduleId,restore} from '../docs/.vitepress/theme/utils/undergroundPublic.mjs'
import {stoneWinner,prepare,reserveExtras} from '../docs/.vitepress/theme/utils/undergroundPublicPolicy.mjs'
import {extraLane,loadPlans,compactReport} from '../docs/.vitepress/theme/utils/undergroundPublicResponse.mjs'

const screen='0,1,3,4',bays=screen.split(',').map(i=>caves[i])
const stone=goalFromMask(24),mixed=goalFromMask(56)
const vector=loot=>[...rewards(stone,loot).map(x=>x.n),loot.candy]
const round=arr=>arr.map(x=>+x.toFixed(6))

test('stone priority uses the pure stone ranking even inside both uncertainty bands',()=>{
  const row=(s,l,c)=>({scores:[s,l],candyScore:c,exposure:new Map([[c,[.01,.1]]])})
  const before=row(4,45,200),after=row(3.999,44.99,240)
  for(const pool of [[before,after],[after,before]])assert.equal(stoneWinner(pool,mixed),before)
  for(const contender of [row(3.999,45,240),row(4,44.99,240),row(4.001,44.99,240)]){
    assert.equal(stoneWinner([before,contender],mixed),stoneWinner([before,contender],stone))
  }
  assert.equal(stoneWinner([before,row(3.5,46,240)],mixed),before)
  assert.equal(stoneWinner([before,row(4,44,240)],mixed),before)
})

test('changed decisions reject old dispatches instead of replaying a prefix on a new tree',()=>{
  for(const arm of ['A','C']){
    const previous=arm==='A'?'p7:':'p6:'
    for(const [mask,side] of [[24,0],[56,1]]){
      const id=scheduleId(mask,side,arm,screen,0)
      const day='elapsed-1440-v1',record={day,id,revision:data.revision,wave:0,refreshes:[],sent:null,done:false}
      const revision=mask===56?'p9:':'p8:'
      assert.ok(id.startsWith(revision))
      assert.equal(restore(data,record,day).id,id)
      assert.equal(restore(data,{...record,id:id.replace(revision,previous)},day),'mismatch')
      if(mask===56)assert.equal(restore(data,{...record,id:id.replace(revision,'p8:')},day),'mismatch')
      assert.ok(scheduleId(mask,side,arm,screen,480).startsWith(previous))
    }
    for(const [mask,side] of [[16,0],[48,1],[56,0],[56,2]])assert.ok(scheduleId(mask,side,arm,screen,0).startsWith(previous))
  }
})

test('keep every original nomination, plus four adaptive first waves and a separate full-wave search per arm',()=>{
  const own=publicDay(data,24,'C',screen,0,0)
  for(const arm of ['C','A']){
    const pure=publicDay(data,24,arm,screen,0,0)
    const bonus=publicDay(data,56,arm,screen,1,0)
    assert.deepEqual(pure.compared,bonus.compared)
    assert.deepEqual(pure.compared.filter(x=>x.arm==='C'),own.compared)
    for(const mode of arm==='C'?['C']:['C','A']){
      const pool=pure.compared.filter(x=>x.arm===mode)
      assert.equal(pool.filter(x=>x.source.policy!=='reserve').length,138)
      const rows=pool.filter(x=>x.source.policy==='reserve')
      assert.deepEqual(rows.map(x=>[x.source.rhythm,x.source.first]),[['flex',1],['flex',2],['flex',3],['flex',4],['442',4]])
      assert(rows.every(r=>r.late===0&&r.paths>0))
    }
    for(const plan of [pure,pure.easy,bonus,bonus.easy]){
      const [s,l]=vector(plan.fitPaid)
      assert.equal(plan.count,10)
      const eligible=plan.shape?pure.compared.filter(c=>c.source.rhythm==='442'):pure.compared
      assert(!eligible.some(r=>{const [a,b]=vector(r.fitPaid);return a>s&&b>l}))
    }
  }
  const free=publicDay(data,24,'A',screen,0,0)
  assert.deepEqual(free.branches.nodes[''].trips,[54,157,459])
  assert.equal(free.branches.paths,124460)
  assert.deepEqual(round(vector(free.fitPaid)),[4.211047,44.934503,221.871815])
  // Earlier incumbent looks better in the report. It cannot overrule training.
  assert.deepEqual(round(vector(free.paid)),[4.193356,44.775468,221.093023])
  assert.equal(free.easy.branches.paths,4900)
  assert.equal(own.loans,0)
})

test('a new series of held clocks cannot enter proposal generation, and a training overrun disables the shortcut',()=>{
  const st=prepare(data)
  // The prepared supply only reads training data. Poison the reporting
  // arrays without trapping the shallow copy of their references.
  for(const c of st.cols)for(const key of ['test','paid']){
    Object.defineProperty(c,key,{value:new Proxy([],{get(){assert.fail('report read')}})})
  }
  const rows=reserveExtras(data,st,bays,'A')
  assert.deepEqual(round(rows.map(r=>vector(r.row.paid)[0])),[4.173736,4.20945,4.211047,4.177258,4.166868])
  const boundary=prepare({...data,stepMs:1,panels:data.panels.map(([t,h])=>[t.map(()=>21600000),h])})
  assert(!boundary.fourWavesFit)
  assert.deepEqual(reserveExtras(data,boundary,bays,'C'),[])
})

test('supreme alone can upgrade the same live lanes on demand exactly once, with no mixed result leakage',async t=>{
  const seen=[]
  const ports=['C','A'].map(mode=>{
    const {port1,port2}=new MessageChannel()
    t.after(()=>{port1.close();port2.close()})
    extraLane(data,screen,mode,port1)
    port1.on('message',id=>seen.push(mode+'/'+id))
    return port2
  })
  const read=await loadPlans(data,{screen,mask:16},ports)
  const start=(await read({mask:16,arm:'A',side:0})).A0
  assert(!seen.some(k=>k.endsWith('reserve')))
  assert.notEqual(start.source.policy,'reserve')
  for(const mask of [24,56,24]){
    const side=mask===24?0:1
    const result=(await read({mask,arm:'A',side}))['A'+side]
    const {easy,...day}=publicDay(data,mask,'A',screen,side,0)
    assert.deepEqual(result,{...compactReport(day),easy:compactReport(easy)})
  }
  assert.equal(seen.filter(k=>k.endsWith('reserve')).length,2)
  assert.equal(new Set(seen).size,seen.length)
  assert.equal((await read({mask:16,arm:'A',side:0})).A0,start)
})

test('one exact dispatch tree can serve either stone-first opening without sharing tickets or observed ranges',async t=>{
  const posted=[]
  globalThis.self={postMessage:r=>posted.push(r)}
  t.after(()=>{delete globalThis.self})
  await import('../docs/.vitepress/theme/utils/undergroundPublic.worker.mjs?dual')
  const ports=['C','A'].map(mode=>{
    const {port1,port2}=new MessageChannel()
    t.after(()=>{port1.close();port2.close()})
    extraLane(data,screen,mode,port1)
    return port2
  })
  let serial=0
  async function request(mask,arm,variant,refreshes=[]){
    const side=mask===24?0:1
    await self.onmessage({data:{id:++serial,mask,arm,side,screen},ports})
    const row=posted.shift().choices[arm+side]
    await self.onmessage({data:{type:'range',requestId:++serial,planId:row.id,variant,bays,refreshes,done:false}})
    const reply=posted.shift()
    assert.equal(reply.planId,row.id)
    assert.equal(reply.answer.status,'complete',reply.answer.reason)
    return reply.answer
  }
  for(const arm of ['A','C'])for(const variant of ['income','easy']){
    const [from,to]=arm==='A'?[24,56]:[56,24]
    const first=await request(from,arm,variant),other=await request(to,arm,variant)
    assert(!first.hit)
    assert(other.hit)
    assert.notEqual(first.ticket,other.ticket)
    const [pure,mix]=from===24?[first,other]:[other,first]
    for(const report of ['total','remaining'])for(const field of ['full','paid']){
      const a=pure[report][field],b=mix[report][field]
      assert.deepEqual(a.targets.map(v=>v.tier),[4,3])
      assert.deepEqual(b.targets.map(v=>v.tier),[4,3,'candy'])
      assert.deepEqual(b.targets[2].n,a.candy)
      assert.deepEqual({...b,targets:b.targets.slice(0,2)},a)
    }
  }
  // The unsent dark cave stays in the third physical slot of sorted bays.
  const next=[['crystal','galleries','dark','lush']]
  assert(!(await request(56,'A','income',next)).hit)
  assert(!(await request(24,'A','income',next)).hit)
})
