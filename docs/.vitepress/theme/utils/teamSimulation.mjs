import {boxModes,partyIssue} from './boxTeam/party.mjs';
import {challengeRow,validChallenge} from './eliteBoxTarget.mjs';
import {zonePath} from './eliteWild.mjs';
import {available,battlePlan,modeLimit,tastePenalty,validMember} from './winModes.mjs';
import {tasteBoost} from './winStats.mjs';
import targets from '../../data/win-targets.json' with {type:'json'};
import rules from '../../data/box-rules.json' with {type:'json'};
import db from '../../data/win-rules.json' with {type:'json'};
import dex from '../../data/pokemon-index.json' with {type:'json'};

export const teamSimulationKey='pokecatch-guide:team-sim:v1';
function requireValid(ok){
  if(!ok)throw new RangeError('Invalid team simulation');
}

// Only the selected combatants cross this boundary. In particular do not
// forward inventory, storage keys or arbitrary stat overrides to the worker.
function combatant(member){
  requireValid(typeof member?.taste==='string'&&validMember(member));
  const {id,level,rank,shiny,shinyBonus,taste,penalty,tastePct,penaltyPct,up,h,ban}=member;
  requireValid(Number.isFinite(shinyBonus)&&
    (penalty===undefined||typeof penalty==='string'&&((!taste&&!penalty)||Object.hasOwn(tastePenalty,penalty)))&&
    (tastePct===undefined||Number.isFinite(tastePct))&&(penaltyPct===undefined||Number.isFinite(penaltyPct))&&
    (ban===undefined||Array.isArray(ban)&&ban.every(k=>typeof k==='string'&&Object.hasOwn(db.moves,k))));
  if(up!==undefined){
    requireValid(up&&typeof up==='object'&&!Array.isArray(up)&&Object.keys(up).length<=rules.taste.raised&&
      typeof h==='string'&&(h===''||Object.hasOwn(tastePenalty,h))&&
      Object.entries(up).every(([k,n])=>Object.hasOwn(tastePenalty,k)&&k!==h&&Number.isFinite(n)&&n>0&&n<=rules.taste.max));
    if(taste)requireValid(Object.hasOwn(up,taste)&&h===(penalty??tastePenalty[taste]));
  }else requireValid(h===undefined||h==='');
  // Never synthesize up for a percentage profile. Even an empty object
  // takes precedence over tastePct in statsOf.
  const selected={id,level,rank,shiny,shinyBonus,taste};
  for(const k of ['tastePct','penalty','penaltyPct','up','h','ban'])if(member[k]!==undefined)selected[k]=member[k];
  return selected;
}

const displayedBoost=points=>Number((tasteBoost(points)*100).toFixed(2));
export const tastePercent=(m,key)=>m.tasteEdits?.[key]??displayedBoost(m.up[key]);

export function setTastePercent(m,key,value){
  const pct=value===''?'':Number(value);
  if(pct===displayedBoost(m.up[key])){
    delete m.tasteEdits?.[key];
    if(m.tasteEdits&&!Object.keys(m.tasteEdits).length)delete m.tasteEdits;
  }else (m.tasteEdits??={})[key]=pct;
}

export function tasteText(m,statName){
  if(m.up){
    const values=Object.keys(m.up).map(key=>statName(key)+' +'+tastePercent(m,key)+'%');
    if(m.h)values.push(statName(m.h)+' −'+rules.taste.dislike*100+'%');
    return values.join(' / ');
  }
  if(!m.taste)return '';
  const penalty=m.penalty??tastePenalty[m.taste];
  return statName(m.taste)+' +'+(m.tastePct??20)+'% / '+statName(penalty)+' −'+(m.penaltyPct??20)+'%';
}

export function teamSimulation(payload){
  requireValid(payload?.version===1&&payload.request);
  const q=payload.request;
  const {mode,target,night,autoSwitch,runs,seed,team}=q;
  requireValid(boxModes.includes(mode)&&typeof night==='boolean'&&typeof autoSwitch==='boolean'&&
    ([100,1000,10000].includes(runs)||(mode==='elite'&&runs===200))&&Number.isInteger(seed)&&seed>=0&&seed<=2147483647&&
    Array.isArray(team)&&team.length>0&&team.length<=modeLimit(mode)&&!q.box&&!q.mons);
  const request={mode,target,night,autoSwitch,runs,seed,team:team.map(m=>{
    const selected=combatant(m);
    // validMember already checks the form, integral count and R5 lower bound.
    if(mode==='bloc'&&m.arceusR5!==undefined){
      requireValid(m.source!=='loan'&&!m.eliteGuest);
      selected.arceusR5=m.arceusR5;
    }
    // Underground keeps the borrower's battle settings and only the slot's role.
    // partyIssue checks the original keys, loan count and team conflicts below.
    if(mode==='underground'&&m.source==='loan'){
      requireValid(!dex[m.id].legendary&&!dex[m.id].mythical);
      selected.source='loan';
    }
    return mode==='elite'&&m.eliteGuest===true&&m.source==='loan'
      ?{...selected,eliteGuest:true,source:'loan'}:selected;
  })};
  requireValid(!partyIssue(mode,team,q.encounter));
  let screen=mode,row;
  if(mode==='elite'){
    const stage={id:target,tier:q.tier,encounter:q.encounter,forme:q.forme,shinyFoe:q.shinyFoe};
    requireValid(validChallenge(stage,true));
    row=challengeRow(stage);
    if(q.zoneApproach===true){
      zonePath(q);
      request.zoneApproach=true;
    }
    for(const key of ['tier','encounter','forme','shinyFoe'])if(q[key]!==undefined)request[key]=q[key];
    if(q.encounter==='roam'&&q.masterBall!==undefined){
      requireValid(typeof q.masterBall==='boolean');
      request.masterBall=q.masterBall;
    }
    if(q.encounter==='league'||q.encounter==='chapterRaid')screen=q.encounter;
    else if(row.mega)screen='mega';
  }else{
    row=available[mode].find(r=>r.id===target);
    requireValid(row&&q.toFloor===undefined&&q.targetStep===undefined);
    if(q.tier!==undefined){
      requireValid(q.tier===0);
      request.tier=q.tier;
    }
    if(mode==='candy'||mode==='bloc'&&q.date!==undefined){
      requireValid(typeof q.date==='string'&&/^\d{4}-\d\d-\d\d$/.test(q.date)&&
        Number.isFinite(Date.parse(q.date))&&new Date(q.date).toISOString().slice(0,10)===q.date);
      request.date=q.date;
    }
    if(mode==='bloc'){
      requireValid(typeof q.flavor==='string');
      request.flavor=q.flavor;
    }else{
      requireValid(mode==='candy'?q.fromFloor===1:team.length===3&&targets.underground.starts.includes(q.fromFloor));
      request.fromFloor=q.fromFloor;
    }
  }
  // The screen only chooses the report layout. The worker always receives
  // the Box mode, including elite for League, drives and specific formes.
  return {request,screen,row,plan:battlePlan(request)};
}

// The main editor uses one stage picker for three types of encounter, while
// the guide worker keeps them under elite. Preserve that worker contract for
// special forms and the night roster, but read every editable field live.
export function guideSettings(source,settings,autoSwitch){
  const q={...settings,autoSwitch};
  if(source.mode==='elite'){
    if(q.mode!=='elite')q.encounter=q.mode;
    q.mode='elite';
    if(source.zoneApproach&&q.encounter==='zone'&&q.tier===0&&q.target===source.target)q.zoneApproach=true;
    if(q.target===source.target&&source.forme!==undefined)q.forme=source.forme;
    if(!q.masterBall&&source.masterBall===undefined)delete q.masterBall;
  }else{
    if(source.tier===undefined)delete q.tier;
    if(q.mode==='bloc'&&source.date!==undefined)q.date=source.date;
  }
  return q;
}

export function tasteChoice(m){
  return m.up&&(Object.keys(m.up).length||m.h)?'points':m.taste;
}

// A percentage preset replaces the points profile deliberately. Leaving up
// on the member would silently override every percentage edit in statsOf.
export function setTaste(m,key){
  const keepPercent=!!m.taste&&!m.up;
  delete m.up;
  delete m.h;
  delete m.tasteEdits;
  m.taste=key;
  if(!keepPercent){
    m.tastePct=20;
    m.penaltyPct=20;
  }
  if(!key||!m.penalty||m.penalty===key)m.penalty=tastePenalty[key]??'spa';
}

export function receiveTeam(search,getStore){
  const params=new URLSearchParams(search);
  if(params.get('from')!=='team'||params.get('mode')==='tower')return null;
  const storage=getStore();
  const raw=storage.getItem(teamSimulationKey);
  if(raw===null)return {error:'expired'};
  storage.removeItem(teamSimulationKey);
  try{
    return teamSimulation(JSON.parse(raw));
  }catch(error){
    if(error instanceof SyntaxError||error instanceof RangeError)return {error:'invalid'};
    throw error;
  }
}
