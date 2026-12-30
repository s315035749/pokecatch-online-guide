import {screenKey,nextScreens,themeKeys} from './undergroundBranches.mjs'
import {branchView} from './undergroundBranchView.mjs'
import {rewards} from './undergroundPublic.mjs'
import {evaluate} from './undergroundGoals.mjs'
import {weighted,product} from './undergroundPublicRangeOrder.mjs'
import {depthTally} from './undergroundPublicDepth.mjs'

const deadline=86400000
const labels=new WeakMap()
function label(bays){
  if(!labels.has(bays))labels.set(bays,screenKey(bays))
  return labels.get(bays)
}
const bit=t=>1<<themeKeys.indexOf(t)
const mask=bays=>bays.reduce((m,t)=>m|bit(t),0)
export class RangeIssue extends Error {}
function requirePlan(ok,reason){
  if(!ok)throw new RangeIssue(reason)
}
const zero={mean:0,p10:0,p50:0,p90:0}

// The published exchange, opening probabilities and shard equivalents are
// linear in the seven expected resources for a fixed goal. Use the site's
// own scoring on each column, never add the exchange budget twice or add
// marginal percentiles. A and C both use already credited loan rewards.
function fields(goal){
  const example={shards:0,geodes:[0,0,0,0,0],candy:0}
  const scores=rewards(goal,example)
  let n=9
  const buy=goal.stones.length===5?null:goal.stones.filter(i=>i!==4).at(-1)
  const order=scores.map(({tier})=>({
    tier,index:tier==='eq'?7:tier==='candy'?6:tier===4?5:n++,
    extra:tier===buy?n++:null
  }))
  function read(t){
    const v=new Float64Array(n)
    v[0]=t.shards;v.set(t.geodes,1);v[6]=t.candy
    const all=evaluate(t)
    v[7]=all.eq;v[8]=all.stones[3]
    rewards(goal,t).forEach((line,i)=>{
      const {index,extra}=order[i]
      v[index]=line.n
      if(extra!==null)v[extra]=line.credit
    })
    return v
  }
  function format(get){
    const targets=order.map(({tier,index,extra})=>({tier,n:get(index),credit:extra===null?zero:get(extra)}))
    const tier=targets.find(t=>t.tier===3)
    const geodes=[1,2,3,4,5].map(get)
    return {shards:get(0),geodes,candy:get(6),eq:get(7),supreme:geodes[4],
      legendary:{direct:get(8),withExchange:tier?.n??null,credit:tier?.credit??null},targets}
  }
  return {read,format,n}
}

const intersects=(state,b)=>state.x&b[0]||state.y&b[1]||state.z&b[2]
function addBits(state,b){
  requirePlan(!intersects(state,b),'repeated-owner-uid')
  state.x|=b[0];state.y|=b[1];state.z|=b[2]
}

// The solver binds a fresh hypothetical friend to each dispatch ordinal.
// A repeated template in another wave is legal. Only owned UIDs enter bits.
function reader(data,cols,arm,metrics,depth){
  const waves=Array.from({length:10},()=>new Map()),amounts=[]
  function read(keys,ordinal,bays){
    requirePlan(keys?.length>0&&ordinal+keys.length<=10,'incomplete-route')
    const cache=waves[ordinal]
    let id=0
    for(const k of keys)id=id*(cols.length+1)+k+1
    let wave=cache.get(id)
    if(!wave){
      const value=new Float64Array(metrics.n),times=new Float64Array(32)
      wave={value,times,x:0,y:0,z:0,sent:[],mask:0,loans:0,minutes:0,floors:0}
      for(let i=0;i<keys.length;i++){
        const k=keys[i],c=cols[k]
        requirePlan(c&&(!c.loan||arm==='A'),'ineligible-column')
        addBits(wave,c.bits)
        wave.floors+=depth.add(k,ordinal+i)
        wave.loans+=c.loan
        const role=bit(c.theme)
        requirePlan(!(role&wave.mask),'repeated-bay')
        wave.mask|=role;wave.sent.push(c.theme)
        const a=amounts[k]??=metrics.read(c.trip)
        for(let h=0;h<value.length;h++)value[h]+=a[h]
        const shift=7*(ordinal+i)
        for(let j=0;j<32;j++)times[j]=Math.max(times[j],c.test[(j+shift)&31])
      }
      for(const t of times)wave.minutes+=t
      wave.minutes*=data.stepMs/(32*60000)
      cache.set(id,wave)
    }
    requirePlan((wave.mask&mask(bays))===wave.mask,'wrong-bay')
    return wave
  }
  return read
}

function arrive(parent,wave,n,stepMs){
  const clock=parent.clock?new Float64Array(32):null
  const row={x:parent.x,y:parent.y,z:parent.z,clock,values:parent.values.slice(),next:null}
  addBits(row,[wave.x,wave.y,wave.z])
  let early=32
  if(clock)for(let j=0;j<32;j++){
    clock[j]=parent.clock[j]+wave.times[j]
    if(clock[j]*stepMs>=deadline)early--
  }
  for(let i=0;i<n;i++){
    row.values[i]+=wave.value[i]
    if(clock)row.values[n+i]+=wave.value[i]*early/32
  }
  const t=clock?2*n:n
  row.values[t]+=wave.minutes
  row.values[t+1]+=wave.loans
  row.values[t+2]=1-early/32
  row.values[t+3]+=wave.floors
  return row
}

// An observation pins the actual physical bays. A partial next screen
// restricts the draw to consistent subsets; equal permutation counts cancel.
function successors(bays,wave,observed){
  if(observed&&!observed.includes(''))return [observed]
  const deck=nextScreens(bays,wave.sent)
  if(!observed)return deck
  return deck.filter(s=>observed.every(k=>!k||s.includes(k)))
}

function tree(ctx){
  const {plan,read,n,view,refreshes,data}=ctx
  const {opening,nodes}=plan.branches
  // Skip per-prefix clock vectors only when even the worst trip of the
  // whole published panel in every wave would be collected on time.
  const safe=data.panels.every(p=>Math.max(...p[1])*plan.waves.length*data.stepMs<deadline)
  const t=safe?n:2*n
  const root={x:0,y:0,z:0,clock:safe?null:new Float64Array(32),values:new Float64Array(t+4)}
  let fixed=root.values,paths=0,late=false
  const rows=[]
  function visit(bays,path,depth,ord,parent,den,rhythm=0){
    const picks=nodes[path]?.trips,wave=read(picks,ord,bays)
    const memo=parent.next??=new Map()
    let row=memo.get(wave)
    // Reuse only the additive accounting for equal ordered dispatches.
    // The decision below still comes from the complete observed prefix.
    if(!row){
      row=arrive(parent,wave,n,data.stepMs)
      memo.set(wave,row)
    }
    const sent=ord+picks.length
    rhythm=rhythm*10+picks.length
    if(sent===view.collected)fixed=row.values
    requirePlan(sent<=plan.count&&depth<plan.waves.length,'incomplete-route')
    if(sent===plan.count){
      // An adaptive plan may explicitly finish all trips in fewer waves.
      requirePlan(depth+1===plan.waves.length||plan.shapes?.[rhythm]>0,'incomplete-route')
      if(!row.times){
        row.den=den;row.times=0;rows.push(row)
        late||=row.values[t+2]>0
        row.clock=null
      }
      // Identical wave sizes imply the same fan-out at each depth.
      row.times++
      paths++
      return
    }
    const deck=successors(bays,wave,refreshes[depth])
    const prefix=path?path+'/':''
    for(const next of deck)visit(next,prefix+label(next),depth+1,sent,row,den*deck.length,rhythm)
  }
  visit(opening,'',0,0,root,1)
  return {paths,units:rows.length,method:'dispatch-trie',fixed,late,t,summary:weighted(rows)}
}

// Compact plans use a fixed wave size and one action per visible screen.
// Check the worst incoming clock lane and the union of previously used UIDs
// per screen before combining histories. The publisher uses a stratified
// prior for a small-bay deadline. Do not label that prior exact if it binds.
function compact(ctx){
  const {plan,read,n,view,refreshes,data}=ctx
  const {opening,byWave}=plan.branches
  const start=bays=>({bays,ways:0,x:0,y:0,z:0,ticks:new Float64Array(32)})
  const root=start(opening),levels=[]
  root.ways=1
  const blank=()=>new Float64Array(n+4)
  const fixed=blank()
  let layer=[root],ordinal=0,paths=1
  for(let i=0;i<byWave.length;i++){
    const next=new Map()
    let degree
    levels.push({layer,histories:paths})
    for(const row of layer){
      const ids=byWave[i][label(row.bays)]?.trips
      const wave=read(ids,ordinal,row.bays)
      requirePlan(ids.length===plan.shape[i],'incomplete-route')
      addBits(row,[wave.x,wave.y,wave.z])
      row.delta=blank()
      row.delta.set(wave.value);row.delta[n]=wave.minutes;row.delta[n+1]=wave.loans
      row.delta[n+3]=wave.floors
      if(ordinal+ids.length<=view.collected){
        for(let j=0;j<fixed.length;j++)fixed[j]+=row.delta[j]
      }
      for(let j=0;j<32;j++){
        row.ticks[j]+=wave.times[j]
        requirePlan(row.ticks[j]*data.stepMs<deadline,'compact-clock-overlap')
      }
      if(i+1===byWave.length)continue
      row.children=successors(row.bays,wave,refreshes[i]).map(bays=>{
        const key=label(bays)
        if(!next.has(key))next.set(key,start(bays))
        const child=next.get(key)
        child.ways+=row.ways
        child.x|=row.x;child.y|=row.y;child.z|=row.z
        for(let j=0;j<32;j++)child.ticks[j]=Math.max(child.ticks[j],row.ticks[j])
        return child
      })
      degree??=row.children.length
      requirePlan(row.children.length===degree,'variable-compact-wave')
    }
    paths*=degree??1
    ordinal+=plan.shape[i]
    layer=[...next.values()]
  }
  requirePlan(ordinal===plan.count,'incomplete-route')
  const cost=i=>levels[i].histories+levels[i].layer.length*(paths/levels[i].histories)
  let cut=0
  for(let i=1;i<levels.length;i++)if(cost(i)<cost(cut))cut=i
  const groups=levels[cut].layer
  const stack=levels.map(blank)
  function append(row,i,before,end){
    const next=stack[i]
    for(let j=0;j<before.length;j++)next[j]=before[j]+row.delta[j]
    if(!end&&i===cut)row.starts.push(next.slice())
    else if(!row.children)end.push(next.slice())
    else for(const child of row.children)append(child,i+1,next,end)
  }
  for(const g of groups){
    g.starts=[];g.ends=[]
    if(g.children)for(const child of g.children)append(child,cut+1,blank(),g.ends)
    else g.ends.push(blank())
  }
  append(root,0,blank(),null)
  const count=groups.reduce((s,g)=>s+g.starts.length*g.ends.length,0)
  requirePlan(count===paths,'incomplete-route')
  return {paths,units:cost(cut),method:'screen-products',fixed,late:false,t:n,summary:product(groups,count)}
}

function subtract(d,k){
  return {mean:Math.max(0,d.mean-k),p10:Math.max(0,d.p10-k),p50:Math.max(0,d.p50-k),p90:Math.max(0,d.p90-k)}
}

export function describeRange(data,plan,selection,bays,refreshes,done,prepared,depthAt){
  const {goal,arm}=selection
  const view=branchView(plan.branches,bays,plan.count,{refreshes,done},k=>data.columns[k])
  requirePlan(!view.invalid,'invalid-observation')
  const metrics=fields(goal),n=metrics.n
  const depth=depthTally(depthAt,plan.count)
  const read=reader(data,prepared,arm,metrics,depth)
  const ctx={plan,read,n,view,refreshes,data}
  const small=!!plan.branches.byWave
  const {paths,units,method,fixed,late,t,summary}=small?compact(ctx):tree(ctx)
  requirePlan(paths>0&&(refreshes.length||paths===plan.branches.paths),'incomplete-route')
  const columns=new Map()
  const get=i=>{
    if(!columns.has(i))columns.set(i,summary(i))
    return columns.get(i)
  }
  function report(field,collected=0){
    const full=metrics.format(field)
    const paid=late?metrics.format(i=>field(n+i)):full
    return {full,paid,minutes:field(t),loans:field(t+1),depth:depth.report(field(t+3),collected)}
  }
  const total=report(get)
  const remaining=!view.collected?total:report(i=>view.collected===plan.count?zero:subtract(get(i),fixed[i]),view.collected)
  return {status:plan.status,count:plan.count,cap:plan.count+plan.missing,missing:plan.missing,visits:plan.waves.length,
    collected:view.collected,left:plan.count-view.collected,paths,units,method,total,remaining,
    late:late?get(t+2).mean:0,timingSamples:plan.timeSamples,runs:plan.runs}
}
