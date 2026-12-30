import test from 'node:test'
import assert from 'node:assert/strict'
import {createPublicRangeService} from '../docs/.vitepress/theme/utils/undergroundPublicRange.mjs'
import {nextScreens, screenKey, themeKeys} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs'
import {scheduleId} from '../docs/.vitepress/theme/utils/undergroundPublic.mjs'
import published from '../docs/.vitepress/data/underground-public.json' with {type:'json'}
import panels from '../docs/.vitepress/data/underground-floor-ranges.json' with {type:'json'}

const opening=themeKeys.slice(0,4)
const id=scheduleId(24,0,'C',screenKey(opening),0)
const high=['ancient',...opening.slice(1)]
const low=['galleries',...opening.slice(1)]
const expected=(count,mean,p10=mean,p90=mean,estimated=false)=>({count,mean,p10,p90,estimated})

// The jackpot screen (1/8) sends one team, then sees 8 completions.
// The other seven each send two, then see 28 completions.
// All routes start at F100. Four trips yield a mean of F175 or F100.
function sample({short=false,compact=false,split=false}={}){
  const data={members:{},columns:[],panels:[],revision:'manual',stepMs:60000}
  const archive={byTrip:{},revision:'manual'}
  const add=(theme,ordinal,floor)=>{
    const ids=[1,2,3].map(k=>ordinal*3+k)
    for(const k of ids)data.members[k]={uid:'S:'+k}
    const k=data.columns.length
    data.panels.push([Array(32).fill(1),Array(32).fill(10)])
    data.columns.push({ids,theme,guest:null,fromFloor:100,floor:floor-1,panel:k,minutes:10,fit:Array(7).fill(1),
      geodes:[1,2,3,4,5],candy:7,shards:1})
    archive.byTrip[k]={min:floor-1,counts:[1]}
    return k
  }
  const count=short?1:4
  const graph=(easy)=>{
    const nodes={},byWave=[{},{},{}]
    let paths=0
    function expand(bays,key,level,at,lucky){
      const win=level===1?!easy&&bays.includes('ancient'):lucky
      const n=level===0?1:level===2?4-at:win?(split?3:1):2
      const chosen=bays.slice(0,n)
      const trips=chosen.map((t,i)=>add(t,at+i,win?200:100))
      nodes[key]={trips}
      byWave[level][screenKey(bays)]=nodes[key]
      if(at+n===count){paths++;return}
      for(const s of nextScreens(bays,chosen))expand(s,(key?key+'/':'')+screenKey(s),level+1,at+n,win)
    }
    expand(opening,'',0,0,false)
    return {id,count,minute:0,runs:1,timeSamples:32,missing:10-count,status:'partial',
      waves:short?[10]:[10,10,10],shape:easy?[1,2,1]:null,shapes:split?{'13':1/8,'121':7/8}:null,
      branches:{nodes,paths,opening,...(easy&&compact?{byWave}:{})}}
  }
  const day={...graph(false),easy:graph(true)}
  function bind(){
    const service=createPublicRangeService(data,undefined,archive)
    const ticket=service.bind(day)
    return query=>service.request({ticket,bays:opening,variant:'income',...query})
  }
  return {data,day,archive,bind}
}

test('daily mean uses refresh odds, actual trips and one expectation per trip',async()=>{
  const {bind}=sample()
  const ask=bind()
  const r=await ask()
  assert.equal(r.paths,8+7*28)
  assert.deepEqual(r.total.depth,expected(4,109.375,100,175))
  assert.equal(r.remaining,r.total)
  assert.deepEqual((await ask({variant:'easy'})).total.depth,expected(4,100))
  assert.equal((await ask()).hit,true)
  assert.deepEqual((await ask({refreshes:[['',...opening.slice(1)]]})).remaining.depth,expected(3,112.5,100,200))
  const observed=await ask({refreshes:[high]})
  assert.deepEqual(observed.total.depth,expected(4,175))
  assert.deepEqual(observed.remaining.depth,expected(3,200))
  assert.deepEqual((await ask({refreshes:[low]})).remaining.depth,expected(3,100))
  // Wave two dispatches Volcanic from bay 2. Ancient stays in bay 1.
  const refreshes=[high,['ancient','flooded','crystal','dark']]
  assert.equal((await ask({refreshes:[high,opening]})).reason,'invalid-observation')
  const last=await ask({refreshes})
  assert.equal(last.paths,1)
  assert.deepEqual(last.remaining.depth,expected(2,200))
  const done=await ask({refreshes,done:true})
  assert.equal(done.remaining.depth,null)
  assert.deepEqual(done.total.depth,expected(4,175))
})

test('shorter declared branch keeps its own probability even when it has only one terminal leaf',async()=>{
  const {bind}=sample({split:true})
  const r=await bind()()
  assert.equal(r.paths,1+7*28)
  assert.deepEqual(r.total.depth,expected(4,109.375,100,175))
})

test('first-floor loss, successful stops and cap are mapped before taking the mean',async()=>{
  const {data,archive,bind}=sample({short:true})
  const trip=data.columns[0]
  const check=async n=>assert.deepEqual((await bind()()).total.depth,expected(1,n))
  await check(100)
  trip.fromFloor=150
  trip.floor=149
  archive.byTrip[0]={min:149,counts:[1]}
  await check(150)
  trip.toFloor=180
  archive.byTrip[0]={min:178,counts:[1,3,4]}
  await check(179.875)
  delete trip.toFloor
  archive.byTrip[0]={min:998,counts:[1,2,5]}
  await check(999.875)
  trip.distribution={min:149,counts:[1,0,1]}
  await check(151)
  delete trip.distribution
  delete archive.byTrip[0]
  trip.terminal={149:1,154:2}
  await check(460/3)
})

test('legacy cleared means are labelled, absent evidence never creates a floor, including a missing prefix',async()=>{
  const {data,archive,bind,day}=sample()
  archive.revision='different'
  data.columns[0].floor=107
  const estimated=await bind()({refreshes:[low]})
  assert.deepEqual(estimated.total.depth,expected(4,102,102,102,true))
  assert.deepEqual(estimated.remaining.depth,expected(3,100,100,100,true))
  archive.revision=data.revision
  delete archive.byTrip[0]
  delete data.columns[0].floor
  const missing=await bind()({refreshes:[high]})
  assert.equal(missing.total.depth,null)
  assert.deepEqual(missing.remaining.depth,expected(3,200))
  assert.equal(missing.total.full.shards.mean,4)
  // One missing future path must not be silently discarded.
  const [k]=day.branches.nodes[screenKey(high)].trips
  delete archive.byTrip[k]
  delete data.columns[k].floor
  const ask=bind()
  assert.equal((await ask({refreshes:[['',...opening.slice(1)]]})).remaining.depth,null)
  assert.deepEqual((await ask({refreshes:[low]})).remaining.depth,expected(3,100))
})

test('compressed histories use the same quantity and the same remaining denominator',async()=>{
  const {bind,day,archive}=sample({compact:true})
  archive.byTrip[day.easy.branches.nodes[''].trips[0]]={min:179,counts:[1]}
  const r=await bind()({variant:'easy',refreshes:[low]})
  assert.equal(r.method,'screen-products')
  assert.equal(r.paths,28)
  assert.deepEqual(r.total.depth,expected(4,120))
  assert.deepEqual(r.remaining.depth,expected(3,100))
})

test('identical last screens retain their original prefix, bays and dispatch identities',async()=>{
  const {bind,day,archive}=sample()
  const other=['lush',...opening.slice(1)]
  const last=['galleries','lush','flooded','dark']
  const key=screenKey(low)+'/'+screenKey(last)
  const [k]=day.branches.nodes[key].trips
  archive.byTrip[k]={min:339,counts:[1]}
  const ask=bind()
  const a=await ask({refreshes:[low,last]})
  const b=await ask({refreshes:[other,['lush','galleries','flooded','dark']]})
  assert.deepEqual(a.remaining.depth,expected(1,340))
  assert.deepEqual(a.total.depth,expected(4,160))
  assert.deepEqual(b.remaining.depth,expected(1,100))
  assert.equal(b.hit,false)
  assert.equal((await ask({refreshes:[low,last]})).hit,true)
})

test('the real coordinator returns two chosen card depths, never a peer after collection',async t=>{
  const replies=[]
  globalThis.self={postMessage:r=>replies.push(r)}
  t.after(()=>{delete globalThis.self})
  await import('../docs/.vitepress/theme/utils/undergroundPublic.worker.mjs?depth')
  const bays=['volcanic','dark','flooded','ancient']
  const planId=scheduleId(24,0,'A',screenKey(bays),0)
  const plan=k=>({id:planId,count:1,missing:9,minute:0,waves:[1],status:'partial',
    runs:512,timeSamples:32,branches:{opening:bays,paths:1,nodes:{'':{trips:[k]}}}})
  const a=published.columns.findIndex(c=>c.guest!==null&&bays.includes(c.theme))
  const b=published.columns.findIndex(c=>c.guest===null&&bays.includes(c.theme)&&c.floor!==published.columns[a].floor)
  const pair={...plan(a),easy:plan(b)}
  const direct=k=>{
    const {min,counts}=panels.byTrip[k]
    return counts.reduce((a,n,i)=>a+n*Math.min(1000,min+i+1),0)/published.held
  }
  let serial=0
  async function ask(query){
    const job={type:'range',requestId:++serial,variant:'income',planId,bays,compare:true,...query}
    await self.onmessage({data:job})
    const r=replies.shift()
    assert.deepEqual([r.variant,r.requestId,r.planId,r.revision],[job.variant,serial,job.planId,published.revision])
    return r.answer
  }
  const initial=await ask({restore:pair})
  assert.deepEqual(initial.depths,{income:expected(1,direct(a)),easy:expected(1,direct(b))})
  assert.notEqual(direct(b),direct(a))
  const easy=await ask({variant:'easy'})
  assert.equal(easy.hit,true)
  assert.deepEqual(easy.total.depth,initial.depths.easy)
  assert.deepEqual(easy.depths,initial.depths)
  const done=await ask({done:true})
  assert.equal(done.depths,undefined)
  assert.equal(done.remaining.depth,null)
  assert.deepEqual(done.total.depth,initial.depths.income)
  assert.equal((await ask({compare:false})).depths,undefined)
  assert.equal((await ask({planId:'stale'})).status,'unavailable')
  assert.deepEqual((await ask({restore:{...plan(b),easy:plan(a)}})).depths.income,initial.depths.easy)
})
