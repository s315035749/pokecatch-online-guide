import {nextScreens,screenKey,themeKeys} from './undergroundBranches.mjs'
import {goalModel,chooseGoal} from './undergroundBoxGoals.mjs'
import {bayAssignments,yieldPolicy} from './undergroundBoxAssignments.mjs'
import {marginal,deadlineWeight} from './undergroundBoxMidnight.mjs'
import {dispatchDetails} from './undergroundBoxLoans.mjs'

export const ordered=t=>[t.theme,t.fromFloor,t.order,t.bans,t.loan?.id,t.loan?.shiny,t.borrowTier]
const bitCount=n=>{let k=0;while(n){n&=n-1;k++}return k}
const screenId=s=>s.reduce((x,k)=>x|1<<themeKeys.indexOf(k),0)
const size=x=>x.reduce((s,n)=>s+n,0)
const values=(row,goal)=>[row.scores[0]??0,row.candy]
function matrices(group,goal,focus,remaining,owned){
  // The maximum 10 bits refer to disjoint reservations, never to Box slots.
  const allowed=group.map(s=>s.filter(x=>!owned||!x.trip.loan))
  if(allowed.some(s=>!s.length))return
  const scale=[0,0,0]
  for(const s of allowed)for(const e of s)[...values(e.actual,goal),e.actual.scores[1]??0].forEach((v,i)=>scale[i]=Math.max(v,scale[i]))
  const utility=x=>{
    const [stone,candy]=values(x,goal),a=stone/(scale[0]||1),b=candy/(scale[1]||1)
    if(focus==='tiers')return a+(x.scores[1]??0)/(scale[2]||1)
    if(focus==='secondary')return (x.scores[1]??0)/(scale[2]||1)
    if(!goal.stones.length||focus==='candy')return b
    if(!goal.candy||focus==='stones')return a
    return a+b
  }
  const allowance=remaining/Math.ceil(group.length/4)
  const rows=allowed.map((seat,index)=>{
    const best=new Map()
    for(const entry of seat){
      const {trip,actual}=entry,prev=best.get(trip.theme),score=utility(actual)*deadlineWeight(trip,allowance)
      if(!prev||score>prev.score||score===prev.score&&trip.minutes<prev.trip.minutes)
        best.set(trip.theme,{score,trip,index})
    }
    const mean=size([...best.values()].map(e=>e.score))/best.size
    return {best,mean,index}
  })
  const mean=size(rows.map(x=>x.mean))/rows.length
  return {rows,mean}
}
// For a short suffix, evaluate each present dispatch against the average
// optimal final matching over its own legal refreshes, before picking it.
function closeout(matrix,opening,mask,root,pack=false){
  const nodes=new Map(),start=mask^root.used,remaining=bitCount(start)+root.picks.length
  const children=[]
  nodes.set('',{screen:opening,trips:root.picks,children,offset:0})
  // When both cards start from the same reservations, the full-wave
  // proposals are a subset of the flexible ones. Score each (visible
  // screen, remaining roles) once, preserving first-wins order for both.
  const limit=Math.min(4,bitCount(start))
  const minimum=pack&&bitCount(start)<=4?limit:Math.max(1,bitCount(start)-4)
  const full=pack?new Map([['',{...nodes.get('')}]]):null
  function last(screen,m){
    const id=m+'/'+screenId(screen)
    if(!nodes.has(id)){
      const best=bayAssignments(matrix.rows,screen,m,0,bitCount(m))
      nodes.set(id,{trips:best.picks,children:[],screen,score:best.score,offset:remaining-bitCount(m)})
    }
    return id
  }
  const keep=new Set([''])
  for(const s of nextScreens(opening,root.picks.map(t=>t.theme))){
    const id='mid/'+screenId(s);children.push(id);keep.add(id)
    const proposals=new Map()
    for(const bias of [0,1]){
      const acts=bayAssignments(matrix.rows,s,start,bias)
      for(let k=minimum;k<=limit;k++){
        const top=acts.filter(r=>r.picks.length===k).sort((a,b)=>b.score-a.score).slice(0,2)
        for(const row of top)proposals.set(row.picks.map(t=>matrix.rows.findIndex(r=>r.best.get(t.theme)?.trip===t)+'-'+t.theme).join(),row)
      }
    }
    let best,packed
    for(const action of proposals.values()){
      const left=start^action.used,tail=left?nextScreens(s,action.picks.map(t=>t.theme)).map(t=>last(t,left)):[]
      const score=size(action.picks.map(t=>matrix.rows.find(r=>r.best.get(t.theme)?.trip===t).best.get(t.theme).score))+
        (tail.length?size(tail.map(t=>nodes.get(t).score))/tail.length:0)
      const row={score,screen:s,trips:action.picks,children:tail,offset:root.picks.length}
      if(!best||score>best.score)best=row
      if(full&&row.trips.length===limit&&(!packed||score>packed.score))packed=row
    }
    if(full){
      // Distinct graph nodes keep the per-card memoization in join local.
      for(const k of packed.children)if(!full.has(k))full.set(k,{...nodes.get(k)})
      full.set(id,packed)
    }
    nodes.set(id,best);for(const k of best.children)keep.add(k)
  }
  for(const k of nodes.keys())if(!keep.has(k))nodes.delete(k)
  return {free:{root:'',nodes,remaining},easy:pack&&{root:'',nodes:full,remaining}}
}
function candidate(matrix,screen,mask,horizon,root){
  const memo=new Map(),remaining=bitCount(mask^root.used)+root.picks.length,rootId=[screenId(screen),mask,horizon].join('/')
  function visit(visible,unused,h){
    const id=[screenId(visible),unused,h].join('/')
    if(memo.has(id))return id
    const left=bitCount(unused),floor=Math.max(1,left-4*(h-1))
    let action=root
    if(id!==rootId){
      action=bayAssignments(matrix.rows,visible,unused,1,left<=4?left:0,
        (score,k)=>k<floor?-Infinity:score+matrix.mean*.055*k)
      if(!action)throw Error('NO_CONTINUATION')
    }
    const nextMask=unused^action.used,children=[]
    const node={trips:action.picks,children,screen:visible,offset:id===rootId?0:remaining-left}
    memo.set(id,node)
    if(nextMask)for(const next of nextScreens(visible,node.trips.map(t=>t.theme)))children.push(visit(next,nextMask,h-1))
    return id
  }
  visit(screen,mask,horizon)
  return {root:rootId,nodes:memo,remaining}
}
function formations(seats,{scope,hypothesis,providers,input}){
  return seats.map((seat,index)=>seat.map(({row,actual})=>{
    const provider=hypothesis&&{...hypothesis,provider:providers[index]}
    const trip=dispatchDetails(scope,{trips:[row],shards:row.shards,eq:row.eq},input.context,provider).trips[0]
    return {trip,actual}
  }))
}

// Additional policies use either a full opening with the protected pairs,
// or a fixed dispatch followed by a fresh, disjoint set of reservations.
// A refresh is only consulted inside its own visible child decision.
export function* regroupOptions(groups,env,remaining,opening,picks){
  const {goal,focus}=env
  const axes=goal.stones.length?['stones',...goal.stones.length>1&&goal.stones.length<5?['secondary','tiers']:[]]:[]
  if(goal.candy)axes.push('candy')
  if(goal.candy&&goal.stones.length&&focus==='balanced')axes.push('balanced')
  for(const seats of groups){
    const group=formations(seats,env),mask=(1<<group.length)-1
    for(const axis of axes){
      const matrix=matrices(group,goal,axis,remaining,false)
      const start=picks?{picks,used:0}:bayAssignments(matrix.rows,opening,mask,1,4)
      const left=bitCount(mask^start.used)
      if(left<=8){
        const {easy,free}=closeout(matrix,opening,mask,start,true)
        yield {easy:true,graph:easy}
        if(left>4)yield {easy:false,graph:free}
      }else yield {easy:false,graph:candidate(matrix,opening,mask,4,start)}
    }
  }
}

export function fromOriginal(plan){
  const {byWave,nodes,opening}=plan.branches,memo=new Map()
  function visit(screen,w,key,ord){
    const id=byWave?w+':'+screenKey(screen):key
    if(memo.has(id))return id
    const trips=(byWave?byWave[w][screenKey(screen)]:nodes[key]).trips,children=[]
    memo.set(id,{trips,children,screen,offset:ord})
    if(ord+trips.length<plan.count)for(const next of nextScreens(screen,trips.map(t=>t.theme)))
      children.push(visit(next,w+1,(key?key+'/':'')+screenKey(next),ord+trips.length))
    return id
  }
  return {root:visit(opening,0,'',0),nodes:memo,remaining:plan.count}
}
// Exact conditional branch weights. Marginal samples keep floor and duration
// paired and use the same ordinal permutation as the personal solver.
// Pool only scalar summaries of identical ordered waves during one search.
// A column includes its ordinal: changing the dispatch order changes the
// duration/floor pairing. Do not retain 10,000 observations for every node.
export const waveBook=origin=>({ids:new Map(),waves:new Map(),origin})
export function price(graph,goal,profile,remaining,from=graph.root,book=waveBook(),model=goalModel(goal,profile)){
  const n=graph.nodes.get(from).trips[0].trials
  const timing=new Map(),byTrip=new Map(),rootOrd=graph.nodes.get(from).offset
  // Replays keep the original sample columns. A fresh search starts its
  // own columns at the selected root. Both count only the remaining trips.
  const columnOrigin=book.origin??rootOrd
  const hist={},paths={},elapsed=[]
  const stack=[]
  let latest=0,mass=0,visits=0,minutes=0,loans=0,complete=0,prefixes=0
  const deadline=Math.round(remaining*60000)
  function samples({col,k}){
    if(!col.samples[k]){
      const sample=marginal(col.t,n,k)
      for(let i=0;i<n;i++)sample.lengths[i]=Math.round(sample.lengths[i]*60000)
      col.samples[k]=sample
    }
    return col.samples[k]
  }
  function wave(node){
    const rows=node.trips.map((t,j)=>{
      const key=t.clock??t
      // Distinct reservations keep their own payments, even if their
      // paired clock observations give the very same wave bounds.
      const timingKey=t.clock&&book.clockId?book.clockId(t.clock):key
      if(!book.ids.has(timingKey))book.ids.set(timingKey,book.ids.size)
      if(!byTrip.has(key))byTrip.set(key,{t,frequency:0,paid:new Map(),samples:[]})
      return {col:byTrip.get(key),k:node.offset-columnOrigin+j,id:book.ids.get(timingKey)}
    })
    const key=n+':'+rows[0].k+':'+rows.map(r=>r.id).join('/')
    let stats=book.waves.get(key)
    if(!stats){
      const columns=rows.map(r=>samples(r).lengths)
      let total=0,min=Infinity,max=0
      for(let i=0;i<n;i++){
        let delta=0
        for(let j=0;j<columns.length;j++)delta=Math.max(delta,columns[j][i])
        total+=delta;min=Math.min(min,delta);max=Math.max(max,delta)
      }
      stats={duration:total/n/60000,min,max}
      book.waves.set(key,stats)
    }
    return {rows,...stats}
  }
  // Reconstruct this exact prefix only if its range straddles midnight.
  // All earlier ordinals remain paired, including those in fully paid waves.
  function arrivals(d){
    const frame=stack[d],times=elapsed[d+1]??=new Float64Array(n)
    if(!frame.ready){
      const before=d?arrivals(d-1):(elapsed[0]??=new Float64Array(n))
      times.fill(0)
      for(const row of frame.info.rows){
        const {lengths}=samples(row)
        for(let i=0;i<n;i++)times[i]=Math.max(times[i],lengths[i])
      }
      for(let i=0;i<n;i++)times[i]+=before[i]
      frame.ready=true
    }
    return times
  }
  function walk(id,weight,d,rhythm,lo,hi){
    prefixes++
    const node=graph.nodes.get(id)
    if(!timing.has(id))timing.set(id,wave(node))
    const info=timing.get(id)
    // A DFS visits siblings sequentially. Keep one arrival frame per
    // depth and always invalidate it on the next prefix.
    const frame=stack[d]??={}
    frame.info=info
    frame.ready=false
    lo+=info.min;hi+=info.max
    // Conservative expiry bound only. Never count a mixed wave from a bound.
    latest=Math.max(latest,hi)
    let paid=hi<deadline?n:0,times
    if(lo<deadline&&hi>=deadline){
      times=arrivals(d)
      for(let i=0;i<n;i++)if(times[i]<deadline)paid++
    }
    for(const row of info.rows){
      const {col}=row
      col.frequency+=weight
      if(col.t.loan)loans+=weight
      if(paid===n)col.all=(col.all??0)+weight
      else if(paid){
        const {floors}=samples(row)
        for(let i=0;i<n;i++)if(times[i]<deadline)col.paid.set(floors[i],(col.paid.get(floors[i])??0)+weight)
      }
    }
    minutes+=weight*info.duration;visits+=weight
    const path=rhythm+node.trips.length
    if(node.children.length){for(const key of node.children)walk(key,weight/node.children.length,d+1,path,lo,hi)}
    else{mass+=weight;complete+=paid/n*weight;hist[path]=(hist[path]??0)+weight;paths[path]=(paths[path]??0)+1}
  }
  walk(from,1,0,'',0,0)
  function totals(full){
    const out={scores:[],errors:[],geodes:[0,0,0,0,0],count:0,eq:0,geodeEq:0,candy:0,shards:0,excluded:0}
    for(const {t,frequency,paid,all=0} of byTrip.values()){
      const mean=[],second=[]
      for(const [f,k] of Object.entries(t.terminal)){
        const r=model.endpoint(t,+f),p=full?frequency*k/n:(k*all+(paid.get(+f)??0))/n
        out.count+=p
        for(const key of ['eq','geodeEq','candy','shards'])out[key]+=p*r[key]
        for(let i=0;i<5;i++)out.geodes[i]+=p*r.geodes[i]
        r.scores.forEach((v,i)=>{mean[i]=(mean[i]??0)+p*v;second[i]=(second[i]??0)+p*v*v})
      }
      mean.forEach((x,i)=>{out.scores[i]=(out.scores[i]??0)+x;out.errors[i]=(out.errors[i]??0)+Math.sqrt(Math.max(0,frequency*second[i]-x*x)/(n-1))})
    }
    return out
  }
  const full=totals(true),scheduled=complete>=1-1e-10?full:totals(false)
  if(Math.abs(mass-1)>1e-8||Math.abs(full.count-(graph.remaining-rootOrd))>1e-7)throw Error('BAD_PATH_MASS')
  return {latest,minutes,visits,expectedLoans:loans,count:graph.remaining-rootOrd,goalTotals:full,today:{full,scheduled,complete,remaining},hist,paths,mass,prefixes,n}
}

// Compare the decisions on every reachable screen, not rounded rewards or
// just the visible opening. Children are in nextScreens order on both sides.
export function samePolicy(a,b){
  if(a.remaining!==b.remaining)return false
  function same(x,y){
    const l=a.nodes.get(x),r=b.nodes.get(y)
    return l.trips.length===r.trips.length&&l.children.length===r.children.length&&
      JSON.stringify(l.trips.map(ordered))===JSON.stringify(r.trips.map(ordered))&&
      l.children.every((id,i)=>same(id,r.children[i]))
  }
  return same(a.root,b.root)
}

// Compose complete alternatives from the solver's verified groups. Put each
// selected template in its own physical slot before matching visible bays.
export async function optimize(report,env,left){
  const {goal,focus,profile,job,input,hypothesis,groups}=env
  const mode=input.dynamic.mode,opening=input.target.themes,remaining=left()
  const rows=[],unique=new Set(),book=waveBook(),model=goalModel(goal,profile)
  book.clockId=env.clockId
  const quote=(make,horizon)=>{
    const graph=make()
    return price(graph,goal,profile,horizon,graph.root,book,model)
  }
  // Keep the decisions needed to rebuild a contender, not dozens of full
  // trees. Rebuilding the winner uses verified rows and never battles again.
  function add(make,label){
    rows.push({...quote(make,remaining),label,branches:make})
  }
  add(()=>fromOriginal(report.income),'original-income')
  add(()=>fromOriginal(report.easy),'original-easy')
  for(const plan of env.fallback??[])add(()=>fromOriginal(plan),'baseline')
  for(const [g,seats] of groups.entries()){
    const count=seats.length
    // A one-wave group only has measurements for the current screen.
    if(count<=4||mode==='easy')continue
    const group=formations(seats,env)
    const axes=['stones',...goal.stones.length>1&&goal.stones.length<5?['secondary','tiers']:[],...goal.candy?['candy','balanced']:[]]
    const hasGuest=group.some(s=>s.some(e=>e.trip.loan))
    for(const axis of goal.stones.length?axes:['candy'])for(const owned of hasGuest?[false,true]:[false]){
      const matrix=matrices(group,goal,axis,remaining,owned)
      if(!matrix)continue
      const mask=(1<<count)-1
      for(const reserve of [1,0]){
        const options=bayAssignments(matrix.rows,opening,mask,reserve)
        for(let k=1;k<=4;k++){
          const best=options.filter(x=>x.picks.length===k).sort((a,b)=>b.score-a.score)[0]
          if(!best)continue
          const signature=JSON.stringify([g,best.picks.map(ordered),owned,axis])
          if(unique.has(signature))continue
          unique.add(signature)
          // Yield between complete policies so cancellation can drop the job.
          await yieldPolicy()
          if(job.cancelled)return
          const label=[owned?'own':'free',g,k,reserve,axis].join('/')
          add(()=>candidate(matrix,opening,mask,4,best),label)
          if(reserve&&count-k<=8&&(!owned||!hypothesis))add(()=>closeout(matrix,opening,mask,best).free,'tail/'+label)
        }
      }
    }
  }
  // Compute one common final horizon after the search. Only the policies
  // with a sample reaching that horizon need another deadline integration.
  const horizon=left()
  if(horizon!==remaining)for(const row of rows){
    if(row.latest>=Math.round(horizon*60000))Object.assign(row,quote(row.branches,horizon))
    else row.today.remaining=horizon
  }
  const longest=Math.max(...rows.map(x=>x.count)),own=Math.max(0,...rows.filter(x=>!x.expectedLoans).map(x=>x.count))
  const pool=rows.filter(x=>x.count===longest||!x.expectedLoans&&x.count===own||x.label==='original-easy')
  const selected=mode==='easy'?rows[1]:chooseGoal(goal,pool,false,focus)
  // A comparison request may need the best complete continuation that
  // fits the previous visit count, even when the winning card visits more.
  const budget=input.dynamic.compareVisits
  let peer
  if(budget&&mode==='income'){
    const eligible=pool.filter(p=>Object.keys(p.hist).every(layout=>layout.length<=budget))
    if(eligible.length){
      const best=chooseGoal(goal,eligible,false,focus)
      if(best!==selected)peer={...best,branches:best.branches()}
    }
  }
  // The two visible cards must use the same deadline and the same exact
  // path weights. The original report expresses completion in panel units.
  for(const [i,plan] of [report.income,report.easy].entries()){
    const {today,minutes,expectedLoans,n}=rows[i]
    if(plan.today.remaining!==horizon||plan.today.scheduled!==plan.today.full||today.scheduled!==today.full){
      plan.today={...plan.today,...today,complete:today.complete*n,minutes,borrowed:expectedLoans,timing:'prefix'}
      plan.goalTotals=today.full
      Object.assign(plan,{minutes,expectedLoans})
    }
  }
  const graph=selected.branches()
  const sameAsEasy=selected===rows[1]||samePolicy(graph,rows[1].branches())
  const trips=graph.nodes.get(graph.root).trips.map(t=>({...t,slot:opening.indexOf(t.theme)}))
  return {...selected,branches:graph,trips,mode,sameAsEasy,compared:rows.length,...peer&&{peer}}
}
