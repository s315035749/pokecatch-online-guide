import dex from '../../../data/pokemon-index.json' with {type:'json'};
import db from '../../../data/win-rules.json' with {type:'json'};
import rules from '../../../data/box-rules.json' with {type:'json'};
import {canBeShiny} from '../specialForms.mjs';
import {boxMembers} from '../box.mjs';
import {moveOptions} from './party.mjs';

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
    check(plain(row)&&Object.keys(row).length===fields.length&&fields.every(k=>Object.hasOwn(row,k)));
    const {owner,key,id,level,rank,shiny,up,h,ban,points,regionOk,usedToday,away}=row;
    check(alias(owner)&&alias(key)&&Number.isSafeInteger(points)&&points>=0&&
      Number.isInteger(id)&&Object.hasOwn(db.stats,id)&&!dex[id].legendary&&!dex[id].mythical&&
      Number.isInteger(level)&&level>=1&&level<=db.cap&&Number.isInteger(rank)&&rank>=0&&rank<=db.maxRank&&
      (!shiny||canBeShiny(id))&&[shiny,regionOk,usedToday,away].every(v=>typeof v==='boolean'));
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
    result.push({owner,key,id,level,rank,shiny,up:{...up},h,ban:[...ban],points,regionOk,usedToday,away});
  }
  return result;
}

// FriendLend cards show the default shiny bonus. Underground puts copies
// in its temporary party and resolves their bonus from the borrower's dex.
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

export function loanIssue(m,context,linkTo){
  const day=resolveLoanDay(context);
  if(!day)return 'INVALID_CONTEXT';
  // regionOk confirms BOTH the species' region and Sinnoh leagues. A copy
  // has no reg, so Game.can treats it as Kanto on an unfinished link.
  if(!m.regionOk||linkTo==='sinnoh'||linkTo==='kanto')return 'REGION';
  if(linkTo===undefined||linkTo==='unknown')return 'UNKNOWN_REGION';
  if(m.away)return 'LOAN_BUSY';
  if(m.usedToday&&day==='today')return 'LOAN_USED';
  return '';
}
