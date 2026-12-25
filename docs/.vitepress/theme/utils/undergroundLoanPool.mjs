import {canBeShiny} from './specialForms.mjs';
import dex from '../../data/pokemon-index.json' with {type:'json'};
import rules from '../../data/box-rules.json' with {type:'json'};

// Keep the two older unobtainable forms out of automatic suggestions.
// The Christmas gift can be lent in its regular color. The two Vivillon
// patterns outside FORMS.vivillonAll() are exclusive to shiny raids.
const special=new Set([90025,90225]);
const raidOnly=new Set([66604,66613]);
const forms=Object.values(dex).filter(m=>!m.legendary&&!m.mythical&&!special.has(m.id));

// Hypothetical alternatives, not individuals. Unknown League progress is
// conditional on clearing Sinnoh and the species region (Mega uses its base).
// Apply boxMembers with the borrower's dex and partyIssue to the whole team.
export function loanPool({level=100,rank=5,linkTo,completedRegions}={}){
  if(!Number.isInteger(rank)||rank<0||rank>5||!Number.isInteger(level)||level<(rank?5:1)||level>100){
    throw new RangeError('Invalid underground loan level or rank');
  }
  // The copy has no reg. Game.regOf defaults to Kanto, so these two
  // connections put the copy and the Underground on opposite sides.
  if(linkTo==='kanto'||linkTo==='sinnoh')return [];
  const done=completedRegions&&new Set(completedRegions);
  if(done&&!done.has('sinnoh'))return [];
  const pool=[];
  for(const {id} of forms){
    if(done&&!done.has(rules.regions[id]))continue;
    if(!raidOnly.has(id))pool.push({id,shiny:false,level,rank,up:{},h:'',ban:[]});
    if(canBeShiny(id))pool.push({id,shiny:true,level,rank,up:{},h:'',ban:[]});
  }
  return pool;
}
