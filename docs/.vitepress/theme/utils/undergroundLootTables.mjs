// Both the deterministic draw and the expectation must use the same ordered
// pool. A guardian can have its own weights even for entries shared with walls.
import {targets} from './ugBoxModel.mjs';

export const loot640=['0.6.40','4e68b45bee','279cf4daccc126b521cc522d9eab0b46a28fc6f61db3fe986e8ccc383f02138b'];
const order640=['money','shards','rare-candy','exp-candy-s','exp-candy-m','exp-candy-xl','exp-candy-big',
  'stone','stone2','evo-item','evo-item-sinnoh','geode0','geode1','geode2','geode3','geode4','fossil','plate'];
const flags=['stone','stone2','evo','sinnoh','plate','fossil','geo4'];
const aliases={'rare-candy':'rare','exp-candy-s':'small','exp-candy-m':'medium',
  'exp-candy-xl':'xl','exp-candy-big':'big','evo-item':'evo','evo-item-sinnoh':'sinnoh','starf-berry':'starf'};
function label(item){
  if(item.kind==='geode')return 'geo'+item.tier;
  return aliases[item.id]??item.id;
}

// The old generator omitted g. Reject a partial migration even when the
// build string has already changed. PAST is a receipt allowlist only.
export function completeLoot640(loot){
  const weights=a=>Array.isArray(a)&&a.length===8&&a.every(w=>Number.isFinite(w)&&w>=0);
  return loot?.bands?.join() === '1,25,50,75,100,150,200,250' &&
    loot.items?.length===order640.length && loot.items.every((x,i)=>{
      if(x.id!==order640[i]||!!x.guard!==(x.id!=='shards')||!weights(x.w))return false;
      const separate=x.kind==='money'||x.kind==='geode'||x.id==='rare-candy'||x.id.startsWith('exp-candy-');
      return separate?weights(x.g):x.g==null;
    }) &&
    weights(loot.shards) && weights(loot.guardShards) &&
    loot.wallRolls===2 && loot.guardRolls===2;
}

export function drawPool(loot,i,guard,profile={}){
  const pool=[];
  for(const item of loot.items){
    if(guard&&!item.guard)continue;
    const weight=(guard&&item.g?item.g:item.w)[i];
    const key=label(item);
    if(weight>0&&!(flags.includes(key)&&profile[key]===false))pool.push({item,key,weight});
  }
  return pool;
}

const cave=targets.underground;
const current=targets.version===loot640[0]||targets.build===loot640[1];
const validLoot=!current||(targets.version===loot640[0]&&targets.build===loot640[1]&&
  targets.sha256===loot640[2]&&completeLoot640(cave.loot));
export function checkedLoot(){
  if(!validLoot)throw new RangeError('LOOT_BUILD_MISMATCH');
  return cave.loot;
}

const cached=new Map();
export function candyBands(profile={}){
  const mask=flags.reduce((m,k,i)=>profile[k]===false?m|(1<<i):m,0);
  if(cached.has(mask))return cached.get(mask);
  const loot=checkedLoot();
  function rate(i,guard){
    const pool=drawPool(loot,i,guard,profile);
    const total=pool.reduce((n,x)=>n+x.weight,0);
    return pool.find(x=>x.key==='rare').weight/total;
  }
  const rows=loot.bands.map((from,i)=>({
    from,to:(loot.bands[i+1]??cave.cap+1)-1,wall:loot.wallRolls*rate(i,false),guard:loot.guardRolls*rate(i,true)
  }));
  cached.set(mask,rows);
  return rows;
}
