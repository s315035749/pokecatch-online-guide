import {targets,rules as db,box,sameBuild} from './ugBoxModel.mjs';
import dex from '../../data/pokemon-index.json' with {type:'json'};
import {seedRules} from './ugSeedExport.mjs';
import {arceus,hasFaces} from './ugSeedRules.mjs';
import {formEncounters} from './ugSeedArceus.mjs';
import {partyIssue} from './boxTeam/party.mjs';
import {battlePlan,validMember} from './winModes.mjs';
import {climbGroups,fight,unit} from './ugBoxCombat.mjs';
import {floorPlan,undergroundClock} from './winFloors.mjs';
import {decodeLoot,freePlates,seedDraw,seedRewards} from './ugSeedEngineLoot.mjs';

const cave=targets.underground;
const stats=['atk','def','spa','spd','spe'];
const word=x=>Number.isInteger(x)&&x>=0&&x<=0xffffffff;
const state=x=>Array.isArray(x)&&x.length===4&&[...x].every(word);

// Only fixed dispatches opt into this arithmetic. A pre-divided damage
// slope can turn a guaranteed KO into another turn (and shift every roll).
export function orderedAttack(a,b,{move,physical,stab,climate,eff},gap){
  const level=2*a.level/5+2;
  const offense=physical?'atk':'spa',defense=physical?'def':'spd';
  const attack=a.stats[offense],guard=b.stats[defense];
  const stabBonus=stab?1.5:1;
  const modifier=db.statusFx.STAT;
  function amount(power,status,target){
    const x=modifier[status],y=modifier[target];
    const atk=x?.[0]===offense?attack*x[1]:attack;
    const def=y?.[0]===defense?guard*y[1]:guard;
    return level*power*atk/def/50+2;
  }
  return {
    score:(status,target)=>amount(move.power,status,target)*(move.accuracy*stabBonus*climate)*eff,
    hit:(power,status,target,crit,roll)=>Math.max(1,Math.floor(
      amount(power,status,target)*(stabBonus*climate)*eff*gap*crit*roll))
  };
}

// Project the resolved Box view only. Do not let simulator-only overrides
// (manual HP, foe scaling, taste edits or a lender's sb) change the result.
function member(m){
  const {id,level,rank,shiny,shinyBonus,up,h,ban,source}=m;
  const out={id,level,rank,shiny,shinyBonus,up,h,ban,source,taste:''};
  if(!validMember(out)||!Number.isInteger(shinyBonus)||(!shiny&&shinyBonus!==0)||
     !['box','loan',undefined].includes(source)||m.away||
     !(h===''||stats.includes(h))||!up||typeof up!=='object'||Array.isArray(up)||
     Object.keys(up).length>box.taste.raised||!Object.entries(up).every(([k,n])=>
       stats.includes(k)&&h!==k&&Number.isFinite(n)&&n>0&&n<=box.taste.max)||
     !Array.isArray(ban)||!ban.every(k=>typeof k==='string'&&Object.hasOwn(db.moves,k)))
    throw new RangeError('INVALID_SEED_MEMBER');
  if(source==='loan'&&(dex[id].legendary||dex[id].mythical||m.regionOk===false||m.usedToday))
    throw new RangeError('INVALID_SEED_GUEST');
  return out;
}

function run(model,rand){
  // Use the regular encounter path with a fresh matchup table per trip.
  const groups=model.faces?.length
    ?formEncounters(model,model.allies.findIndex(arceus),model.faces,climbGroups)
    :climbGroups(model)(0);
  return fight(model,rand,groups);
}

// Keep the reserve forms outside battlePlan's dispatch array. Their moves,
// rank and taste belong to the physical alternate, not to the starter.
export function seedUnits(team,forms){
  // The roster bonus already includes the starting R5 form. Prevent the
  // generic single-member estimate from counting that form a second time.
  const ally=m=>unit(forms&&arceus(m)?{...m,arceusR5:0,statMult:1+forms.bonus}:m,0,db.hpBoost);
  return {allies:team.map(ally),faces:forms?.faces.map(ally)};
}

function resolve(team,theme,fromFloor,night,row,execute,forms){
  const q={mode:'underground',target:theme.key,fromFloor,team,night,autoSwitch:true,underTiming:true,runs:1};
  const model=battlePlan(q);
  model.orderedAttack=orderedAttack;
  Object.assign(model,seedUnits(team,forms));
  model.floors=()=>floorPlan(q,theme,0,seedDraw(row.plan));
  const trial=execute(model,seedDraw(row.fight));
  const cleared=fromFloor-1+trial.stage;
  const {ms}=undergroundClock(fromFloor,{...trial,stage:cleared},team.length);
  return {floor:Math.min(cave.cap,cleared+1),cleared,ms};
}

// Keep the same row object while permuting the wave. Cache only the
// prefix-independent travel result. Changing any stream clears that row.
// The caller owns unlocks, UID/day locks and the current visible prefix.
export function createSeedPredictor(execute=run){
  const rows=new WeakMap();
  function prepare({row,theme,fromFloor,team,night,friendship,forms},cachedOnly=false){
    if(!sameBuild)
      throw new RangeError('UNSUPPORTED_SEED_RULES');
    const target=cave.themes.find(x=>x.key===theme);
    if(!target||!cave.starts.includes(fromFloor)||typeof night!=='boolean'||![0,1,15,40,80].includes(friendship))
      throw new RangeError('INVALID_SEED_TRIP');
    if(!Number.isSafeInteger(row?.n)||row.n<0||!state(row.plan)||!state(row.fight))
      throw new RangeError('INVALID_SEED_ROW');
    if(!Array.isArray(team)||team.length!==cave.size||![...team].every(Boolean))
      throw new RangeError('INVALID_SEED_TEAM');
    const party=team.map(member);
    const issue=partyIssue('underground',team);
    if(issue)throw new RangeError(issue);

    let roster;
    if(hasFaces(seedRules)&&party.some(arceus)){
      if(!forms)throw new RangeError('MISSING_SEED_FORMS');
      const starter=party.find(arceus);
      if(!Array.isArray(forms.faces)||!forms.faces.every(m=>arceus(m)&&m.shiny===starter.shiny&&m.source==='box')||
         !(forms.bonus>=0 && forms.bonus<=0.2))throw new RangeError('INVALID_SEED_FORMS');
      roster={bonus:forms.bonus,faces:forms.faces.map(member)};
    }
    const stamp=JSON.stringify([row.n,row.plan,row.fight]);
    let cache=rows.get(row);
    if(!cache||cache.stamp!==stamp||cache.encoded!==row.loot53){
      if(cachedOnly)throw new RangeError('MISSING_SEED_TRIP');
      cache={stamp,encoded:row.loot53,draw:decodeLoot(row.loot53),trips:new Map()};
      rows.set(row,cache);
    }
    const key=JSON.stringify([theme,fromFloor,night,party,roster]);
    if(!cache.trips.has(key)){
      if(cachedOnly)throw new RangeError('MISSING_SEED_TRIP');
      cache.trips.set(key,resolve(party,target,fromFloor,night,row,execute,roster));
    }
    const travel=cache.trips.get(key);
    // No friendship multiplier here. Collection handles eligible items
    // separately; it cannot scale a direct geode or change combat.
    return available=>({...travel,...seedRewards(cache.draw,target,fromFloor,travel.cleared,available)});
  }
  function predict(input){
    const available=freePlates(input.plates);
    return prepare(input)(available);
  }
  predict.split=input=>{
    const quote=prepare(input);
    return plates=>quote(freePlates(plates));
  };
  // The wave search passes its first result as an extra argument. Only
  // trust our own travel cache; a miss must never trigger an unmetered run.
  predict.reprice=input=>prepare(input,true)(freePlates(input.plates));
  return predict;
}

export const predictSeedTrip=createSeedPredictor();
