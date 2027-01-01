import {canBeShiny} from './specialForms.mjs';
import {floorLimit,floorPlan} from './winFloors.mjs';
import {isGenesectDrive} from './challengeForms.mjs';
import rules from '../../data/win-rules.json' with {type:'json'};
import data from '../../data/win-targets.json' with {type:'json'};
import dex from '../../data/pokemon-index.json' with {type:'json'};
import ref from '../../data/win-reference.json' with {type:'json'};
import box from '../../data/box-rules.json' with {type:'json'};

export const tastePenalty={atk:'spa',spa:'atk',def:'spa',spd:'atk',spe:'atk'};
export const modes=['zone','elite','chroma','mega','chapterRaid','roam','league','gym','chapter','tower','candy','underground','bloc','worldboss','worldCatch','event','raid','duel'];
export const climbing=['tower','candy','underground'];
const zones=[...data.zones,...data.extraZones];
// Stage calculators share all eligible bosses, but the two pickers must not overlap.
export const challengeRosters={
  elite:zones.filter(z=>!z.mega),
  mega:zones.filter(z=>z.mega)
};
// The selector keeps one roster. Translate the selected stage only when requesting a battle.
export function challengeStage(boss, stage) {
  if (!boss || !Number.isInteger(stage) || stage<0 || stage>6) return null;
  if (stage===0) return { mode:boss.mega?'mega':boss.roam?'roam':'zone',tier:0 };
  if (stage===6) return data.shinyTargets.includes(boss.id) ? {mode:'chroma',tier:0} : null;
  // Some eligible forms use the default elite multipliers instead of a per-tier adjustment.
  return boss.tiers ? {mode:'elite',tier:stage} : null;
}
// Hotfixes can keep the same version and build while changing the battle tables.
export function compatibleTables(targets,combat,reference,party){
  const release=targets.version==='0.6.41';
  if(release&&(targets.build!=='8d943327fc'||targets.sha256!=='b24eef46296f786b553799317c35bab96ca95d9cb3f69efde312d363ecf2bde9'||
    combat?.battle?.jointSwitch!==true))return false;
  if(targets.version==='0.6.401'&&(targets.build!=='facbf5cb7b'||targets.sha256!=='95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336'))return false;
  if((release||targets.version==='0.6.401')&&(
    !combat?.powerHp||combat.rageTeam!==true||combat.battle?.activeRage!==true))return false;
  const tables=combat?.powerHp?[combat,reference,party]:[combat,reference];
  return tables.every(table=>table?.version===targets.version&&table.build===targets.build&&table.sha256===targets.sha256);
}
export const sameBuild=compatibleTables(data,rules,ref,box);
// The approach depends on the return chapter, time and field. A region's
// first chapter cannot stand in for the player's actual pre-boss fights.
export const bossOnly=['0.6.401','0.6.41'].includes(data.version);
export const winModel=sameBuild?['win/1',data.version,data.build,data.sha256,rules.battle?.activeRage?'active':'fixed'].join(':'):null;
export const gyms=data.gyms.filter(g=>sameBuild && ref.hp[g.id]?.length===g.team.length);
export const available={
  zone:data.zones,elite:zones.filter(z=>challengeStage(z,1)),chroma:zones.filter(z=>data.shinyTargets.includes(z.id)),
  mega:challengeRosters.mega,chapterRaid:data.chapterRaids,roam:data.extraZones.filter(z=>z.roam),
  league:data.leagues.map(x=>({...x,id:x.region})),gym:gyms,chapter:data.chapters,event:data.events,
  bloc:data.bloc.bosses.map(id=>({id})),worldboss:[{id:data.world.id}],worldCatch:[data.world],
  raid:data.raid.bosses,
  duel:Object.values(dex).map(p=>({id:p.id})),
  tower:[{id:'normal'}],candy:data.types.map(id=>({id})),underground:data.underground.themes.map(t=>({...t,id:t.key}))
};
export function modeLimit(mode){return ({bloc:data.bloc.size,raid:data.raid.size,underground:data.underground.size,tower:data.tower.teamSize})[mode]??6;}
const int=(x,lo,hi)=>Number.isInteger(x)&&x>=lo&&x<=hi;
const pct=(x,hi)=>Number.isFinite(x)&&x>=0&&x<=hi;
// List only deployable alternatives from the same owner, never another
// team slot or a borrower. Availability and link-side checks belong upstream.
export function validFaces(m,rule=rules.arceus){
  if(m.arceusFaces===undefined)return true;
  if(!rule?.ids.includes(m.id)||m.source==='loan'||m.eliteGuest||!Array.isArray(m.arceusFaces)||
    !Number.isInteger(m.arceusR5))return false;
  const ids=new Set([m.id]);
  for(const f of m.arceusFaces){
    if(!f||f.arceusFaces!==undefined||!rule.ids.includes(f.id)||f.shiny!==m.shiny||
      f.away||f.source==='loan'||f.eliteGuest||ids.has(f.id)||!validMember(f))return false;
    ids.add(f.id);
  }
  return m.arceusR5>=[m,...m.arceusFaces].filter(f=>f.rank===rules.maxRank).length;
}

export function validMember(m){
  return !!m && validFaces(m) && (m.arceusR5===undefined||rules.arceus?.ids.includes(m.id)&&
    int(m.arceusR5,m.rank===rules.maxRank?1:0,rules.arceus.ids.length)) && int(m.id,1,999999) && !!dex[m.id] && int(m.level,1,100) && int(m.rank,0,5) && typeof m.shiny==='boolean' &&
    (!m.shiny || (canBeShiny(m.id) && pct(m.shinyBonus??0,data.dexMax) && (m.shinyBonus??0)%(data.dexMax/data.dexSteps)===0)) && pct(m.tastePct??20,data.tasteCap) && pct(m.penaltyPct??20,20) &&
    (m.taste==='' || (Object.hasOwn(tastePenalty,m.taste) && (!m.penalty || (m.penalty!==m.taste && Object.hasOwn(tastePenalty,m.penalty)))));
}
export function defaultMember(id,level=100){return {id,level,rank:0,shiny:false,shinyBonus:0,taste:'',tastePct:20,penalty:'spa',penaltyPct:20};}
function check(ok){if(!ok)throw new RangeError('Invalid encounter');}

// 0.6.292 LegendZones.knobs / eliteKnobs. The exported zone has a single
// rotating opponent. Explicit forms have their own HP and damage multipliers
// (identical across I–V, with separate shiny adjustments).
const deoxys=new Map([
  [386,  {zone:[14.43,0.549],elite:[12,1.03],    chroma:[12*0.97,1.03*0.85]}],
  [38601,{zone:[17.61,0.866],elite:[10.2,2.39],  chroma:[10.2*0.8,2.39*1.04]}],
  [38602,{zone:[4.96,1.048], elite:[3.54,2.4],   chroma:[3.54,2.4*0.85]}],
  [38603,{zone:[6.16,1.152], elite:[6*1.13,1.51],chroma:[6*1.13*0.9,1.51]}]
]);

// The zone or node owns its night flag. Sandboxed trips, events and
// towers have no ambient clock. A roaming encounter is on the road.
export function battleEnvironment(mode,row,night){
  const fixed=!!rules.battle?.scopedNight&&
    ['zone','elite','mega','chroma','chapterRaid','worldCatch','event','raid','tower','candy','underground'].includes(mode);
  // Legacy events only have a visual aura.
  return {fixed,night:fixed?!!row.night:night,weather:mode==='event'?'clear':row.weather||'clear'};
}

export function battlePlan(q,variant=0){
  const {target,team}=q;
  let {mode}=q;
  // The Box request and its statistics stay under elite. Combat needs the
  // actual mode for the entry draws, stage transitions and capture rules.
  if(mode==='elite'&&q.encounter!==undefined){
    mode=q.encounter;
    check(['zone','roam','mega','chroma','league','chapterRaid'].includes(mode));
    check(mode==='league'||q.tier===0);
    if(q.shinyFoe!==undefined)check(mode==='chapterRaid'&&typeof q.shinyFoe==='boolean');
  }
  const forme=q.mode==='elite'?q.forme:undefined;
  if(forme!==undefined)check(target===386&&deoxys.has(forme));
  check(modes.includes(mode));
  // Older Box snapshots inherited Genesect's multipliers. Newer snapshots
  // contain each drive's actual pair, also available in the manual picker.
  const drive=q.mode==='elite'&&mode==='chroma'&&isGenesectDrive(target);
  const row=available[drive?'zone':mode].find(x=>x.id===target);
  check(row&&(q.dex==null||q.dex===0));
  let tier=q.tier??0;
  if(mode==='chroma')tier=5;
  if(mode==='mega')tier=1;
  const ranked=['elite','league','mega','chroma'].includes(mode);
  check(int(tier,ranked?1:0,ranked||mode==='zone'&&row.tiers?5:0));
  const {weather,night}=battleEnvironment(mode,row,q.night);
  const plan={mode,tier,weather,groups:[],catchRate:0,condition:q};
  if(rules.battle?.scopedNight)plan.night=night;
  if(['zone','elite','mega','chroma','roam','chapterRaid','event','worldCatch','raid'].includes(mode)){
    const wild=['chapterRaid','roam'].includes(mode);
    const zone=!wild&&!['event','raid'].includes(mode);
    let {hp,power}=row;
    if(drive&&!row.chroma&&data.version!=='0.6.41')({hp,power}=available.chroma.find(x=>x.id===649).chroma);
    else if(tier)({hp,power}=mode==='chroma'?row.chroma:row.tiers[tier-1]);
    if(forme!==undefined){
      const form=row.forms?.[forme];
      if(form)({hp,power}=mode==='chroma'?form.chroma:tier?form.tiers[tier-1]:form);
      else [hp,power]=deoxys.get(forme)[mode];
    }
    const shiny=mode==='chroma'||mode==='raid'||(mode==='chapterRaid'&&!!(row.shinyOnly||q.shinyFoe));
    if(!tier&&['worldCatch','chapterRaid','zone','raid'].includes(mode)){
      // Raid helpers each contribute one, even when ranked. Only HP scales in raids.
      const raid=mode==='raid',helpers=raid?q.raidAllies?.length??0:0;
      const total=team.reduce((sum,m)=>sum+(m.shiny?1:Math.max(1,m.level/rules.cap*rules.rank**m.rank)),0);
      const aura=((total+helpers)/(team.length+helpers))**(raid?data.raid.aura:rules.aura);
      hp*=aura;
      if(!raid)power*=aura**2;
    }
    if(!tier&&mode==='zone')plan.catchRate=data.normalCatch;
    if(mode==='chroma'||mode==='mega')plan.catchRate=data.catchRate;
    if(mode==='roam')plan.catchRate=q.masterBall?1:data.roamCatch;
    if(mode==='raid')plan.catchRate=data.raid.catch;
    if(mode==='worldCatch')plan.catchRate=data.world.catch;
    Object.assign(plan,{zone,boss:true,weatherDamage:row.damage,counter:row.counter,burst:row.burst});
    plan.groups.push({kind:wild?'wild':'static',power,team:[{
      id:forme??(tier?row.eliteId:row.id),
      ...(mode==='chroma'&&rules.chromaStat!=null?{shinyBonus:rules.chromaStat*100}:{}),rank:tier,level:row.level||100,shiny,hpPower:hp??power
    }]});
  }else if(mode==='gym'||mode==='league'){
    const bosses=mode==='gym'?[row]:row.chapters.map(id=>data.gyms.find(g=>g.id===id));
    // STORY chapter 82, N's atNight team. Box uses the requested time
    // without changing the standalone simulator's exported daytime roster.
    const nightN=q.mode==='elite'&&mode==='league'&&target==='unova'&&q.night;
    for(const g of bosses)plan.groups.push({
      kind:'gym',gymId:g.id,slots:g.double?2:1,power:g.power,heal:mode==='league',
      team:g.team.map(([id,level],i)=>({
        id:nightN&&g.id===82&&id===643?644:id,
        level:tier?100:level,rank:tier,hp:tier?undefined:ref.hp[g.id][i]
      }))
    });
  }else if(mode==='chapter'){
    const routes=rules.chapterRoutes[target];
    plan.variants=routes.length;
    for(const [kind,heal,power,opponents,conditions] of routes[variant]){
      plan.groups.push({...conditions,kind,heal,power,region:row.region,slots:kind==='gym'&&data.gyms.find(g=>g.id===target)?.double?2:undefined,team:opponents.map(([id,level,hp,shiny])=>({id,level,hp,shiny:!!shiny}))});
    }
  }else if(climbing.includes(mode)){
    const {fromFloor,toFloor}=q;
    const limit=floorLimit(mode);
    check(int(fromFloor,1,limit)&&(toFloor===undefined||int(toFloor,fromFloor,limit)));
    if(q.date!=null)check(/^\d{4}-\d\d-\d\d$/.test(q.date)&&Number.isFinite(Date.parse(q.date)));
    if(mode==='underground')plan.variants=q.runs;
    plan.floors=i=>floorPlan(q,row,i);
  }else if(mode==='bloc'){
    check(q.flavor==='all'||Object.hasOwn(tastePenalty,q.flavor));
    plan.steps=q.flavor==='all'?data.bloc.weekend:data.bloc.steps;
    // Older offline calibration inputs include a threshold. The UI always runs to the end.
    if(q.targetStep!==undefined)check(int(q.targetStep,1,plan.steps.length-1));
    plan.timed=true;
  }else if(mode==='worldboss'){
    check(int(q.targetDmg,1,1e9)&&[1,1.5,2].includes(q.boost));
    if(q.shieldType!==undefined)check(data.world.typeBonus&&data.types.includes(q.shieldType));
    plan.timed=true;
  }else if(mode==='duel'){
    check(Array.isArray(q.enemies)&&int(q.enemies.length,1,6)&&q.enemies.every(validMember));
    const slots=q.slots??1;
    check(int(slots,1,Math.min(3,q.enemies.length)));
    plan.groups.push({kind:'trainer',slots,team:q.enemies});
  }
  return plan;
}
