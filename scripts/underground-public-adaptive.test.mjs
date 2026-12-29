import test from 'node:test'
import assert from 'node:assert/strict'
import data from '../docs/.vitepress/data/underground-public.json' with {type:'json'}
import {publicDay,publicTail,restore,scheduleId,selection,tripOf} from '../docs/.vitepress/theme/utils/undergroundPublic.mjs'
import {nextScreens,screenKey} from '../docs/.vitepress/theme/utils/undergroundBranches.mjs'
import {adaptive} from '../docs/.vitepress/theme/utils/undergroundPublicAdaptive.mjs'
import {prepare,tally} from '../docs/.vitepress/theme/utils/undergroundPublicPolicy.mjs'

const opening=['flooded','volcanic','dark','ancient'],day='2030-07-04'
const base={day,bays:opening,revision:data.revision,sent:null,easy:false,done:false,mismatch:false}
const roundtrip=x=>JSON.parse(JSON.stringify(x))

test('decision identity pins the time, focus, revision and rule family',()=>{
  const key=screenKey(opening),id=scheduleId(16,0,'A',key,1335)
  assert.equal(selection(data,id).minute,1335)
  assert.notEqual(scheduleId(16,0,'A',key),id)
  assert(id.startsWith('p7:'))
  for(const old of ['p5:','p6:'])assert.equal(selection(data,id.replace('p7:',old)),null)
  assert.equal(selection(data,id.replace('1335','1441')),null)
  const record={...base,id,wave:5,done:true,refreshes:[[],[],[],[]]}
  assert.equal(restore(data,record,day),'mismatch')
  assert.equal(publicTail(data,{...record,tailMinute:1200},day),null)
  assert.equal(publicDay(data,16,'A',key,0,1441),undefined)
  assert.equal(selection(data,scheduleId(16,0,'A',key,1440)).minute,1440)
})

test('one prefix per observation, full probability and no repeat even after collection',()=>{
  const run=adaptive(prepare(data),opening,'A',data,480)
  const plan=run(true,tally),seen=new Set(),sizes=new Set()
  let mass=0,count=0,paths=0
  function visit(key,bays,ord,p,depth){
    const {trips}=plan.branches.nodes[key]
    const sent=[],added=[];count++
    for(const [j,k] of trips.entries()){
      const c=tripOf(data,k,ord+j);sent.push(c.theme)
      for(const [i,t] of c.ids.entries()){
        const uid=i===c.guest?c.loan.uid:data.members[t].uid
        assert(!seen.has(uid));seen.add(uid);added.push(uid)
      }
    }
    assert.equal(new Set(sent).size,sent.length);assert(sent.every(t=>bays.includes(t)))
    sizes.add(depth+'-'+trips.length)
    if(depth===3){assert.equal(ord+sent.length,10);assert.equal(seen.size,30);mass+=p;paths++}
    else{
      const deck=nextScreens(bays,sent);assert.equal(deck.length,[1,8,28,56,70][sent.length])
      for(const screen of deck)visit((key?key+'/':'')+screenKey(screen),screen,ord+trips.length,p/deck.length,depth+1)
    }
    for(const uid of added)seen.delete(uid)
  }
  visit('',opening,0,1,0)
  assert.equal(count,Object.keys(plan.branches.nodes).length)
  assert.equal(paths,plan.branches.paths);assert(Math.abs(1-mass)<1e-8)
  assert(sizes.size>4);assert(Object.keys(plan.shapes).length>1)
})

test('joint pool keeps complete restricted plans, optional last two never change the cached day',()=>{
  const screen='0,2,3,4',bays=screen.split(',').map(i=>data.themes[i])
  const plan=publicDay(data,16,'A',screen),own=publicDay(data,16,'C',screen)
  assert.equal(plan.easy.branches.paths,4900);assert.equal(plan.easy.shape.join(''),'442')
  assert.equal(own.loans,0);assert.equal(own.easy.loans,0)
  assert.deepEqual(plan.compared.filter(c=>c.arm==='C'),own.compared)
  assert(plan.compared.some(c=>c.source.rhythm==='2332'))
  assert(plan.compared.some(c=>c.source.policy==='refresh'))
  assert(plan.compared.every(c=>plan.fitPaid.geodes[4]>=c.fitPaid.geodes[4]-1e-10))
  let split
  for(const [key,row] of Object.entries(plan.branches.nodes)){
    const path=key.split('/')
    if(path.length!==3||row.trips.length!==2)continue
    const refreshes=[];let current=bays
    for(const [i,s] of path.entries()){
      const old=plan.branches.nodes[path.slice(0,i).join('/')].trips.map(k=>data.columns[k].theme)
      const draws=s.split(',').map(k=>data.themes[k]).filter(t=>!current.includes(t))
      current=current.map(k=>old.includes(k)?draws.pop():k);refreshes.push(current)
    }
    const record={...base,bays,id:plan.id,refreshes,wave:3}
    const candidate=publicTail(data,record,day,900)
    if(!candidate?.split)continue
    split=candidate;assert(candidate.fit>candidate.together);assert.equal(candidate.replies,8)
    assert.deepEqual(publicTail(data,roundtrip(candidate.record),day,1410),candidate)
    assert.equal(publicTail(data,{...record,easy:true},day,900),null)
    assert.equal(publicTail(data,{...record,revision:'old'},day,900),null)
    assert.equal(publicTail(data,{...record,refreshes:[bays,...refreshes.slice(1)]},day,900),null)
    assert.equal(publicTail(data,record,day,1439).split,false)
    assert.equal(plan.branches.nodes[key].trips.length,2)
    assert.equal(candidate.branches.nodes[key].trips.length,1)
    break
  }
  assert(split);assert.equal(publicDay(data,16,'A',screen).branches,plan.branches)
})
