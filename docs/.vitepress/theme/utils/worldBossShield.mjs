import db from '../../data/win-rules.json' with {type:'json'};
import targets from '../../data/win-targets.json' with {type:'json'};
import {beingOf,teamApart} from './boxTeam/party.mjs';

const c=targets.world;
export function shieldPower(m){
  const {atk,spa}=db.stats[m.id].base;
  const mult=(m.shiny?1+db.shinyFoe:1)*db.rank**m.rank;
  return Math.floor((Math.floor(2*Math.max(atk,spa)*m.level/100)+5)*mult);
}
const seconds=p=>Math.min(c.max,Math.max(c.min,c.seconds*(p/c.base)**c.exp));

// The spread draw is shared but each slot rounds separately. The primitive
// of round(x)-x is -.5*(x-round(x))², also continuous at half-integers.
export function meanHit(x){
  const lo=x*(1-c.spread),hi=x*(1+c.spread);
  return x+((lo-Math.round(lo))**2-(hi-Math.round(hi))**2)/(2*(hi-lo));
}
function score(rows,boost,power){
  const scale=seconds(power)*c.dps*boost;
  let total=0;
  for(const m of rows)total+=meanHit(m.power*scale);
  return total;
}

// Outside the two fusion exclusions, a skipped stronger member can replace
// any weaker slot in a compatible team, replacing its own being first.
// Each being therefore needs at most three copies. Keep separate lists for
// the fused variants since they do not block the same teammates.
function candidates(members){
  const counts=new Map();
  return members.map(m=>({m,being:beingOf(m),power:shieldPower(m),
    apart:[643,644,64601,64602].includes(m.id)})).sort((a,b)=>b.power-a.power).filter(r=>{
    const key=r.apart?'pair:'+r.m.id+':'+r.being:r.being;
    const n=counts.get(key)??0;
    counts.set(key,n+1);
    return n<3;
  });
}

export function shieldDay(members,boost=1){
  const rows=candidates(members),n=Math.min(3,rows.length),size=c.size;
  const teams=Array.from({length:n},()=>[]),sums=teams.map(()=>0);
  const prefix=[0],last=new Map();
  rows.forEach((r,i)=>{prefix.push(prefix[i]+r.power);last.set(r.being,i)});
  let best=-1,answer,visited=0;
  const top=(i,k)=>prefix[Math.min(i+k,rows.length)]-prefix[i];
  const uncapped=p=>p*Math.max(c.min,c.seconds*(p/c.base)**c.exp);
  // With restrictions relaxed, the largest one and two teams cannot
  // exceed these prefix powers. The uncapped damage curve is convex, so
  // concentrating power to those limits bounds every legal partition.
  function ceiling(i,slots,total){
    const sum=total+top(i,slots),factor=boost*c.dps;
    let one=0,two=0;
    for(let j=0;j<n;j++){
      const room=size-teams[j].length;
      one=Math.max(one,sums[j]+top(i,room));
      two=Math.max(two,total-sums[j]+top(i,slots-room));
    }
    if(n<3)two=sum;
    // At most 1/8 divided by the width of each rounding interval.
    const slack=n*size*.125/(2*c.spread*5*c.min*factor);
    return Math.min(sum*c.max*factor,
      (uncapped(one)+uncapped(two-one)+uncapped(sum-two))*factor+slack);
  }
  const signatures=new Set();
  const tied=rows.slice(0,18).some((r,i)=>i&&r.power===rows[i-1].power);
  function visit(i,slots,total,empty){
    if(rows.length-i<empty)return;
    if(i===rows.length||!slots){
      if(empty)return;
      let value=0;
      for(let j=0;j<n;j++)value+=score(teams[j],boost,sums[j]);
      if(value>best){
        best=value;
        answer=teams.map((t,j)=>({order:t.map(r=>r.m.key),seconds:seconds(sums[j]),
          expected:score(t,boost,sums[j]),power:sums[j]}));
      }
      return;
    }
    if(best>=0&&ceiling(i,slots,total)<=best)return;
    visited++;
    // Exchangeable equal-power copies can reach the same partial state.
    // Keep a being only while it still blocks some future candidate.
    if(tied&&i>=3&&i<=15&&signatures.size<40000){
      const key=i+'|'+teams.map(t=>t.map(r=>r.power+':'+(r.apart?r.m.id+'/'+r.being:
        last.get(r.being)>=i?r.being:'')).join(',')).sort().join('|');
      if(signatures.has(key))return;
      signatures.add(key);
    }
    const row=rows[i];
    let placed=false;
    for(let j=0;j<n;j++){
      const team=teams[j];
      if(team.length===size||team.some(r=>r.being===row.being||teamApart(r.m,row.m)))continue;
      if(team.length&&rows.length-i===empty)continue;
      placed=true;
      team.push(row);sums[j]+=row.power;
      visit(i+1,slots-1,total+row.power,empty-Number(team.length===1));
      team.pop();sums[j]-=row.power;
      if(!team.length)break;
    }
    if(!placed||row.apart)visit(i+1,slots,total,empty);
  }
  visit(0,n*size,0,n);
  answer.sort((a,b)=>b.expected-a.expected);
  return {teams:answer,expected:answer.reduce((s,t)=>s+t.expected,0),visited};
}
