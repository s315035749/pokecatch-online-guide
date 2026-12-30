// Additive four-bay nominations. Values below come only from the training panels.
import {nextScreens,screenKey,themeKeys} from './undergroundBranches.mjs'
const pop=n=>{let i=0;while(n){n&=n-1;i++}return i}
const cache=new WeakMap()
const labels=new WeakMap()
function label(s){if(!labels.has(s))labels.set(s,screenKey(s));return labels.get(s)}
const conflict=(a,b)=>a[0]&b[0]||a[1]&b[1]||a[2]&b[2]
const merge=(a,b)=>[a[0]|b[0],a[1]|b[1],a[2]|b[2]]
const empty=()=>({used:[0,0,0],blocks:0,picks:[],value:0})
export function supply(state,mode,bias){
  if(!cache.has(state))cache.set(state,new Map())
  const tag=mode+bias
  if(cache.get(state).has(tag))return cache.get(state).get(tag)
  const ranks=themeKeys.map(()=>[])
  for(const c of state.cols){
    if(mode==='C'&&c.loan)continue
    const v=c.fit[5]+bias*c.fit[6]
    ranks[themeKeys.indexOf(c.theme)].push({...c,v})
  }
  for(const list of ranks)list.sort((a,b)=>b.v-a.v||b.loan-a.loan||a.k-b.k)
  // Fractional demand across all twelve themes gives a price to each owned UID.
  for(const list of ranks)for(const c of list){
    const slots=c.ids=[]
    c.bits.forEach((v,i)=>{for(;v;v&=v-1)slots.push(32*i+31-Math.clz32(v&-v))})
  }
  const price=new Float64Array(96),use=new Float64Array(96)
  const cost=c=>price[c.ids[0]]+price[c.ids[1]]+(c.loan?0:price[c.ids[2]])
  for(let j=0;j<90;j++){
    use.fill(0)
    for(const list of ranks){
      let chosen,value=-Infinity
      for(const c of list){
        if(c.v<value)break
        const v=c.v-cost(c)
        if(v>value){chosen=c;value=v}
      }
      for(const i of chosen.ids)use[i]+=10/12
    }
    for(let i=0;i<96;i++)price[i]=Math.max(0,price[i]+(.003+bias*.15)*(use[i]-1)/(1+j*.12))
  }
  for(const list of ranks)for(const c of list)c.cost=cost(c)
  cache.get(state).set(tag,ranks)
  return ranks
}
// Occupation and capacities are monotone. At the final wave use a bounded
// branch-and-bound search over distinct caves with the same physical supply.
export function finishWave(lists,visible,n,prior,capacity){
  const order=visible.map(t=>lists[themeKeys.indexOf(t)])
  order.sort((a,b)=>b[0].v-a[0].v)
  const acc=[],bound=[0];for(const a of order)bound.push(bound.at(-1)+a[0].v)
  let best=-1,answer
  function visit(i,left,x,y,z,blocked,val){
    if(!left){if(val>best){best=val;answer=acc.slice()}return}
    for(;i<=order.length-left;i++){
      if(val+bound[i+left]-bound[i]<=best+1e-12)return
      const tail=bound[i+left]-bound[i+1]
      for(const c of order[i]){
        if(val+c.v+tail<=best+1e-12)break
        const b=c.bits
        if((b[0]&x)||(b[1]&y)||(b[2]&z))continue
        const next=blocked|c.blocks
        if(left>1&&pop(next)>capacity-left+1)continue
        acc.push(c);visit(i+1,left-1,x|b[0],y|b[1],z|b[2],next,val+c.v);acc.pop()
        if(left===1)break
      }
    }
  }
  visit(0,n,...prior.used,prior.blocks,0)
  return answer
}
function available(ranks,prior,left,capacity){
  return ranks.map(list=>{
    const viable=[]
    for(const c of list){
      if(conflict(prior.used,c.bits)||pop(prior.blocks|c.blocks)>capacity-left+1)continue
      if(viable.some(a=>(a.bits[0]&c.bits[0])===a.bits[0]&&(a.bits[1]&c.bits[1])===a.bits[1]&&(a.bits[2]&c.bits[2])===a.bits[2]))continue
      viable.push(c)
    }
    return viable
  })
}
// Rank remaining caves using their inclusion probabilities, with retained
// bays deterministic and the other draws sampled without replacement.
function priceFuture(lists,visible,sentCount,nextCount,after,cap){
  const hidden=themeKeys.map((_,i)=>i).filter(i=>!visible.includes(i))
  const probability=sentCount/hidden.length
  function price(row){
    let total=0
    for(let i=0;i<lists.length;i++){
      const p=hidden.includes(i)?probability:row.picks.some(c=>c.theme===themeKeys[i])?0:1
      if(!p)continue
      const list=lists[i]
      let best=0,second=0,first
      for(const c of list){
        if(conflict(row.used,c.bits)||pop(row.blocks|c.blocks)>cap-after+1)continue
        if(!first){first=c;best=c.v}
        else if(!conflict(first.bits,c.bits)){second=c.v;break}
      }
      // A runner-up limits the value attributed to a scarce multi-cave team.
      total+=p*(best*.72+second*.28)
    }
    return total*nextCount/4
  }
  return price
}
function deals(ranks,visible,n,left,prior,cap,nextCount,width,discount){
  const lists=prior.lists??=available(ranks,prior,left,cap),ids=visible.map(t=>themeKeys.indexOf(t))
  const future=priceFuture(lists,ids,n,nextCount,left-n,cap)
  const sorted=prior.sorted??=lists.map(a=>a.slice().sort((x,y)=>(y.v-y.cost*discount)-(x.v-x.cost*discount)))
  let beam=[{used:prior.used,blocks:prior.blocks,value:0,cost:0,mask:0,picks:[]}]
  for(let j=0;j<n;j++){
    const pool=[],seen=new Map()
    for(const row of beam)for(const i of ids){
      const bit=1<<i
      if(row.mask&bit)continue
      let depth=0
      for(const c of sorted[i]){
        if(conflict(row.used,c.bits))continue
        const blocks=row.blocks|c.blocks
        if(pop(blocks)>cap-left+j+1)continue
        const used=merge(row.used,c.bits),mask=row.mask|bit,value=row.value+c.v
        // Avoid constructing a string and sorting discarded actions on
        // each expansion. Preserve the old improving-repeat semantics.
        const group=seen.get(mask)
        const match=group?.find(d=>d.used[0]===used[0]&&d.used[1]===used[1]&&d.used[2]===used[2])
        if(!match||match.value<value){
          if(match)match.value=value
          else if(group)group.push({used,value})
          else seen.set(mask,[{used,value}])
          const cost=row.cost+c.cost
          const estimate=value-discount*cost+ids.reduce((sum,k)=>sum+((mask&(1<<k))?0:lists[k][0].v),0)*(n-j-1)/Math.max(1,ids.length-j-1)
          if(pool.length<width||estimate>pool[width-1].estimate){
            let at=Math.min(width-1,pool.length)
            while(at&&pool[at-1].estimate<estimate){pool[at]=pool[at-1];at--}
            pool[at]={used,blocks,mask,value,cost,estimate,picks:[...row.picks,c]}
          }
        }
        if(++depth===6)break
      }
    }
    beam=pool
  }
  for(const row of beam)row.estimate=row.value+future(row)*(1-discount*.68)-discount*row.cost
  return beam.sort((a,b)=>b.estimate-a.estimate)
}
// For two final trips the value of a cave pair is independent of the other
// displayed caves. Reuse that search across the legal final screens.
function endPair(ranks,visible,row,cap){
  const screens=nextScreens(visible,row.picks.map(c=>c.theme))
  const lists=ranks.map(list=>{
    const out=[]
    for(const c of list){
      if(!conflict(row.used,c.bits)){out.push(c);if(out.length===8)break}
    }
    return out
  })
  const pairs=[]
  for(let i=0;i<12;i++){
    if(row.mask&(1<<i))continue
    for(let j=0;j<i;j++){
      if(row.mask&(1<<j))continue
      let best=-1,wave
      for(const a of lists[i]){
        if(a.v+lists[j][0].v<=best)break
        for(const b of lists[j]){
          if(a.v+b.v<=best)break
          if(conflict(a.bits,b.bits))continue
          wave=[a,b];best=a.v+b.v;break
        }
      }
      if(wave)pairs.push({wave,best,bits:(1<<i)|(1<<j)})
    }
  }
  pairs.sort((a,b)=>b.best-a.best)
  const terminal=[]
  let value=0,all
  for(const s of screens){
    const m=mask(s)
    let wave
    for(const pair of pairs)if((pair.bits&m)===pair.bits){wave=pair.wave;break}
    if(!wave){
      all??=available(ranks,row,2,cap)
      wave=finishWave(all,s,2,row,cap)
    }
    terminal.push(wave);value+=wave[0].v+wave[1].v
  }
  return {value:row.value+value/screens.length,terminal,screens,row}
}
const masks=new WeakMap()
export function mask(s){
  if(!masks.has(s))masks.set(s,s.reduce((m,t)=>m|(1<<themeKeys.indexOf(t)),0))
  return masks.get(s)
}
export function nomination(state,opening,shape,mode,bias=.0005,width=6,discount=1,rerank=3){
  const cap=state.common.length,ranks=supply(state,mode,bias),nodes=[]
  let paths=0
  function build(visible,depth,prior,ord,p,key){
    const n=shape[depth],left=10-ord,last=depth+2===shape.length
    const pool=deals(ranks,visible,n,left,prior,cap,shape[depth+1],depth?width:width*6,discount*(left-n>=4?1:.64))
    let row=pool[0],choices
    if(last&&left-n===2){
      // Compare prefix actions by averaging each action's entire suffix,
      // before selecting a single common action for the observed prefix.
      for(const pick of pool.slice(0,rerank)){
        const candidate=endPair(ranks,visible,pick,cap)
        if(!choices||candidate.value>choices.value)choices=candidate
      }
      row=choices.row
    }
    const next=choices?.screens??nextScreens(visible,row.picks.map(t=>t.theme))
    const lists=last&&!choices?available(ranks,row,left-n,cap):null
    const layer={key,row:row.picks,depth,p,ord,next,terminal:choices?.terminal}
    nodes.push(layer)
    if(last){
      layer.terminal??=next.map(s=>finishWave(lists,s,left-n,row,cap));paths+=next.length
    }else for(const s of next)build(s,depth+1,row,ord+n,p/next.length,key?key+'/'+label(s):label(s))
  }
  build(opening,0,empty(),0,1,'')
  return function evaluate(data,minute,held,tally){
    const meter=tally(data,shape,minute,held),out=held?{}:null
    for(const {key,row,depth,p,ord,next,terminal} of nodes){
      meter.record(row,depth,p,ord)
      if(held)out[key]={trips:row.map(c=>c.k)}
      if(!terminal)continue
      for(let j=0;j<next.length;j++){
        const picks=terminal[j]
        meter.record(picks,depth+1,p/next.length,ord+row.length)
        if(held)out[key+'/'+label(next[j])]={trips:picks.map(c=>c.k)}
      }
    }
    return {...meter.result(),shape,branches:{opening,paths,nodes:out},count:10,visits:shape.length}
  }
}
