import table from '../../data/elite-wild.json' with {type:'json'};
import targets from '../../data/win-targets.json' with {type:'json'};

const current=['version','build','sha256'].every(k=>targets[k]===table.game[k]);
export function zonePath(q){
  if(!current||q.mode!=='elite'||q.encounter!=='zone'||q.tier!==0||
    !Object.hasOwn(table.zones,q.target)||table.zones[q.target].night!==q.night)
    throw new RangeError('Invalid elite zone route');
  return table.zones[q.target];
}

// Keep the native pool order. A level roll precedes the form nonce and enemy UID,
// even for a single species or a single possible level.
export function wildRoute(q,prepare){
  const {pick,sleep}=zonePath(q);
  const total=pick.reduce((sum,[weight])=>sum+weight,0);
  const cache=new Map();
  return {count:table.count,next(rand){
    let roll=rand()*total;
    const [,min,ids]=pick.find(([weight])=>(roll-=weight)<=0);
    const offset=Math.floor(rand()*ids.length),id=ids[offset],level=min+offset;
    rand(); // local form
    rand(); // UID
    const key=id*101+level;
    if(!cache.has(key))cache.set(key,prepare({kind:'wild',team:[{id,level}]}));
    const group=cache.get(key);
    group.asleep=sleep.includes(id)&&rand()<table.sleep;
    return group;
  }};
}
