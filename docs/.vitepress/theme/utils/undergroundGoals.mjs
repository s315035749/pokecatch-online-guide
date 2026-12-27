// Input shards are already credited (or expected after friendship).
// Indices 0..4 follow Underground.gemTier. No shop or save mutation.
const all = Object.freeze([0,1,2,3,4])
const upgrades = Object.freeze([.10,.06,.03])
const buys = Object.freeze([100,170,340,1000,null])
const returns = Object.freeze([5,10,20,50,0])
const legacy = Object.freeze([108.1388,181.388,359.8,1000,5000])
const full = [true,true,true,true,true]
const zero = () => [0,0,0,0,0]
const sum = a => a.reduce((x,y)=>x+y,0)

function checkVector(a) {
  if (!Array.isArray(a) || a.length!==5 || !all.every(i=>Number.isFinite(a[i]) && a[i]>=0))
    throw new RangeError('Five nonnegative finite counts required')
}

// The reported "to" is the last successful jump, not necessarily the credited tier.
export function openingMatrix(nonempty=full) {
  if (nonempty.length!==5 || !all.every(i=>typeof nonempty[i]==='boolean'))
    throw new RangeError('Supply five booleans for gemKinds')
  return all.map(from=>{
    const opened=zero()
    let p=1
    for (let to=from; p>0; to++) {
      const up=upgrades[to]??0
      let paid=to
      while (paid>=0 && !nonempty[paid]) paid--
      if (paid>=0) opened[paid]+=p*(1-up)
      p*=up
    }
    return opened
  })
}

export function evaluate({shards,geodes,opened},selected=all,nonempty=full) {
  checkVector(geodes)
  if (!Number.isFinite(shards) || shards<0) throw new RangeError('Use net nonnegative shard credits')
  const order=all.filter(i=>selected.includes(i)).reverse()
  if (!order.length || order.length!==selected.length) throw new RangeError('Select distinct tiers 0..4')
  const matrix=openingMatrix(nonempty)
  if (opened!==undefined) {
    checkVector(opened)
    if (sum(opened)>sum(geodes)) throw new RangeError('More gems than opened geodes')
  }
  const stones=opened??all.map(j=>geodes.reduce((s,x,i)=>s+x*matrix[i][j],0))
  const detail={shards,geodes:[...geodes],stones:[...stones],order,
    source:opened?'receipt':'expectation',unopened:Math.max(0,sum(geodes)-sum(stones))}
  const direct=zero(), recycled=zero(), kept=zero(), exchange=zero()
  for (const i of all) {
    if (order.includes(i)) direct[i]=stones[i]
    else if (returns[i]) recycled[i]=stones[i]*returns[i]
    else kept[i]=stones[i]
  }
  if (order.length===5) {
    // Identical reduction and rounding order to v0.16.0 geodeValue.
    const geodeEq=geodes.reduce((v,n,i)=>v+n*legacy[i],0)
    return {...detail,mode:'legacy',direct,recycled,kept,exchange,geodeEq,eq:shards+geodeEq,
      purchaseTier:null,balance:shards,scores:[shards+geodeEq]}
  }
  const budget=shards+sum(recycled)
  const tier=order.find(i=>buys[i]!==null && nonempty[i])??null
  if (tier!==null) exchange[tier]=budget/buys[tier]
  return {...detail,mode:'target',direct,recycled,kept,exchange,purchaseTier:tier,budget,
    balance:tier===null?budget:0,scores:order.map(i=>direct[i]+exchange[i])}
}

// Use paired uncertainty margins from the caller, in score units and priority order.
// With no margins, this compares deterministic values. 1 favors a, -1 favors b.
export function compare(a,b,margins=a.scores.map(()=>0)) {
  if (a.order.join()!==b.order.join() || margins.length!==a.scores.length)
    throw new RangeError('Same target set and one margin per score required')
  for (const [i,v] of a.scores.entries()) {
    const m=margins[i]
    if (!Number.isFinite(m)||m<0) throw new RangeError('Invalid uncertainty margin')
    const delta=v-b.scores[i]
    if (Math.abs(delta)>m) return Math.sign(delta)
  }
  return 0
}

// One independent pair per seed/day. Pass scored plans, never two sets of unrelated means.
// This is a tie-breaking heuristic. A one-pair sample cannot estimate variability.
export function comparePairs(pairs,scale=2) {
  if (pairs.length<2 || !Number.isFinite(scale) || scale<=0) throw new RangeError('Paired observations and a positive scale required')
  const {order,scores}=pairs[0][0]
  const delta=scores.map(()=>0), ss=scores.map(()=>0)
  for (const [k,[a,b]] of pairs.entries()) {
    if (a.order.join()!==order.join() || b.order.join()!==order.join()) throw new RangeError('Mixed objectives')
    for (const [i,x] of a.scores.entries()) {
      const d=x-b.scores[i], change=d-delta[i]
      delta[i]+=change/(k+1)
      ss[i]+=change*(d-delta[i])
    }
  }
  const n=pairs.length
  const margins=ss.map(v=>scale*Math.sqrt(Math.max(0,v)/(n*(n-1))))
  const index=delta.findIndex((x,i)=>Math.abs(x)>margins[i])
  return {n,delta,margins,index,decision:index<0?0:Math.sign(delta[index])}
}

// Pure, version-bound to 0.6.332 e2057e16bb. Counts only 'rare-candy'.
// Profile names follow the F17 Box reward model. Default is the fully open pool.
const startFactor = new Map([[1,1],[25,1],[50,1.05],[75,1.1],[100,1.15],[150,1.3]])
const floors = [1,25,50,75,100,150,200]
const candy = [2,2,6,6,12,12,12]
const walls = [866.8,840.25,815.55,791.5,758.9,725.6,725.8]
const guards = [46.8,55.25,65.55,62,85.9,88.6,88.8]
const optional = {
  stone:[3,3,1.5,1.5,.5,.5,.5], stone2:[0,2,2,2,.7,.7,.7],
  evo:[0,0,.25,.75,1,1,1], sinnoh:[0,.3,1.4,2.6,3,3,3],
  plate:[0,.15,.6,.6,1.2,1.2,1.2], fossil:[0,0,0,2,3,4,4], geo4:[0,0,0,0,0,.1,.3]
}
function bands(profile={}) {
  return floors.map((from,i)=>{
    let excluded=0
    for (const [flag,weights] of Object.entries(optional)) if (profile[flag]===false) excluded+=weights[i]
    return {from,to:(floors[i+1]??1001)-1,weight:candy[i],wall:walls[i]-excluded,guard:guards[i]-excluded}
  })
}
const friendship = points => points>=80 ? .15 : points>=40 ? .10 : points>=15 ? .06 : points>=1 ? .03 : 0

// 'counts' is a histogram of absolute last credited floors. Include zero-clear runs.
// Do not pass an average floor or a count of cleared floors.
export function tripCandy({start,through,counts,n,loan,profile}) {
  if (!startFactor.has(start)) throw new RangeError('Invalid underground start')
  if ((through===undefined)===(counts===undefined)) throw new TypeError('Supply through or counts')
  const rows = counts===undefined?[[through,1]]:Object.entries(counts).map(([f,k])=>[Number(f),k])
  const total=rows.reduce((s,[,k])=>s+k,0)
  if (total<=0 || (n!==undefined && n!==total)) throw new RangeError('Inconsistent trial count')
  const pool=bands(profile)
  const multiplier=2*1.2*startFactor.get(start)
  let wall=0,guard=0
  for (const [end,k] of rows) {
    if (!Number.isInteger(k)||k<0||!Number.isInteger(end)||end<0||end>1000)
      throw new RangeError('Invalid terminal histogram')
    for (const r of pool) {
      const a=Math.max(start,r.from),b=Math.min(end,r.to)
      if (a>b) continue
      const v=k*multiplier*r.weight
      wall+=v*(b-a+1)/r.wall
      guard+=v*(Math.floor(b/10)-Math.floor((a-1)/10))/r.guard
    }
  }
  wall/=total;guard/=total
  if (loan && (!Number.isFinite(loan.points)||loan.points<0)) throw new RangeError('Missing friendship points')
  const base=wall+guard, rate=loan?friendship(loan.points):0
  return {n:total,wall,guard,base,rate,bonus:base*rate,candy:base*(1+rate)}
}

// The planner has already applied the guest bonus to shards and candy per trip.
// Pass either a trip or a single aggregate for the requested time window.
// Keep evaluate(loot, selected, nonempty) unchanged for stone-only consumers.
export function evaluateGoal({stones,candy}, loot, nonempty=full) {
  if (!stones.length && !candy) throw new RangeError('Select at least one target')
  const result={}
  if (stones.length) result.gems=evaluate(loot,stones,nonempty)
  if (candy) {
    if (!Number.isFinite(loot.candy)||loot.candy<0) throw new RangeError('Expected a nonnegative candy count')
    result.candy=loot.candy
  }
  return result
}

// Rows are {id, ...evaluateGoal(...)} for one mixed selection and time window.
// id identifies the scheduled plan, not its label. If independently paired
// margins(a,b) -> {candy, stones} are unavailable, return no side choices.
export function mixedPlans(rows, margins) {
  const unique=new Map()
  const order=rows[0]?.gems?.order
  for (const row of rows) {
    if (row.id==null || !Number.isFinite(row.candy) || !row.gems || row.gems.order.join()!==order.join())
      throw new RangeError('Expected identified plans with the same mixed goal')
    if (!unique.has(row.id)) unique.set(row.id,row)
  }
  const plans=[...unique.values()]
  if (!plans.length) throw new RangeError('No plans to compare')
  const maximum=(list,key)=>list.reduce((a,b)=>key(b)>key(a)?b:a)
  const sugar=p=>p.candy
  const top=p=>p.gems.scores[0]
  const bestCandy=maximum(plans,sugar).candy
  const bestStone=top(maximum(plans,top))
  function retention(p) {
    const candy=bestCandy>0?p.candy/bestCandy:null
    const stone=bestStone>0?top(p)/bestStone:null
    const minimum=candy===null?stone:stone===null?candy:Math.min(candy,stone)
    return {id:p.id,candy,stone,minimum}
  }

  // Hold a single reference fixed per tier. A tolerance is not transitive.
  function stoneLeader(list) {
    for (let i=0; i<list[0].gems.scores.length && list.length>1; i++) {
      const score=p=>p.gems.scores[i]
      const lead=maximum(list,score)
      list=list.filter(p=>{
        if (p===lead) return true
        const gap=margins?margins(lead,p).stones[i]:0
        if (!Number.isFinite(gap)||gap<0) throw new RangeError('Invalid stone margin')
        return score(lead)-score(p)<=gap
      })
    }
    return maximum(list,sugar)
  }
  const ratios=plans.map(retention)
  const best=maximum(ratios,r=>r.minimum)
  const tied=plans.filter((_,i)=>ratios[i].minimum===best.minimum)
  const selected=stoneLeader(tied)
  const alternatives=[]
  if (margins) {
    const candy=stoneLeader(plans.filter(p=>p.candy===bestCandy))
    const stone=stoneLeader(plans)
    for (const p of new Set([candy,stone])) {
      if (p===selected) continue
      const band=margins(p,selected)
      if (!Number.isFinite(band.candy)||band.candy<0) throw new RangeError('Invalid candy margin')
      const delta=p.candy-selected.candy
      if (Math.abs(delta)>band.candy && compare(p.gems,selected.gems,band.stones)===-Math.sign(delta))
        alternatives.push({id:p.id,focus:delta>0?'candy':'stones'})
    }
  }
  return {id:selected.id,bestCandy,bestStone,ratios,alternatives}
}
