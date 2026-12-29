import {nextScreens,screenKey,themeKeys} from './undergroundBranches.mjs'

// A separate, opt-in decision at the eighth collection. The other prefixes
// of the original day stay intact. The patch only contains the observed path
// and the complete distribution of possible fifth screens after this action.
const owns=(data,c)=>c.ids.flatMap((id,i)=>i===c.guest?[]:[data.members[id].uid])
const legal=(before,after,sent)=>Array.isArray(after)&&after.length===4&&after.every((t,i)=>
  sent.includes(before[i])?t===''||themeKeys.includes(t)&&!before.includes(t)&&after.indexOf(t)===i:t===before[i])

export function lastPair(data,plan,bays,state,minute,arm){
  const {refreshes,done}=state
  if(!Array.isArray(bays)||bays.length!==4||new Set(bays).size!==4||!bays.every(k=>plan.branches.opening.includes(k))||
    refreshes.length<3||refreshes.length>4||!Number.isFinite(minute)||minute<plan.minute||minute>=1440)return null
  const used=new Set(),nodes={},path=[]
  for(const screen of refreshes.slice(0,3)){
    const k=path.join('/'),row=plan.branches.nodes[k]
    if(!row)return null
    const sent=[]
    for(const id of row.trips){
      const c=data.columns[id]
      sent.push(c.theme)
      for(const uid of owns(data,c))used.add(uid)
    }
    if(!legal(bays,screen,sent)||screen.includes(''))return null
    nodes[k]=row;bays=screen;path.push(screenKey(bays))
  }
  const prefix=path.join('/'),pair=plan.branches.nodes[prefix]
  if(pair?.trips.length!==2)return null
  const lists=Object.fromEntries(themeKeys.map(t=>[t,[]])),limit=Math.round((1440-minute)*60000)
  for(const [k,c] of data.columns.entries()){
    if(arm==='C'&&c.guest!==null)continue
    const ids=owns(data,c)
    if(!ids.some(uid=>used.has(uid)))lists[c.theme].push({k,ids,v:c.fit[5],ticks:data.panels[c.panel][0]})
  }
  for(const list of Object.values(lists))list.sort((a,b)=>b.v-a.v||a.k-b.k)
  const [a,b]=pair.trips.map(k=>data.columns[k])
  const ta=data.panels[a.panel][0],tb=data.panels[b.panel][0]
  let timely=0
  for(let i=0;i<32;i++)timely+=Math.max(ta[(i+56)&31],tb[(i+63)&31])*data.stepMs<limit
  const together=(a.fit[5]+b.fit[5])*timely/32
  let best=together,first,replies
  for(const theme of themeKeys.filter(t=>bays.includes(t)))for(const c of lists[theme].slice(0,3)){
    const end=Array.from({length:32},(_,i)=>c.ticks[(i+56)&31])
    const early=end.filter(t=>t*data.stepMs<limit).length
    if(!early)continue
    const answers=Object.create(null)
    for(const t of themeKeys){
      if(t===theme)continue
      let top
      for(const d of lists[t]){
        if(top&&d.v<=top.gain)break
        if(d.ids.some(id=>c.ids.includes(id)))continue
        let before=0
        for(let i=0;i<32;i++)before+=(end[i]+d.ticks[(i+63)&31])*data.stepMs<limit
        const gain=d.v*before/32
        if(!top||gain>top.gain)top={k:d.k,gain}
      }
      answers[t]=top
    }
    const deck=nextScreens(bays,[theme]),next={}
    let value=c.v*early/32
    for(const screen of deck){
      const winner=screen.map(t=>answers[t]).reduce((a,b)=>a.gain>=b.gain?a:b)
      next[prefix+'/'+screenKey(screen)]={trips:[winner.k]}
      value+=winner.gain/deck.length
    }
    if(value>best+1e-12){best=value;first=c.k;replies=next}
  }
  const split=first!==undefined
  nodes[prefix]=split?{trips:[first]}:pair
  if(split)Object.assign(nodes,replies)
  if(refreshes.length===4){
    if(!split||!legal(bays,refreshes[3],[data.columns[first].theme])||(done&&refreshes[3].includes('')))return null
  }else if(done&&split)return null
  return {split,minute,together,fit:best,prefix,branches:{opening:plan.branches.opening,nodes},replies:split?8:0}
}
