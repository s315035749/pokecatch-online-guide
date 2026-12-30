import test from 'node:test'
import assert from 'node:assert/strict'
import data from '../docs/.vitepress/data/underground-public.json' with {type:'json'}
import {caves,goalFromMask,publicDay,restore,rewards,scheduleId,selection} from '../docs/.vitepress/theme/utils/undergroundPublic.mjs'
import {planPair,prepare} from '../docs/.vitepress/theme/utils/undergroundPublicPolicy.mjs'
import {compactReport,extraLane,loadPlans,parallelJob} from '../docs/.vitepress/theme/utils/undergroundPublicResponse.mjs'
import {screenKey} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs'

const bays=['volcanic','dark','flooded','ancient']
const screen=screenKey(bays)
const goal=goalFromMask(24)
const amounts=row=>rewards(goal,row.fitPaid).map(x=>x.n)
const identify=row=>JSON.stringify([row.source,row.fitPaid])
const solve=(mask,arm,side)=>publicDay(data,mask,arm,bays,side,0)

test('removing candy retains whole policies for both arms and scores only the two stones',()=>{
  const owned=solve(24,'C',0)
  for(const arm of ['A','C']){
    const day=solve(24,arm,0)
    const mixed=solve(56,arm,1)
    const nominations=new Set(day.compared.map(identify))
    for(const [plan,alternative] of [[day,mixed],[day.easy,mixed.easy]]){
      assert(nominations.has(identify(alternative)),'missing intact '+arm+' '+alternative.source.rhythm+' candidate')
      assert.deepEqual(plan.branches,alternative.branches)
      assert.deepEqual(plan.paid,alternative.paid)
      assert.deepEqual(rewards(goal,plan.fitPaid).map(x=>x.tier),[4,3])
      assert.deepEqual(rewards(goal,alternative.fitPaid),rewards(goalFromMask(56),alternative.fitPaid).slice(0,2))
      const [top,next]=amounts(plan)
      const eligible=day.compared.filter(x=>plan===day||x.source.rhythm==='442')
      assert(!eligible.some(x=>{
        const [a,b]=amounts(x)
        return a>=top&&b>=next&&(a>top||b>next)
      }),'a feasible policy dominates the selected training result')
      assert.equal(plan.count,10)
      assert.equal(plan.late,0)
      if(arm==='C')assert.equal(plan.loans,0)
    }
    assert.deepEqual(day.easy.shape,[4,4,2])
    assert(mixed.compared.every(c=>nominations.has(identify(c))))
    assert.deepEqual(day.compared.filter(x=>x.arm==='C'),owned.compared)
    assert.deepEqual([...new Set(day.compared.filter(x=>x.arm===arm&&!x.source.target)
      .filter(x=>['greedy','lookahead'].includes(x.source.policy)).map(x=>x.source.columns))],
      [data.sources[0].to+1,data.columns.length])
    assert.equal(solve(24,arm,0).branches,day.branches)
  }
})

test('only affected openings opt into joint training and invalidate their old saved prefix',()=>{
  const day='elapsed-1440-v1'
  for(const arm of ['A','C']){
    const id=scheduleId(24,0,arm,screen,0)
    const old='p2:g24-0/'+arm+'/'+screen+'@0'
    assert.notEqual(id,old)
    const saved={id,revision:data.revision,day,wave:0,refreshes:[],sent:null,done:false}
    assert.equal(restore(data,{...saved,id:old},day),'mismatch')
    assert.equal(restore(data,saved,day).id,id)
    assert.deepEqual(selection(data,id),{goal,arm,screen,side:0,minute:0})
    assert.equal(scheduleId(24,0,arm,'0,1,3',0),'p2:g24-0/'+arm+'/0,1,3@0')
  }
  for(let mask=1;mask<=63;mask++){
    assert.equal(parallelJob({mask,screen}),[16,24,48,56].includes(mask))
    assert.equal(parallelJob({mask,screen:'0,1,3'}),false)
  }
})

test('a training tie keeps both stone priorities identical without reading reporting draws',()=>{
  // Isolate the coordinator comparison with the same three nominations.
  // Supreme estimates overlap. The second column beats the first on
  // Legendary, and its small advantage over the third is inside the band.
  const input=[[4.01,40,10],[4,50,20],[3.99,49.8,80]]
  const cols=input.map(([supreme,legend,candy],k)=>({
    theme:caves[k],trip:{ids:[1,2,3],fromFloor:150,error:.01},
    fit:[0,0,0,0,legend,supreme,candy]
  }))
  const training=cols.map(({fit},index)=>({
    mode:'C',source:{index,arm:'C',rhythm:'442'},
    row:{paid:{shards:0,geodes:fit.slice(1,6),candy:fit[6]},
      weights:cols.map((_,i)=>Number(i===index)),laterPaid:true,branches:{paths:4900}},
    finish(){assert.fail('select before opening the reporting panel')}
  }))
  const state={common:Array(10),cols,layers:[]}
  for(const [mask,side,index] of [[16,0,0],[24,0,1],[56,1,1],[56,2,2]]){
    const pair=planPair(data,state,bays,goalFromMask(mask),0,training)
    for(const arm of ['C','A']){
      const selected=pair[arm][side]
      assert.equal(selected.source.index,index)
      assert.equal(selected.easy.source.index,index)
    }
  }
})

test('the coordinator can materialize an original dual-stone winner without a helper nomination',()=>{
  const ordered=screen.split(',').map(i=>caves[i])
  // An empty extra set isolates the original standalone proposals.
  const pair=planPair(data,prepare(data),ordered,goal,0,[])
  for(const arm of ['C','A']){
    const row=pair[arm][0]
    for(const item of [row,row.easy]){
      assert.equal(typeof item.finish,'function')
      const result=item.finish()
      assert.equal(result.count,10)
      assert(result.branches.nodes[''].trips.length>0)
      assert.equal(result,item.finish())
    }
  }
})

test('the dual-stone coordinator and direct solver return identical complete branch maps',async t=>{
  assert(parallelJob({mask:24,screen}))
  // Message channels only. Both helpers run inline on this same test thread.
  const ports=['C','A'].map(arm=>{
    const {port1,port2}=new MessageChannel()
    t.after(()=>{port1.close();port2.close()})
    extraLane(data,screen,arm,port1)
    return port2
  })
  const select=await loadPlans(data,{mask:24,screen},ports)
  for(const arm of ['A','C','A']){
    const actual=await select({arm,side:0})
    const {easy,...high}=solve(24,arm,0)
    assert.deepEqual(actual[arm+'0'],{...compactReport(high),easy:compactReport(easy)})
    assert.deepEqual(Object.keys(actual).sort(),['A0','C0'])
  }
})
