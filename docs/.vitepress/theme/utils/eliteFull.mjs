// F121 is a read-only score table. Keys are stage-local binding indices, never replay seeds.
import { winBand } from './eliteWinBands.mjs';

// A path fixes the six ordered slots, the loan slot (-1 for all owned) and prerequisites.
// A point stores the chosen build first, followed by any measured same-score alternatives.
export function readStage(pack, stage) {
  const {version, source, n, members}=pack;
  const cards=pack.stages[stage].map(([group,night,ids,original,category,paths])=>{
    const key=stage+'#'+group;
    function variant([slot,extras,first,ranges]){
      const bands=ranges.map(([anchorIndex,points])=>{
        const series=points.map(([wins,...configs])=>{
          const options=configs.map(([id,lead,turns,cost,slots])=>{
            const team=slots.map((index,i)=>({id:ids[i],shiny:true,level:100,...members[index],
              ...(i===slot?{eliteGuest:true,source:'loan'}:{})}));
            return {id,n,wins,turns,lead,cost,night,measured:version,training:true,request:{team}};
          });
          const tier={wins,n,options,label:Number((wins*100/n).toFixed(2))+'%'};
          return {tier,build:options[0]};
        });
        const anchor=series[anchorIndex];
        return {index:winBand(anchor.tier),points:series,anchor};
      });
      return {key:key+'/'+slot,guest:ids[slot],version,slot,extra:extras.map(id=>({id,shiny:true})),
        needsOwn:original>=0 && slot!==original,bands,initial:bands[first].anchor.tier};
    }
    const variants=paths.map(variant);
    const condition=variants.some(v=>v.needsOwn)?{id:ids[original],shiny:true}:null;
    return {key,group,night,ids,category,condition,variants};
  });
  return {stage,version,source,cards,missing:cards.filter(c=>!c.variants.length).length};
}
