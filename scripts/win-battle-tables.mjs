import {zoneRules,scheduleRules} from './win-battle-rules.mjs';

// The configuration pass and the full generator use exactly the same target mappings.
export function storyTables(g,c,stats,story,legends,zh,en){
  // Leader multipliers and event auras also come from extraction. A stale
  // story under a freshly synced meta.json must not silently change a fight.
  if(c.POWER_HP&&(JSON.stringify(story.CHAPTERS)!==JSON.stringify(g.STORY.CHAPTERS)||
    JSON.stringify(story.REGIONS)!==JSON.stringify(g.STORY.REGIONS)||
    JSON.stringify(legends)!==JSON.stringify(g.Events.LEGENDS)))
    throw Error('Battle story or event data differs from the verified engine');
  const gyms = story.CHAPTERS.flatMap((chapter, i) => {
    const gym = chapter.steps.at(-1);
    if (gym.kind !== 'gym' || !gym.team?.length) return [];
    const name = zh[gym.leader] || gym.leader;
    const english = en.terms[name] || gym.sprite || gym.leader;
    return [{ id:i+1, name, english, double:!!gym.double, team:gym.team.map(([id, lv]) => [id,lv]), power:gym.power ?? 1 }];
  });
  for (const {team} of gyms) for (const [id,lv] of team) if (!stats[id] || !Number.isInteger(lv)) throw Error(`Invalid gym entry: ${id}`);
  const regions = story.REGIONS.filter(r=>r.key && r.dex).map(r=>({key:r.key,dex:r.dex}));
  const events = legends.map(({id,power,aura})=>({id,power,weather:aura?.weather,level:c.EVENT.LEVEL}));
  const leagues=regions.map(({key})=>({region:key,chapters:g.STORY.chaptersOf(key)
    .filter(i=>g.STORY.CHAPTERS[i].league&&gyms.some(x=>x.id===i+1)).map(i=>i+1)}));

  const chapterRaids=g.MegaChapters.RAIDS.map(r=>({
    id:r.mega,region:r.reg,chapter:g.STORY.CHAPTERS.findIndex(ch=>ch.name===r.chapter)+1,
    level:g.MegaChapters.zone(g.MegaChapters.zoneId(r.key)).level,weather:r.when,
    ...g.MegaChapters.knobs(r.key),shinyOnly:!!r.shiny
  })).sort((a,b)=>a.chapter-b.chapter);
  return {gyms,regions,events,leagues,chapterRaids};
}

// Call after sampling in a full build, to preserve the original rotating forms.
export function scheduledTables(g,c,stats,{regions,events,leagues,chapterRaids},chapters,en){
  const {zones,extraZones,shinyTargets}=zoneRules(g,stats);
  const {CANDY_RUN:ca,BLOC_BOSS:b,RAID:r}=c;
  const {tower,world,candyPools,types,underground}=scheduleRules(g,stats);
  const raidBosses=regions.flatMap(({key})=>g.Raids.pool(key).map(id=>{
    const node=g.Raids.buildRun({id,reg:key,date:'2026-12-20'}).at(-1);
    return {id,region:key,weather:node.weather,damage:node.weatherDamage,hp:node.hpPower,power:node.power};
  }));
  // After the level cap, retain the engine's inputs for exponential growth.
  // Rounding very large powers on the build machine can differ from the browser.
  const scheduledLimit=1000;
  const payout={initial:[],rareAfterCap:{},over:ca.OVER_PAY,
    baseXp:ca.K2*g.Game.xpForNext(99,{}),bigXp:g.Game.expCandyXp('exp-candy-big')};
  for(let floor=ca.STEP;floor<=scheduledLimit;floor+=ca.STEP){
    const {sb,candy:[id,n]}=g.CandyRun.stepOf(floor);
    if(!['exp-candy-xl','exp-candy-big'].includes(id))throw Error('Unknown factory reward '+id);
    if(floor<=ca.CURVE.at(-1)[0])payout.initial.push([floor,sb,id==='exp-candy-xl'?n:0,id==='exp-candy-big'?n:0]);
    else if(sb)payout.rareAfterCap[floor]=sb;
  }
  const blocSteps=steps=>steps.map(({lv,r=0,g=0,rb=0,hp=1})=>({lv,r,g,rb,hp}));
  const blocMoves=Object.fromEntries([...new Set(Object.values(b.MOVES).flat())].map(key=>{
    const name=g.MOVES[key].name;
    if(!en.moves[name])throw Error('Missing Pokéblock move translation: '+key);
    return [key,[name,en.moves[name]]];
  }));
  const modes={scheduledLimit,shinyTargets,chapterRaids,regions,extraZones,events,leagues,chapters,types,normalCatch:c.LEGENDARY_CAPTURE_RATE/255,
    catchRate:c.ELITE.CHROMA.CATCH,roamCatch:c.ROAMING.CATCH,
    dexMax:c.SHINY_DEX.MAX*100,dexSteps:c.SHINY_DEX.STEPS,tasteCap:c.TASTES.CAP*100,
    tower,
    candy:{payout,pools:candyPools,reward:ca.STEP,size:ca.SIZE,curve:ca.CURVE,rankFrom:ca.RANK_FROM,every:ca.RANK_EVERY,over:ca.OVER_AFTER,camp:ca.CAMP},
    underground,
    bloc:{bst:b.BST,spread:b.SPREAD,spreadX:b.SPREAD_X,moves:b.MOVES,moveNames:blocMoves,bossScale:b.BOSS_K,teamScale:b.TEAM_K,size:b.TEAM,bosses:b.BOSSES,
      steps:blocSteps(b.STEPS),weekend:blocSteps(b.MULTI.STEPS),hp:b.HP_K,hit:b.HIT_S,seconds:b.RIPOSTE_S,boss:b.BOSS_S,special:b.SPECIAL_S,bonus:b.SPECIAL_X,like:b.LIKE},
    world,
    raid:{bosses:raidBosses,aura:r.AURA,size:r.MINE,lent:r.LENT,legends:r.LEGENDS,level:r.LEVEL,allies:r.ALLIES,catch:r.CATCH,pity:r.PITY,bots:r.BOTS,exclude:[...r.NO_BOSS,...r.NO_SPECIAL],boss:r.BOSS}
  };
  return {zones,...modes};
}

export const routesPerChapter=12;
export const referenceCases=[
  ['gym',1,[7,1],16,0,0],['gym',1,[7],16,0,0],['gym',1,[7,1,4],16,0,0],
  ['zone',150,[248,212,94],100,1,3],['zone',150,[248,212,94],100,0,0],['zone',150,[248,94,212,47,442,130],100,0,0]
];
export const runsPerCase=100;
