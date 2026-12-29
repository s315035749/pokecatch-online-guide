// The optional friendship bonus is applied at collection
// to money, shards and each ordinary item, never to the full geode value.
// Weights stay in draw order for the offline event parity harness.
import targets from '../../data/win-targets.json' with {type:'json'};
import rules from '../../data/win-rules.json' with {type:'json'};

import {undergroundStepCost,undergroundMultiplier} from './winFloors.mjs';

const verified=[
  ['0.6.35','4683d5b759','443c0fff1a1908f1772dc05aaa6326f829a222e74a880a937e21078b7fc48682'],
  ['0.6.35','4683d5b759','cd5ebdd3b78b6384e06f3e8f38a896509d54ea5cdfa9539d42524a17f7c6ebba'],
  ['0.6.342','89eb0ac82c','9cd34683c1bceb74f19f53de068e52e0629d502dc4a2f80499b1b9dacac8727b'],
  ['0.6.341','2211e63b0a','69ed3ef6022f3442df2b899b8e1384fe3d2a2f35f79162f29a229f4ecad91bb2'],
  ['0.6.292','34d9d7d808','34dfb8a4eba87dd27d7867a9cc76f1f2ac8f91eb69828ced0bff134444d98919'],
  ['0.6.31','3414d6b575','b82d7dc96753ce27c48ac7cf2aa835ca52eeb3adaf22f505b231b7c0f81ebb4a'],
  ['0.6.311','3d4b31f6fd','6a18c941ea91839108b61f8265e666a5a07daf7dd65d783c345e4c0da5f42d57'],
  ['0.6.313','9e78ef7b17','ed54d3cde596c9e0a5de48061fb86935bd22705a10fcb1f356622d1901241d35'],
  ['0.6.32','d26d21e3d6','a209244c0ee7265284ae49e44d7bfd1a301a923fc2432ec23890ff89291ccbf5'],
  ['0.6.33','85caf67db8','b88fc5fa8a885616082db9fe458ee8b8216ec60a9ee9bbd3775764d9929c3dad'],
  ['0.6.332','e2057e16bb','c66a5bfb2905558a9461b7262ca97c0689b6693031aa5c8d346c11de140b5734'],
  ['0.6.332','e2057e16bb','6c8ff59690b3d37b59ad5ceb15d233ccaf3992e8e46c1346df2325d122954367']
];
export const lootVersion=targets.build;
export const bands=[1,25,50,75,100,150,200];
export const shardUnits=[1,1,1,1,2,2,2],guardUnits=[1,1,1,1,2,3,3];
export const prices=[108.1388,181.388,359.8,1000,5000];
const starts=[1,25,50,75,100,150];
export function supportsLoot(data,combat){
  const ug=data.underground;
  return verified.some(([version,build,sha])=>data.version===version&&data.build===build&&
    combat.version===version&&combat.build===build&&combat.sha256===sha)&&
    ug?.guard===10&&Array.isArray(ug.starts)&&ug.starts.length===starts.length&&
    starts.every((f,i)=>ug.starts[i]===f);
}
const weights={
  money:[800,765,730,709.5,653,617,617],
  shards:[20,20,20,20,20,20,20],
  rare:[2,2,6,6,12,12,12],
  small:[30,15,5,0,0,0,0],
  medium:[0,15,15,10,5,0,0],
  xl:[0,0,10,15,15,15,15],
  big:[0,0,0,0,10,15,15],
  stone:[3,3,1.5,1.5,.5,.5,.5],
  stone2:[0,2,2,2,.7,.7,.7],
  evo:[0,0,.25,.75,1,1,1],
  sinnoh:[0,.3,1.4,2.6,3,3,3],
  berry:[8,8,8,4,4,2,2],
  berry2:[0,5,10,10,20,20,20],
  starf:[0,0,0,.75,3,4.5,4.5],
  geo0:[3.2,2.8,2,2,1,1,1],
  geo1:[.6,2,2.8,3.2,2.8,2.8,2.8],
  geo2:[0,0,1,1.6,2.8,3.4,3.4],
  geo3:[0,0,0,0,.9,2.4,2.4],
  geo4:[0,0,0,0,0,.1,.3],
  fossil:[0,0,0,2,3,4,4],
  plate:[0,.15,.6,.6,1.2,1.2,1.2]
};
export const band=f=>bands.findLastIndex(start=>start<=f);
export const multiplier=undergroundMultiplier;
export const geodeValue=geodes=>geodes.reduce((v,n,i)=>v+n*prices[i],0);
export const friendBonus=points=>points>=80 ? .15 : points>=40 ? .10 : points>=15 ? .06 : points>=1 ? .03 : 0;

// Match collection order, including a draw for every integral quantity. The
// caller supplies the pre-bonus validated drops and the settlement RNG.
export function settleFriendLoot(raw,fb,draw){
  if(!(fb>0&&fb<=.5))return {...raw};
  const round=n=>{
    const x=n*(1+fb);
    return Math.floor(x)+Number(draw()<x%1);
  };
  return {...raw,money:round(raw.money),shards:round(raw.shards),
    items:Object.fromEntries(Object.entries(raw.items).map(([k,n])=>[k,round(n)]))};
}
export function withFriendBonus(value,fb){
  if(!fb)return value;
  const shards=value.shards*(1+fb);
  return {...value,shards,eq:shards+value.geodeEq};
}
export function poolFor(i,guard,profile){
  const pool=[];
  for(const [key,row] of Object.entries(weights)){
    if(!row[i]||guard&&(key==='money'||key==='shards'))continue;
    if(['plate','geo4','fossil','stone','stone2','evo','sinnoh'].includes(key)&&profile[key]===false)continue;
    pool.push([key,row[i]]);
  }
  return pool;
}
export const stepCost=(start,alive,floor=start)=>undergroundStepCost(start,alive,floor);
export const durationMs=(steps,extra)=>(Math.round(steps+extra)+1)*targets.underground.timing.stepMs;

export function lootModel(profile={}){
  if(!supportsLoot(targets,rules))throw Error('LOOT_BUILD_MISMATCH');
  // Profile defaults match the published guide. A plate still consumes a
  // draw when the collection is complete. No milestone or plate resale.
  function rates(i,guard){
    const pool=poolFor(i,guard,profile),w=Object.fromEntries(pool);
    const total=pool.reduce((s,[,p])=>s+p,0);
    return [guard?guardUnits[i]:2*w.shards*shardUnits[i]/total,
      ...prices.map((_,j)=>2*(w['geo'+j]??0)/total)];
  }
  const rows=bands.map((_,i)=>[rates(i,false),rates(i,true)]);
  const tables=new Map();
  function prefix(start,floor){
    if(!tables.has(start))tables.set(start,[Array(6).fill(0)]);
    const table=tables.get(start),n=Math.max(0,floor-start+1);
    while(table.length<=n){
      const f=start+table.length-1,[base,guard]=rows[band(f)];
      table.push(table.at(-1).map((v,i)=>v+multiplier(start)*(base[i]+(f%10?0:guard[i]))));
    }
    return table[n];
  }
  return function value(start,stats){
    const amounts=Array(6).fill(0);
    let minutes=0;
    for(const [key,n] of Object.entries(stats.counts)){
      const f=Number(key);
      prefix(start,f).forEach((x,i)=>amounts[i]+=x*n/stats.n);
      minutes+=estimateMinutes(start,f)*n/stats.n;
    }
    const [shards,...geodes]=amounts,geodeEq=geodeValue(geodes);
    return {shards,geodes,geodeEq,eq:shards+geodeEq,minutes};
  };
}

// Planning estimate only. B1 returns a histogram, not per-floor HP/steps.
export function estimateMinutes(start,end){
  const count=Math.max(0,end-start+1);
  // Legacy histograms do not retain HP, timing or step counts. This fallback
  // is never used to time a newly verified branch.
  const threshold=targets.underground.timing.deep.FROM;
  const early=Math.min(count,Math.max(0,threshold-start));
  const steps=21+count*(2.4+(start+end)/66);
  return durationMs(steps,(early*stepCost(start,3)+(count-early)*stepCost(start,3,threshold))*1.015)/60000;
}
