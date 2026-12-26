import db from '../../data/win-rules.json' with {type:'json'};
import {unit} from './winCombat.mjs';
import {available} from './winModes.mjs';
import {beingOf,moveOptions,partyIssue} from './boxTeam/party.mjs';

export const searchLimits={
  quick:{heads:4,variants:3,starts:1,width:32,edits:1},
  standard:{heads:7,variants:6,starts:2,width:80,edits:2},
  deep:{heads:12,variants:10,starts:5,width:180,edits:4}
};
const factor=(t,types)=>types.reduce((v,k)=>v*(db.chart[t]?.[k]??1),1);
const legal=party=>!partyIssue('underground',party);
const keys=party=>party.map(m=>m.key);
const orders=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
const sum=a=>a.reduce((x,y)=>x+y,0);

// Only cheap shortlisting uses damage proxies. No precomputed guide teams.
function rate(m){
  const a=unit(m,0,db.hpBoost),s=a.stats;
  const scores={};
  for(const {id,types} of available.underground){
    scores[id]=sum(types.map(t=>{
      const attack=Math.max(1,...a.moves.map(v=>(v.power||0)*(v.accuracy??1)*
        (v.cat==='phys'?s.atk:s.spa)*factor(v.type,[t])*(a.types.includes(v.type)?1.5:1)));
      return attack*Math.sqrt(a.max*(s.def+s.spd)/(1+factor(t,a.types)))*(1+s.spe/600);
    }));
  }
  return {m,scores,mean:sum(Object.values(scores))/6};
}
function fill(sorted,taken,first){
  const party=first?[first]:[];
  for(const m of sorted){
    if(taken.has(m.key)||!legal([...party,m]))continue;
    party.push(m);
    if(party.length===3)return party;
  }
}

// Rank additions against the actual weak spots in the two owned schedules.
// A missing third member is evaluated using the best legal pair per cave.
// This pass uses move and stat estimates only, never a full expedition.
export function shortlistLoans(owners,guests,plans,topics,quality,joint=false){
  const limit={quick:3,standard:4,deep:5}[quality];
  if(owners.length<2||!guests.length)return {ranked:0,picks:[]};
  const rated=owners.map(rate),byKey=new Map(rated.map(v=>[v.m.key,v]));
  const opportunities=topics.map(theme=>{
    const sorted=rated.slice().sort((a,b)=>b.scores[theme]-a.scores[theme]);
    const gaps=[];
    for(const plan of plans)for(const t of plan.trips){
      if(t.protected||t.theme!==theme)continue;
      for(const key of t.order)gaps.push({cost:byKey.get(key).scores[theme],
        pair:t.order.filter(k=>k!==key).map(k=>byKey.get(k).m)});
    }
    gaps.sort((a,b)=>a.cost-b.cost);
    return {theme,gaps,team:sorted.map(v=>v.m),floor:sorted[2]?.scores[theme]??0};
  });
  const ranked=[];
  for(const m of guests){
    const {scores}=rate(m);
    let score=-Infinity,topic;
    for(const {theme,gaps,team,floor} of opportunities){
      const gap=gaps.find(g=>legal([...g.pair,m]));
      if(!gap&&!fill(team,new Set(),m))continue;
      const gain=scores[theme]-(gap?.cost??floor);
      if(gain>score){score=gain;topic=theme;}
    }
    if(topic)ranked.push({m,score,topic});
  }
  ranked.sort((a,b)=>b.score-a.score||a.m.id-b.m.id||Number(a.m.shiny)-Number(b.m.shiny));
  // Reserve early slots for different caves and forms. Fill from the
  // remaining colours if the legal pool is small or concentrated.
  const picks=[],unique=new Set();
  for(const pass of [0,1,2])for(const row of ranked){
    if(picks.length===limit)break;
    if(unique.has(row.m.key)||pass<2&&picks.some(v=>v.m.id===row.m.id)||
      pass===0&&picks.some(v=>v.topic===row.topic))continue;
    picks.push(row);unique.add(row.m.key);
  }
  // Three distinct picker groups leave an option even when both owners
  // conflict with the top forms (notably two different Mega candidates).
  if(joint){
    const groups=new Set(picks.map(r=>beingOf(r.m)));
    for(const row of ranked){
      if(groups.size>=3)break;
      if(groups.has(beingOf(row.m)))continue;
      groups.add(beingOf(row.m));picks.push(row);
    }
  }
  return {ranked:ranked.length,picks};
}
function pack(ranked,limit){
  const left=new Set(ranked.map(t=>t.m)),out=[];
  for(let i=0;i<limit;i++){
    const freq=new Map();
    for(const m of left)freq.set(beingOf(m),(freq.get(beingOf(m))??0)+1);
    const sorted=[...left].sort((a,b)=>freq.get(beingOf(b))-freq.get(beingOf(a)));
    // Reserve a pair of owners per guest before consuming owners in threes.
    const guest=sorted.find(m=>m.source==='loan');
    const p=guest&&fill(sorted,new Set(),guest)||fill(sorted,new Set());
    if(!p)break;
    out.push(p);
    for(const m of p)left.delete(m);
  }
  return out;
}

// Reserve compatible owner pairs before spending three owners on one
// departure. A form is reusable across pairs, an owned member never is.
function packTemplates(sorted,guests,limit,scarce=false){
  const left=sorted.filter(m=>m.source!=='loan'),out=[];
  while(out.length<limit&&left.length>=2){
    if(scarce){
      const freq=new Map();
      for(const m of left)freq.set(beingOf(m),(freq.get(beingOf(m))??0)+1);
      left.sort((a,b)=>freq.get(beingOf(b))-freq.get(beingOf(a)));
    }
    // Each template needs only its first two compatible owners. Prefer
    // the earliest pair in the current order, then the stronger guest.
    let team,best=Infinity;
    for(const guest of guests){
      const p=fill(left,new Set(),guest);
      if(!p)continue;
      const score=left.indexOf(p[1])*left.length+left.indexOf(p[2]);
      if(score<best){best=score;team=p;}
      if(best===1)break;
    }
    if(!team)break;
    out.push(team);
    for(const m of team.slice(1))left.splice(left.indexOf(m),1);
  }
  return out;
}

// Counting every combination is reserved for a small inventory. A negative
// result for a truncated list is not an impossibility certificate.
export function candidateRows(members,limit,starts,topics,quality,joint=false){
  const config=searchLimits[quality],ranked=members.map(rate).sort((a,b)=>b.mean-a.mean);
  const all=ranked.map(v=>v.m),offers=all.filter(m=>m.source==='loan');
  const packed=joint?packTemplates(all,offers,limit,true):pack(ranked,limit);
  const small=members.length<=9||joint&&members.length-offers.length<=4;
  const exhaustive=[];
  if(small||!packed.length){
    const pool=small?members:members.slice(0,40);
    for(let i=0;i<pool.length;i++)for(let j=i+1;j<pool.length;j++)for(let k=j+1;k<pool.length;k++){
      const p=[pool[i],pool[j],pool[k]];
      if(legal(p))exhaustive.push(p);
    }
  }
  const rows=[],covered=new Set(),usedHeads=new Set();
  const levels=[...new Set(starts)].sort((a,b)=>a-b);
  for(const theme of topics){
    const order=[...ranked].sort((a,b)=>b.scores[theme]-a.scores[theme]);
    const sorted=order.map(t=>t.m),seen=new Set();
    const add=(party,fromFloor,packed=false)=>{
      const order=keys(party),key=order.join(',')+'/'+fromFloor;
      if(seen.has(key))return;
      seen.add(key);
      rows.push({order,theme,fromFloor,packed});
      order.forEach(k=>covered.add(k));
    };
    const pos=new Map(sorted.map((m,i)=>[m.key,i]));
    const arrange=p=>[...p].sort((a,b)=>pos.get(a.key)-pos.get(b.key));
    for(const p of packed)add(arrange(p),levels[0],true);
    // A guest may free an owner for another trip even if its raw stats
    // miss the strongest leads. Try guests with distinct owner pairs.
    const guests=sorted.filter(m=>m.source==='loan');
    if(joint){
      // A single screen per cave. Compare alternatives for each pair,
      // without enumerating provider assignments or whole-day products.
      const pairs=packTemplates(sorted,guests,limit);
      for(const [,a,b] of pairs){
        const choices=guests.filter(g=>legal([a,b,g]));
        for(const m of choices.slice(0,quality==='deep'?3:2))add(arrange([a,b,m]),levels[0]);
        const best=arrange([a,b,choices[0]]);
        for(const f of levels.slice(1,1+config.starts))add(best,f);
      }
      // Include a strong legal pair for every shortlisted form.
      for(const m of guests){
        const p=fill(sorted,new Set(),m);
        if(p)add(arrange(p),levels[0]);
      }
    }else if(guests.length){
      const owners=sorted.filter(m=>m.source!=='loan'),taken=new Set();
      for(const m of guests.slice(0,Math.max(config.heads,limit))){
        const team=fill(owners,taken,m)??fill(owners,new Set(),m);
        if(!team)continue;
        team.forEach(v=>taken.add(v.key));
        add(arrange(team),levels[0]);
        for(const f of levels.slice(1,1+config.starts))add(arrange(team),f);
      }
    }
    const top=[];
    const taken=new Set();
    for(let j=0;j<limit;j++){
      const p=fill(sorted,taken);
      if(!p)break;
      p.forEach(m=>taken.add(m.key));
      top.push(p);
      add(p,levels[0]);
    }
    for(const m of sorted.slice(0,config.heads)){
      const p=fill(sorted,new Set(),m);
      if(p){usedHeads.add(m.key);top.push(p);add(p,levels[0]);}
    }
    if(!top.length&&exhaustive.length)top.push(exhaustive[0]);
    for(const p of top.slice(0,config.variants)){
      for(const perm of orders.slice(1,quality==='deep'?6:quality==='standard'?3:2))
        add(perm.map(i=>p[i]),levels[0]);
      const alternatives=levels.slice(1).sort((a,b)=>Math.abs(a-50)-Math.abs(b-50));
      for(const start of alternatives.slice(0,config.starts))add(p,start);
    }
    if(small){
      const tiny=joint?members.length-guests.length<=4:members.length<=6;
      for(const p of exhaustive.slice(0,tiny?exhaustive.length:config.variants)){
        const base=arrange(p);
        const count=tiny&&!joint?(quality==='deep'?6:quality==='standard'?3:1):1;
        for(const perm of orders.slice(0,count))add(perm.map(i=>base[i]),levels[0]);
      }
    }
  }
  return {rows,provedEmpty:small&&!exhaustive.length,
    coverage:{eligible:members.length,ranked:ranked.length,screenedMembers:covered.size,
      distinctHeads:usedHeads.size,orderedRows:rows.length,packed:packed.length,
      legalTrios:small?exhaustive.length:null,topics,availableStarts:levels,
      testedStarts:[...new Set(rows.map(r=>r.fromFloor))]}};
}

// The global ranking can contain mostly Megas. A selected team with a
// Mega still has two slots where an ordinary loan may be an upgrade.
// Preserve the other two members, their order, the cave and starting floor.
export function loanSwaps(scope,trip){
  const {order,theme,fromFloor}=trip;
  const rows=[];
  for(const [i,key] of order.entries()){
    const member=scope.stock.byKey.get(key);
    const choices=new Set(scope.loans);
    for(const guest of scope.loanByKey.values()){
      if(guest.id===member.id&&(guest.rank>member.rank||guest.level>member.level||
        guest.shiny&&!member.shiny))choices.add(guest);
    }
    const resources=order.filter(k=>k!==key);
    for(const guest of choices){
      const next=order.slice();
      next[i]=guest.key;
      rows.push({theme,fromFloor,order:next,resources});
    }
  }
  return rows;
}

// Once the loan slot is filled, try better trained owners left idle by
// that schedule. Limit the screen per slot, not by the size of the Box.
export function reserveSwaps(scope,{order,theme,fromFloor},idle,quality){
  const rows=[];
  const members=order.map(k=>scope.stock.byKey.get(k)??scope.loanByKey.get(k));
  for(const [i,member] of members.entries()){
    if(member.source==='loan')continue;
    const choices=idle.filter(m=>m.rank>=member.rank&&m.level>=member.level&&
      (m.rank>member.rank||m.level>member.level)&&legal(members.map((v,j)=>i===j?m:v)));
    const ranked=choices.map(rate).sort((a,b)=>b.scores[theme]-a.scores[theme]);
    for(const {m} of ranked.slice(0,searchLimits[quality].heads)){
      const next=order.slice();
      next[i]=m.key;
      rows.push({theme,fromFloor,order:next,resources:next.filter(k=>scope.stock.byKey.has(k))});
    }
  }
  return rows;
}

export function moveTrials(team,limit){
  const restore=[],disable=[];
  for(const m of team){
    if(m.source==='loan')continue;
    const options=moveOptions(m);
    for(const k of options){
      const action=m.ban.includes(k)?'restore':'disable';
      const row={key:m.key,[action]:[k]};
      if(action==='restore')restore.push(row);
      else disable.push(row);
    }
  }
  const power=k=>{const v=db.moves[k];return (v.power||0)*(v.accuracy??1);};
  restore.sort((a,b)=>power(b.restore[0])-power(a.restore[0]));
  // Prefer inaccurate moves for a disable trial; editMoves checks legality.
  disable.sort((a,b)=>(db.moves[a.disable[0]].accuracy??1)-(db.moves[b.disable[0]].accuracy??1));
  return [...restore.slice(0,limit),...disable.slice(0,limit)];
}
