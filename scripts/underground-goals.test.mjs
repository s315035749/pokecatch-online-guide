import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluate, compare, comparePairs, openingMatrix, tripCandy, evaluateGoal, mixedPlans }
  from '../docs/.vitepress/theme/utils/undergroundGoals.mjs'
import { geodeValue, lootModel, withFriendBonus, settleFriendLoot, poolFor, friendBonus }
  from '../docs/.vitepress/theme/utils/undergroundBoxLoot.mjs'

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+' != '+b)
const loot={shards:100,geodes:[1,1,1,1,1]}
const all=[0,1,2,3,4]

test('all stones preserve the original value; empty does not imply salvage',()=>{
  const v=evaluateGoal({stones:all,candy:false},loot)
  assert.deepEqual(v,{gems:evaluate(loot)})
  assert.equal(v.gems.eq,100+geodeValue(loot.geodes))
  assert.deepEqual(v.gems.scores,[6749.3268])
  assert.throws(()=>evaluateGoal({stones:[],candy:false},loot),/at least one/)
  assert.throws(()=>evaluate(loot,[]))
  assert.deepEqual(evaluateGoal({stones:[],candy:true},{candy:0}),{candy:0})
  assert.throws(()=>evaluateGoal({stones:[],candy:true},loot),/candy/)
})
test('single budget for every subset, no supreme purchase or recycling',()=>{
  const actual={...loot,opened:[1,1,1,1,1],candy:2}
  for(let mask=1;mask<=31;mask++){
    const stones=all.filter(k=>mask&(1<<k))
    const {gems:g,candy}=evaluateGoal({stones,candy:true},actual)
    assert.equal(candy,2)
    assert.deepEqual(g,evaluate(actual,stones))
    const bought=stones.filter(i=>i<4).at(-1)
    const prices=[100,170,340,1000]
    const credit=g.recycled.reduce((a,b)=>a+b,0)+actual.shards
    near(g.exchange.slice(0,4).reduce((s,n,i)=>s+n*prices[i],g.balance),credit)
    assert.equal(g.purchaseTier,mask===31?null:bought??null)
    assert.equal(g.exchange[4],0)
    assert.equal(g.recycled[4],0)
    for(const k of stones)assert.deepEqual([g.direct[k],g.recycled[k]],[1,0])
  }
})
test('chain opening falls back to populated tiers and leaves an empty pool unspent',()=>{
  const matrix=openingMatrix([true,true,false,false,true])
  assert.deepEqual(matrix[2],[0,1,0,0,0])
  const v=evaluate(loot,[2,3,4],[false,false,false,false,true])
  assert.equal(v.unopened,4)
  assert.equal(v.purchaseTier,null)
  assert.deepEqual(v.scores,[1,0,0])
})
test('a noisy supreme difference defers to legendary with matched days',()=>{
  const row=(n,k)=>evaluate({shards:0,geodes:[0,0,0,n,k]},[3,4])
  const a=row(2,0), b=row(1,1)
  assert.equal(compare(a,b),-1)
  assert.equal(compare(a,b,[1,0]),1)
  const c=comparePairs([[a,b],[a,b],[row(2,1),row(1,0)]])
  assert.deepEqual([c.index,c.decision],[1,1])
  assert.throws(()=>comparePairs([[a,b]]))
})
test('credited starting floor, guard cadence and last credited histogram',()=>{
  const a=tripCandy({start:150,through:150})
  // F150 in 0.6.40 has different guardian and wall candy weights.
  near(a.guard,3.12*16.9/88.6)
  near(a.wall,3.12*13.9/725.6)
  assert.equal(tripCandy({start:150,through:149}).candy,0)
  const b=tripCandy({start:150,counts:{149:1,150:2},n:3,loan:{points:80}})
  near(b.candy,a.base*2/3*1.15)
  assert.ok(tripCandy({start:150,through:150,profile:{plate:false}}).base>a.base)
  assert.throws(()=>tripCandy({start:150,counts:{150:1},n:2}))
})
test('F1 and F150 finishing F300 have different rolls and supreme counts',()=>{
  const value=lootModel()
  const result=[1,150].map(start=>{
    const stats={counts:{300:1},n:1}
    const v=value(start,stats)
    const sugar=tripCandy({start,...stats})
    return evaluateGoal({stones:[4],candy:true},{...v,candy:sugar.candy})
  })
  assert.deepEqual(result.map(x=>x.gems.scores[0].toFixed(5)),['0.30321','0.39417'])
  near(result[1].gems.scores[0],result[0].gems.scores[0]*1.3)
  near(result[0].candy,22.068997697025438)
  near(result[1].candy,18.52238125420936)
})
test('80 points affect only borrowed trip shards and ordinary items, once per receipt',()=>{
  const raw={money:0,shards:100,geodes:[1,0,1,0,1],items:{'rare-candy':2}}
  const hi=settleFriendLoot(raw,.15,()=>.001),lo=settleFriendLoot(raw,.15,()=>.999)
  assert.deepEqual([hi.items['rare-candy'],lo.items['rare-candy']],[3,2])
  assert.deepEqual(hi.geodes,raw.geodes)
  const base=lootModel()(150,{counts:{300:1},n:1})
  const loan=withFriendBonus(base,.15)
  const day=evaluate({shards:loan.shards+base.shards,geodes:loan.geodes.map((v,i)=>v+base.geodes[i])},[3,4])
  near(day.shards,base.shards*2.15)
  near(day.direct[4],base.geodes[4]*2)
  near(day.exchange[3],(day.shards+day.recycled.reduce((s,n)=>s+n,0))/1000)
})

const mixed=(id,candy,top,legend=0)=>({id,...evaluateGoal({stones:[3,4],candy:true},
  {candy,shards:0,geodes:[0,0,0,legend,top]})})
const exact=()=>({candy:0,stones:[0,0]})

test('mixed maximin uses the same window, suppresses uncertain or duplicate side choices',()=>{
  const rows=[mixed('sugar',100,6),mixed('mid',85,8),mixed('gem',60,10)]
  const result=mixedPlans([...rows,rows[2]],exact)
  assert.equal(result.id,'mid')
  assert.equal(result.ratios.length,3)
  assert.deepEqual(result.ratios[1],{id:'mid',candy:.85,stone:.8,minimum:.8})
  assert.deepEqual(result.alternatives,[{id:'sugar',focus:'candy'},{id:'gem',focus:'stones'}])
  assert.deepEqual(mixedPlans(rows).alternatives,[])
  assert.deepEqual(mixedPlans(rows,()=>({candy:30,stones:[3,0]})).alternatives,[])
  assert.deepEqual(mixedPlans([rows[0],rows[0]],exact).alternatives,[])
  assert.throws(()=>mixedPlans([{id:'a',candy:1}]))
})
test('zero optima are absent from ratios; no artificial score for all-zero days',()=>{
  const a=mixed('a',0,0), b=mixed('b',0,0,1)
  const v=mixedPlans([a,b],exact)
  assert.equal(v.id,'b')
  assert.deepEqual(v.ratios[0],{id:'a',candy:null,stone:null,minimum:null})
  assert.deepEqual(v.alternatives,[])
  assert.equal(mixedPlans([a,mixed('c',1,0)]).id,'c')
  assert.equal(mixedPlans([a,mixed('s',0,1)]).id,'s')
})
test('tied retention can use the lower stone tier; no chained approximate ties',()=>{
  const rows=[mixed('a',100,10,1),mixed('b',100,9,3),mixed('c',100,8,5)]
  // Zero candy makes retention depend only on the primary stone. Here
  // all candidates have an identical primary yield and differ on the next.
  const tied=rows.map((p,i)=>mixed(p.id,0,10,i+1))
  assert.equal(mixedPlans(tied,exact).id,'c')
  const choices=mixedPlans([mixed('sugar',200,7,0),...rows],()=>({candy:0,stones:[1,0]}))
  assert.deepEqual(choices.alternatives,[{id:'b',focus:'stones'}])
})
test('the all-day plan and the subset actually collected can favor different goals',()=>{
  const a=mixed('a',120,8), b=mixed('b',80,7)
  assert.equal(mixedPlans([a,b]).id,'a')
  assert.equal(mixedPlans([mixed('a',60,4),b]).id,'b')
})

test('all pool flags agree with the guide on ordinary rolls and guards',()=>{
  const flags=['stone','stone2','evo','sinnoh','plate','fossil','geo4']
  for(let m=0;m<128;m++){
    const profile=Object.fromEntries(flags.map((k,i)=>[k,!!(m&(1<<i))]))
    for(const [band,through] of [10,30,50,80,100,150,200].entries()){
      const at=f=>tripCandy({start:1,through:f,profile})
      const x=at(through),y=at(through-1)
      for(const key of ['wall','guard']){
        const pool=poolFor(band,key==='guard',profile)
        const weight=pool.find(([k])=>k==='rare')[1]
        near(x[key]-y[key],2.4*weight/pool.reduce((s,t)=>s+t[1],0))
      }
    }
  }
})
test('Box daily totals spend the sum once, even when a borrowed trip did not finish',()=>{
  const profile={plate:false}, value=lootModel(profile)
  const terms=[{start:150,n:6,counts:{149:1,150:2,159:1,220:2},loan:{points:40}},
    {start:100,n:4,counts:{99:1,125:2,210:1}}]
  const total={shards:0,candy:0,geodes:[0,0,0,0,0]}
  for(const term of terms){
    const v=withFriendBonus(value(term.start,term),friendBonus(term.loan?.points??0))
    total.candy+=tripCandy({...term,profile}).candy
    total.shards+=v.shards
    v.geodes.forEach((n,i)=>total.geodes[i]+=n)
  }
  const day=evaluateGoal({stones:[3,4],candy:true},total)
  near(day.candy,8.345524665099521)
  near(day.gems.scores[0],.059694019563712744)
  near(day.gems.scores[1],1.2713866974462764)
  const receipt=evaluate({shards:615,geodes:[16,16,16,16,16],opened:[15,15,18,16,16]},[3,4])
  assert.equal(receipt.budget,1200)
  assert.equal(receipt.exchange[3],1.2)
  assert.deepEqual(receipt.scores,[16,17.2])
})
test('ten distinct hires are counted per trip; no guest or fewer hires use the same formula',()=>{
  const stats={start:150,through:300}
  const raw=tripCandy(stats).candy
  for(const n of [0,1,5,10]){
    const trips=Array.from({length:10},(_,i)=>({...stats,loan:i>=n?null:
      {owner:'friend'+i,uid:'friend'+i+':copy',points:80}}))
    near(trips.reduce((a,t)=>a+tripCandy(t).candy,0),raw*(10+.15*n))
  }
})
