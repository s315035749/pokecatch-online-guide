import {boxMembers} from './box.mjs';
import {seedRules} from './ugSeedExport.mjs';
import {arceus,hasFaces} from './ugSeedRules.mjs';

// Count unique R5 IDs across the full collection, including daycare and
// away members. Only same-colour active Box copies can change into battle.
export function formRoster(box,rules=seedRules){
  if(!hasFaces(rules))return ()=>null;
  let owned,bonus;
  const byStarter=new Map();
  return team=>{
    const start=team.find(arceus);
    if(!start)return null;
    if(byStarter.has(start.index))return byStarter.get(start.index);
    if(!owned){
      owned=boxMembers(box);
      const count=new Set(owned.filter(m=>arceus(m)&&m.rank===5).map(m=>m.id)).size;
      bonus=count===18?0.2:count*0.01;
    }
    const faces=owned.filter((m,i)=>i!==start.index && arceus(m) && m.source==='box' &&
      m.shiny===start.shiny && m.away===start.away);
    const context={forms:{bonus,faces}};
    byStarter.set(start.index,context);
    return context;
  };
}

// Prepare matchups for alternative forms without changing the three
// dispatched slots, the shuffled road, or the number of random draws.
// A trainer has one opponent. The shared entry hook runs before its queue.
export function formEncounters(model,index,faces,prepare){
  const original=model.allies[index],allies=model.allies.concat(faces);
  const positions=[index,...faces.map((_,j)=>model.allies.length+j)];
  let actor;
  model.entry=(field,front,road)=>{
    actor=road.find(m=>m.index===index);
    if(actor.hp<=0)return;
    const foe=front[0],table=foe.mon.options;
    let best=allies.indexOf(actor.mon),score=table[best].value+0.05;
    for(const i of positions){
      if(table[i].value>score){best=i;score=table[i].value;}
    }
    if(actor.mon!==allies[best]){
      actor.hp=Math.max(1,Math.round(allies[best].max*(actor.hp/actor.mon.max)));
      actor.mon=allies[best];
    }
    // The same trainer can recur. Do not change its cached matchup table.
    const options=table.slice(0,model.allies.length);
    options[index]=table[best];
    foe.mon={...foe.mon,options};
    let top=-Infinity;
    for(const m of road){
      if(m.hp>0 && options[m.index].value>top){
        top=options[m.index].value;
        field[0]=m;
      }
    }
  };
  return (function*(){
    for(const group of prepare({...model,allies})(0)){
      // fight heals the dispatched member immediately after this yield.
      if(group.heal && actor)actor.mon=original;
      yield group;
    }
  })();
}
