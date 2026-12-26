import db from '../../data/win-rules.json' with {type:'json'};
import {unit,prepareGroups,matchupRating} from './winCombat.mjs';
import {candyFloor} from './winFloors.mjs';
import {moveOptions,partyIssue} from './boxTeam/party.mjs';
import {orderedTeam} from './boxTeam/request.mjs';

// Use the actual dated opponents. The first pair also determines the opening
// slots. Other samples cover different camps, including the run up to 50.
function matchups(team,condition,opening=false){
  const {date,target}=condition;
  const at=f=>candyFloor(f,date,target);
  const foes=opening?at(1).slice(0,2):
    [1,9,19,29,39,44,48,49,59,69].flatMap(f=>at(f).slice(0,2));
  const model={mode:'candy',tier:0,condition,weather:'clear',
    allies:team.map(m=>unit(m,0,db.hpBoost)),groups:[{kind:'trainer',team:foes}]};
  return prepareGroups(model).foes;
}

export function openingSlots(team,condition){
  const foes=matchups(team,condition,true);
  function slots(n){
    const rows=team.map((m,i)=>({key:m.key,
      score:matchupRating(foes.slice(0,n).map(f=>f.options[i]),db.battle?.jointSwitch)}));
    if(condition.autoSwitch)rows.sort((a,b)=>b.score-a.score);
    const keys=rows.map(x=>x.key);
    // With switching on, later replacements depend on the fresh matchup.
    return {field:keys.slice(0,n),bench:team.map(m=>m.key).filter(k=>!keys.slice(0,n).includes(k))};
  }
  return {single:slots(1),double:slots(2)};
}

// Bound the number of live matchup objects. This table is a proposal heuristic,
// never an elimination rule, an individual floor estimate or a reward metric.
export function profileRows(members,condition){
  const foes=matchups(members,condition);
  return members.map((m,i)=>{
    const values=foes.map(f=>f.options[i].value);
    return {m,values,mean:values.reduce((a,b)=>a+b,0)/values.length};
  });
}

function fill(rows,first,second){
  const chosen=[first];
  if(second&&!partyIssue('candy',[first.m,second.m]))chosen.push(second);
  const best=first.values.slice();
  while(chosen.length<6){
    const last=chosen.at(-1);
    for(let j=0;j<best.length;j++)best[j]=Math.max(best[j],last.values[j]);
    let next,value=-Infinity;
    const team=chosen.map(x=>x.m);
    for(const r of rows){
      if(partyIssue('candy',[...team,r.m]))continue;
      const gain=r.values.reduce((s,x,j)=>s+Math.max(0,x-best[j]),0)/best.length;
      const score=r.mean+2*gain;
      if(score>value){next=r;value=score;}
    }
    if(!next)break;
    chosen.push(next);
  }
  return chosen.map(x=>x.m.key);
}

export function proposals(scope,profiles,limit){
  const rows=profiles.slice().sort((a,b)=>b.mean-a.mean);
  const pool=new Map();
  function add(order){
    if(pool.size>=limit||!order.length)return;
    const id=order.join('/');
    if(pool.has(id))return;
    const c=orderedTeam(scope,{order});
    if(c.status==='ready')pool.set(id,c);
  }
  const start=fill(rows,rows[0]);
  add(start);
  // Explicitly test shorter parties even when six slots can be filled.
  for(let n=1;n<start.length;n++)add(start.slice(0,n));
  const specialists=rows[0].values.map((_,i)=>rows.reduce((a,b)=>a.values[i]>=b.values[i]?a:b));
  // Stable prefix across budgets. Alternate coverage, raw strength and
  // dispersed anchors so lower-ranked individuals are also tried in a team.
  const spread=i=>rows[Math.floor((i*0.61803398875%1)*rows.length)];
  for(let i=0;pool.size<limit&&i<Math.min(limit,rows.length*3);i++){
    // Explore a different exclusion and a different reserve order, even
    // when the same six would win every greedy fill in a seven-member pool.
    if(rows.length>6){
      const rest=rows.filter((_,j)=>j!==i%rows.length);
      const offset=Math.floor(i/rows.length)%6;
      const alternate=fill(rest,rest[(i+offset)%rest.length]);
      add([...alternate.slice(offset),...alternate.slice(0,offset)]);
    }
    const lead=rows[i%rows.length],other=specialists[i%specialists.length];
    const a=fill(rows,lead),b=fill(rows,spread(i+1),other);
    add(a);
    add(b);
    add([...a.slice(1),a[0]]);
    add(fill(rows,other,lead));
    add([...b].reverse());
    if(a.length>2){
      const p=1+i%(a.length-1);
      const swapped=a.slice();
      [swapped[1],swapped[p]]=[swapped[p],swapped[1]];
      add(swapped);
      add([a[0],...a.slice(2),a[1]]);
    }
  }
  for(const plan of [...pool.values()]){
    if(pool.size>=limit)break;
    const a=plan.order;
    if(a.length!==6)continue;
    for(let i=0;i<a.length;i++){
      const b=a.slice();
      [b[i],b[5]]=[b[5],b[i]];
      add(b);
    }
  }
  return [...pool.values()];
}

// Test a single reversible change at a time, starting with restoring existing
// bans. Status moves and inaccurate attacks can also cost a team a reward.
export function variants(scope,candidate,limit){
  const possible=[];
  for(const m of candidate.baseline){
    for(const k of moveOptions(m)){
      const restore=m.ban.includes(k),move=db.moves[k];
      const priority=restore?3+move.power/1000:!move.power?2:1-move.accuracy+move.power/1000;
      possible.push({priority,change:{key:m.key,[restore?'restore':'disable']:[k]}});
    }
  }
  const result=[];
  for(const {change} of possible.sort((a,b)=>b.priority-a.priority)){
    const plan=orderedTeam(scope,{order:candidate.order,changes:[change]});
    if(plan.status==='ready')result.push(plan);
    if(result.length===limit)break;
  }
  return result;
}
