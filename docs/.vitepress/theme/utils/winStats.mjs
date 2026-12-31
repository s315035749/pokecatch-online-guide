import db from '../../data/win-rules.json' with {type:'json'};
import targets from '../../data/win-targets.json' with {type:'json'};
import box from '../../data/box-rules.json' with {type:'json'};
import {towerUnique} from './specialForms.mjs';
import {tastePenalty} from './winModes.mjs';

export function tasteBoost(points){
  const {max,cap,linear}=box.taste;
  const n=Math.min(max,points)/max;
  return cap*((1-linear)*(1-(1-n)**2)+linear*n);
}

function tasteMultiplier(m,key){
  // Untouched stats keep their exact Box multiplier, even beside an edited stat.
  const pct=m.tasteEdits?.[key];
  const boost=pct===undefined?tasteBoost(m.up[key]??0):pct/100;
  return 1+boost-(key===m.h?box.taste.dislike:0);
}

// Supplied by the owner context, counting distinct R5 forms across colors.
// A loan, NPC or the enemy cannot inherit the owner's collection.
export function formBonus(m,enemy,rule=db.arceus){
  if(!rule||enemy||m.source==='loan'||m.eliteGuest||!rule.ids.includes(m.id))return 0;
  const count=m.arceusR5??(m.rank===db.maxRank?1:0);
  return count>=rule.ids.length?rule.all:count*rule.perForm;
}

// Tower uses the entire roster. Repeated copies of a form contribute once.
export function withFormCount(team,rule=db.arceus){
  if(!rule||!team.some(m=>rule.ids.includes(m.id)))return team;
  const owned=m=>rule.ids.includes(m.id)&&m.source!=='loan'&&!m.eliteGuest;
  const count=new Set(team.filter(m=>owned(m)&&m.rank===db.maxRank).map(m=>m.id)).size;
  return team.map(m=>owned(m)?{...m,arceusR5:m.arceusR5??count}:m);
}

const standardRules=db;
export function statsOf(m,tier=0,enemy=false,db=standardRules){
  const {id,level,rank=0,taste='',penalty=tastePenalty[taste]}=m;
  const effective=tier&&rank>tier?tier+(rank-tier)*db.over:rank;
  const shiny=m.shiny?(m.shinyBonus!=null?m.shinyBonus/100:enemy?db.shinyFoe:0):0;
  const multiplier=(1+shiny)*(1+formBonus(m,enemy,db.arceus??null))*(m.statMult??1)*db.rank**effective;
  const stats={};
  for(const [key,value] of Object.entries(db.stats[id].base)){
    const raw=Math.floor(2*value*level/100)+(key==='hp'?level+10:5);
    const nature=m.up?tasteMultiplier(m,key)
      :key===taste?1+(m.tastePct??20)/100:taste&&key===penalty?1-(m.penaltyPct??20)/100:1;
    stats[key]=Math.floor(raw*multiplier*nature);
  }
  return stats;
}

// Eligibility follows the base floor level, even on a boss floor.
export function towerMinimum(floor){
  const {start,step,margin,cap}=targets.tower;
  return Math.min(cap,Math.floor(start+(floor-1)*step))-margin;
}

// The eligibility list is strength ordered. Higher-level reserves move
// back into that list as the floor's normal level band catches up.
const towerMaximum=min=>Math.min(targets.tower.cap,min+targets.tower.margin+targets.tower.above);
export function* towerOrder(roster,floor){
  const min=towerMinimum(floor),max=towerMaximum(min);
  for(const row of roster.eligible)if(row.level>=min&&row.level<=max)yield row;
  for(const row of roster.reserves)if(row.level>max)yield row;
}

export function towerRoster(team,floor){
  const rows=[];
  const plates=new Set();
  let uniqueExcluded=0;
  team.forEach((m,index)=>{
    if(m.away)return;
    if(towerUnique(m.id)){uniqueExcluded++;return;}
    const family=box.singles[m.id]||m.id;
    if(family===493)plates.add(m.id);
    rows.push({index,family,level:m.level,score:Object.values(statsOf(m)).reduce((a,b)=>a+b,0)});
  });
  rows.sort((a,b)=>b.score-a.score);
  const seen=new Set();
  const unique=rows.filter(({family})=>!seen.has(family)&&seen.add(family));
  const min=towerMinimum(floor);
  const eligible=unique.filter(row=>team[row.index].level>=min);
  const arceus=eligible.find(m=>m.family===493);
  if(arceus&&plates.size>1)arceus.forms=[...plates].sort((a,b)=>a-b);
  // 0.6.31 Tower.team compares the two totals in ascending order only
  // for over-level substitutes. newRun still keeps the strongest per family.
  const reserves=eligible.slice().sort((a,b)=>a.level-b.level||a.score-b.score);
  return {eligible,reserves,min,max:towerMaximum(min),duplicates:rows.length-unique.length,low:unique.length-eligible.length,
    uniqueExcluded,excluded:team.length-rows.length-uniqueExcluded};
}
