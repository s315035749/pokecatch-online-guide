import rules from '../../data/win-rules.json' with {type:'json'};
import targets from '../../data/win-targets.json' with {type:'json'};
import wild from '../../data/elite-wild.json' with {type:'json'};
import box from '../../data/box-rules.json' with {type:'json'};
import {battlePlan,sameBuild} from './winModes.mjs';
import {auditedBuild} from './captureClock.mjs';
import {eliteSource} from './eliteBoxStages.mjs';
import {stageId} from './eliteCore.mjs';

// Check the planned enemy, never patch a missing or stale shared model.
// A single shiny ally is neutral for the normal zone and chapter raid aura.
const close=(a,b)=>Math.abs(a-b)<1e-8;
export function matchesElitePlan(target,plan){
  if(target.encounter==='league'){
    const legs=eliteSource.leagues[target.id];
    return legs?.length===plan.groups.length&&legs.every(([power,day,night],i)=>{
      const group=plan.groups[i],ids=plan.condition.night&&night?night:day;
      return group.heal&&close(power,group.power)&&group.team.length===ids.length&&
        group.team.every((m,j)=>m.id===ids[j]&&m.rank===target.tier&&m.level===100);
    });
  }
  const pair=eliteSource.knobs[stageId(target)];
  if(!pair||plan.groups.length!==1)return false;
  const [group]=plan.groups,[foe]=group.team;
  const shiny=target.encounter==='chroma',mega=target.encounter==='mega';
  const catchRate=shiny||mega ? .01 : target.encounter==='zone' ? 3/255 : target.encounter==='roam' ? .04 : 0;
  return close(plan.catchRate,catchRate)&&foe.level===100&&foe.rank===(shiny?5:mega?1:target.tier)&&
    foe.id===(target.forme??target.id)&&foe.shiny===(shiny||!!target.shinyFoe)&&
    (!shiny||foe.shinyBonus===15)&&close(pair[0],foe.hpPower)&&close(pair[1],group.power);
}

export function eliteModelReady(target,night=false){
  if(!sameBuild||!auditedBuild(rules,targets))return false;
  // Earlier snapshots remain explicitly labelled historical estimates.
  if(!['0.6.40',eliteSource.release.version].includes(rules.version))return true;
  if(rules.version===eliteSource.release.version&&!auditedBuild(rules,box))return false;
  if(target.encounter==='zone'){
    const approach=eliteSource.approach.includes(target.id);
    if(approach!==!!wild.zones[target.id]||approach&&(!auditedBuild(rules,wild.game)||wild.count!==4))return false;
  }
  const {id,...stage}=target;
  const plan=battlePlan({...stage,mode:'elite',target:id,night,team:[{shiny:true,level:100,rank:5}]});
  return matchesElitePlan(target,plan);
}
