// Conditional distributions over *screens*, not over fight or loot draws.
// A complete dispatch sequence fixes its fan-outs. Equal sequences share a
// weight bucket even when their screens differ. Integer mass keeps exact
// P10/P50/P90 boundaries (in particular, ties at precisely 10%).
function gcd(a,b){
  while(b){const t=a%b;a=b;b=t}
  return a
}
const percentile = [1,5,9]
// Only three order statistics are needed. Partition a pair of scratch
// buffers, keeping equal values together, instead of sorting every column.
function select(x,w,rank){
  let a=0,b=x.length-1
  while(a<b){
    const pivot=x[(a+b)>>>1]
    let lo=a,i=a,hi=b,left=0,tied=0
    while(i<=hi){
      const v=x[i],weight=w[i]
      if(v<pivot){
        left+=weight
        x[i]=x[lo];w[i++]=w[lo];x[lo]=v;w[lo++]=weight
      }else if(v>pivot){
        x[i]=x[hi];w[i]=w[hi];x[hi]=v;w[hi--]=weight
      }else{
        tied+=weight;i++
      }
    }
    if(rank<=left)b=lo-1
    else if(rank<=left+tied)return pivot
    else {rank-=left+tied;a=hi+1}
  }
  return x[a]
}
export function weighted(rows){
  let scale=1
  for(const r of rows)scale*=r.den/gcd(scale,r.den)
  let total=0
  for(const r of rows){
    r.mass=r.times*(scale/r.den)
    total+=r.mass
  }
  if(!Number.isSafeInteger(scale)||total!==scale)throw Error('INVALID_ROUTE_MASS')
  const x=new Float64Array(rows.length),w=new Float64Array(rows.length)
  return i=>{
    let sum=0
    for(let j=0;j<rows.length;j++){
      const r=rows[j]
      x[j]=r.values[i];w[j]=r.mass
      sum+=w[j]*x[j]
    }
    const [p10,p50,p90]=percentile.map(t=>select(x,w,Math.ceil(scale*t/10)))
    return {mean:sum/scale,p10,p50,p90}
  }
}

// The compact public solver uses one fixed send count per wave. Around a
// middle screen every incoming history pairs once with every outgoing
// suffix, all at the same weight. Count their sums without materialising
// millions of ten-trip histories.
function kth(groups,k,lo,hi){
  while(lo<hi){
    let mid=(lo+hi)/2
    if(mid===hi)mid=lo
    let n=0,below=-Infinity,above=Infinity
    for(const {left,right} of groups){
      let j=right.length
      for(const x of left){
        while(j&&x+right[j-1]>mid)j--
        n+=j
        if(j)below=Math.max(below,x+right[j-1])
        if(j<right.length)above=Math.min(above,x+right[j])
      }
    }
    if(n<k)lo=above
    else hi=below
  }
  return lo
}

export function product(groups,count){
  return i=>{
    let sum=0,lo=Infinity,hi=-Infinity
    for(const row of groups){
      const a=row.left=Float64Array.from(row.starts,v=>v[i]).sort()
      const b=row.right=Float64Array.from(row.ends,v=>v[i]).sort()
      lo=Math.min(lo,a[0]+b[0]);hi=Math.max(hi,a.at(-1)+b.at(-1))
      for(const x of a)sum+=x*b.length
      for(const y of b)sum+=y*a.length
    }
    const [p10,p50,p90]=percentile.map(t=>kth(groups,Math.ceil(t*count/10),lo,hi))
    return {mean:sum/count,p10,p50,p90}
  }
}
