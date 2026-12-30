import {supply} from './undergroundPublicJoint.mjs'
import {themeKeys,nextScreens,screenKey} from './undergroundBranches.mjs'
import {evaluate} from './undergroundGoals.mjs'

// Each branch is keyed by what has been seen. Neither a policy seed nor
// a member price depends on a realized successor beyond this prefix.
const bit=k=>1<<k
const pop=m=>{let n=0;for(;m;m&=m-1)n++;return n}
const overlap=(a,b)=>a.x&b.x||a.y&b.y||a.z&b.z
const screens=new Map()
function view(s){
  const key=screenKey(s)
  if(!screens.has(key)){
    const ids=key.split(',').map(Number),mask=ids.reduce((m,i)=>m|bit(i),0)
    screens.set(key,{s:ids.map(i=>themeKeys[i]),ids,mask,key,arcs:new Map()})
  }
  return screens.get(key)
}
function arcs(v,sent){
  let deck=v.arcs.get(sent)
  if(!deck){
    deck=nextScreens(v.s,v.s.filter((_,i)=>sent&bit(v.ids[i]))).map(view)
    v.arcs.set(sent,deck)
  }
  return deck
}

const root=()=>({x:0,y:0,z:0,ord:0,blocks:0})
const start=u=>({x:u.x,y:u.y,z:u.z,ord:u.ord,blocks:u.blocks,score:0,cost:0,mask:0,trips:[],v:0})
const add=(a,c,d)=>{
  const score=a.score+c.v,cost=a.cost+c.cost
  return {x:a.x|c.x,y:a.y|c.y,z:a.z|c.z,ord:a.ord+1,blocks:a.blocks|c.blocks,score,cost,mask:a.mask|bit(c.i),prev:a.trips,last:c.k,trips:null,v:score-d*cost}
}
const byValue=(a,b)=>b.v-a.v
const tag=x=>x.x+','+x.y+','+x.z
const node=(row,children,value)=>({trips:row.trips,sent:row.mask,children,value})
// Frozen F82 training settings. The scalar proposes a whole policy.
// Only the ordered stone comparison in Policy chooses a finalist.
const cfg={depth:4,width:5,rootWidth:24,easyWidth:28,easyRoots:2,third:.60,early:.96,look:.40,
  bias:.00022,secondary:.0015,finish:4,min:5,center:5.6,penalty:.024,rerank:2}

function allocate(state,arm,opening){
  // F76's static dual costs. Full owned mask is still enforced even for
  // discounted UIDs. No requirement to preserve an arbitrary reserve trio.
  const lists=supply(state,arm,cfg.bias).map((list,i)=>{
    const result=[]
    const sorted=list.map(c=>{
      const f=c.fit,g=evaluate({shards:f[0],geodes:f.slice(1,6)},[3,4]).scores
      return {k:c.k,i,blocks:c.blocks,x:c.bits[0],y:c.bits[1],z:c.bits[2],
        v:g[0]+cfg.secondary*g[1]+cfg.bias*f[6],cost:c.cost,partners:new Map()}
    }).sort(byValue)
    for(const c of sorted){
      if(result.some(a=>(a.x&c.x)===a.x&&(a.y&c.y)===a.y&&(a.z&c.z)===a.z))continue
      result.push(c)
    }
    return result
  })
  const order=d=>lists.map(l=>l.slice().sort((a,b)=>(b.v-d*b.cost)-(a.v-d*a.cost)))
  const early=order(cfg.early),third=order(cfg.third)
  const cache=new Map(),singles=state.cols.map(c=>({trips:[c.k]}))
  // The feasibility check is inventory-specific. The two ordered columns
  // and their sum can then be shared across many different inventories.
  function pairOf(a,b){
    let p=a.partners.get(b)
    if(!p){
      p={v:a.v+b.v,trips:[a.k,b.k]}
      a.partners.set(b,p)
    }
    return p
  }
  // Exact one- or two-trip terminal in the retained legal supply. Pair
  // memoization is indexed by actual remaining owned UIDs, not theme alone.
  function suffix(row,visible){
    const key=tag(row)+'/'+(10-row.ord)
    let memo=cache.get(key)
    if(!memo){
      const first=lists.map(list=>list.find(c=>!overlap(row,c)))
      memo={first,pairs:row.ord===9?null:[]}
      if(cache.size>=3500)cache.clear()
      cache.set(key,memo)
    }
    const {first,pairs}=memo
    function pair(i,j){
      // Successors are in ascending theme order (i > j).
      const ix=i*(i-1)/2+j
      if(pairs[ix])return pairs[ix]
      let a=first[i],b=first[j],v=-Infinity
      if(a&&b){
        if(!overlap(a,b))v=a.v+b.v
        else for(const c of lists[i]){
          if(c.v+first[j].v<=v)break
          if(overlap(c,row))continue
          for(const d of lists[j]){
            if(c.v+d.v<=v)break
            if(overlap(d,row)||overlap(d,c))continue
            a=c;b=d;v=c.v+d.v;break
          }
        }
      }
      const reply=v===-Infinity?{v}:pairOf(a,b)
      pairs[ix]=reply
      return reply
    }
    const deck=arcs(visible,row.mask),out=[]
    let total=0
    for(const s of deck){
      let best=-Infinity,win
      for(let i=0;i<4;i++){
        const k=s.ids[i],c=first[k]
        if(!c)continue
        if(row.ord===9){
          if(c.v>best){best=c.v;win=c}
        }else for(let j=0;j<i;j++){
          const l=s.ids[j]
          if(!first[l]||c.v+first[l].v<=best)continue
          const p=pair(k,l)
          if(p.v>best){best=p.v;win=p}
        }
      }
      if(!win)return {value:-Infinity}
      out.push(row.ord===9?singles[win.k]:win)
      total+=best
    }
    return node(row,out,row.score+total/deck.length)
  }

  // Dedup by used mask AND sent cave mask. A different set of kept bays
  // is a different action even if both actions consume the same individuals.
  function expand(beam,s,width,sorted,discount){
    // Stable top-k by *distinct* (UID set, sent caves). The threshold only
    // increases. An evicted prefix cannot re-enter on an equal score.
    const out=[]
    for(const a of beam)for(const i of s.ids)if(!(a.mask&bit(i))){
      let depth=0
      for(const c of sorted[i]){
        if(overlap(c,a)||pop(a.blocks|c.blocks)>state.common.length-(9-a.ord))continue
        const v=(a.score+c.v)-discount*(a.cost+c.cost)
        if(out.length<width||v>out[width-1].v){
          const mask=a.mask|bit(i),x=a.x|c.x,y=a.y|c.y,z=a.z|c.z
          let at=0,same=-1
          for(let j=0;j<out.length;j++){
            const b=out[j]
            if(b.v>=v)at++
            if(b.mask===mask&&b.x===x&&b.y===y&&b.z===z){same=j;break}
          }
          if(same<0||v>out[same].v){
            const last=same<0?Math.min(width-1,out.length):same
            for(let j=last;j>at;j--)out[j]=out[j-1]
            out[at]=add(a,c,discount)
          }
        }
        if(++depth>=cfg.depth)break
      }
    }
    for(const c of out)c.trips=[...c.prev,c.last]

    return out
  }
  // Equivalent prefixes have the same feasible suffix. The bound checked
  // in prepare() makes the earlier clock irrelevant within this experiment.
  const tailMemo=new Map()
  function penult(prior,s,easy){
    if(easy)return tail(prior,s,true)
    const k=tag(prior)+'/'+prior.ord+'/'+s.mask
    if(tailMemo.has(k))return tailMemo.get(k)
    const n=tail(prior,s,false)
    tailMemo.set(k,n)
    return n
  }
  function tail(prior,s,easy){
    const left=10-prior.ord,limit=Math.min(4,left-1),width=easy?cfg.easyWidth:cfg.width
    let beam=[start(prior)],winner,best=-Infinity
    for(let n=1;n<=limit;n++){
      beam=expand(beam,s,width,third,cfg.third)
      if(n<left-2||easy&&n!==4)continue
      for(let j=0;j<Math.min(beam.length,easy?width:cfg.finish);j++){
        const res=suffix(beam[j],s)
        if(res.value>best){best=res.value;winner=res}
      }
    }
    if(!winner)throw Error('Incomplete tail '+JSON.stringify({prior,left,s:s.key}))
    return winner
  }
  // Future opportunities are expectation over all eight hidden caves.
  // Kept visible caves are certain. Reprice against the remaining UID pool.
  function forward(row,s){
    const n=row.trips.length
    let mean=0,next=0
    for(let i=0;i<12;i++){
      const was=early[i][0]
      mean+=was.v-cfg.early*was.cost
      if(row.mask&bit(i))continue
      for(const c of early[i])if(!overlap(row,c)){
        next+=(s.mask&bit(i)?1:n/8)*(c.v-cfg.early*c.cost);break
      }
    }
    return row.v-mean*n/12+cfg.look*next
  }
  function actions(prior,s,width){
    let beam=[start(prior)]
    const best=[]
    for(let n=1;n<=4;n++){
      beam=expand(beam,s,width,early,cfg.early)
      let hit,top=-Infinity
      for(const a of beam){
        const value=forward(a,s)
        if(value>top){top=value;hit=a}
      }
      if(hit)best.push({hit,top,n,beam})
    }
    return best
  }
  function second(prior,s){
    const choices=[]
    for(const {hit,top} of actions(prior,s,cfg.width)){
      if(hit.ord<cfg.min||hit.ord>7)continue
      const v=top-cfg.penalty*(hit.ord-cfg.center)**2
      choices.push({hit,v})
    }
    choices.sort(byValue)
    const width=prior.ord>=2&&prior.ord<=3?cfg.rerank:1
    let win
    for(const {hit} of choices.slice(0,width)){
      const x=link(hit,s,(b,w)=>penult(b,w,false))
      if(!win||x.value>win.value)win=x
    }
    return win
  }
  function link(a,s,fn){
    const children=arcs(s,a.mask).map(sc=>fn(a,sc))
    return node(a,children,a.score+children.reduce((v,c)=>v+c.value,0)/children.length)
  }
  const s=view(opening),rows=actions(root(),s,cfg.rootWidth)
  const plans=rows.map(({hit,n})=>({n,tree:link(hit,s,second)}))
  const full=rows.find(r=>r.n===4)
  let easy
  const starters=[full.hit,...full.beam.filter(a=>a!==full.hit)].slice(0,cfg.easyRoots)
  for(const base of starters){
    const plan=link(base,s,(a,v)=>penult(a,v,true))
    if(!easy||easy.value<plan.value)easy=plan
  }
  plans.push({n:442,tree:easy})
  return plans
}

// A four-wave upper bound proved from the training clocks is required by
// the caller. Accumulate weights without allocating a path string per leaf.
function train(tree,cols){
  const weights=new Float64Array(cols.length),amounts=[0,0,0,0,0,0,0],shapes={}
  let paths=0,loans=0,size=0
  function visit(n,p,prefix){
    size++
    for(const k of n.trips)weights[k]+=p
    const shape=prefix+n.trips.length
    if(n.children){
      const chance=p/n.children.length
      for(const child of n.children)visit(child,chance,shape)
    }else{
      paths++
      shapes[shape]=(shapes[shape]??0)+p
    }
  }
  visit(tree,1,'')
  weights.forEach((p,k)=>{
    if(!p)return
    loans+=cols[k].loan*p
    for(let j=0;j<7;j++)amounts[j]+=cols[k].fit[j]*p
  })
  const paid={shards:amounts[0],geodes:amounts.slice(1,6),candy:amounts[6]}
  return {paid,weights,loans,late:0,laterPaid:true,firstKeys:tree.trips,shapes,branches:{paths,size}}
}

// Only an elected complete tree gets its reporting clocks and path keys.
// The same suffix can occur at different ordinals or with different clocks.
function report(tree,row,opening,cols,shape,meter,pack){
  const nodes={}
  const packed=pack?.(row.branches.size)
  function visit(n,screen,key,depth,ord,p){
    if(packed)packed.put(key,n.trips)
    else nodes[key]={trips:n.trips}
    meter.record(n.trips.map(k=>cols[k]),depth,p,ord)
    if(!n.children)return
    const deck=arcs(screen,n.sent)
    for(let i=0;i<deck.length;i++){
      const next=deck[i]
      const path=packed?key*4096+next.mask:key?key+'/'+next.key:next.key
      visit(n.children[i],next,path,depth+1,ord+n.trips.length,p/deck.length)
    }
  }
  visit(tree,view(opening),packed?0:'',0,0,1)
  const branches={opening,paths:row.branches.paths,nodes}
  if(packed){
    nodes['']={trips:tree.trips}
    branches.pathsIndex=packed.pathsIndex
    branches.columns=packed.columns
  }
  return {...meter.result(),shape,shapes:row.shapes,count:10,visits:shape?3:4,branches}
}

export function reserveNominations(data,state,opening,mode,tally,pack){
  return allocate(state,mode,opening).map(({tree,n})=>{
    const shape=n===442?[4,4,2]:null
    const row={...train(tree,state.cols),shape}
    const source={arm:mode,focus:1,policy:'reserve',columns:state.cols.length,
      rhythm:shape?'442':'flex',first:tree.trips.length}
    const finish=()=>report(tree,row,opening,state.cols,shape,tally(data,shape??[0,0,0,0],0,true),pack)
    return {mode,source,row,finish}
  })
}
