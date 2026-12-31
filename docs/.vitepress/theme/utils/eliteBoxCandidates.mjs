import {prepare} from './winRate.mjs';
import {editMoves,moveOptions,partyIssue} from './boxTeam/party.mjs';
import {orderedTeam} from './boxTeam/request.mjs';

export const limits={
  quick:{orders:24,editTeams:6,edits:2,finalists:2},
  standard:{orders:72,editTeams:14,edits:3,finalists:4},
  deep:{orders:180,editTeams:28,edits:5,finalists:6}
};

const mean=(rows,score)=>rows.reduce((sum,r)=>sum+score(r),0)/rows.length;

// Each League fight starts at full health. Give each battle equal weight
// across its roster, including the later battles with larger parties.
function profile(scope,m){
  const row=orderedTeam(scope,{order:[m.key]});
  const model=prepare({...row.condition,team:[m]});
  const groups=model.groups.map(group=>group.monsters.map(foe=>foe.options[0]));
  const average=score=>mean(groups,g=>mean(g,score));
  const pairs=groups.flat();
  return {m,value:average(p=>p.value),attack:average(p=>1/p.out.turns),
    durability:average(p=>p.incoming.turns),speed:model.allies[0].stats.spe,
    stages:groups.map(g=>mean(g,p=>p.value)),
    attacks:new Set(pairs.map(p=>p.out.main.move.key)),
    effects:new Set(pairs.flatMap(p=>p.out.effects.map(x=>x.key)))};
}

function* smallOrders(pool,legal,prefix=[]){
  for(const p of pool){
    const next=[...prefix,p];
    if(!legal(next))continue;
    yield next;
    yield* smallOrders(pool.filter(o=>o!==p),legal,next);
  }
}

function* expandedOrders(pool,legal){
  const lists=['value','attack','durability','speed'].map(prop=>
    pool.toSorted((a,b)=>b[prop]-a[prop]||b.value-a.value));
  function fill(list,first=[]){
    const team=[...first];
    for(const p of list){
      if(team.length===6)break;
      if(legal([...team,p]))team.push(p);
    }
    return team;
  }
  const top=fill(lists[0]);
  yield top;
  // Give specialists for each leg a chance even in a quick search.
  if(top[0].stages.length>1){
    const specialists=top[0].stages.map((_,i)=>
      lists[0].toSorted((a,b)=>b.stages[i]-a.stages[i])[0]);
    yield fill([...specialists,...lists[0]]);
    for(const lead of new Set(specialists))yield fill(lists[0],[lead]);
  }
  // Before spending the search budget on alternates, try each legal size.
  for(let n=top.length-1;n>=1;n--)yield top.slice(0,n);
  for(const list of lists){
    const group=fill(list);
    yield group;
    yield group.toReversed();
  }
  // Rotate leads and also displace strong but mutually exclusive members.
  // The four rankings cover fast attackers, endurance and high damage trades.
  for(let i=0;i<Math.min(pool.length,36);i++){
    for(const [j,list] of lists.entries()){
      const lead=list[i];
      const row=fill(lists[0],[lead]);
      yield row;
      if(i<6){
        yield fill(lists[(j+1)%4],[lead]);
        yield [...row.slice(0,1),...row.slice(1).reverse()];
      }
    }
    if(i<16){
      for(let j=0;j<top.length;j++){
        const seed=top.filter((_,k)=>j!==k);
        const alt=lists[0].slice(6)[i];
        if(alt&&legal([...seed,alt]))yield [...seed,alt];
        yield fill(lists[1],seed.slice(0,3));
      }
    }
  }
  // Larger budgets also search two forced positions. The other members
  // come from the whole ranked list, after mutual exclusions.
  for(const a of lists[0].slice(0,12))for(const b of lists[1].slice(0,12)){
    if(!legal([a,b]))continue;
    for(const list of lists)yield fill(list,[a,b]);
  }
}

// Interactive search: vary the forced lead, refills and guest position for
// each exact size before applying the order budget. Never cut a full team
// down to obtain the smaller parties.
export function* sizeOrders(scope,owned,guests,goal){
  const scores=goal==='rate'?['value','attack','durability','speed']:
    goal==='time'?['attack','speed','value','durability']:['attack','value','durability','speed'];
  const metrics=scores.map(k=>p=>p[k]);
  if(owned[0].stages.length>1)owned[0].stages.forEach((_,i)=>metrics.push(p=>p.stages[i]));
  const lists=metrics.map(fn=>{
    const by=(a,b)=>fn(b)-fn(a)||b.value-a.value;
    return {pool:owned.toSorted(by),cards:guests.toSorted(by)};
  });
  const legal=team=>!partyIssue('elite',team.map(p=>p.m),scope.target.encounter);
  const seen=new Set();
  for(let round=0;round<Math.min(36,Math.max(owned.length,guests.length));round++){
    for(let j=0;j<lists.length;j++){
      for(let size=6;size>=1;size--){
        const {pool,cards}=lists[j];
        // Cycle through more offers than just the top few in each ranking.
        const guest=cards.length?cards[(round*6+6-size)%cards.length]:null;
        const team=guest?[guest]:[];
        const lead=pool[(round+(6-size)*(j+1))%pool.length];
        if(team.length<size&&legal([...team,lead]))team.push(lead);
        for(const p of lists[(j+round)%lists.length].pool){
          if(team.length===size)break;
          if(legal([...team,p]))team.push(p);
        }
        if(team.length!==size)continue;
        if(guest)team.splice((round+j)%size,0,team.shift());
        const key=team.map(p=>p.m.key).join(',');
        if(!seen.has(key)){seen.add(key);yield team;}
      }
    }
  }
}

// All choices are derived from the current inventory. The iterator yields
// checkpoints for large imports, even when almost all combinations conflict.
export function* candidates(scope,pool,limit,profiles=new Map(),goal){
  const seen=new Set();
  for(const m of pool){
    profiles.set(m.key,profile(scope,m));
    if(profiles.size%32===0)yield null;
  }
  // A guest-only search needs the profiles, but no owned-only battles.
  if(!limit)return;
  const ranked=[...profiles.values()];
  const legal=team=>!partyIssue('elite',team.map(p=>p.m),scope.target.encounter);
  const stream=goal?sizeOrders(scope,ranked,[],goal):
    pool.length<=4?smallOrders(ranked,legal):expandedOrders(ranked,legal);
  let visits=0;
  for(const team of stream){
    if(++visits%16===0)yield null;
    const order=team.map(p=>p.m.key),key=order.join(',');
    if(seen.has(key))continue;
    seen.add(key);
    yield {order,profiles:team};
    if(seen.size>=limit)break;
  }
}

// Assemble legal parties around a card. Refill from the entire owned ranking
// after a Mega/species conflict. Try both leads and bench slots, including
// specialists for individual League legs. No guest can become owned stock.
export function* guestOrders(scope,profiles,limit,goal){
  const guests=scope.loans.map(m=>profile(scope,m)),owned=[...profiles.values()];
  if(goal){
    let count=0;
    for(const party of sizeOrders(scope,owned,guests,goal)){
      yield {order:party.map(p=>p.m.key),profiles:party};
      if(++count>=limit)return;
    }
    return;
  }
  const by=fn=>(a,b)=>fn(b)-fn(a)||b.value-a.value;
  const scores=[p=>p.value,p=>p.attack,p=>p.durability,p=>p.speed];
  if(guests[0].stages.length>1)guests[0].stages.forEach((_,i)=>scores.push(p=>p.stages[i]));
  const lists=scores.map(fn=>({cards:guests.toSorted(by(fn)),stock:owned.toSorted(by(fn))}));
  const seen=new Set();
  for(let i=0;i<guests.length;i++){
    for(const {cards,stock} of lists){
      const guest=cards[i],team=[guest];
      for(const p of stock){
        if(!partyIssue('elite',[...team,p].map(v=>v.m),scope.target.encounter))team.push(p);
        if(team.length===6)break;
      }
      // Spend the first rounds on distinct cards, rotating the guest slot
      // across rankings instead of filling a quick budget with permutations.
      const slots=[0,team.length-1];
      if(i&&team.length>2)slots.push(1+(i-1)%(team.length-2));
      for(const slot of slots){
        const party=[...team.slice(1,slot+1),guest,...team.slice(slot+1)];
        const order=party.map(p=>p.m.key),key=order.join(',');
        if(seen.has(key))continue;
        seen.add(key);
        yield {order,profiles:party};
        if(seen.size>=limit)return;
      }
    }
  }
}

// Keep every selected slot (including the guest) and its move changes.
// Append only legal owned members. A partial refill is not a six-member control.
export function completeCore(scope,short,profiles,goal){
  const team=[...short.profiles];
  const by=goal==='rate'?'value':'attack';
  const pool=[...profiles.values()].toSorted((a,b)=>b[by]-a[by]||b.value-a.value);
  for(const p of pool){
    if(team.length===6)break;
    if(p.m.source==='loan')continue;
    if(!partyIssue('elite',[...team,p].map(x=>x.m),scope.target.encounter))team.push(p);
  }
  if(team.length===6)return {order:team.map(p=>p.m.key),profiles:team,changes:short.changes};
}

// Disabling an attack can reduce recoil or favour accuracy. Status effects
// can also waste turns. Fight samples, not this priority, decide acceptance.
export function variations(scope,row,limit,goal='rate'){
  const ideas=[];
  for(const p of row.profiles){
    if(p.m.source==='loan')continue;
    const m=p.m,allowed=new Set(moveOptions(m));
    for(const move of new Set([...m.ban,...p.attacks,...p.effects])){
      if(!allowed.has(move))continue;
      const restore=m.ban.includes(move);
      const change={key:m.key,[restore?'restore':'disable']:[move]};
      const edited=editMoves(m,change);
      if(!edited)continue;
      const next=profile(scope,edited);
      const delta=goal==='rate'?next.value-p.value:next.attack-p.attack;
      const priority=restore?2+delta:p.attacks.has(move)?delta:0.1;
      ideas.push({change,priority});
    }
  }
  return ideas.toSorted((a,b)=>b.priority-a.priority).slice(0,limit).map(x=>x.change);
}

// Mirror winCombat's first selectTeam, before the active-member bonus.
// Keep the complete ranked order for the cards, with the active count
// separate for League battles where most members start on the bench.
export function battleDetails(scope,row){
  const {condition,team}=orderedTeam(scope,row);
  const model=prepare({...condition,team});
  const first=model.groups[0];
  const front=first.monsters.slice(0,first.slots??1);
  const order=team.map((_,i)=>i);
  if(condition.autoSwitch){
    const scores=order.map(i=>mean(front,foe=>foe.options[i].value));
    order.sort((a,b)=>scores[b]-scores[a]);
  }
  return {opening:order.map(i=>team[i].key),
    ...condition.encounter==='league'&&{openingSlots:Math.min(first.slots,team.length)},
    ...model.catchRate>0&&{catchRate:model.catchRate}};
}

export const opening=(scope,row)=>battleDetails(scope,row).opening;
