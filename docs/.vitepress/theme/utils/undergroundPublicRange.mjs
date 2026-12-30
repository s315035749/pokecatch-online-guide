import {selection} from './undergroundPublic.mjs'
import {durationPlan} from './undergroundPublicVisit.mjs'
import {prepare} from './undergroundPublicPolicy.mjs'
import {describeRange,RangeIssue} from './undergroundPublicRangeWalk.mjs'
import {depthReader} from './undergroundPublicDepth.mjs'
import distributions from '../../data/underground-floor-ranges.json' with {type:'json'}

export const publicRangeVersion='refresh-expectation-v2'

// Run in the same Worker that owns the already selected publicDay. Expose
// only a ticket and the small response. Never send branches to the page.
// The selection reader comes from the same policy revision as the plan.
export function createPublicRangeService(data,select=selection,archive=distributions){
  if(typeof document!=='undefined')throw Error('PUBLIC_RANGE_REQUIRES_WORKER')
  let current,serial=0,cols,revision,depth
  const cache=new Map()
  function clear(){current=undefined;cache.clear()}
  function bind(primary,opening=new Map()){
    clear()
    if(!primary?.branches)return null
    const query=select(data,primary.id)
    if(!query||query.minute!==0||primary.minute!==0)return null
    if(revision!==data.revision){cols=depth=undefined;revision=data.revision}
    const ticket=JSON.stringify([publicRangeVersion,durationPlan,revision,primary.id,++serial])
    current={ticket,primary,query,opening}
    return ticket
  }
  // A replacement bind or clear invalidates queued requests. Posting the
  // result back must also match the latest requestId on the receiving end.
  async function request({ticket,requestId,variant,bays,refreshes=[],done=false}){
    const result={ticket,requestId,variant}
    const unavailable=reason=>({...result,status:'unavailable',reason})
    await Promise.resolve()
    if(!current||!ticket)return unavailable('no-plan')
    if(ticket!==current.ticket||data.revision!==revision)return unavailable('stale-plan')
    const {primary,query,opening}=current
    const plan=variant==='income'?primary:variant==='easy'?primary.easy:null
    if(!plan?.branches||plan.id!==primary.id||plan.minute!==0||!plan.count)return unavailable('no-plan')
    if(!Array.isArray(bays)||!Array.isArray(refreshes)||typeof done!=='boolean')return unavailable('invalid-observation')
    function read(draws,finished){
      const key=JSON.stringify([variant,bays,draws,finished])
      if(cache.has(key))return {hit:true,range:cache.get(key)}
      const initial=!finished&&!draws.length
      const saved=initial&&opening.get(variant)
      if(saved&&saved.key===key)return {hit:true,range:saved.range}
      cols??=prepare(data).cols
      depth??=depthReader(data,archive)
      const range=describeRange(data,plan,query,bays,draws,finished,cols,depth)
      if(cache.size>=2*(primary.waves.length+2))cache.delete(cache.keys().next().value)
      cache.set(key,range)
      if(initial)opening.set(variant,{key,range})
      return {hit:false,range}
    }
    try{
      const {hit,range}=read(refreshes,done)
      // The observed total is conditional on the draws. Only the empty
      // prefix is an opening quote, including after a cold resume.
      let original
      try{original=range.collected?read([],false).range:range}
      catch(e){if(!(e instanceof RangeIssue))throw e} // Keep a valid suffix if the original tree is incomplete.
      return {...result,hit,...range,opening:original?.total}
    }catch(e){
      if(e instanceof RangeIssue)return unavailable(e.message)
      throw e
    }
  }
  return {bind,request,clear}
}
