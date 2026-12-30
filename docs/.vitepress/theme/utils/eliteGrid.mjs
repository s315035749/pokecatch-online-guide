import route from '../../data/core-route.json' with {type:'json'};
import {signed} from './eliteCore.mjs';

// One published entry represents one trainable individual of that colour and
// forme. A guest does not consume, or confer, a slot in the player's roster.
export function extraOwned(team){
  const taken=new Set();
  return team.filter(m=>{
    if(m.eliteGuest)return false;
    const form=signed(m);
    if(taken.has(form)||!Object.hasOwn(route.members,form))return true;
    taken.add(form);
    return false;
  });
}

export const trainingKey=team=>JSON.stringify(team.map(m=>[
  m.level,m.rank,m.shinyBonus,m.up,m.h,m.ban,...(!m.up&&m.taste?[m.taste,m.tastePct,m.penaltyPct]:[])
]));

const profile=b=>JSON.stringify([b.measured,b.request.team.map(m=>[signed(m),!!m.eliteGuest]),trainingKey(b.request.team)]);

// Same setup, same result: keep the original identity and attach the reviewed
// vector, never sum samples. Distinct patches and loan positions remain paths.
export function withGrid(grid,stage,base,list){
  const group=grid.groups[base.id];
  if(!group||stage!==group.stage||base.night!==group.night)return list;
  const out=list.map(b=>{
    const q=group.prices?.[b.id];
    return q&&b.wins===q[0]&&b.n===q[1]?{...b,cost:q[2]}:b;
  });
  const existing=new Map(out.map((b,i)=>[profile(b),i]));
  for(const [index,[measured,ids,lead,n,wins,turns,cost]] of group.rows.entries()){
    const team=ids.map(i=>grid.members[i]);
    const b={id:'grid-'+base.id+'-'+index,training:true,measured,lead,n,wins,turns,cost,
      night:group.night,request:{team}};
    const slot=existing.get(profile(b));
    if(slot===undefined)out.push(b);
    else{
      const prev=out[slot];
      if(prev.wins!==wins||prev.n!==n||prev.turns!==turns||(prev.lead!=null&&prev.lead!==lead))
        throw Error('Conflicting elite grid result '+base.id);
      out[slot]={...prev,cost,lead};
    }
  }
  return out;
}
