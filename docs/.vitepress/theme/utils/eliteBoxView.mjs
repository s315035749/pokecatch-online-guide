import {isDeoxys,isGenesectDrive} from './challengeForms.mjs';

// Translate the public guide's current selection. A Mega capture and
// the same opponent's first Elite tier are different encounters.
export function guideTarget(mode,row,diff){
  if(!row)return null;
  if(mode==='chapter-mega-raid'){
    return {encounter:'chapterRaid',id:row.foeId,tier:0,shinyFoe:row.shinyOnly||diff==='shiny'};
  }
  const tier=Number(diff);
  const ranked=Number.isInteger(tier)&&tier>=1&&tier<=5;
  if(mode==='league')return ranked?{encounter:'league',id:row.region,tier}:null;
  const id=row.foeId;
  const foe=isDeoxys(id)?{id:386,forme:id}:{id};
  if(mode==='boss'&&diff==='0')return {...foe,tier:0,encounter:row.kind};
  if(mode==='boss'&&!row.hasElite&&!(diff==='chroma'&&isGenesectDrive(id)))return null;
  if(mode==='mega-raid'&&diff==='capture')return {id,tier:0,encounter:'mega'};
  if(diff==='chroma')return {...foe,tier:0,encounter:'chroma'};
  return ranked?{...foe,tier}:null;
}

const tiers=['','I','II','III','IV','V'];
export function challengeHeading(target,{t,pokeName,regionName}){
  const {id,encounter,tier,forme,shinyFoe}=target;
  if(encounter==='league'){
    return {name:regionName(id),label:t('联盟连战','League series')+' · '+tiers[tier]};
  }
  let label;
  switch(encounter){
    case 'mega': label=t('传说超级团体战 · 普通捕获','Legendary Mega Raid · Normal Capture');break;
    case 'roam': label=t('游走捕获','Roaming encounter');break;
    case 'zone': label=t('普通捕获','Normal capture');break;
    case 'chroma': label=t('异色捕获','Shiny capture');break;
    case 'chapterRaid': label=shinyFoe?t('章节超级团体战 · 闪光','Chapter Mega Raid · Shiny')
      :t('章节超级团体战 · 普通','Chapter Mega Raid · Normal');break;
    default: label=t('精英','Elite')+' '+tiers[tier];
  }
  const foe=forme??id;
  return {foe,name:pokeName(foe),label};
}
