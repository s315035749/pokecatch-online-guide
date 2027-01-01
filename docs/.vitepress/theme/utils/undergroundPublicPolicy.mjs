import {adaptive} from './undergroundPublicAdaptive.mjs'
import {nomination} from './undergroundPublicJoint.mjs'
import {reserveNominations} from './undergroundPublicReserve.mjs'
import {reviewOpening} from './undergroundPublicRank.mjs'
import {ownedLocks,publicProfile} from './undergroundPublicProfile.mjs'
import {nextScreens,screenKey,themeKeys} from './undergroundBranches.mjs'
import {evaluate,evaluateGoal} from './undergroundGoals.mjs'

// Search the frozen training columns. A strategy may be compared with another
// only after integrating every successor of its own dispatch decisions.
export const rhythms = ['442','244','343','424','433','1441']
// Every three-wave split of ten starts across four bays. The earlier
// proposals, including the four-wave 1441, stay in the comparison.
const splitWaves = ['442','244','343','424','433','334']
const zero=()=>[0,0,0,0,0,0,0]
const loot=v=>({shards:v[0],geodes:v.slice(1,6),candy:v[6]})
const countBits=n=>{let k=0;while(n){k++;n&=n-1}return k}
const cache=new WeakMap()
const keyed=new WeakMap()
function label(screen){
  if(!keyed.has(screen))keyed.set(screen,screenKey(screen))
  return keyed.get(screen)
}
export function prepare(data){
  publicProfile(data)
  const ids=new Map(),reserves=new Map()
  const owned=t=>ownedLocks(data,t)
  // The generator supplies mutually disjoint reserve trios usable in every
  // cave. Reserve one such trio per outstanding dispatch, not a fixed lineup.
  const reservesByTheme=themeKeys.map(key=>data.columns.filter(t=>t.theme===key&&t.reserve&&t.guest===null))
  const common=reservesByTheme[0].filter(t=>reservesByTheme.every(a=>a.some(x=>x.ids.join()===t.ids.join())))
  for(const [i,t] of common.entries())for(const uid of owned(t))reserves.set(uid,1<<i)
  const cols=data.columns.map((trip,k)=>{
    const bits=[0,0,0]
    let blocks=0
    for(const uid of owned(trip)){
      if(!ids.has(uid))ids.set(uid,ids.size)
      const idx=ids.get(uid)
      bits[idx>>5]|=1<<(idx%32)
      blocks|=reserves.get(uid)??0
    }
    const [train,test]=data.panels[trip.panel]
    return {trip,k,bits,blocks,train,test,paid:[trip.shards,...trip.geodes,trip.candy],
      fit:trip.fit,loan:Number(trip.guest!==null),theme:trip.theme}
  })
  if(ids.size>96||common.length>30)throw RangeError('Underground roster exceeds locked column format')
  // An appended origin is a new nomination pool, not permission to drop
  // the existing recommendations when a local ranking changes.
  const first=data.sources?.[0]
  const layers=first?.from===0&&first.to+1<cols.length?[first.to+1,cols.length]:[cols.length]
  const fourWavesFit=cols.every(c=>c.train.every(t=>4*t*data.stepMs<86400000))
  return {cols,common,layers,fourWavesFit,plans:new Map(),ranks:new Map()}
}
function rankColumns(state,goal,arm,side,limit){
  const key=[arm,side,goal.stones.join(),goal.candy,limit].join('/')
  if(state.ranks.has(key))return state.ranks.get(key)
  const ranks=Object.fromEntries(themeKeys.map(k=>[k,[]]))
  const scored=state.cols.filter(c=>c.k<limit&&(arm==='A'||!c.loan)).map(c=>{
    const {gems,candy}=evaluateGoal(goal,loot(c.fit))
    return {...c,scores:gems?.scores??[],sugar:candy??0}
  })
  const stone=Math.max(0,...scored.map(c=>c.scores[0]??0))||1
  const sweet=Math.max(0,...scored.map(c=>c.sugar))||1
  for(const c of scored){
    const gem=(c.scores[0]??0)/stone, candy=c.sugar/sweet
    c.value=side===1||!goal.candy?gem:side===2||!goal.stones.length?candy:(gem+candy)/2
    ranks[c.theme].push(c)
  }
  // Do not sort with an intransitive tolerance comparator. Use a fixed leader
  // at each tier, then resolve statistically close columns on the next tier.
  for(const list of Object.values(ranks)){
    list.sort((a,b)=>b.value-a.value||a.k-b.k)
    if(side===2||!goal.stones.length||goal.candy&&side===0||goal.stones.length===5)continue
    for(let i=0;i<list.length;i++){
      let tied=list.slice(i)
      for(let j=0;j<tied[0].scores.length&&tied.length>1;j++){
        const lead=tied.reduce((a,b)=>a.scores[j]>=b.scores[j]?a:b)
        tied=tied.filter(x=>lead.scores[j]-x.scores[j]<=2*Math.hypot(lead.trip.error*lead.scores[j],x.trip.error*x.scores[j]))
      }
      const win=tied.reduce((a,b)=>a.sugar>b.sugar||a.sugar===b.sugar&&a.value>=b.value?a:b)
      list.splice(list.indexOf(win,i),1);list.splice(i,0,win)
    }
  }
  if(state.ranks.size>=12)state.ranks.delete(state.ranks.keys().next().value)
  state.ranks.set(key,ranks)
  return ranks
}

// For each possible next cave, find the best still-eligible column. A lost
// reserve group can only decrease future capacity, even after collection.
function wave(ranks,visible,n,left,occupied,blocks,spares,offset,first){
  const picks=[]
  const used=occupied.slice()
  let available=(1<<visible.length)-1
  const starts=visible.map(()=>0)
  if(first){
    picks.push(first);available^=1<<visible.indexOf(first.theme);blocks|=first.blocks
    for(let h=0;h<3;h++)used[h]|=first.bits[h]
  }
  for(let j=picks.length;j<n;j++){
    let best=null,slot=-1,score=-Infinity
    for(let i=0;i<visible.length;i++)if(available&(1<<i)){
      const list=ranks[visible[i]]
      for(let p=starts[i];p<list.length;p++){
        const c=list[p],b=c.bits
        if((used[0]&b[0])||(used[1]&b[1])||(used[2]&b[2])){starts[i]=p+1;continue}
        const lost=countBits(blocks|c.blocks)
        if(spares-lost<left-j-1)continue
        // A small opportunity cost protects flexible teams early. It is not
        // applied when comparing the actual returns of complete policies.
        const v=c.value-offset*lost
        if(v>score){best=c;slot=i;score=v}
        break
      }
    }
    if(!best)break
    picks.push(best);available^=1<<slot;blocks|=best.blocks
    for(let h=0;h<3;h++)used[h]|=best.bits[h]
  }
  return {picks,used,blocks}
}

// Compare complete fills of this wave before locking a scarce UID. For
// each unseen cave its chance to enter the next screen is n / 8. Retained
// caves are certain. Best remaining singles are a proposal heuristic only:
// the comparison of whole days below still visits every legal successor.
function reserveWave(ranks,visible,n,left,occupied,blocks,spares,nextSize){
  const hidden=themeKeys.filter(t=>!visible.includes(t))
  const after=left-n
  let bestValue=-Infinity,best
  function consider(row){
    if(row.picks.length!==n)return
    let value=0,future=0
    for(const c of row.picks)value+=c.value
    const u=row.used
    for(const theme of themeKeys){
      const random=hidden.includes(theme)
      if(!random&&row.picks.some(c=>c.theme===theme))continue
      for(const c of ranks[theme]){
        const b=c.bits
        if((u[0]&b[0])||(u[1]&b[1])||(u[2]&b[2]))continue
        if(spares-countBits(row.blocks|c.blocks)<after-1)continue
        future+=c.value*(random?n/hidden.length:1)
        break
      }
    }
    value+=future*nextSize/visible.length
    if(value>bestValue){best=row;bestValue=value}
  }
  consider(wave(ranks,visible,n,left,occupied,blocks,spares,.006))
  for(const theme of visible){
    const seen=[]
    for(const c of ranks[theme]){
      const b=c.bits
      if((occupied[0]&b[0])||(occupied[1]&b[1])||(occupied[2]&b[2]))continue
      if(spares-countBits(blocks|c.blocks)<left-1)continue
      if(seen.some(a=>a[0]===b[0]&&a[1]===b[1]&&a[2]===b[2]))continue
      seen.push(b)
      consider(wave(ranks,visible,n,left,occupied,blocks,spares,.006,c))
      if(seen.length===3)break
    }
  }
  return best
}

// Training and independent reporting use the same decisions. The maximum is
// taken inside each timing sample; a whole wave is claimed together.
export function tally(data,shape,minute,held){
  const all=zero(),paid=zero(),weights=new Float64Array(data.columns.length)
  const waves=shape.map(()=>0),clocks=shape.map(()=>new Float64Array(32))
  const scale=data.stepMs/60000,room=Math.round((1440-minute)*60000)
  let loans=0,ownMinutes=0,loanMinutes=0,late=0,lateStart=0,firstKeys,laterPaid=false
  function record(picks,depth,prob,ordinal,prev=clocks[depth-1]){
    const times=clocks[depth],last=depth===shape.length-1
    let duration=0,onTime=0,after=0,guests=0
    times.fill(0)
    for(const c of picks){
      const series=held?c.test:c.train,shift=ordinal++*7
      for(let j=0;j<32;j++)times[j]=Math.max(times[j],series[(j+shift)&31])
      guests+=c.loan
    }
    for(let j=0;j<32;j++){
      const start=depth?prev[j]:0
      duration+=times[j]
      times[j]+=start
      if(times[j]*data.stepMs<room)onTime++
      if(last&&start*scale+minute>=1200)after++
    }
    if(!held){
      if(!depth)firstKeys=picks.map(c=>c.k)
      else if(onTime)laterPaid=true
    }
    const minutes=duration*scale*prob/32
    waves[depth]+=minutes
    loans+=prob*guests;loanMinutes+=guests*minutes;ownMinutes+=(picks.length*3-guests)*minutes
    if(last){late+=prob*(32-onTime)/32;lateStart+=prob*after/32}
    for(const c of picks){
      const amounts=held?c.paid:c.fit,early=prob*onTime/32
      weights[c.k]+=early
      for(let j=0;j<7;j++){
        all[j]+=amounts[j]*prob
        paid[j]+=amounts[j]*early
      }
    }
    return times
  }
  function result(){
    const full=loot(all),{eq,geodeEq}=evaluate(full)
    return {...full,eq,geodeEq,paid:loot(paid),waves,ownMinutes,loanMinutes,loans,late,lateStart,weights,
      ...held?{}:{firstKeys,laterPaid}}
  }
  return {record,result}
}

function lastWave(ranks,n,occupied,blocks,spares){
  const root={used:occupied,blocks,top:Object.create(null),tails:Object.create(null),starts:Object.create(null)}
  return visible=>{
    const picks=[];let remaining=15,row=root
    for(let j=0;j<n;j++){
      let best,slot,value=-Infinity
      for(let i=0;i<4;i++)if(remaining&(1<<i)){
        const theme=visible[i]
        let c=row.top[theme]
        if(c===undefined){
          c=null
          const u=row.used
          // wave() advances only on a UID conflict, even if a previous
          // capacity skip could later become eligible. Inherit its exact
          // cursor for every still visible theme on this selected prefix.
          const list=ranks[theme];let start=row.parent?.starts[theme]??0
          for(let pos=start;pos<list.length;pos++){
            const candidate=list[pos]
            const b=candidate.bits
            if((u[0]&b[0])||(u[1]&b[1])||(u[2]&b[2])){start=pos+1;continue}
            if(spares-countBits(row.blocks|candidate.blocks)<n-j-1)continue
            c=candidate;break
          }
          row.top[theme]=c;row.starts[theme]=start
        }
        if(c&&c.value>value){best=c;slot=i;value=c.value}
      }
      if(!best)throw Error('Incomplete terminal wave')
      picks.push(best);remaining^=1<<slot
      if(j+1<n)row=row.tails[best.theme]??={used:row.used.map((v,k)=>v|best.bits[k]),blocks:row.blocks|best.blocks,top:Object.create(null),tails:Object.create(null),parent:row,starts:Object.create(null)}
    }
    return {picks}
  }
}
// With a full 24h budget and a proven upper bound, every proposed wave
// can be paid. Keep addition order, exposures and guest counts identical.
// The selected report still runs all clocks, including the slowest trip.
function fullMeter(size){
  const weights=new Float64Array(size),amounts=zero()
  let loans=0,firstKeys
  return {
    record(picks,depth,p){
      if(!depth)firstKeys=picks.map(c=>c.k)
      let guests=0
      for(const c of picks){
        weights[c.k]+=p
        guests+=c.loan
        for(let j=0;j<7;j++)amounts[j]+=c.fit[j]*p
      }
      loans+=p*guests
    },
    result(){return {paid:loot(amounts),loans,firstKeys,weights,laterPaid:true,late:0}}
  }
}
function expand(data,state,ranks,opening,shape,minute,held,protect,openingWave){
  const nodes=held?{}:null
  const meter=!held&&minute===0&&state.fourWavesFit?fullMeter(state.cols.length):tally(data,shape,minute,held)
  let paths=0
  function visit(visible,depth,used,blocks,ordinal,prob,key,terminal){
    const n=shape[depth],last=depth===shape.length-1
    const row=depth===0&&openingWave?openingWave:terminal?terminal(visible):protect&&!last
      ?reserveWave(ranks,visible,n,10-ordinal,used,blocks,state.common.length,shape[depth+1])
      :wave(ranks,visible,n,10-ordinal,used,blocks,state.common.length,last?0:.006)
    if(row.picks.length!==n)throw Error('Incomplete public candidate matrix')
    if(nodes)nodes[key]={trips:row.picks.map(c=>c.k)}
    meter.record(row.picks,depth,prob,ordinal)
    if(last){paths++;return}
    const next=nextScreens(visible,n===visible.length?visible:row.picks.map(c=>c.theme))
    const tail=depth+2===shape.length?lastWave(ranks,shape[depth+1],row.used,row.blocks,state.common.length):null
    for(const screen of next)visit(screen,depth+1,row.used,row.blocks,ordinal+n,prob/next.length,
      nodes?(key?key+'/'+label(screen):label(screen)):'',tail)
  }
  visit(opening,0,[0,0,0],0,0,1,'')
  return {...meter.result(),shape,branches:{opening,paths,nodes},count:10,visits:shape.length}
}

function score(row,goal,state,rates){
  const {gems,candy}=evaluateGoal(goal,row.paid)
  const scores=gems?.scores??[]
  const exposure=new Map()
  for(let k=0;k<row.weights.length;k++)if(row.weights[k]){
    const c=state.cols[k]
    const v=rates[k]??=evaluateGoal(goal,loot(c.fit)).gems?.scores??[]
    // The guest versions share the same underlying terminal samples. Use the
    // actual paid weight of each version, including friendship where eligible.
    const key=[c.theme,c.trip.fromFloor,...c.trip.ids].join('/')
    if(!exposure.has(key))exposure.set(key,scores.map(()=>0))
    const contribution=exposure.get(key)
    for(let j=0;j<v.length;j++)contribution[j]+=v[j]*c.trip.error*row.weights[k]
  }
  return {...row,scores,candyScore:candy??0,exposure}
}
// Approximate the error in the difference, cancelling common exposure. This
// does not estimate cross-team covariance or clock sampling error.
function margin(a,b,j){
  let variance=0
  for(const [k,v] of a.exposure)variance+=(v[j]-(b.exposure.get(k)?.[j]??0))**2
  for(const [k,v] of b.exposure)if(!a.exposure.has(k))variance+=v[j]**2
  return 2*Math.sqrt(variance)
}
// Filter before applying a tolerance. A noisy lower value must never remove
// a superior plan at a later tier merely because its error bar is wider.
function frontier(rows,ignoreCandy=false){
  return rows.filter(a=>!rows.some(b=>(ignoreCandy||b.candyScore>=a.candyScore)&&
    b.scores.every((v,i)=>v>=a.scores[i])&&
    (!ignoreCandy&&b.candyScore>a.candyScore||b.scores.some((v,i)=>v>a.scores[i]))))
}
function winner(rows,side,goal){
  let active=rows
  const top=f=>active.reduce((a,b)=>f(a)>=f(b)?a:b)
  if(goal.candy&&goal.stones.length&&side===0){
    const stone=top(x=>x.scores[0]).scores[0]||1,sugar=top(x=>x.candyScore).candyScore||1
    const retention=r=>Math.min(r.scores[0]/stone,r.candyScore/sugar)
    const best=retention(top(retention))
    active=active.filter(r=>retention(r)===best)
  }
  if(!goal.stones.length)return top(r=>r.candyScore)
  if(side===2){
    const best=top(r=>r.candyScore).candyScore
    active=active.filter(r=>r.candyScore===best)
  }
  for(let j=0;j<active[0].scores.length&&active.length>1;j++){
    const lead=top(x=>x.scores[j])
    if(goal.stones.length===5)return lead
    active=active.filter(x=>lead.scores[j]-x.scores[j]<=margin(lead,x,j))
  }
  return top(r=>goal.candy?r.candyScore:r.scores[0])
}

// A close runner-up can outlast a rival that was tested against a third
// policy with much more shared exposure. Compare the actual finalists once,
// without chaining non-transitive tolerances or reordering the frontier.
export function reviewStoneChoice(stone,balanced){
  if(stone===balanced||stone.scores.length<2||balanced.candyScore<=stone.candyScore)return stone
  if(stone.scores[0]-balanced.scores[0]>margin(stone,balanced,0))return stone
  // Only yield a near tie if the alternative also improves a stone tier.
  // A candy gain alone must not justify sacrificing every selected stone.
  let improves=false
  for(let j=1;j<stone.scores.length;j++){
    if(balanced.scores[j]<stone.scores[j])return stone
    if(balanced.scores[j]>stone.scores[j])improves=true
  }
  return improves?balanced:stone
}

// Small openings can have millions of histories. Disjoint groups per wave
// let all histories reaching the same screen share that wave's decision.
// Edge multiplicities and full loot are exact. Use 32 stratified incoming
// clock histories for the midnight estimate, without changing decisions.
function compact(data,state,ranks,opening,shape,minute,held,reverse){
  const meter=tally(data,shape,minute,held),byWave=[]
  const groups=state.common.map(t=>t.ids.join())
  const rank=new Map(groups.map(key=>[key,0]))
  for(const list of Object.values(ranks))for(const [i,c] of list.entries()){
    if(!c.trip.reserve||c.loan)continue
    const id=c.trip.ids.join()
    if(rank.has(id))rank.set(id,rank.get(id)+i)
  }
  groups.sort((a,b)=>rank.get(a)-rank.get(b))
  const count=shape.reduce((a,b)=>a+b,0)
  if(reverse)groups.splice(0,count,...groups.slice(0,count).reverse())
  let states=[{screen:opening,ways:1}],paths=1,ordinal=0
  for(const [w,n] of shape.entries()){
    const table={},next=new Map(),last=w===shape.length-1
    byWave.push(table)
    const pool=new Set(groups.slice(ordinal,ordinal+n))
    const eligible=Object.fromEntries(themeKeys.map(k=>[k,ranks[k].filter(c=>c.trip.reserve&&pool.has(c.trip.ids.join()))]))
    for(const state of states){
      const {screen,ways,parents}=state
      const picks=wave(eligible,screen,n,n,[0,0,0],0,groups.length,0).picks
      if(picks.length!==n)throw Error('Incomplete public reserve group')
      table[label(screen)]={trips:picks.map(c=>c.k)}
      let prior
      if(w){
        prior=new Float64Array(32)
        let p=0
        for(let i=0;i<32;i++){
          while(parents[p].end<=(i+.5)*ways/32)p++
          const j=(i*13+w*7)&31
          prior[j]=parents[p].times[j]
        }
      }
      const times=meter.record(picks,w,ways/paths,ordinal,prior).slice()
      if(last)continue
      for(const s of nextScreens(screen,picks.map(c=>c.theme))){
        const key=label(s)
        if(!next.has(key))next.set(key,{screen:s,ways:0,parents:[]})
        const to=next.get(key)
        to.ways+=ways;to.parents.push({end:to.ways,times})
      }
    }
    if(!last){
      states=[...next.values()]
      paths=states.reduce((s,v)=>s+v.ways,0)
    }
    ordinal+=n
  }
  return {...meter.result(),shape,branches:{opening,paths,byWave,nodes:{'':byWave[0][label(opening)]}},
    count,visits:shape.length,timing:'stratified-history'}
}

// A late team delays the entire wave. Nominate a fast opening by multiplying
// marginal training CDFs, without exploiting the particular pairing of 32
// clock samples. Only a proposal: tally still prices every complete policy.
function deadlineOpening(ranks,visible,n,spares,room){
  const lists={}
  for(const key of visible){
    lists[key]=ranks[key].map(c=>{
      const p=c.train.filter(t=>t<room).length/c.train.length
      // Other slots can contribute at most one normalized unit each.
      return {...c,p,gem:c.value,value:p*(n-1+c.value)}
    }).sort((a,b)=>b.value-a.value||a.k-b.k)
  }
  let best,high=0
  for(const key of visible)for(const first of lists[key]){
    if(first.value<=high)break
    if(spares-countBits(first.blocks)<9)continue
    const row=wave(lists,visible,n,10,[0,0,0],0,spares,0,first)
    if(row.picks.length<n)continue
    const value=row.picks.reduce((v,c)=>v+c.gem,0)*row.picks.reduce((v,c)=>v*c.p,1)
    if(value>high){best=row;high=value}
  }
  return best
}
// Candy changes the ranking, not which complete four-bay policies can
// compete for Supreme alone or for Supreme and Legendary together.
export function usesJointPool(bays,{stones}){
  return bays===4&&stones.at(-1)===4&&(stones.length===1||stones.length===2&&stones[0]===3)
}
// Cache at most one opening, independent of held-out results.
function onceHeld(run){let value;return ()=>value??=run()}
function trainingMeter(state,minute){
  return minute===0&&state.fourWavesFit?()=>fullMeter(state.cols.length):tally
}
function fixedNomination(data,state,opening,mode,minute,rhythm,bias){
  const shape=Array.from(rhythm,Number)
  const apply=nomination(state,opening,shape,mode,bias)
  const row=apply(data,minute,false,trainingMeter(state,minute))
  const source={arm:mode,focus:1,rhythm,columns:state.cols.length,policy:'joint',bias}
  return {row,mode,source,finish:onceHeld(()=>apply(data,minute,true,tally))}
}
export function fixedExtras(data,state,opening,mode,minute){
  return [['442',0],['442',.008],['343',.0005],['244',.0005],['2332',.0005]].map(([rhythm,bias])=>
    fixedNomination(data,state,opening,mode,minute,rhythm,bias))
}
export function adaptiveExtra(data,state,opening,mode,minute){
  const flex=adaptive(state,opening,mode,data,minute)
  const source={arm:mode,focus:1,rhythm:'adaptive',columns:state.cols.length,policy:'refresh'}
  return {row:flex(false,trainingMeter(state,minute)),mode,source,finish:onceHeld(()=>flex(true,tally))}
}
export function jointExtras(data,state,opening,mode,minute){
  return [...fixedExtras(data,state,opening,mode,minute),adaptiveExtra(data,state,opening,mode,minute)]
}
export function jointPool(data,state,opening,minute,extra=jointExtras){
  const key=label(opening)+'/'+minute
  if(state.joint?.key===key)return state.joint.options
  const options=[],masks=[16,48,56],seen=new Set()
  for(const mode of ['C','A']){
    for(const columns of state.layers)for(const m of masks){
      const target={stones:m===56?[3,4]:[4],candy:m!==16}
      for(const focus of m===16?[0]:[0,1,2]){
        const ranks=rankColumns(state,target,mode,focus,columns)
        const id=mode+'/'+themeKeys.map(k=>ranks[k].map(c=>c.k+':'+c.value).join()).join('/')
        if(seen.has(id))continue
        seen.add(id)
        for(const variant of [false,true])for(const rhythm of variant?splitWaves:rhythms){
          const shape=Array.from(rhythm,Number)
          const row=expand(data,state,ranks,opening,shape,minute,false,variant)
          const source={arm:mode,focus,rhythm,columns,policy:variant?'lookahead':'greedy',target:m}
          options.push({row,mode,source,finish:onceHeld(()=>expand(data,state,ranks,opening,shape,minute,true,variant))})
        }
      }
    }
    options.push(...extra(data,state,opening,mode,minute))
    const room=Math.round((1440-minute)*60000)/data.stepMs
    const ranks=rankColumns(state,{stones:[4],candy:false},mode,0,state.cols.length)
    if(opening.some(t=>ranks[t][0].train.some(v=>v>=room))){
      const roots=new Map()
      for(const rhythm of ['442','424','343','244']){
        const shape=Array.from(rhythm,Number),n=shape[0]
        if(!roots.has(n))roots.set(n,deadlineOpening(ranks,opening,n,state.common.length,room))
        const root=roots.get(n)
        if(!root)continue
        const run=held=>expand(data,state,ranks,opening,shape,minute,held,true,root)
        const source={arm:mode,focus:1,rhythm,columns:state.cols.length,policy:'deadline',target:16}
        options.push({row:run(false),mode,source,finish:onceHeld(()=>run(true))})
      }
    }
  }
  state.joint={key,options}
  return options
}
export function reserveExtras(data,state,opening,mode,pack){
  if(!state.fourWavesFit||state.common.length<10)return []
  return reserveNominations(data,state,opening,mode,tally,pack).map(item=>({...item,finish:onceHeld(item.finish)}))
}

// Prepare the original pure-stone orders while the two helpers search.
// The ordinary opening cache holds only one set of these nominations.
export function pureStones(data,state,opening){
  const key=label(opening)
  if(state.stones?.key===key)return state.stones.options
  const options=[]
  for(const mode of ['C','A']){
    for(const columns of state.layers){
      const ranks=rankColumns(state,{stones:[3,4],candy:false},mode,0,columns)
      for(const variant of [false,true])for(const rhythm of variant?splitWaves:rhythms){
        const shape=Array.from(rhythm,Number)
        const apply=held=>expand(data,state,ranks,opening,shape,0,held,variant)
        const source={arm:mode,focus:0,rhythm,columns,policy:variant?'lookahead':'greedy'}
        options.push({row:apply(false),mode,source,finish:onceHeld(()=>apply(true))})
      }
    }
  }
  state.stones={key,options}
  return options
}

// The original dual-stone orders remain eligible when candy is enabled.
// Reuse the same full proposals for the other goal, preserving arm order.
function stoneExtras(data,state,opening,extra){
  const pure=pureStones(data,state,opening)
  if(!state.stones.all){
    const more=extra??['C','A'].flatMap(mode=>reserveExtras(data,state,opening,mode))
    state.stones.all=pure.concat(more)
  }
  return state.stones.all
}

// All plans still carry their candy drops for display. The stones-only
// comparison also applies to ties inside the uncertainty band.
export function stoneWinner(rows,goal){
  return winner(frontier(rows,true),1,{...goal,candy:false})
}

// The browser can supply the same ordered training pool from separate lanes.
// In that case hold the selected callbacks until the owning lane reports.
export function planPair(data,state,opening,goal,minute,training,extra){
  const limit=[0,8,9,10,10][opening.length]
  const count=Math.min(limit,state.common.length)
  if(!count)return
  const small=opening.length<4||count<limit
  const full=[]
  for(let n=count;n>0;n-=opening.length)full.push(Math.min(n,opening.length))
  const shapes=small?[...new Set([full.join(''),full.toReversed().join('')])]:rhythms
  const evaluatePlan=small?compact:expand
  const sides=goal.candy&&goal.stones.length?[0,1,2]:[0]
  const shared=!small&&usesJointPool(opening.length,goal)
  const dual=shared&&goal.stones.length===2&&minute===0&&state.fourWavesFit
  // Smaller openings lack the shared pool. Historical wall-clock plans
  // (minute > 0) keep their original policies and dispatch identities.
  const separate=(minute===0&&!dual&&goal.candy&&goal.stones.length===2&&goal.stones[0]===3&&goal.stones[1]===4)
    ?planPair(data,state,opening,{...goal,candy:false},minute,training,extra):null
  const options=[],stoneOptions=[],pair={},completed=new Map(),rates=[]
  let owned
  function finish(row){
    if(completed.has(row))return completed.get(row)
    const meta={runs:data.held,timeSamples:32,minute,fitPaid:row.paid,missing:limit-count,
      source:row.source,status:count<limit?'partial':'complete'}
    if(training)return {...meta,finish:row.finish}
    const {weights,...out}=row.finish()
    const result={...out,...meta}
    completed.set(row,result)
    return result
  }
  // Retain every owned plan in the free-borrow comparison. No held-out
  // performance enters the list used for the second arm.
  for(const mode of ['C','A']){
    if(shared){
      for(const candidate of training??jointPool(data,state,opening,minute))if(candidate.mode===mode){
        const {row,source,finish}=candidate
        options.push({...score(row,goal,state,rates),mode,source,finish})
      }
    }
    // The shared generators do not nominate the original two-stone ranks:
    // without candy even a tied battle column may lead to a different day.
    if(!shared||(!dual&&!goal.candy&&goal.stones.length===2))for(const columns of state.layers)for(const focus of sides){
      const ranks=rankColumns(state,goal,mode,focus,columns)
      for(const variant of [false,true])for(const rhythm of (small||!variant?shapes:splitWaves)){
        const shape=Array.from(rhythm,Number)
        const run=held=>evaluatePlan(data,state,ranks,opening,shape,minute,held,variant)
        const source={arm:mode,focus,rhythm,columns,policy:small?(variant?'reverse':'reserve'):(variant?'lookahead':'greedy')}
        options.push({...score(run(false),goal,state,rates),mode,source,finish:onceHeld(()=>run(true))})
      }
    }
    // Keep an intact policy (including all its contingent dispatches) as the
    // unit of comparison. Both stone-first targets see the same extensions.
    if(dual){
      stoneOptions.push(...options.filter(r=>r.mode===mode))
      for(const {row,source,finish,mode:arm} of stoneExtras(data,state,opening,extra))if(arm===mode){
        stoneOptions.push({...score(row,goal,state,rates),mode,source,finish})
      }
    }
    const eligible=rows=>rows.filter(r=>r.source.rhythm===full.join(''))
    const describe=rows=>rows.map(x=>({arm:x.mode,source:x.source,shape:x.shape??[],shapes:x.shapes,fitPaid:x.paid,loans:x.loans,late:x.late,paths:x.branches.paths}))
    const compared=dual&&!goal.candy?null:describe(options)
    const stones=side=>dual&&(!goal.candy||side===1)
    function choose(simple){
      if(dual&&!goal.candy)return [stoneWinner(simple?eligible(stoneOptions):stoneOptions,goal)]
      const pool=frontier(simple?eligible(options):options)
      const balanced=winner(pool,0,goal)
      return sides.map(side=>{
        if(stones(side))return stoneWinner(simple?eligible(stoneOptions):stoneOptions,goal)
        if(side===0)return balanced
        const selected=winner(pool,side,goal)
        return side===1?reviewStoneChoice(selected,balanced):selected
      })
    }
    const best=choose(false),easy=choose(true)
    if(mode==='C')owned={best,easy}
    pair[mode]=sides.map(side=>{
      if(side===1&&separate)return separate[mode][0]
      if(stones(side))return {...finish(best[side]),easy:finish(easy[side]),compared:describe(stoneOptions)}
      if(shared&&mode==='A'){
        // Compare with the restricted winners before reading any reporting
        // draws. Keep the original and the complete 442 policies eligible.
        const check=(row,alternatives)=>{
          const pick=reviewOpening(row,alternatives,state.cols,data,minute,goal,side,options.length)
          return pick.review?{...finish(pick.row),clockReview:pick.review}:finish(row)
        }
        const low=check(easy[side],[owned.easy[side]])
        const high=check(best[side],[owned.best[side],easy[side],owned.easy[side]])
        return {...high,easy:low,compared}
      }
      return {...finish(best[side]),easy:finish(easy[side]),compared}
    })
  }
  return pair
}

export function solvePublic(data,opening,goal,arm,side,minute){
  if(cache.get(data)?.revision!==data.revision||!cache.has(data))cache.set(data,{...prepare(data),revision:data.revision})
  const state=cache.get(data)
  const key=[screenKey(opening),goal.stones.join(),goal.candy,minute].join('/')
  if(!state.plans.has(key)){
    const pair=planPair(data,state,opening,goal,minute)
    if(!pair)return
    if(state.plans.size>=2)state.plans.delete(state.plans.keys().next().value)
    state.plans.set(key,pair)
  }
  return state.plans.get(key)[arm][side]
}
