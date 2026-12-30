import test from 'node:test'
import assert from 'node:assert/strict'
import {createPublicRangeService} from '../docs/.vitepress/theme/utils/undergroundPublicRange.mjs'
import {weighted,product} from '../docs/.vitepress/theme/utils/undergroundPublicRangeOrder.mjs'
import {themeKeys,nextScreens,screenKey} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs'
import {goalFromMask,scheduleId,rewards,tripOf,publicDay} from '../docs/.vitepress/theme/utils/undergroundPublic.mjs'
import table from '../docs/.vitepress/data/underground-public.json' with {type:'json'}

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' vs '+b)
const screen=(...ids)=>ids.map(i=>themeKeys[i])
const bays=screen(0,1,2,3)
const compare=(a,v)=>['mean','p10','p50','p90'].forEach((k,i)=>close(a[k],v[i]))

// When the second wave retains two bays it has only 28 third screens.
// Sending four has 70. Half the second screens contain Ancient Cavern.
function fixture({arm='A',mask=56,side=1,opening=bays,shape,fast=false}={}){
  const data={columns:[],members:{},revision:'range-test',panels:[],stepMs:60000}
  const path=shape??[4,2,4],count=path.reduce((a,b)=>a+b)
  const id=scheduleId(mask,side,arm,screenKey(opening),0)
  const indexed=new Map()
  function action(t,at,value){
    const tag=[t,at,value].join('/')
    if(indexed.has(tag))return indexed.get(tag)
    const k=data.columns.length
    const ids=[at*3+1,at*3+2,arm==='A'?73761:at*3+3]
    for(const n of ids)data.members[n]={uid:'S:'+n}
    data.panels.push([Array(32).fill(1),Array(32).fill(15+at)])
    data.columns.push({theme:t,ids,guest:arm==='A'?2:null,panel:k,minutes:15+at,
      shards:value,candy:20-value,geodes:[1,2,3,(20-value)*.5,value/10],fit:Array(7).fill(100)})
    indexed.set(tag,k);return k
  }
  function solution(easy){
    const nodes={},byWave=path.map(()=>({})),branches={opening,paths:0,nodes}
    function visit(visible,depth,ord,prefix,extra){
      const n=shape?shape[depth]:depth===0?4:depth===2?count-ord:easy?4:visible.includes('ancient')?2:4
      const sent=visible.slice(0,n)
      const trips=sent.map((t,j)=>action(t,ord+j,depth<2||shape?1:extra))
      const key=screenKey(visible)
      nodes[prefix]={trips}
      if(fast)byWave[depth][key]=nodes[prefix]
      if(ord+n===count){branches.paths++;return}
      for(const s of nextScreens(visible,sent)){
        const amp=depth===1&&n===4?(visible.includes('galleries')?10:20):0
        visit(s,depth+1,ord+n,(prefix?prefix+'/':'')+screenKey(s),amp)
      }
    }
    visit(opening,0,0,'',0)
    if(fast){branches.byWave=byWave;branches.nodes={'':nodes['']}}
    return {id,branches,count,missing:10-count,shape,waves:path.map(()=>0),minute:0,
      runs:512,timeSamples:32,status:count===10?'complete':'partial'}
  }
  const day=solution(false)
  day.easy=solution(true)
  const service=createPublicRangeService(data)
  const ticket=service.bind(day)
  const ask=(options={})=>service.request({ticket,variant:'income',bays:opening,...options})
  return {data,day,service,ticket,ask}
}

test('variable dispatch probabilities give 35 screens of each type, not uniform leaf mass',async()=>{
  const {ask}=fixture()
  const r=await ask()
  assert.equal(r.paths,35*28+35*70)
  // 35 second screens retain two. Of the 35 sending four, 20 show Galleries.
  compare(r.total.full.shards,[.5*6+(20*28+15*48)/70,6,6,48])
  assert.equal(r.total.loans.mean,10)
  assert.equal(r.total.paid,r.total.full)
  assert.equal(r.total,r.remaining)
  assert.equal(r.left,10)
  assert.equal(r.status,'complete')
  const lines=rewards(goalFromMask(56),{shards:r.total.paid.shards.mean,
    geodes:r.total.paid.geodes.map(v=>v.mean),candy:r.total.paid.candy.mean})
  const a=r.total.paid
  close(a.legendary.withExchange.mean,lines[1].n)
  close(a.legendary.credit.mean,lines[1].credit)
  close(a.legendary.direct.mean+a.legendary.credit.mean,lines[1].n)
  assert.equal(a.supreme,a.geodes[4])
  for(const [i,t] of a.targets.entries())close(t.n.mean,lines[i].n)
  // Opposing rewards: adding their respective high percentiles invents a route.
  assert.ok(a.shards.p90+a.candy.p90>200)
})

test('condition on earlier observations even when the current bays coincide; support partial refreshes',async()=>{
  const {ask}=fixture()
  const first=screen(5,6,7,8),second=screen(7,8,9,10)
  const a=await ask({refreshes:[first,bays]})
  const b=await ask({refreshes:[second,bays]})
  assert.equal(a.paths,1);assert.equal(a.collected,8)
  compare(a.total.paid.shards,[28,28,28,28])
  compare(a.remaining.paid.shards,[20,20,20,20])
  compare(b.remaining.paid.shards,[40,40,40,40])
  assert.equal(b.hit,false)
  const done=await ask({refreshes:[first,bays],done:true})
  assert.equal(done.collected,10);assert.equal(done.left,0)
  compare(done.remaining.full.candy,[0,0,0,0])
  compare(done.total.paid.shards,[28,28,28,28])
  const part=await ask({refreshes:[['ancient','','','']]})
  assert.equal(part.paths,35*28)
  assert.equal(part.collected,4)
  compare(part.remaining.full.shards,[2,2,2,2])
  compare(part.total.full.shards,[6,6,6,6])
  const waiting=await ask({refreshes:[['','','','']]})
  compare(waiting.remaining.full.shards,[.5*6+(20*28+15*48)/70-4,2,2,44])
  assert.equal((await ask({refreshes:[screen(4,5,6,7),screen(1,2,7,6)]})).reason,'invalid-observation')
  assert.equal((await ask({done:true})).reason,'invalid-observation')
})

test('same id cannot mix easy, income, bay order, a new policy, or another revision',async()=>{
  const {ask,service,day,ticket,data}=fixture()
  const a=await ask()
  assert.equal(a.hit,false)
  assert.equal((await ask({requestId:'next'})).requestId,'next')
  assert.equal((await ask()).hit,true)
  const b=await ask({variant:'easy'})
  assert.equal(b.hit,false);assert.equal(b.paths,4900)
  assert.notEqual(b.total.paid.shards.mean,a.total.paid.shards.mean)
  assert.equal((await ask({bays:bays.toReversed()})).hit,false)
  assert.equal((await ask({bays:screen(0,1,2,6)})).status,'unavailable')
  const pending=ask()
  const fresh=service.bind(day)
  assert.notEqual(ticket,fresh)
  assert.equal((await pending).reason,'stale-plan')
  assert.equal((await ask({ticket:fresh})).hit,false)
  data.revision='new'
  assert.equal((await ask({ticket:fresh})).reason,'stale-plan')
  assert.equal(service.bind(undefined),null)
  assert.equal((await ask()).reason,'no-plan')
  assert.equal(service.bind({...day,minute:480}),null)
  service.clear()
})

test('an unreachable leaf or repeated owned UID is rejected without reweighting valid survivors',async()=>{
  const missing=fixture()
  delete missing.day.branches.nodes['4,5,6,7']
  assert.equal((await missing.ask()).reason,'incomplete-route')
  const repeated=fixture()
  const k=repeated.day.branches.nodes['4,5,6,7'].trips[0]
  repeated.data.columns[k].ids[0]=1
  assert.equal((await repeated.ask()).reason,'repeated-owner-uid')
  const invalid=fixture({arm:'C'})
  invalid.data.columns[0].guest=2
  assert.equal((await invalid.ask()).reason,'ineligible-column')
})

test('ten positions of one guest template are ten friends and distinct from owned slots',async()=>{
  const {data,day,ask}=fixture()
  const ids=['','5,6,7,8','5,6,7,8/0,1,2,3'].flatMap(p=>day.branches.nodes[p].trips)
  const trips=ids.map((k,i)=>tripOf(data,k,i))
  assert.equal(new Set(trips.map(t=>t.loan.owner)).size,10)
  assert.equal(new Set(trips.map(t=>t.loan.uid)).size,10)
  assert.ok(trips.every(t=>t.loan.points===80&&t.loan.template===73761))
  assert.equal((await ask()).total.loans.mean,10)
  const owned=fixture({arm:'C'})
  assert.equal((await owned.ask()).total.loans.mean,0)
})

test('held clock lanes use policy ordinal and wave maximum; the exact 24h boundary loses a whole wave',async()=>{
  const {data,ask}=fixture({shape:[2,1]})
  for(const col of data.columns){
    const ord=(col.ids[0]-1)/3
    data.panels[col.panel][1]=Array.from({length:32},(_,i)=>ord<2?(i%2===0?719:600):(i%2===0?721:720))
  }
  const r=await ask({bays:bays.toReversed()})
  assert.equal(r.count,3);assert.equal(r.missing,7);assert.equal(r.status,'partial')
  compare(r.total.full.shards,[3,3,3,3])
  compare(r.total.minutes,[1439.5,1439.5,1439.5,1439.5])
  compare(r.total.paid.shards,[2.5,2.5,2.5,2.5])
  assert.equal(r.late,.5)
  const remaining=await ask({refreshes:[screen(4,5,2,3)]})
  compare(remaining.remaining.paid.shards,[.5,.5,.5,.5])
  compare(remaining.remaining.minutes,[720.5,720.5,720.5,720.5])
})

test('compact histories agree with explicit routes and do not extrapolate a short plan',async()=>{
  const args={shape:[1,1,1,1],opening:screen(0,1),arm:'C',mask:31,side:0}
  const full=fixture(args),compact=fixture({...args,fast:true})
  for(const refreshes of [[],[screen(5,1)]]){
    const x=await full.ask({refreshes}),y=await compact.ask({refreshes})
    assert.equal(y.method,'screen-products')
    assert.equal(y.count,4)
    assert.equal(y.paths,x.paths)
    compare(y.total.paid.eq,Object.values(x.total.paid.eq))
    compare(y.remaining.paid.eq,Object.values(x.remaining.paid.eq))
    compare(y.total.minutes,Object.values(x.total.minutes))
    assert.equal(y.total.paid.legendary.withExchange,null)
    assert.equal(y.total.paid.targets[0].tier,'eq')
  }
  const risky=fixture({...args,fast:true})
  risky.data.stepMs=6000000
  assert.equal((await risky.ask()).reason,'compact-clock-overlap')
})

test('weighted selection and the two-sided compact sum both match a sorted multiset at ties',()=>{
  for(let i=1;i<=80;i++){
    const a=Array.from({length:i},(_,k)=>(i*k*37+k*k)%13)
    const b=Array.from({length:i%8+1},(_,k)=>k*1.1%9)
    const all=a.flatMap(x=>b.map(y=>x+y)).sort((l,r)=>l-r)
    const expected=[all.reduce((s,v)=>s+v,0)/all.length,...[1,5,9].map(p=>all[Math.ceil(p*all.length/10)-1])]
    const groups=[{starts:a.map(x=>[x]),ends:b.map(y=>[y])}]
    compare(product(groups,all.length)(0),expected)
    const hist=new Map()
    for(const v of all)hist.set(v,(hist.get(v)??0)+1)
    const entries=Array.from(hist,([v,times])=>({values:[v],times,den:all.length}))
    compare(weighted(entries)(0),expected)
  }
})

test('an actual published four-bay day keeps both reward means, clocks and the two physical modes',async()=>{
  const opening=screen(11,2,5,8)
  const day=publicDay(table,31,'A',opening,0,0)
  const service=createPublicRangeService(table)
  const ticket=service.bind(day)
  for(const [variant,plan] of [['income',day],['easy',day.easy]]){
    const r=await service.request({ticket,variant,bays:opening})
    assert.equal(r.count,10);assert.equal(r.paths,plan.branches.paths)
    close(r.total.paid.eq.mean,rewards(goalFromMask(31),plan.paid)[0].n)
    close(r.total.full.eq.mean,plan.eq)
    close(r.total.loans.mean,plan.loans)
    close(r.total.minutes.mean,plan.waves.reduce((s,v)=>s+v))
    close(r.late,plan.late)
  }
})

test('an empty selection and browser main thread cannot start a distribution',async()=>{
  const service=createPublicRangeService(table)
  assert.equal(service.bind(publicDay(table,0,'A',bays,0,0)),null)
  assert.equal((await service.request({ticket:null,variant:'easy',bays})).reason,'no-plan')
  const saved=globalThis.document
  try{
    globalThis.document={}
    assert.throws(()=>createPublicRangeService(table),/REQUIRES_WORKER/)
  }finally{
    if(saved===undefined)delete globalThis.document
    else globalThis.document=saved
  }
})

test('every nonempty target respects the exact rewards order and one exchange budget',async()=>{
  for(let mask=1;mask<64;mask++){
    const {data,ask}=fixture({shape:[1],mask,side:0})
    const r=await ask()
    const goal=goalFromMask(mask)
    const original=rewards(goal,data.columns[0])
    const values=r.total.paid
    assert.deepEqual(values.targets.map(x=>x.tier),original.map(x=>x.tier))
    assert(values.targets.filter(x=>x.credit.mean>0).length<=1)
    for(const [i,t] of original.entries()){
      compare(values.targets[i].n,Array(4).fill(t.n))
      compare(values.targets[i].credit,Array(4).fill(t.credit))
    }
    const legendary=original.find(t=>t.tier===3)
    assert.equal(values.legendary.withExchange?.mean??null,legendary?.n??null)
    assert.equal(values.legendary.credit?.mean??null,legendary?.credit??null)
    assert.equal(values.supreme.mean,data.columns[0].geodes[4])
    if(goal.stones.length===5)assert.equal(values.eq.mean,original[0].n)
  }
})

test('a later dropped wave cannot retroactively change a collected reward or hide in a partial quote',async()=>{
  const {ask,data}=fixture({shape:[1,1,1]})
  for(const c of data.columns)data.panels[c.panel][1].fill(480)
  const r=await ask()
  assert.equal(r.late,1)
  close(r.total.paid.shards.mean,2)
  const refreshes=[screen(7,1,2,3),screen(7,4,2,3)]
  const later=await ask({refreshes})
  assert.equal(later.collected,2)
  assert.equal(later.left,1)
  compare(later.remaining.paid.shards,[0,0,0,0])
  compare(later.remaining.full.shards,[1,1,1,1])
  compare(later.remaining.minutes,[480,480,480,480])
})
