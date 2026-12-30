import {nextScreens,screenKey} from './undergroundBranches.mjs'
import {dispatchMembers,prefixScope} from './undergroundBoxLoans.mjs'
import {requestContext} from './boxTeam/request.mjs'
import {checkDay,themes} from './undergroundBoxDay.mjs'
import {tierBonus} from './undergroundBoxBorrow.mjs'
import {openRequest} from './boxTeam/openMoves.mjs'
import {createUndergroundSolver} from './undergroundBoxSolver.mjs'
import {normalizeGoal} from './undergroundBoxGoals.mjs'
import {boxKey} from './box.mjs'

const digest=JSON.stringify
const fail=reason=>{throw new RangeError(reason)}
export const stateKey=s=>digest(s)
export function begin(q,{minute=0,mode='income',busy=[]}={}){
  const request=structuredClone(q)
  if(request.resume||request.context.undergroundResume||request.target.slots!==4||request.target.themes.length!==4)fail('USE_FOUR_BAY_NEW_DAY')
  request.context.goal=normalizeGoal(request.goal??request.context.goal)
  delete request.goal
  screenKey(request.target.themes)
  return {request,minute,mode,busy,opening:[...request.target.themes],history:[]}
}
function thin(t){
  const {slot,theme,fromFloor,order,bans,loan,loanShinyBonus,borrowTier,fb,minutes,eq}=t
  return {slot,theme,fromFloor,order,bans,loan,loanShinyBonus,borrowTier,fb,minutes,eq}
}
export function visibleAfter(screen,actual,next){
  if(!Array.isArray(next)||next.length!==4||new Set(next).size!==4)fail('INVALID_REFRESH')
  const slots=new Set(actual.map(t=>t.slot))
  if(next.some((key,i)=>slots.has(i)?screen.includes(key):key!==screen[i]))fail('INVALID_REFRESH')
  if(!nextScreens(screen,actual.map(t=>t.theme)).some(s=>screenKey(s)===screenKey(next)))fail('INVALID_REFRESH')
  return next
}
export function refreshes(state,trips){
  const before=state.request.target.themes
  return nextScreens(before,trips.map(t=>t.theme)).map(after=>{
    const draws=after.filter(t=>!before.includes(t))
    return before.map((k,i)=>trips.some(t=>t.slot===i)?draws.shift():k)
  })
}
export function validate(state){
  const {request:q,history,minute,busy}=state
  const end=q.windowMinutes??1440
  const expires=q.context.undergroundExpires
  if(!Number.isFinite(minute)||minute<0||minute>=end||(expires!==undefined&&expires<=Date.now()))fail('DAY_EXPIRED')
  if(!['income','easy'].includes(state.mode))fail('UNKNOWN_MODE')
  const scope=requestContext({...openRequest(q),context:{...q.context,borrowTier:undefined}})
  if(scope.status!=='ready')fail(scope.reason??'INVALID_CONTEXT')
  scope.target={...scope.target,themes}
  const trips=[];let visible=state.opening,last=0
  for(const [wave,w] of history.entries()){
    if(!w.trips.length||w.start<last||!(w.start<end)||!(w.end>=w.start)||w.end>minute)fail('INVALID_TIME')
    for(const t of w.trips){
      if(!visible[t.slot]||visible[t.slot]!==t.theme)fail('INVALID_BAY')
      if(t.loan&&(!Number.isInteger(t.borrowTier)||tierBonus[t.borrowTier]===undefined||t.fb!==tierBonus[t.borrowTier]))fail('INVALID_TIER')
      // An actual replacement may have no estimate. Its observed claim is
      // already in the past, so exclude it from the future objective.
      trips.push({...thin(t),eq:t.eq??0,wave,start:w.start,end:w.end,claim:w.end,protected:true})
    }
    if(w.next)visible=visibleAfter(visible,w.trips,w.next)
    else if(trips.length!==10&&(!state.pending||wave!==history.length-1))fail('MISSING_REFRESH')
    last=w.end
  }
  if(visible.join()!==q.target.themes.join())fail('STALE_SCREEN')
  const issue=checkDay(prefixScope(scope,trips),trips)
  if(issue)fail(issue)
  for(const key of busy)if(!scope.stock.byKey.has(key))fail('UNKNOWN_BUSY')
  return trips
}
export function command(state){
  const {request,minute,busy}=state,trips=validate(state)
  return {...request,dynamic:{mode:state.mode,busy:[...new Set(busy)].sort(),pending:!!state.pending},
    resume:{now:minute,revision:request.revision,trips}}
}
// Holds a real dispatch without predicting the next visible screen. Only a
// confirmed collection allows another recommendation. Day locks survive it.
export function send(state,rows){
  const next=structuredClone(state)
  if(next.pending||!rows.length)fail('WAIT_FOR_COLLECTION')
  for(const t of rows){
    if(!state.request.target.starts.includes(t.fromFloor)||!Array.isArray(t.bans))fail('MISSING_DISPATCH_DETAILS')
    if(t.loan&&(state.request.context.borrowTier===undefined||state.request.context.borrowTier!==t.borrowTier))fail('BORROW_DISABLED_OR_TIER_CHANGED')
    if(t.order.some(key=>state.busy.includes(key)))fail('BUSY')
  }
  next.history.push({trips:structuredClone(rows.map(thin)),start:state.minute,end:state.minute})
  next.pending=true;validate(next)
  return next
}
export function collect(state,next,minute){
  if(!state.pending)fail('NO_ACTIVE_WAVE')
  if(minute<state.minute)fail('TIME_REVERSED')
  const s=structuredClone(state),wave=s.history.at(-1)
  wave.end=minute;s.minute=minute
  if(s.history.flatMap(w=>w.trips).length<10){
    wave.next=[...visibleAfter(s.request.target.themes,wave.trips,next)]
    s.request.target.themes=[...next]
  }
  delete s.pending;validate(s);return s
}
// Only within-import identities are stable. An unrelated export must never
// silently reinterpret a prior index as a different physical member.
export function revise(state,{box,busy,minute,mode,goal,focus,tier}={}){
  const s=structuredClone(state),q=s.request
  if(box){
    if(s.history.length&&q.box.mons.some((m,i)=>m.id!==box.mons[i]?.id||m.shiny!==box.mons[i]?.shiny))fail('REIMPORT_REQUIRES_UID_MAP')
    const locked=new Set(s.history.flatMap(w=>w.trips.flatMap(t=>t.order)))
    for(const key of locked)if(!key.startsWith('loan:')){
      const i=+key.split(':')[1];if(digest(q.box.mons[i])!==digest(box.mons[i]))fail('DISPATCH_SNAPSHOT_CHANGED')
    }
    q.box=structuredClone(box)
  }
  if(busy)s.busy=[...busy]
  if(minute!==undefined){if(minute<s.minute)fail('TIME_REVERSED');s.minute=minute}
  if(mode)s.mode=mode
  if(goal)q.context.goal=normalizeGoal(goal)
  if(focus)q.undergroundFocus=focus
  if(tier==='off')delete q.context.borrowTier
  else if(tier!==undefined)q.context.borrowTier=tier
  return s
}
function action(box,trips){
  return trips.map(t=>{
    const trip=structuredClone(thin(t))
    const team=dispatchMembers(box,trip).map(({key,id,level,rank,shiny,ban,up,h,source,shinyBonus,restore})=>({key,id,level,rank,shiny,ban,up,h,source,shinyBonus,restore}))
    return {...trip,team}
  })
}
function output(state,stats){
  const trips=action(state.request.box,stats.trips),sent=state.history.flatMap(w=>w.trips).length
  const left=10-sent,after=left-trips.length,locked=new Set([...state.history.flatMap(w=>w.trips),...trips].flatMap(t=>t.order))
  const scope=requestContext(state.request)
  const spare=scope.stock.members.map(m=>m.key).filter(uid=>!locked.has(uid)&&!state.busy.includes(uid)&&!scope.byKey.get(uid))
  send(state,trips)
  return {kind:'solve',label:stats.label,status:stats.count<left?'partial':'complete',reason:stats.count<left?'BUDGET_EXHAUSTED':null,
    wave:state.history.length+1,left,after,planned:stats.count,missing:left-stats.count,spare,
    keep:state.request.target.themes.filter(t=>!trips.some(x=>x.theme===t)),trips,minutes:stats.minutes,loans:stats.expectedLoans,
    full:stats.goalTotals,collectible:stats.today.scheduled,actual:null,hist:stats.hist,paths:stats.paths,visits:stats.visits}
}

// A session owns only finalized plans of one import. All misses go through
// the normal automatic-move solver, including a changed prefix or deadline.
export function createSession(options={}){
  const {events=globalThis.window}=options
  const solver=createUndergroundSolver({...options,events:null}),memo=new Map()
  let serial=0,disposed=false
  function cancel(){serial++;solver.cancel()}
  function clear(){cancel();memo.clear();solver.clear()}
  function storage(e){if(e.key===boxKey||e.key===null)clear()}
  const listeners=[['storage',storage],[boxKey,clear],['pagehide',cancel]]
  for(const [k,f] of listeners)events?.addEventListener(k,f)
  function dispose(){
    disposed=true;clear();solver.dispose()
    for(const [k,f] of listeners)events?.removeEventListener(k,f)
  }
  function remember(key,result){
    if(memo.size>=4)memo.delete(memo.keys().next().value)
    memo.set(key,structuredClone(result))
  }
  async function recommend(input,progress){
    if(disposed)fail('SESSION_CLOSED')
    cancel()
    const ticket=serial,state=structuredClone(input),q=command(state),left=10-q.resume.trips.length
    if(state.pending)return {status:'pending',reason:'COLLECT_WHOLE_WAVE',left,trips:[]}
    if(!left)return {status:'finished',left,trips:[]}
    const key=stateKey(state),live=q.context.undergroundExpires!==undefined
    if(!live&&memo.has(key)){
      const saved=structuredClone(memo.get(key))
      return {...saved,kind:'same',computed:0,reused:(saved.reused??0)+saved.computed}
    }
    const report=await solver.start(openRequest(q),progress).result
    if(serial!==ticket)return {status:'cancelled',reason:'CANCELLED',trips:[]}
    const selected=report.dynamic
    if(!selected)return {status:report.status,reason:report.reason,left,missing:left,trips:[]}
    const result=output(state,selected)
    if(result.missing&&report.reason)result.reason=report.reason
    Object.assign(result,{computed:report.computed,reused:report.reused,compared:selected.compared})
    if(!live)remember(key,result)
    return result
  }
  async function prepare(pending,progress){
    if(disposed)fail('SESSION_CLOSED')
    if(!pending.pending)fail('MISSING_DISPATCH')
    cancel()
    const ticket=serial,q=command(pending)
    const report=await solver.prepare(openRequest(q),progress).result
    return serial===ticket?report:{status:'cancelled',reason:'CANCELLED'}
  }
  async function resume(before,actual,screen,minute,changes={},progress){
    cancel()
    // Even on time, the remaining inventory and observed screen can admit
    // a better dispatch than the original policy. Use the same key as reload.
    const state=revise(collect(send(before,actual),screen,minute),changes)
    return {state,result:await recommend(state,progress)}
  }
  return {recommend,prepare,resume,cancel,clear,dispose}
}
