import rules from '../../data/box-rules.json' with {type:'json'};
import {partyIssue} from './boxTeam/party.mjs';
import {eliteNight} from './eliteBoxGate.mjs';
import {validChallenge} from './eliteBoxTarget.mjs';
import {tastePenalty,validMember} from './winModes.mjs';

// elite-frontier.tasteSteps starts at +TASTES.finv(0.1).toFixed(6).
// The archived percentage is rounded for display. winStats uses up/h to
// calculate the actual multiplier before flooring each stat.
const natural = 9.0377;
function publicMember(id,b){
  if(!b || ![0,1].includes(b.s) || !Number.isInteger(b.t) || b.t<0 || b.t>17)return null;
  const member={id,level:100,rank:b.r,shiny:b.s===1,shinyBonus:0,taste:'',ban:[...(b.ban??[])]};
  if(member.shiny){
    if(b.sreg!==rules.regions[id] || !(b.sd>0) || b.spct!==2*b.sd)return null;
    member.shinyBonus=b.spct;
  }
  if(b.t){
    // lbl is the untranslated archive field, not the localised card caption.
    const flavor=b.lbl?.match(/(?:^|·)(辣|涩)\+/)?.[1];
    if(!flavor || b.k!==b.t-1)return null;
    const taste=flavor==='辣'?'atk':'spa',h=tastePenalty[taste];
    Object.assign(member,{taste,tastePct:b.pct,penalty:h,penaltyPct:rules.taste.dislike*100,
      h,up:{[taste]:Math.min(rules.taste.max,natural+b.k)}});
  }
  return member;
}

// The view has already applied the variant's measured order to ids. In
// particular, the sorted composition key is never a valid substitute.
export function elitePublicRequest(target,ids,builds){
  if(!target || !validChallenge(target,true) || ids.length!==6 || builds?.length!==ids.length)return null;
  const team=ids.map((id,i)=>publicMember(id,builds[i]));
  if(!team.every(validMember) || partyIssue('elite',team,target.encounter))return null;
  const {id,tier,encounter,forme,shinyFoe}=target;
  // Zone/roaming/raid workers use 12:00 UTC (20:00 in the original UTC+8
  // run). League and chapter workers did not pin the clock. Use day for
  // those archives, which have no per-team timestamp. Boss windows win.
  const night=eliteNight(id,encounter!=='league'&&encounter!=='chapterRaid');
  return {mode:'elite',target:id,tier,...encounter&&{encounter},...forme!==undefined&&{forme},
    ...shinyFoe!==undefined&&{shinyFoe},night,autoSwitch:true,runs:1000,seed:23001,team};
}
