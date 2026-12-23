import data from '../../data/primal-groudon.json' with {type:'json'};
import options from '../../data/primal-groudon-options.json' with {type:'json'};
import dex from '../../data/pokemon-index.json' with {type:'json'};
import rules from '../../data/box-rules.json' with {type:'json'};
import {guideTarget} from './eliteBoxView.mjs';
import {defaultMember,tastePenalty} from './winModes.mjs';

// Each point is a complete measured team. A shiny at Dex step zero stays shiny.
export const groudon=data;
export const regionsFor=plan=>[...new Set(plan.ids.map(id=>rules.regions[id]))];
export function groudonRequest(diff,plan,point){
  const {id,tier,encounter}=guideTarget('mega-raid',{foeId:data.id},diff);
  const team=plan.ids.map((form,i)=>{
    const taste=plan.flavors[i];
    return {...defaultMember(form),rank:5,shiny:true,shinyBonus:point.dex/5,ban:[],
      ...taste&&{taste,penalty:tastePenalty[taste],h:tastePenalty[taste],up:{[taste]:25}}};
  });
  return {mode:'elite',target:id,tier,...encounter&&{encounter},night:false,autoSwitch:true,
    runs:data.trials,seed:plan.seed,team};
}

// Feed the same roster, filters, build picker and team cards as the public archive.
// A different investment in the same six members belongs to the existing card.
export function groudonSquads(diff,regionZh){
  const groups=new Map();
  for(const plan of [...data.plans[diff],...options[diff]]){
    const {ids}=plan;
    const compKey=[...ids].sort((a,b)=>a-b).join(',');
    const legends=ids.filter(id=>dex[id].legendary||dex[id].mythical).length;
    const squad=groups.get(compKey)??{
      compKey,ids,namesZh:ids.map(id=>dex[id].nameZh),rank:groups.size+1,
      isZeroLegend:legends===0,legendCount:legends,hasZeroShiny:false,
      variants:[],maxWinRate:0,minCostScore:Infinity,minCostSummary:''
    };
    for(const point of plan.points){
      const request=groudonRequest(diff,plan,point);
      const monBuilds=request.team.map(m=>{
        const taste=m.taste==='atk'?'辣':m.taste==='spa'?'涩':'';
        return {s:1,r:m.rank,sreg:rules.regions[m.id],sd:point.dex/10,spct:m.shinyBonus,
          t:taste?17:0,k:taste?16:0,pct:taste?20:0,
          lbl:['闪+'+m.shinyBonus+'%',taste&&taste+'+20%','R'+m.rank].filter(Boolean).join('·')};
      });
      const regions=regionsFor(plan);
      const shinyDexReqs=Object.fromEntries(regions.map(r=>[r,point.dex]));
      const area=regions.map(r=>regionZh(r)+'闪图'+point.dex+'%').join('/');
      const opened=monBuilds.filter(m=>m.t).length;
      const costSummary='共 30 阶/90 颗宝石('+(legends?'含传说5阶':'0传说阶')+') · 6 闪('+area+') · '+opened+' 口味(共'+opened*16+'颗)';
      const winRate=point.wins/10;
      squad.variants.push({variantIdx:squad.variants.length+1,monBuilds,shinyDexReqs,
        winRate,avgTurns:point.turns/data.trials,costSummary,measured:request,
        // No legacy cost score exists for Shiny Legendaries. Keep the tested order.
        costScore:Infinity,orderIds:ids});
      squad.minCostSummary ||= costSummary;
      squad.maxWinRate=Math.max(squad.maxWinRate,winRate);
    }
    groups.set(compKey,squad);
  }
  return [...groups.values()];
}
