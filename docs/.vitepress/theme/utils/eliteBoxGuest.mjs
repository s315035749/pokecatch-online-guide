import {eliteLoanTeam} from './boxTeam/loans.mjs';
import {challengeRow,raidBase} from './eliteBoxTarget.mjs';
import {eliteSource} from './eliteBoxStages.mjs';
import rules from '../../data/box-rules.json' with {type:'json'};
import db from '../../data/win-rules.json' with {type:'json'};
import targets from '../../data/win-targets.json' with {type:'json'};

// These are alternatives for one hypothetical offer, not additions to stock.
// Include different attackers, leads and Mega slots from all six regions.
export const guestIds=[6,9,65,94,130,143,149,212,214,230,248,260,282,286,289,306,373,376,
  409,445,448,461,462,464,468,473,530,534,55501,571,589,609,635,637,658,681,700,706,
  70061,70062,70091,70651,70941,71301,72121,72141,72481,72821,73061,73731,74451,74481,74601];
// Shared by both roster modes, the page and its solver. Do not restore an
// unscoped report after changing the meaning of ordinary-zone results.
export const guestVersion=['elite-goals-41-1',eliteSource.release.sha256,db.version,db.build,db.sha256].join('/');
export const cardBonuses=Array.from({length:targets.dexSteps+1},(_,i)=>i*targets.dexMax/targets.dexSteps);

// Preview the selected battle independently of the imported account's unlocks.
// Regular Elite V rematches remove the guest, so let the player choose the attempt.
export function needsReplayChoice(target){
  return !target.encounter&&target.tier===5&&!raidBase.has(target.id);
}
export function guestAccess(target,linkTo,eliteBest){
  const row=challengeRow(target);
  if(!row||target.encounter==='roam')return 'roam';
  if(needsReplayChoice(target)&&eliteBest===5)return 'replay';
  if(linkTo===undefined||linkTo==='unknown'||(linkTo===row.region)!==(linkTo==='kanto'))return 'region';
  return '';
}

export function eliteGuests(target,linkTo,revision,context){
  const {rank,bonus,taste}=context.eliteGuest;
  if(!Number.isInteger(rank)||rank<0||rank>db.maxRank||typeof taste!=='boolean'||
     bonus!=='normal'&&!cardBonuses.includes(bonus))return null;
  const reason=guestAccess(target,linkTo,context.eliteBest);
  if(reason)return {reason,loans:[]};
  const loans=[];
  for(const id of guestIds){
    const {atk,spa}=db.stats[id].base,physical=atk>=spa,shiny=bonus!=='normal';
    const loan={id,owner:'elite',key:String(id),level:db.cap,rank,shiny,...shiny&&{sb:bonus},
      up:taste?{[physical?'atk':'spa']:rules.taste.max}:{},h:taste?(physical?'spa':'atk'):'',
      ban:[],regionOk:true,away:false,usedToday:false,points:0};
    const row=eliteLoanTeam({revision,team:[],slot:0,target,loan,linkTo,eliteBest:target.tier-1});
    if(row.status==='ready')loans.push({...row.team[0],source:'loan',eliteGuest:true});
  }
  return {loans,reason:loans.length?'':'region'};
}
