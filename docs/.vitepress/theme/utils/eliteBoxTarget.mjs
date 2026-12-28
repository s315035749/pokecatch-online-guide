import {available} from './winModes.mjs';
import {isDeoxys,isGenesectDrive} from './challengeForms.mjs';

const encounters=['zone','roam','mega','chroma','league','chapterRaid'];
export const raidBase=new Map([[71501,150],[71502,150],[73801,380],[73811,381],
  [73841,384],[77191,719],[73821,382],[73831,383]]);

// These are distinct rosters: a roaming boss also has a static Elite battle,
// and a Genesect drive can have a shiny battle without an Elite entry.
export function challengeRow({id,encounter}){
  if(encounter!==undefined&&!encounters.includes(encounter))return;
  const roster=encounter==='chroma'&&isGenesectDrive(id)?'zone':encounter??'elite';
  return available[roster].find(row=>row.id===id);
}

export const challengeRegion=target=>target?challengeRow(target)?.region??'':'';

export function validChallenge(target,simulation){
  const {id,tier,encounter,forme,shinyFoe}=target;
  if(!simulation&&(encounter!==undefined||forme!==undefined))return false;
  const row=challengeRow(target);
  if(!row)return false;
  const ranked=encounter===undefined||encounter==='league';
  if(!Number.isInteger(tier)||(ranked?tier<1||tier>5:tier!==0))return false;
  if(forme!==undefined&&(id!==386||!isDeoxys(forme)))return false;
  if(encounter==='chapterRaid')return typeof shinyFoe==='boolean'&&(!row.shinyOnly||shinyFoe);
  return shinyFoe===undefined;
}
