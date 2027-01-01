import targets from '../../data/win-targets.json' with {type:'json'};
import db from '../../data/win-rules.json' with {type:'json'};
import box from '../../data/box-rules.json' with {type:'json'};
import {formBonus} from './winStats.mjs';

// 0.6.401 Tower.floorOf marks the first N slots after the team is drawn.
// With refreshed tables winFloors already does this. Older tables have no
// tower.shiny at all. Never fold the percentage into the over-rank multiplier.
const shiny={FLOORS:[201,211,221],STAT:15};
export function trainingFloors(floors){
  if(targets.tower.shiny)return floors;
  return function* (variant){
    for(const group of floors(variant)){
      const count=shiny.FLOORS.filter(first=>group.floor>=first).length;
      for(let i=0;i<count&&i<group.team.length;i++){
        group.team[i].shiny=true;
        group.team[i].shinyBonus=shiny.STAT;
      }
      yield group;
    }
  };
}

const arceus=db.arceus??{
  ids:Object.keys(box.singles).filter(id=>box.singles[id]===493).map(Number),
  perForm:0.01,all:0.2
};
const ids=new Set(arceus.ids);
export const isTowerArceus=m=>ids.has(m.id);
// Count the whole owned collection before tower eligibility or family selection.
// A new R5 plate buffs even an unchanged winner. Keep a distinct unit identity
// per member and count, so later steps cannot reuse an earlier plate's stats.
export function towerMembers(team,cache){
  if(!team.some(isTowerArceus))return team;
  const owned=m=>ids.has(m.id)&&m.source!=='loan'&&!m.eliteGuest;
  const count=new Set(team.filter(m=>owned(m)&&m.rank===db.maxRank).map(m=>m.id)).size;
  return team.map(m=>{
    if(!owned(m)||(!count&&m.arceusR5===undefined))return m;
    const known=cache?.get(m);
    if(known?.has(count))return known.get(count);
    const member={...m,arceusR5:count};
    // Legacy statsOf has no collection rule. New rules apply arceusR5 directly.
    if(!db.arceus)member.statMult=1+formBonus(member,false,arceus);
    if(cache){
      const variants=known??new Map();
      variants.set(count,member);
      if(!known)cache.set(m,variants);
    }
    return member;
  });
}
