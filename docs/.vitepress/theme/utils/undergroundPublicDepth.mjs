import {floorSeries, reachedFloor, reachedStats} from './undergroundFloorRange.mjs'

export function publicDistribution(data,archive,k,trip=data.columns[k]){
  const series=data.revision && data.revision===archive?.revision ? archive.byTrip[k] : undefined
  if(data.repricing)return series
  return trip.distribution??series??floorSeries(trip.terminal)
}

// Public reports use the held last-clear distribution, just like a single
// trip. Transform each bin before averaging: a win at the cap stays there.
export function depthReader(data,archive){
  const entries=[]
  function measure(k){
    const trip=data.columns[k]
    const series=publicDistribution(data,archive,k)
    const stats=reachedStats(trip.fromFloor,series,trip.toFloor)
    if(stats)return {mean:stats.mean,estimated:false}
    if(data.repricing)return {mean:null}
    if(Number.isFinite(trip.floor)&&trip.floor>=(trip.fromFloor??1)-1)
      return {mean:reachedFloor(trip.floor,trip.toFloor),estimated:true}
    return {mean:null}
  }
  return k=>entries[k]??=measure(k)
}

// Missing evidence on any reachable path invalidates the corresponding
// range. Collected dispatches are common to every remaining continuation.
export function depthTally(read,count){
  let missing=-1,estimated=-1
  function add(k,ordinal){
    const row=read(k)
    if(row.mean===null)missing=Math.max(missing,ordinal)
    if(row.estimated)estimated=Math.max(estimated,ordinal)
    return row.mean??0
  }
  function report(sum,collected){
    const trips=count-collected
    if(!trips||missing>=collected)return null
    // All complete histories share this denominator and fixed prefix.
    // A positive affine transform commutes with weighted order statistics.
    return {count:trips,mean:sum.mean/trips,p10:sum.p10/trips,p90:sum.p90/trips,estimated:estimated>=collected}
  }
  return {add,report}
}
