import dex from '../../../data/pokemon-index.json' with {type:'json'};
import db from '../../../data/win-rules.json' with {type:'json'};
import rules from '../../../data/box-rules.json' with {type:'json'};
import targets from '../../../data/win-targets.json' with {type:'json'};
import {challengeRow,validChallenge} from '../eliteBoxTarget.mjs';
import {canBeShiny} from '../specialForms.mjs';
import {boxMembers} from '../box.mjs';
import {moveOptions,partyIssue} from './party.mjs';

// A deliberately separate input, never a pc-box-1 save or an account identifier.
const fields=['owner','key','id','level','rank','shiny','up','h','ban','points','regionOk','usedToday','away'];
const alias=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,24}$/.test(x);
const stat=k=>['atk','spa','def','spd','spe'].includes(k);
const plain=x=>!!x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype;
const check=ok=>{if(!ok)throw new RangeError('INVALID_LOANS');};

// Accept a pasted JSON array or the same rows from a local picker. Never
// spread untrusted extra fields (notably names, raw friend cards or UIDs).
export function parseLoans(input){
  const rows=typeof input==='string'?JSON.parse(input):input;
  check(Array.isArray(rows));
  const seen=new Set(),owners=new Map(),result=[];
  for(const row of rows){
    check(plain(row)&&fields.every(k=>Object.hasOwn(row,k)));
    const hasBonus=Object.hasOwn(row,'sb');
    check(Object.keys(row).length===fields.length+Number(hasBonus));
    const {owner,key,id,level,rank,shiny,up,h,ban,points,regionOk,usedToday,away}=row;
    check(alias(owner)&&alias(key)&&Number.isSafeInteger(points)&&points>=0&&
      Number.isInteger(id)&&Object.hasOwn(db.stats,id)&&!dex[id].legendary&&!dex[id].mythical&&
      Number.isInteger(level)&&level>=1&&level<=db.cap&&Number.isInteger(rank)&&rank>=0&&rank<=db.maxRank&&
      (!shiny||canBeShiny(id))&&[shiny,regionOk,usedToday,away].every(v=>typeof v==='boolean'));
    // TrainerCard.stamp writes a percentage in the game's dex increments.
    // A zero is explicit. Only an absent field identifies the legacy fallback.
    if(hasBonus)check(shiny&&Number.isInteger(row.sb)&&row.sb>=0&&row.sb<=targets.dexMax&&
      row.sb%(targets.dexMax/targets.dexSteps)===0);
    const k=owner+':'+key,prior=owners.get(owner);
    check(!seen.has(k)&&(!prior||prior.points===points&&prior.count<3));
    seen.add(k);owners.set(owner,{points,count:(prior?.count??0)+1});
    check((h===''||stat(h))&&plain(up)&&Object.keys(up).length<=rules.taste.raised&&
      Object.entries(up).every(([s,v])=>h!==''&&stat(s)&&s!==h&&Number.isFinite(v)&&v>0&&v<=rules.taste.max));
    check(Array.isArray(ban));
    if(ban.length){
      const moves=moveOptions(row);
      check(new Set(ban).size===ban.length&&ban.every(k=>moves.includes(k))&&
        moves.some(k=>!ban.includes(k)&&db.moves[k].power>0));
    }
    result.push({owner,key,id,level,rank,shiny,...hasBonus&&{sb:row.sb},
      up:{...up},h,ban:[...ban],points,regionOk,usedToday,away});
  }
  return result;
}

// Underground puts copies in its temporary inventory. Even cards carrying
// sb use the borrower's regional dex during this battle.
export function loanMembers(revision,input,shinyDex){
  const mons=parseLoans(input);
  return boxMembers({mons,shinyDex}).map(m=>({...m,source:'loan',loanKey:m.key,
    key:'loan:'+revision+':'+m.owner+':'+m.key}));
}

// The borrowing log can refer to today even when owned members are
// projected to return before a full-day schedule starts.
export function resolveLoanDay({loanDay,snapshot}){
  if(loanDay===undefined)return snapshot==='new-day'?'next':'today';
  return loanDay==='today'||loanDay==='next'?loanDay:null;
}

export function loanIssue(m,context,linkTo,region='sinnoh'){
  const day=resolveLoanDay(context);
  if(!day)return 'INVALID_CONTEXT';
  // regionOk confirms both the species' and the encounter's leagues.
  // Game.can treats copies as Kanto. Both sides must match the link.
  if(!m.regionOk||(linkTo===region)!==(linkTo==='kanto'))return 'REGION';
  if(linkTo===undefined||linkTo==='unknown')return 'UNKNOWN_REGION';
  if(m.away)return 'LOAN_BUSY';
  if(m.usedToday&&day==='today')return 'LOAN_USED';
  return '';
}

// Fixed-team comparison only. The caller supplies eligible owned members
// and checks map access, rotation and capture progress separately. No guest
// is added to the Box, general solver, or manual simulator roster.
export function eliteLoanTeam({revision,team,slot,loan,target,linkTo,eliteBest}){
  const reject=reason=>({status:'unavailable',reason});
  if(!validChallenge(target,true)||target.encounter==='roam')return reject('LOAN_MODE');
  const {region,mega}=challengeRow(target);
  if(target.tier){
    if(!Number.isInteger(eliteBest)||eliteBest<0||eliteBest>5)return reject('UNKNOWN_PROGRESS');
    if(allowedReplay(target,eliteBest,mega))return reject('REPLAY_OWN_ONLY');
    if(target.tier<=eliteBest)return reject('ALREADY_CLEARED');
    if(target.tier!==eliteBest+1)return reject('PREVIOUS_TIER');
  }
  if(team.length>=6||!Number.isInteger(slot)||slot<0||slot>team.length)return reject('TEAM_SIZE');
  if(team.some(m=>m.source==='loan'||m.key?.startsWith('loan:')))return reject('LOAN_LIMIT');
  let card;
  try{[card]=parseLoans([loan]);}
  catch(error){if(error instanceof RangeError)return reject('INVALID_LOANS');throw error;}
  const issue=loanIssue(card,{},linkTo,region);
  if(issue)return reject(issue);
  // The original card contains no move bans. Only pass battle fields to
  // winRate and keep the accepted loan's identity and position separately.
  const {owner,key,id,level,rank,shiny,up,h,sb}=card;
  const loanKey='loan:'+revision+':'+owner+':'+key;
  const guest={key:loanKey,id,level,rank,shiny,up,h,taste:'',ban:[],shinyBonus:shiny?(sb??db.shinyFoe*100):0};
  const ordered=team.slice();
  ordered.splice(slot,0,guest);
  const conflict=partyIssue('elite',ordered,target.encounter);
  if(conflict)return reject(conflict);
  return {status:'ready',team:ordered,loanKey,slot};
}

function allowedReplay(target,best,mega){
  return !target.encounter&&!mega&&target.tier===5&&best===5;
}
