import {undergroundMatchups} from './ugBoxCombat.mjs';

// One synchronous Box block finishes before this slot starts another. An
// Underground enemy's key already includes level, rank and floor scaling.
// Starting depth changes the encounters and digging clock, never a pair's
// static moves. Only canonicalize the lookup, never the actual trial model.
export function boxMatchups(){
  const lookup=undergroundMatchups();
  let previous,order;
  return model=>{
    if(!model.condition.boxClock)return lookup(model);
    const {fromFloor,team,...rest}=model.condition;
    // Both colours of the same ordinary species can be on the team.
    const identity=m=>m.shiny?-m.id:m.id;
    const sorted=team.slice().sort((a,b)=>identity(a)-identity(b));
    const table=lookup({...model,condition:{...rest,team:sorted}});
    if(table===previous&&team.some((m,i)=>order[i]!==identity(m))){
      // Restore each pair to the incoming
      // ally's actual slot, including ties resolved by the original order.
      const [a,b,c]=team.map(m=>order.indexOf(identity(m)));
      for(const mon of table.values()){
        const options=mon.options;
        mon.options=[options[a],options[b],options[c]];
      }
    }
    previous=table;
    order=team.map(identity);
    return table;
  };
}
