import {rules as db} from './ugBoxModel.mjs';
import {unit} from './ugBoxCombat.mjs';
import {arceus} from './ugSeedRules.mjs';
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
export function rateLoan(m,caves){
  const a=unit(m,0,db.hpBoost),s=a.stats;
  const scores={};
  for(const {id,types} of caves){
    scores[id]=sum(types.map(t=>{
      const attack=Math.max(1,...a.moves.map(v=>(v.power||0)*(v.accuracy??1)*
        (v.cat==='phys'?s.atk:s.spa)*factor(v.type,[t])*(a.types.includes(v.type)?1.5:1)));
      return attack*Math.sqrt(a.max*(s.def+s.spd)/(1+factor(t,a.types)))*(1+s.spe/600);
    }));
  }
  return {m,scores,mean:sum(Object.values(scores))/caves.length};
}
const rate=m=>rateLoan(m,available.underground);

// Physical UIDs remain distinct. Only Arceus has one departure per colour,
// including other forms of a member already sent or still underground.
export function ownerExclusions(scope,used){
  const excluded=new Map(scope.byKey);
  for(const key of used)if(scope.stock.byKey.has(key))excluded.set(key,'REUSED_TODAY');
  for(const forms of Map.groupBy(scope.stock.members.filter(arceus),m=>m.shiny).values()){
    if(forms.length<2)continue;
    const resting=forms.some(m=>used.has(m.key)||excluded.get(m.key)==='UNDERGROUND_BUSY');
    const free=forms.filter(m=>!excluded.get(m.key));
    const pick=resting?null:free.map(rate).sort((a,b)=>b.mean-a.mean)[0]?.m;
    for(const m of free)if(m!==pick)excluded.set(m.key,resting?'REUSED_TODAY':'ALTERNATE_FORM');
  }
  return excluded;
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
  const ranked=[],generalists=new Map();
  for(const m of guests){
    const {scores,mean}=rate(m);
    let score=-Infinity,topic;
    for(const {theme,gaps,team,floor} of opportunities){
      const gap=gaps.find(g=>legal([...g.pair,m]));
      if(!gap&&!fill(team,new Set(),m))continue;
      const gain=scores[theme]-(gap?.cost??floor);
      if(gain>score){score=gain;topic=theme;}
    }
    if(!topic)continue;
    const row={m,score,topic};
    ranked.push(row);
    const mega=beingOf(m)==='mega';
    const prior=generalists.get(mega);
    if(!prior||mean>prior.mean||mean===prior.mean&&score>prior.row.score)
      generalists.set(mega,{mean,row});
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
  // Peak type advantage can crowd out a broadly strong attacker. Keep
  // the cave picks and add at most one legal form per Mega-slot policy.
  for(const {row} of generalists.values()){
    if(!picks.some(p=>p.m.id===row.m.id))picks.push(row);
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

// A legal greedy prefix can strand incompatible owners. Reopen up to two
// reservations, trying the last one first. Every accepted exchange adds a
// whole team. The bounded reserve is a search limit, not a proof of shortage.
function recoverOwners(owners,packed,limit){
  if(packed.length>=limit||owners.length<3*(packed.length+1))return packed;
  const taken=new Set(packed.flat()),idle=owners.map(e=>e.m).filter(m=>!taken.has(m));
  const teams=packed.slice();
  // Enumerate each unordered partition of these six or nine owners once.
  function split(list){
    if(list.length===3)return legal(list)?[list]:null;
    for(let i=1;i<list.length;i++)for(let j=i+1;j<list.length;j++){
      const first=[list[0],list[i],list[j]];
      if(!legal(first))continue;
      const rest=split(list.filter((_,k)=>k&&k!==i&&k!==j));
      if(rest)return [first,...rest];
    }
  }
  while(teams.length<limit&&idle.length>=3){
    // Keep distinct conflict classes represented even in duplicate-heavy boxes.
    const spare=[...Map.groupBy(idle,beingOf).values()].slice(0,6);
    const pool=[0,1,2].flatMap(i=>spare.map(g=>g[i]).filter(Boolean)).slice(0,6);
    const sets=[[]];
    for(let i=teams.length-1;i>=0;i--)sets.push([i]);
    for(let i=teams.length-1;i>=0;i--)for(let j=i-1;j>=0;j--)sets.push([j,i]);
    let improved=false;
    search:for(const slots of sets){
      const prefix=slots.flatMap(i=>teams[i]);
      for(let i=0;i<pool.length;i++)for(let j=i+1;j<pool.length;j++)for(let k=j+1;k<pool.length;k++){
        const extra=[pool[i],pool[j],pool[k]],parts=split([...prefix,...extra]);
        if(!parts)continue;
        slots.forEach((s,n)=>teams[s]=parts[n]);
        teams.push(parts.at(-1));
        for(const m of extra)idle.splice(idle.indexOf(m),1);
        improved=true;
        break search;
      }
    }
    if(!improved)break;
  }
  return teams;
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
      // Also check the highest unlocked start for one strong pair per
      // template. Low starts alone can miss a viable short wave.
      for(const m of guests){
        const p=fill(sorted,new Set(),m);
        if(p){
          add(arrange(p),levels[0]);
          add(arrange(p),levels.at(-1));
        }
      }
    }else if(guests.length){
      const owners=sorted.filter(m=>m.source!=='loan'),taken=new Set();
      for(const m of guests.slice(0,Math.max(config.heads,limit))){
        const team=fill(owners,taken,m)??fill(owners,new Set(),m);
        if(!team)continue;
        team.forEach(v=>taken.add(v.key));
        add(arrange(team),levels[0]);
        for(const f of levels.slice(1,1+config.starts))add(arrange(team),f);
        add(arrange(team),levels.at(-1));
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

// Actual and neutral scores are two ways to nominate a partner. Retain
// the physical key throughout. Neither view supplies any combat stats.
export function partnerRanks(owners,guests){
  const strength=new Map();
  function rank(list){
    const actual=list.map(rate);
    const neutral=actual.map(a=>a.m.h||Object.keys(a.m.up).length?
      {...rate({...a.m,up:{},h:''}),m:a.m}:a);
    for(const r of neutral)strength.set(r.m.key,r);
    const cache=new Map();
    return theme=>{
      if(!cache.has(theme)){
        const sorted=rows=>rows.slice().sort((a,b)=>b.scores[theme]-a.scores[theme]).map(r=>r.m);
        cache.set(theme,[sorted(actual),sorted(neutral)]);
      }
      return cache.get(theme);
    };
  }
  return {owners:rank(owners),guests:rank(guests),strength};
}

// The ordinary draft packs consecutive pairs. One changed rating can
// shift every subsequent pair, including pairs of two untouched owners.
// Form an independent slate from a bounded neighbourhood of each cave.
// The neutral order is only a nomination. Dispatch uses the real members.
export function pairDraft(ranks,topics,fromFloor,count){
  const rows=[];
  const broad=[...ranks.guests(topics[0])[1]].sort((a,b)=>
    ranks.strength.get(b.key).mean-ranks.strength.get(a.key).mean);
  for(const theme of topics){
    const owners=ranks.owners(theme)[1].slice(0,2*count+2);
    const guests=ranks.guests(theme)[1];
    const score=m=>ranks.strength.get(m.key).scores[theme];
    for(let i=0;i<owners.length;i++)for(let j=i+1;j<owners.length;j++){
      const a=owners[i],b=owners[j];
      if(!legal([a,b]))continue;
      const first=guests.find(m=>legal([a,b,m]));
      if(!first)continue;
      const second=broad.find(m=>m.id!==first.id&&legal([a,b,m]));
      for(const guest of second?[first,second]:[first]){
        const order=keys([a,b,guest].sort((x,y)=>score(y)-score(x)));
        rows.push({theme,fromFloor,order});
      }
    }
  }
  return rows;
}

// Protect each incumbent trio separately. A globally popular reserve
// must not consume the nominations for every other pair of owners.
export function partnerRows(scope,plan,ranks,quality){
  const depth={quick:1,standard:2,deep:3}[quality];
  const used=new Set(plan.trips.flatMap(t=>t.order));
  const rows=[];
  for(const trip of plan.trips){
    const {order,theme,fromFloor}=trip;
    const team=order.map(k=>scope.stock.byKey.get(k)??scope.loanByKey.get(k));
    const guest=team.findIndex(m=>m.source==='loan');
    function propose(slot,lists,idle){
      // A different template on the same two owners does not consume a
      // scarce reserve. Give that one slot a wider range of forms.
      const limit=slot===guest?2*depth:depth;
      const seen=new Set();
      for(const sorted of lists){
        const nominations=new Set();
        for(const m of sorted){
          if(m.key===order[slot]||idle&&used.has(m.key))continue;
          // Owned copies compete for different physical slots. For a
          // borrowed template prefer distinct forms within each ranking.
          const id=idle?m.key:m.id;
          if(nominations.has(id))continue;
          if(!legal(team.map((x,i)=>slot===i?m:x)))continue;
          nominations.add(id);
          if(!seen.has(m.key)){
            seen.add(m.key);
            rows.push({trip,row:{order:order.map((k,i)=>slot===i?m.key:k),theme,fromFloor}});
          }
          if(nominations.size===limit)break;
        }
      }
    }
    for(let i=0;i<3;i++){
      if(i!==guest)propose(i,ranks.owners(theme),true);
      if(i===guest||guest<0)propose(i,ranks.guests(theme),false);
    }
  }
  return rows;
}

export function moveTrials(team,limit){
  const restore=[],disable=[];
  for(const m of team){
    if(m.source==='loan')continue;
    const options=moveOptions(m,db);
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

// A reservation is an exclusive set of physical owners for one trip. A guest
// can replace a third owner, but cannot free that owner for another branch
// of the same day. Every displayed theme gets its own formation pilots.
// Duplicate-heavy inventories can fill all seats before the strongest
// individuals ever get a pilot. Deal one additional slate in strength order,
// reserving a compatible pair everywhere before spending the third owners.
function spreadOwners(owners,guests,count,pairsOnly=false){
  const left=owners.map(x=>x.m),parties=Array.from({length:count},()=>[]);
  for(let pass=0;pass<3;pass++)for(let i=0;i<count;i++){
    const party=parties[pass===1?count-1-i:i];
    const j=pairsOnly&&pass===2?-1:left.findIndex(m=>legal([...party,m]));
    if(j>=0)party.push(...left.splice(j,1));
    else if(pass<2)return;
    else {
      const guest=guests.find(({m})=>legal([...party,m]));
      if(!guest)return;
      party.push(guest.m);
    }
  }
  return parties;
}

// Preselect all remaining owned teams without rolling any battles. Keep
// scores for matching this screen while reserving generalists for later.
export function ownedSlate(members,limit,guests=[]){
  const ranked=members.map(rate).sort((a,b)=>b.mean-a.mean);
  const offers=guests.map(rate).sort((a,b)=>b.mean-a.mean);
  const full=spreadOwners(ranked,offers,limit);
  return {teams:full??recoverOwners(ranked,pack(ranked,limit),limit),
    ratings:new Map([...ranked,...offers].map(r=>[r.m,r]))};
}

// Frequency-first packing protects scarce partners, but duplicates can also
// consume every seat while a stronger owner is still idle.
function displaced(owners,parties){
  const taken=new Set(parties.flat());
  const spare=owners.find(r=>!taken.has(r.m));
  return !!spare&&owners.some(r=>taken.has(r.m)&&r.mean<spare.mean);
}

export function branchPacks(members,limit,opening,starts,quality,templates,offers=[],expand=false,variant){
  const ranked=members.map(rate).sort((a,b)=>b.mean-a.mean);
  const owners=ranked.filter(t=>t.m.source!=='loan'),guests=ranked.filter(t=>t.m.source==='loan');
  const scores=new Map(ranked.map(t=>[t.m,t.scores]));
  // Retain same-form upgrades beyond the global guest shortlist. Only
  // the displaced owner's seat may use that additional nomination.
  const upgrades=Map.groupBy(offers,m=>m.id);
  const owned=pack(owners,limit);
  const packs=[],spares=new Map();
  const repaired=recoverOwners(owners,owned,limit);
  if(repaired.length)packs.push(repaired);
  if(guests.length&&(owned.length<limit||!templates)){
    const parties=templates?packTemplates(owners.map(t=>t.m),guests.map(t=>t.m),limit,true):pack(ranked,limit);
    // At 21..29 owners the pair packing can leave spare copies idle.
    // Reserve each for one compatible pair to allow a mixed ten-trip day.
    if(templates&&parties.length>owned.length){
      const taken=new Set(parties.flat());
      const idle=owners.map(t=>t.m).filter(m=>!taken.has(m));
      for(const party of parties){
        if(!idle.length)break;
        const pair=party.filter(m=>m.source!=='loan');
        const i=idle.findIndex(m=>legal([...pair,m]));
        if(i>=0)spares.set(party,idle.splice(i,1)[0]);
      }
    }
    if(parties.length>owned.length||(!templates&&parties.some(p=>p.some(m=>m.source==='loan'))))packs.push(parties);
  }
  // A tiny pool admits all compatible trios, including a reserve that
  // avoids a long climb near reset. Keep alternative partitions separate.
  if(owners.length<=5||owners.length===6&&opening.length>=3){
    const roster=owners.map(t=>t.m);
    const partitions=new Set(packs.map(p=>JSON.stringify(p.map(team=>keys(team).sort()).sort())));
    function add(p){
      const id=JSON.stringify(p.map(team=>keys(team).sort()).sort());
      if(!partitions.has(id)){packs.push(p);partitions.add(id);}
    }
    for(let i=0;i<roster.length;i++)for(let j=i+1;j<roster.length;j++){
      const pair=[roster[i],roster[j]];
      if(!legal(pair))continue;
      const other=roster.filter(m=>!pair.includes(m));
      for(const m of other)if(legal([...pair,m])){
        const rest=other.filter(x=>x!==m);
        if(limit>=2&&rest.length===3&&legal(rest))add([[...pair,m],rest]);
        else if(rest.length<3||!owned.length)add([[...pair,m]]);
      }
      if(!guests.length||!templates)continue;
      const guest=guests.find(x=>legal([...pair,x.m]));
      if(!guest)continue;
      const a=[...pair,guest.m];
      if(limit>1&&other.length===3&&legal(other))add([a,other]);
      if(limit>=3&&other.length===4){
        for(const m of other.slice(1)){
          const b=[other[0],m],c=other.filter(x=>!b.includes(x));
          const gb=guests.find(x=>legal([...b,x.m])),gc=guests.find(x=>legal([...c,x.m]));
          if(gb&&gc)add([a,[...b,gb.m],[...c,gc.m]]);
        }
      }
      if(limit>1&&other.length===2){
        const second=guests.find(x=>legal([...other,x.m]));
        if(second)add([a,[...other,second.m]]);
      }
    }
  }
  let spread;
  const trySpread=expand==='displaced'?displaced(owners,repaired):expand&&owners.length>6&&limit>1;
  if(trySpread&&owners.length>repaired.length*3){
    const extra=spreadOwners(owners,templates?guests:[],limit);
    // Compare complete partitions only. Equal training in two seats never
    // removes an individual or changes the UID constraints within a slate.
    const signature=p=>JSON.stringify(p.map(team=>team.map(({key,...m})=>JSON.stringify(m)).sort()).sort());
    if(extra&&!packs.some(p=>signature(p)===signature(extra))){
      spread=extra;
      packs.push(extra);
    }
  }
  // The ordinary reservation may spend a third owner, then retain only
  // the top guest + two of those three. Also pilot the original pair:
  // an unused reserve must not silently displace either intended partner.
  // An extra slate never enters the original search or changes its scales.
  if(variant){
    const paired=templates&&owners.length>2*limit&&spreadOwners(owners,guests,limit,true);
    const retained=variant==='remainder'?packs.filter(p=>p.length===limit&&
      (p!==spread||!paired)):[];
    if(paired){
      spread=paired;
      retained.push(paired);
    }
    packs.splice(0,packs.length,...retained);
  }
  const levels=[...new Set(starts)].sort((a,b)=>a-b);
  const config=searchLimits[quality];
  return packs.map(parties=>{
    const compact=parties===spread;
    const topics=parties.length<=opening.length?opening:available.underground.map(t=>t.id);
    return parties.map(party=>{
      const own=party.filter(m=>m.source!=='loan'),fixed=party.find(m=>m.source==='loan');
      const rows=[];
      for(const theme of topics){
        const sort=(a,b)=>scores.get(b)[theme]-scores.get(a)[theme];
        const add=team=>{
          const ordered=[...team].sort(sort);
          for(const fromFloor of levels)rows.push({theme,fromFloor,order:keys(ordered),...compact&&{spread:true}});
          if(compact)return;
          for(const perm of orders.slice(1,config.variants))
            rows.push({theme,fromFloor:levels[0],order:keys(perm.map(i=>ordered[i]))});
        };
        if(!fixed)add(own);
        else if(spares.has(party))add([...own,spares.get(party)]);
        if(!templates){
          if(fixed)add(party);
          continue;
        }
        const pairs=own.length===2?[own]:own.map(m=>own.filter(x=>x!==m));
        if(!compact&&own.length===3)for(const member of own){
          for(const guest of upgrades.get(member.id)??[]){
            if(guest.rank<=member.rank&&guest.level<=member.level&&(!guest.shiny||member.shiny))continue;
            const team=own.map(m=>m===member?guest:m);
            if(!legal(team))continue;
            if(!scores.has(guest))scores.set(guest,rate(guest).scores);
            add(team);
          }
        }
        const choices=[];
        for(const {m} of guests)for(const pair of pairs){
          const team=[m,...pair];
          if(legal(team))choices.push(team);
        }
        const strength=team=>sum(team.map(m=>scores.get(m)[theme]));
        choices.sort((a,b)=>strength(b)-strength(a));
        const seen=new Set();
        for(const team of choices){
          if(seen.has(team[0]))continue;
          add(team);seen.add(team[0]);
          if(compact||seen.size>=(owners.length<=5?guests.length:config.edits))break;
        }
      }
      return rows;
    });
  });
}
