import {nextScreens,screenKey,themeKeys} from './undergroundBranches.mjs'
import {supply,finishWave,mask} from './undergroundPublicJoint.mjs'

// Four-wave nomination for the shared supreme objectives. All choices use
// training data. A clock vector belongs to a prefix, never to a cave alone.
const pop=n=>{let k=0;for(;n;n&=n-1)k++;return k}
const used=(u,c)=>u[0]&c.bits[0]||u[1]&c.bits[1]||u[2]&c.bits[2]
const keyCache=new WeakMap()
function key(s){if(!keyCache.has(s))keyCache.set(s,screenKey(s));return keyCache.get(s)}
function append(a,c){
  const u=a.used,b=c.bits
  return {used:[u[0]|b[0],u[1]|b[1],u[2]|b[2]],blocks:a.blocks|c.blocks,
    picks:[...a.picks,c],sent:a.sent|(1<<themeKeys.indexOf(c.theme)),v:a.v+c.v,cost:a.cost+c.cost}
}
// Dispatch counts are considered in increasing order for one observed
// prefix. With the same reserve price the earlier beam levels are identical.
// Changing the price starts a fresh beam, even on the same screen.
function candidates(order,s,visible,width,cap){
  const ids=visible.map(t=>themeKeys.indexOf(t))
  let beam,discount,level
  function extend(lists){
    const options=[],seen=new Map()
    for(const a of beam)for(const t of ids){
      if(a.sent&(1<<t))continue
      let depth=0
      for(const c of lists[t]){
        if(used(a.used,c)||pop(a.blocks|c.blocks)>cap-9+s.ord+level)continue
        const sent=a.sent|(1<<t),group=seen.get(sent)
        const x=a.used[0]|c.bits[0],y=a.used[1]|c.bits[1],z=a.used[2]|c.bits[2]
        // Keep the first occurrence of every distinct action, including
        // actions outside the beam. Insert equal ranks in original order.
        if(!group?.some(u=>u[0]===x&&u[1]===y&&u[2]===z)){
          if(group)group.push([x,y,z])
          else seen.set(sent,[[x,y,z]])
          const rank=(a.v+c.v)-discount*(a.cost+c.cost)
          if(options.length<width||rank>options[width-1].rank){
            let j=Math.min(width-1,options.length)
            while(j&&options[j-1].rank<rank){options[j]=options[j-1];j--}
            const b=append(a,c)
            b.rank=rank
            options[j]=b
          }
        }
        if(++depth===6)break
      }
    }
    beam=options
  }
  return n=>{
    const price=10-s.ord-n>=4?1:.64
    if(price!==discount){
      discount=price;level=0
      beam=[{used:s.used,blocks:s.blocks,picks:[],sent:0,v:0,cost:0}]
    }
    while(level<n){extend(discount===1?order[0]:order[1]);level++}
    return beam
  }
}
function first(order,s,opening,cap){
  const visible=mask(opening)
  let best,high=-Infinity
  const average=order[0].reduce((v,[c])=>v+c.v-c.cost,0)/12
  const options=candidates(order,s,opening,24,cap)
  for(let n=1;n<=4;n++)for(const a of options(n)){
    let next=0
    for(let i=0;i<12;i++){
      if(a.sent&(1<<i))continue
      const c=order[1][i].find(c=>!used(a.used,c))
      next+=(visible&(1<<i)?1:n/8)*(c.v-.64*c.cost)
    }
    const guide=a.rank-n*average+.43*next-.012*(n-3)**2
    if(guide>high){high=guide;best=a}
  }
  return best
}
function advance(s,a,room){
  const clocks=new Float64Array(32)
  let peak=0,early=0,ord=s.ord
  for(const c of a.picks){
    const shift=ord++*7
    for(let j=0;j<32;j++)clocks[j]=Math.max(clocks[j],c.train[(j+shift)&31])
  }
  for(let j=0;j<32;j++){
    clocks[j]+=s.clocks[j];peak=Math.max(peak,clocks[j]);early+=clocks[j]<room
  }
  return {clocks,peak,ord,gain:a.v*early/32,blocks:a.blocks,used:a.used}
}
// Scores depend on start times. Only the matching can be reused across
// equal inventories. Keep the untruncated reserve lists for dense conflicts.
function endings(ranks,cap){
  const cache=new Map()
  return s=>{
    const id=s.ord+'/'+s.used.join('/')
    if(cache.has(id))return cache.get(id)
    // One trip left: finishWave would sort by the first eligible value
    // and take the first maximum. Keep the same visible order on ties.
    if(s.ord===9){
      const top=Object.create(null)
      for(const [i,theme] of themeKeys.entries()){
        const c=ranks[i].find(c=>!used(s.used,c))
        top[theme]={picks:[c],v:c.v}
      }
      return visible=>{
        let best=top[visible[0]]
        for(let i=1;i<visible.length;i++)if(top[visible[i]].v>best.v)best=top[visible[i]]
        return best
      }
    }
    const lists=ranks.map(list=>{
      const out=[]
      for(const c of list)if(!used(s.used,c)){out.push(c);if(out.length===10)break}
      return out
    })
    const memo=new Map()
    const get=visible=>{
      const m=mask(visible)
      if(!memo.has(m)){
        const n=10-s.ord
        const picks=finishWave(lists,visible,n,s,cap)??finishWave(ranks,visible,n,s,cap)
        memo.set(m,{picks,v:picks.reduce((v,c)=>v+c.v,0)})
      }
      return memo.get(m)
    }
    if(cache.size>=1000)cache.clear()
    cache.set(id,get);return get
  }
}

export function adaptive(state,opening,mode,data,minute){
  const ranks=supply(state,mode,0),cap=state.common.length
  const order=[1,.64].map(w=>ranks.map(list=>{
    const keep=[]
    for(const c of list.slice().sort((a,b)=>(b.v-w*b.cost)-(a.v-w*a.cost)||b.loan-a.loan||a.k-b.k)){
      if(!keep.some(d=>d.v>=c.v&&d.bits.every((x,j)=>(x&c.bits[j])===x)))keep.push(c)
    }
    return keep
  }))
  const end=endings(ranks,cap),room=Math.round((1440-minute)*60000)/data.stepMs
  const peak=state.cols.reduce((m,c)=>Math.max(m,...c.train),0)
  const safeDay=minute===0&&state.fourWavesFit
  const suffixes=new Map()
  const root={clocks:new Float64Array(32),ord:0,used:[0,0,0],blocks:0}
  function propose(s,visible,depth,a){
    const step=safeDay?{gain:a.v,ord:s.ord+a.picks.length,used:a.used,blocks:a.blocks}:advance(s,a,room)
    const deck=nextScreens(visible,a.picks.map(c=>c.theme))
    let total=0
    const children=[]
    if(depth===2){
      const solve=end(step),safe=safeDay||step.peak+peak<room
      for(const t of deck){
        const reply=solve(t)
        total+=safe?reply.v:advance(step,reply,room).gain
        children.push(reply)
      }
    }else{
      // Only when collection is certain can the same remaining supply
      // and observed screen share a suffix across different clock histories.
      let memo
      if(safeDay&&depth===1){
        const id=step.ord+'/'+step.used.join('/')
        if(!suffixes.has(id))suffixes.set(id,new Map())
        memo=suffixes.get(id)
      }
      for(const t of deck){
        const k=memo&&mask(t)
        let best=memo?.get(k)
        if(!best){
          // Compare complete suffixes for the current visible screen.
          const left=10-step.ord,options=candidates(order,step,t,4,cap)
          for(let n=Math.max(1,left-4*(2-depth));n<=Math.min(4,left-(2-depth));n++){
            const [action]=options(n)
            const trial=propose(step,t,depth+1,action)
            if(!best||trial.value>best.value+1e-12)best=trial
          }
          memo?.set(k,best)
        }
        children.push(best);total+=best.value
      }
    }
    return {picks:a.picks,deck,children,value:step.gain+total/deck.length}
  }
  const plan=propose(root,opening,0,first(order,root,opening,cap))
  return (held,tally)=>{
    const meter=tally(data,[0,0,0,0],minute,held),nodes=held?{}:null,shapes={}
    let paths=0
    function visit(node,path,depth,ord,p,shape){
      const {picks,deck,children}=node
      if(held)nodes[path]={trips:picks.map(c=>c.k)}
      meter.record(picks,depth,p,ord)
      const form=shape+picks.length
      if(!deck){paths++;shapes[form]=(shapes[form]??0)+p;return}
      for(let i=0;i<deck.length;i++)visit(children[i],held?(path?path+'/':'')+key(deck[i]):'',depth+1,ord+picks.length,p/deck.length,form)
    }
    visit(plan,'',0,0,1,'')
    return {...meter.result(),first:plan.picks.map(c=>c.k),shape:null,shapes,branches:{opening,paths,nodes},count:10,visits:4}
  }
}
