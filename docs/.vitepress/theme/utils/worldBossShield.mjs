import db from '../../data/win-rules.json' with {type:'json'};
import targets from '../../data/win-targets.json' with {type:'json'};
import {beingOf,teamApart,partyIssue} from './boxTeam/party.mjs';
import {isArceus,raidTypes,typeFactor,worldEligible} from './worldBossRules.mjs';

const c=targets.world;
// Published 0.6.332 team comparisons still use the archived stat table.
export function shieldPower(m){
  return power(m,db.stats[m.id].base);
}
function power(m,{atk,spa}){
  const mult=(m.shiny?1+db.shinyFoe:1)*db.rank**m.rank;
  return Math.floor((Math.floor(2*Math.max(atk,spa)*m.level/100)+5)*mult);
}
// Differences from the installed combat table, verified across all 910 IDs.
const corrected={184:{atk:90,spa:60},289:{atk:100,spa:60},308:{atk:100,spa:60},660:{atk:95,spa:50}};
export const raidPower=m=>power(m,corrected[m.id]??db.stats[m.id].base);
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
function candidates(members,powerOf){
  const counts=new Map();
  return members.filter(m=>worldEligible(m,'shield')).map(m=>({m,being:beingOf(m),power:powerOf(m),
    apart:[643,644,64601,64602].includes(m.id)})).sort((a,b)=>b.power-a.power).filter(r=>{
    const key=r.apart?'pair:'+r.m.id+':'+r.being:r.being;
    const n=counts.get(key)??0;
    counts.set(key,n+1);
    return n<3;
  });
}

export function shieldDay(members,boost=1,powerOf=shieldPower){
  const rows=candidates(members,powerOf),n=Math.min(3,rows.length),size=c.size;
  if(!n)return {teams:[],expected:0,visited:0};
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

// One known bar only. Type bonuses apply per slot, never to duration.
export function shieldHit(team,{type,boost=1}={}){
  if(type!==undefined&&!raidTypes.includes(type))throw RangeError('UNKNOWN_BAR');
  if(!team.length||team.length>6||team.some(m=>isArceus(m.id))||partyIssue('worldboss',team))throw RangeError('INVALID_PARTY');
  const duration=seconds(team.reduce((sum,m)=>sum+raidPower(m),0));
  const slots=team.map(m=>{
    const mul=type?typeFactor(m.id,type):boost;
    return {m,mul,expected:meanHit(raidPower(m)*duration*c.dps*mul)};
  });
  return {slots,seconds:duration,expected:slots.reduce((sum,r)=>sum+r.expected,0)};
}

// Mirrors WorldBoss.autoTeam on available owned members. No lookahead.
export function nextAttack(members,history,{type,boost=1}={}){
  if(history.length>=3)return null;
  const used=new Set(history.flat());
  const candidates=members.filter(m=>m.source==='box'&&worldEligible(m,'shield')&&!used.has(m.key));
  const weight=m=>raidPower(m)*(type?typeFactor(m.id,type):1);
  const team=[],seen=new Set();
  for(const m of candidates.sort((a,b)=>weight(b)-weight(a))){
    const kind=beingOf(m);
    if(seen.has(kind)||team.some(other=>teamApart(m,other)))continue;
    team.push(m);
    seen.add(kind);
    if(team.length===6)break;
  }
  return team.length?shieldHit(team,{type,boost}):null;
}
