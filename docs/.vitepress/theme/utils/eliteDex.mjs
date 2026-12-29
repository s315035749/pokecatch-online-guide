import {isCapture} from './eliteCore.mjs';

export const dexSteps=Array.from({length:11},(_,i)=>i*2);
export const guestSteps=dexSteps.filter(d=>d>=8);
export const dexThreshold=target=>isCapture(target)?50:2;

// Only the measured region(s) move. Never update a loan from the owner's Dex.
export function dexTeam(team,regions,line,dex){
  return team.map(m=>{
    if(!m.shiny)return m;
    if(m.eliteGuest&&line.guestBonus!==null)return {...m,shinyBonus:line.guestBonus};
    const region=regions[m.id];
    const shinyBonus=line.axis==='all'||region===line.axis?dex:line.fixed[region];
    return {...m,shinyBonus,...m.eliteGuest&&{eliteGuest:false,source:'owned'}};
  });
}

// No interpolation and no bridging an unmeasured step, even within the same line.
export function dexRows(line,target,research=false){
  const points=new Map(line.points.map(p=>[p.dex,p]));
  return dexSteps.filter(d=>research?d<6:d>=6).map(dex=>{
    const p=points.get(dex),previous=dex===6?null:points.get(dex-2);
    if(!p)return {dex};
    const delta=previous?100*(p.wins-previous.wins)/p.n:null;
    return {...p,delta,rate:100*p.wins/p.n,passes:!research&&100*p.wins>=dexThreshold(target)*p.n};
  });
}

export function syncLine(lines,guestBonus){
  return lines.find(l=>l.axis==='all'&&l.guestBonus===guestBonus)??{axis:'all',guestBonus,points:[]};
}
