// Run after syncing data. Only numeric battle data and localized labels go to Pages.
import { readFileSync, writeFileSync } from 'node:fs';
import { createEngine } from '../../sim/core/engine.mjs';
import { verifyReferenceBuild } from './reference-build.mjs';
const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const raw = name => read(`../../data/raw/${name}.json`);
const write = (name, data) => writeFileSync(new URL(`../docs/.vitepress/data/${name}.json`, import.meta.url), JSON.stringify(data) + '\n');
const c = raw('config');
const dex = raw('pokedex');
const index = read('../docs/.vitepress/data/pokemon-index.json');
const meta = read('../docs/.vitepress/data/meta.json');
if (c.VERSION !== meta.gameVersion || read('../../data/meta.json').build !== meta.build || dex.some(p => !index[p.id])) throw Error('Sync site data first');
const engine=await createEngine({autoUpdate:false});
const {g,manifest}=engine;
const identity=verifyReferenceBuild(readFileSync(new URL('../../cache/app.js',import.meta.url)),{
  version:g.CONFIG.VERSION,build:manifest.build,appUrl:manifest.appUrl
});
if(identity.version!==meta.gameVersion || identity.build!==meta.build)throw Error('Win rate engine and site data differ');
g.Game.load();
const zh = raw('i18n_zh_hans').dict;
const en = read('../docs/.vitepress/data/en-dict.json');
const legends = raw('legend_zones');
const stats = Object.fromEntries(dex.map(p => [p.id, {
  base:p.stats,types:p.types,learn:g.Game.DEX[p.id].learnAll.map(([level,key])=>[level,key])
}]));
const moves = Object.fromEntries(Object.entries(g.MOVES).map(([key,m])=>{
  const power=g.Game.movePower(key), effect=g.STATUS.MOVES[key];
  const hits=c.MULTI_HIT[key];
  return [key,{type:m.type,cat:m.cat,power,accuracy:g.Game.moveAcc(key)/100,
    hits,perHit:hits?m.power:undefined,blacklisted:c.MOVE_BLACKLIST.includes(key)||undefined,
    effect:effect?.[0],chance:effect?Math.min(!power&&m.acc?m.acc:effect[1],g.STATUS.capOf(key))/100:undefined}];
}));
const immunity=Object.fromEntries(['burn','freeze','paralysis','sleep','poison','confusion'].map(status=>[
  status,dex.filter(p=>!g.STATUS.canGet({id:p.id},status)).map(p=>p.id)
]));
const gyms = raw('story').CHAPTERS.flatMap((chapter, i) => {
  const gym = chapter.steps.at(-1);
  if (gym.kind !== 'gym' || !gym.team?.length) return [];
  const name = zh[gym.leader] || gym.leader;
  const english = en.terms[name] || gym.sprite || gym.leader;
  return [{ id:i+1, name, english, double:!!gym.double, team:gym.team.map(([id, lv]) => [id,lv]), power:gym.power ?? 1 }];
});
for (const {team} of gyms) for (const [id,lv] of team) if (!stats[id] || !Number.isInteger(lv)) throw Error(`Invalid gym entry: ${id}`);
const story = raw('story');
const regions = story.REGIONS.filter(r=>r.key && r.dex).map(r=>({key:r.key,dex:r.dex}));
const events = raw('events_and_raids').eventLegends.map(({id,power,aura})=>({id,power,weather:aura?.weather,level:c.EVENT.LEVEL}));
const extraZones = [...legends.ROAM_ZONES,...legends.MEGA_ZONES].map(z=>({
  id:z.id, region:z.region, level:z.level||100, weather:z.weather || 'clear', mega:!!z.mega, roam:!!z.roam,
  power:z.power??c.LEGEND_ZONE.ROAM_POWER,hp:z.hp??c.LEGEND_ZONE.ROAM_HP, eliteId:z.id,burst:z.burst,counter:z.counter,adj:legends.ELITE_ADJ[z.id]
}));
const leagues=regions.map(({key})=>({region:key,chapters:g.STORY.chaptersOf(key)
  .filter(i=>g.STORY.CHAPTERS[i].league&&gyms.some(x=>x.id===i+1)).map(i=>i+1)}));

const chapterRaids=g.MegaChapters.RAIDS.map(r=>({
  id:r.mega,region:r.reg,chapter:g.STORY.CHAPTERS.findIndex(ch=>ch.name===r.chapter)+1,
  level:g.MegaChapters.zone(g.MegaChapters.zoneId(r.key)).level,weather:r.when,
  ...g.MegaChapters.knobs(r.key),shinyOnly:!!r.shiny
})).sort((a,b)=>a.chapter-b.chapter);
// Sample actual generated nodes with all preceding badges. Only the encounter
// sequence and opponent numbers leave the offline engine.
const chapters=[],chapterRoutes={};
for(const [i,ch] of story.CHAPTERS.entries()){
  const id=i+1,name=zh[ch.name]||ch.name, routes=[];
  const env={time:'2026-12-20T12:00:00+08:00',weather:'clear',daytime:'day',allowXp:false,maxSteps:1};
  await engine.runOnce({mode:'chapter',target:id,team:[{id:7,level:100}],env},2026+i,false);
  for(let sample=0;sample<12;sample++){
    engine.setSeed(605000+i*100+sample);
    const adv=g.Adventure.state, route=[];
    adv.chapter=i;adv.battle=null;adv.pending=null;
    g.Adventure.buildChapter(i);
    const nodes=adv.nodes;
    let heal=false;
    for(const [index,node] of nodes.entries()){
      if(node.type==='heal'){heal=true;continue;}
      if(!['wild','trainer','static','gym'].includes(node.type))continue;
      adv.node=index;adv.battle=null;adv.pending=null;
      g.Adventure.step();
      const battle=adv.battle;
      if(!battle)continue;
      const kind=battle.kind;
      route.push([kind,heal?1:0,battle.gym?.power??battle.power??1,
        battle.enemies.map(m=>[m.id,m.level,m.hp,...(m.shiny?[1]:[])])]);
      heal=false;
    }
    if(!route.length)throw Error('No encounters in chapter '+id);
    routes.push(route);
  }
  const gym=gyms.find(g=>g.id===id);
  if(gym){
    const last=routes[0].at(-1);
    if(last[0]!=='gym'||last[3].some(([id],i)=>id!==gym.team[i]?.[0]))throw Error('Gym changed '+id);
    // The game applies regional level scaling when it builds the chapter.
    gym.team=last[3].map(([id,level])=>[id,level]);
  }
  const region=g.STORY.regionOf(i)?.key;
  // The picker only displays the final opponents. Full routes belong to the worker.
  const team=routes[0].at(-1)[3].map(([id,level])=>[id,level]);
  chapters.push({id,name,region,english:en.terms[name]||'Chapter '+id,team});
  chapterRoutes[id]=routes;
}
// Resolve rotating forms after the chapter replay has set the reference clock.
const zones = legends.ZONES.filter(z => !z.mega && !z.mch && !z.wb).map(z => ({
  id:z.id, level:z.level, hp:z.hp ?? c.LEGEND_ZONE.HP, power:z.power ?? c.LEGEND_ZONE.POWER,
  weather:z.weather || 'clear', region:z.region, adj:legends.ELITE_ADJ[z.id],
  eliteId:g.LegendZones.eliteFoe(z), counter:z.counter,burst:z.burst
}));
for (const z of zones) if (!stats[z.id] || !stats[z.eliteId]) throw Error(`Invalid zone: ${z.id}`);
const allZones=[...zones,...extraZones];
for(const z of allZones){
  if(!stats[z.id]) throw Error('Unknown opponent '+z.id);
  if(z.roam) {z.hp=c.LEGEND_ZONE.ROAM_HP;z.power=c.LEGEND_ZONE.ROAM_POWER;}
  if(!g.LegendZones.get(z.id).chromaOf){
    z.tiers=c.ELITE.TIERS.map(n=>g.LegendZones.eliteKnobs(z.id,z.eliteId,n,0));
    z.chroma=g.LegendZones.eliteKnobs(z.id,z.eliteId,5,2);
  }
}
const shinyTargets=allZones.filter(z=>z.tiers).map(z=>z.id);
const {TOWER:t,CANDY_RUN:ca,UNDERGROUND:u,BLOC_BOSS:b,WORLDBOSS:w,RAID:r}=c;
const types=g.Tower.TYPES;
const maxDex=g.Tower.maxDex();
const towerPool=g.Tower.poolOf(types).map(p=>p.id);
const candyPools=Object.fromEntries(types.map(type=>[type,g.CandyRun.poolOf(type,maxDex).map(m=>m.id)]));
const under=g.CONFIG.UNDERGROUND;
const ugThemes=under.THEMES.map(({key,types})=>{
  const pool=(lo,hi)=>Object.values(g.Game.DEX).filter(p=>p.id>=lo&&p.id<=hi&&!p.legendary&&!p.mythical&&!p.unique&&!p.baby&&
    p.types.some(t=>types.includes(t))&&!(g.EVOLUTIONS[p.id]||[]).some(e=>e.to<=hi&&stats[e.to])).map(p=>p.id);
  const bst=id=>Object.values(stats[id].base).reduce((sum,x)=>sum+x,0);
  const wild=pool(1,maxDex);
  const guard=pool(...regions.find(r=>r.key==='sinnoh').dex).sort((a,b)=>bst(b)-bst(a)).slice(0,u.GUARD_POOL);
  return {key,types,wild,guard:guard.length?guard:wild};
});
const raidBosses=regions.flatMap(({key})=>g.Raids.pool(key).map(id=>{
  const node=g.Raids.buildRun({id,reg:key,date:'2026-12-20'}).at(-1);
  return {id,region:key,weather:node.weather,damage:node.weatherDamage,hp:node.hpPower,power:node.power};
}));
const wb=g.LegendZones.get(493);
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
  tower:{teamSize:c.TEAM_SIZE,margin:t.MARGIN,above:t.ABOVE,
    trainers:g.STORY.arenaClasses().map(row=>[g.STORY.CLASS_TYPES[row.sprite]??null,
      row.duo?(row.f?g.STORY.TRAINER_NAMES_F:g.STORY.TRAINER_NAMES).length:0]),
    bp:t.BP_FLOOR,bossBp:t.BP_BOSS,pool:towerPool,themeFloors:t.THEME_FLOORS,top:t.BOSS_TOP,over:t.RANKS.OVER_PT,size:t.SIZE,start:t.LEVEL_START,step:t.LEVEL_STEP,cap:t.LEVEL_MAX,curve:t.RANKS.CURVE,bossEvery:t.BOSS_EVERY,bossRank:t.RANKS.BOSS,bossLevel:t.BOSS_LEVEL},
  candy:{payout,pools:candyPools,reward:ca.STEP,size:ca.SIZE,curve:ca.CURVE,rankFrom:ca.RANK_FROM,every:ca.RANK_EVERY,over:ca.OVER_AFTER,camp:ca.CAMP},
  underground:{size:u.TEAM,starts:[1,...u.START_FLOORS],themes:ugThemes,extra:u.EXTRA_FIGHTS,start:u.LV0,step:u.STEP,guard:u.GUARD_EVERY,guardMult:u.GUARD_MULT,cap:u.FLOORS,camp:u.CAMP,ranks:u.FOE_RANKS,over:u.OVER},
  bloc:{bst:b.BST,spread:b.SPREAD,spreadX:b.SPREAD_X,moves:b.MOVES,moveNames:blocMoves,bossScale:b.BOSS_K,teamScale:b.TEAM_K,size:b.TEAM,bosses:b.BOSSES,
    steps:blocSteps(b.STEPS),weekend:blocSteps(b.MULTI.STEPS),hp:b.HP_K,hit:b.HIT_S,seconds:b.RIPOSTE_S,boss:b.BOSS_S,special:b.SPECIAL_S,bonus:b.SPECIAL_X,like:b.LIKE},
  world:{id:493,hp:wb.hp,power:wb.power,burst:wb.burst,exp:w.RUN_EXP,min:w.MIN_S,max:w.MAX_S,dps:w.DPS,size:w.TEAM,seconds:w.RUN_S,base:w.REF,minHp:w.MIN_HP,catch:w.CATCH,spread:w.SPREAD},
  raid:{bosses:raidBosses,aura:r.AURA,size:r.MINE,lent:r.LENT,legends:r.LEGENDS,level:r.LEVEL,allies:r.ALLIES,catch:r.CATCH,pity:r.PITY,bots:r.BOTS,exclude:[...r.NO_BOSS,...r.NO_SPECIAL],boss:r.BOSS}
};
// Unown letters are outside FORMS.LIST. Older builds credit only A for the Shiny Dex.
function shinyDexForms() {
  const forms = Object.fromEntries(g.FORMS.LIST.map(f => [f.id, f.base]));
  const { S } = g.Game;
  const saved = S.dex;
  try {
    for (const id of g.UNOWN.ids) {
      if (id === 201) continue;
      S.dex = { [id]: { shiny: 1 } };
      if (g.Game.shinyGot(201)) forms[id] = 201;
    }
  } finally {
    S.dex = saved;
  }
  return forms;
}

// The Box uses the same form families and shiny completion pools as the game.
write('box-rules',{
  build:meta.build,version:c.VERSION,
  pools:Object.fromEntries(regions.map(r=>[r.key,g.Game.shinyDexIds(r)])),
  regions:Object.fromEntries(dex.map(({id})=>[id,g.Game.shinyRegion(id)])),
  forms:shinyDexForms(),
  unique:dex.filter(({id})=>g.Game.DEX[id].unique).map(p=>p.id).sort((a,b)=>a-b),
  noShiny:dex.filter(({id})=>g.SPECIALS.noShiny(id)).map(p=>p.id).sort((a,b)=>a-b),
  singles:Object.fromEntries(dex.filter(p=>g.Game.singleOf(p.id)).map(({id})=>[id,g.Game.singleOf(id)])),
  taste:{max:c.TASTES.MAX,cap:c.TASTES.CAP,linear:c.TASTES.LIN,dislike:c.TASTES.DIS0,raised:c.TASTES.RAISED}
});
write('win-targets', { version:c.VERSION, build:meta.build, zones, gyms, ...modes });
write('win-rules', {
  ...identity,stats,moves,immunity,chapterRoutes,levelGap:c.LEVEL_GAP,enemyDamage:c.ENEMY_DAMAGE,shinyFoe:c.SHINY_STAT_BONUS,
  gymScale:c.GYM_HP_MULT,gymExp:c.GYM_TEAM_EXP,double:c.DOUBLE_CHANCE,triple:c.TRIPLE,hitOdds:c.MULTI_HIT_ODDS,
  statusFx:c.STATUS_FX,bossStatus:c.BOSS_STATUS,resist:c.STATUS_RESIST,eliteResist:c.ELITE.RESIST,
  thaw:c.THAW_CHANCE,fullPara:c.FULL_PARA_CHANCE,confusion:c.CONFUSION_SELF_HIT,
  rounds:c.MAX_ROUNDS,stall:c.STALL_ROUNDS,rage:c.LEGEND_ZONE.RAGE,rageTeam:c.LEGEND_ZONE.RAGE_TEAM,burst:c.LEGEND_ZONE.BURST,chart:raw('types').typeChart, weather:Object.fromEntries(Object.entries(c.WEATHER.TYPES).map(([key, x]) => [key, x.damage || {}])),
  crit:c.CRIT_CHANCE, critMult:c.CRIT_MULT, levelScale:c.HP_LEVEL_SCALE, maxHpScale:c.HP_LEVEL_MAX,
  hpBoost:c.HP_BOOST, gymDamage:c.GYM_DAMAGE,  perAlly:c.ENEMY_HP_PER_ALLY,
  statusChance:c.STATUS_MOVE_CHANCE, night:c.NIGHT_DAMAGE, elite:c.ELITE.BASE, hurt:c.ELITE.HURT,
  counter:c.LEGEND_ZONE.COUNTER,
  aura:c.LEGEND_ZONE.AURA,rank:c.UNDERGROUND.RANK_STAT, over:c.ELITE.OVER, maxRank:c.UNDERGROUND.RANK_MAX,
  size:c.TEAM_SIZE, cap:c.MAX_LEVEL, dotTurns:c.BOSS_STATUS.DOT_TURNS, bossHurt:c.BOSS_STATUS.HURT
});
console.log({zones:zones.length, gyms:gyms.length, species:dex.length, version:c.VERSION, first:gyms[0]});
