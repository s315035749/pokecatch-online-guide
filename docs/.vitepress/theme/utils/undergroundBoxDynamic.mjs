import {nextScreens,screenKey,themeKeys} from './undergroundBranches.mjs'
import {goalModel,chooseGoal} from './undergroundBoxGoals.mjs'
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
// DP over subsets of the four observed bays, continuing through unused roles.
// A send competes with the expected future use of that same reservation.
function actions(matrix,visible,mask,reserve){
  const states=Array(16);states[0]={score:0,used:0,picks:[]}
  for(const role of matrix.rows){
    if(!(mask&1<<role.index))continue
    const options=visible.map(t=>role.best.get(t))
    for(let i=14;i>=0;i--){
      const row=states[i];if(!row)continue
      for(let j=0;j<4;j++){
        if(i&1<<j||!options[j])continue
        const dest=i|1<<j,pick=options[j],score=row.score+pick.score-reserve*role.mean
        if(!states[dest]||score>states[dest].score)states[dest]={score,used:row.used|1<<role.index,picks:[...row.picks,pick.trip]}
      }
    }
  }
  return states.slice(1).filter(Boolean).map(row=>({...row,picks:row.picks.sort((a,b)=>visible.indexOf(a.theme)-visible.indexOf(b.theme))}))
}
// For a short suffix, evaluate each present dispatch against the average
// optimal final matching over its own legal refreshes, before picking it.
function closeout(matrix,opening,mask,root){
  const nodes=new Map(),remaining=bitCount(mask),start=mask^root.used
  const children=[]
  nodes.set('',{screen:opening,trips:root.picks,children,offset:0})
  function last(screen,m){
    const id=m+'/'+screenId(screen)
    if(!nodes.has(id)){
      const options=actions(matrix,screen,m,0).filter(x=>x.picks.length===bitCount(m))
      const best=options.reduce((a,b)=>a.score>=b.score?a:b)
      nodes.set(id,{trips:best.picks,children:[],screen,score:best.score,offset:remaining-bitCount(m)})
    }
    return id
  }
  const keep=new Set([''])
  for(const s of nextScreens(opening,root.picks.map(t=>t.theme))){
    const id='mid/'+screenId(s);children.push(id);keep.add(id)
    const proposals=new Map()
    for(const bias of [0,1]){
      const acts=actions(matrix,s,start,bias)
      for(let k=Math.max(1,bitCount(start)-4);k<=Math.min(4,bitCount(start));k++){
        const top=acts.filter(r=>r.picks.length===k).sort((a,b)=>b.score-a.score).slice(0,2)
        for(const row of top)proposals.set(row.picks.map(t=>matrix.rows.findIndex(r=>r.best.get(t.theme)?.trip===t)+'-'+t.theme).join(),row)
      }
    }
    let best
    for(const action of proposals.values()){
      const left=start^action.used,tail=left?nextScreens(s,action.picks.map(t=>t.theme)).map(t=>last(t,left)):[]
      const score=size(action.picks.map(t=>matrix.rows.find(r=>r.best.get(t.theme)?.trip===t).best.get(t.theme).score))+
        (tail.length?size(tail.map(t=>nodes.get(t).score))/tail.length:0)
      if(!best||score>best.score)best={score,screen:s,trips:action.picks,children:tail,offset:remaining-bitCount(start)}
    }
    nodes.set(id,best);for(const k of best.children)keep.add(k)
  }
  for(const k of nodes.keys())if(!keep.has(k))nodes.delete(k)
  return {root:'',nodes,remaining}
}
function candidate(matrix,screen,mask,horizon,root){
  const memo=new Map(),remaining=bitCount(mask),rootId=[screenId(screen),mask,horizon].join('/')
  function visit(visible,unused,h){
    const id=[screenId(visible),unused,h].join('/')
    if(memo.has(id))return id
    const left=bitCount(unused),floor=Math.max(1,left-4*(h-1))
    let action=root
    if(id!==rootId){
      const options=actions(matrix,visible,unused,1)
      let best=-Infinity
      for(const row of options){
        const k=row.picks.length
        if(k<floor||left<=4&&k!==left)continue
        const score=row.score+matrix.mean*.055*k
        if(score>best){best=score;action=row}
      }
      if(!Number.isFinite(best))throw Error('NO_CONTINUATION')
    }
    const nextMask=unused^action.used,children=[]
    const node={trips:action.picks,children,screen:visible,offset:remaining-left}
    memo.set(id,node)
    if(nextMask)for(const next of nextScreens(visible,node.trips.map(t=>t.theme)))children.push(visit(next,nextMask,h-1))
    return id
  }
  visit(screen,mask,horizon)
  return {root:rootId,nodes:memo,remaining}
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
const waveBook=()=>({ids:new Map(),waves:new Map()})
export function price(graph,goal,profile,remaining,from=graph.root,book=waveBook()){
  const model=goalModel(goal,profile),n=graph.nodes.get(from).trips[0].trials
  const timing=new Map(),byTrip=new Map(),rootOrd=graph.nodes.get(from).offset
  const hist={},paths={},elapsed=Array.from({length:11},()=>new Float64Array(n))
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
      if(!book.ids.has(key))book.ids.set(key,book.ids.size)
      if(!byTrip.has(key))byTrip.set(key,{t,frequency:0,paid:new Map(),samples:[]})
      return {col:byTrip.get(key),k:node.offset-rootOrd+j,id:book.ids.get(key)}
    })
    const key=rows[0].k+':'+rows.map(r=>r.id).join('/')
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
    const frame=stack[d],times=elapsed[d+1]
    if(!frame.ready){
      const before=d?arrivals(d-1):elapsed[0]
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
    stack[d]={info,ready:false}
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
  const {goal,focus,profile,job,input,scope,hypothesis,providers,groups}=env
  const mode=input.dynamic.mode,opening=input.target.themes,remaining=left()
  const rows=[],unique=new Set(),book=waveBook()
  const quote=(make,horizon)=>{
    const graph=make()
    return price(graph,goal,profile,horizon,graph.root,book)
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
    const group=seats.map((seat,index)=>seat.map(({row,actual})=>{
      const provider=hypothesis&&{...hypothesis,provider:providers[index]}
      const trip=dispatchDetails(scope,{trips:[row],shards:row.shards,eq:row.eq},input.context,provider).trips[0]
      return {trip,actual}
    }))
    const axes=['stones',...goal.stones.length>1&&goal.stones.length<5?['secondary','tiers']:[],...goal.candy?['candy','balanced']:[]]
    const hasGuest=group.some(s=>s.some(e=>e.trip.loan))
    for(const axis of goal.stones.length?axes:['candy'])for(const owned of hasGuest?[false,true]:[false]){
      const matrix=matrices(group,goal,axis,remaining,owned)
      if(!matrix)continue
      const mask=(1<<count)-1
      for(const reserve of [1,0]){
        const options=actions(matrix,opening,mask,reserve)
        for(let k=1;k<=4;k++){
          const best=options.filter(x=>x.picks.length===k).sort((a,b)=>b.score-a.score)[0]
          if(!best)continue
          const signature=JSON.stringify([g,best.picks.map(ordered),owned,axis])
          if(unique.has(signature))continue
          unique.add(signature)
          // Yield between complete policies so cancellation can drop the job.
          await new Promise(resolve=>setTimeout(resolve,0))
          if(job.cancelled)return
          const label=[owned?'own':'free',g,k,reserve,axis].join('/')
          add(()=>candidate(matrix,opening,mask,4,best),label)
          if(reserve&&count-k<=8&&(!owned||!hypothesis))add(()=>closeout(matrix,opening,mask,best),'tail/'+label)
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
  return {...selected,branches:graph,trips,mode,sameAsEasy,compared:rows.length}
}
