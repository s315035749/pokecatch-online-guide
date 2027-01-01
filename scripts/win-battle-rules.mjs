// A 0.6.342 clock can retain the VM's startup time after a backwards jump.
// Both offline generators use one instant for tides, wild rolls and rotating forms.
export function pinBattleClock(g,time='2026-12-20T12:00:00+08:00'){
  const ms=Date.parse(time);
  g.Clock.now=()=>ms;
  if(g.Clock.steady)g.Clock.steady=g.Clock.now;
  g.Game.setClock(ms);
  if(g.Game.time()!==ms)throw Error('Battle reference clock mismatch');
  return time;
}

// RAGE_TEAM also exists on builds that scale by the initial roster.
export function usesActiveRage(identity){
  if(identity?.version==='0.6.41')return identity.build==='8d943327fc'&&
    identity.sha256==='b24eef46296f786b553799317c35bab96ca95d9cb3f69efde312d363ecf2bde9';
  return identity?.version==='0.6.401'&&identity.build==='facbf5cb7b'&&
    identity.sha256==='95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336';
}

// Extract numbers from the same verified engine as the encounter tables.
export function combatRules(g,identity){
  const c=g.CONFIG,dex=Object.values(g.Game.DEX);
  const stats = Object.fromEntries(dex.map(p => [p.id, {
    base:p.stats,types:p.types,learn:g.Game.DEX[p.id].learnAll.map(([level,key])=>[level,key])
  }]));
  const moves = Object.fromEntries(Object.entries(g.MOVES).map(([key,m])=>{
    const power=g.Game.movePower(key), effect=g.STATUS.MOVES[key];
    const hits=c.MULTI_HIT[key];
    const accuracy=g.Game.moveAcc(key);
    return [key,{type:m.type,cat:m.cat,power,accuracy:accuracy/100,
      ...(c.POWER_HP?{accuracyPct:accuracy}:{}),
      hits,perHit:hits?m.power:undefined,blacklisted:c.MOVE_BLACKLIST.includes(key)||undefined,
      effect:effect?.[0],chance:effect?Math.min(!power&&m.acc?m.acc:effect[1],g.STATUS.capOf(key))/100:undefined}];
  }));
  const immunity=Object.fromEntries(['burn','freeze','paralysis','sleep','poison','confusion'].map(status=>[
    status,dex.filter(p=>!g.STATUS.canGet({id:p.id},status)).map(p=>p.id)
  ]));
  return {
    // 0.6.32 and 0.6.33 use the host sort. Keep old generated files
    // readable as historical snapshots with their legacy approximations.
    battle:{scopedNight:typeof g.WEATHER.nightHere==='function',
      ...(usesActiveRage(identity)?{activeRage:true}:{}),
      jointSwitch:['0.6.33','0.6.332','0.6.341','0.6.342','0.6.40','0.6.401','0.6.41'].includes(c.VERSION),trainerChance:c.COINS.trainerChance},
    signature:c.SIGNATURE_POWER,
    // The mean is for the game's auto-team heuristic only, never a live hit.
    ...(c.POWER_HP?{
      powerHp:c.POWER_HP,powerIf:c.POWER_IF,powerHpMean:c.POWER_HP_MEAN,
      arceus:{ids:dex.filter(p=>g.Game.isArceus(p.id)).map(p=>p.id),
        perForm:c.ARCEUS_FORM_STAT,all:c.ARCEUS_ALL_STAT},
      chromaStat:c.ELITE.CHROMA.STAT
    }:{}),
    stats,moves,immunity,levelGap:c.LEVEL_GAP,enemyDamage:c.ENEMY_DAMAGE,shinyFoe:c.SHINY_STAT_BONUS,
    gymScale:c.GYM_HP_MULT,gymExp:c.GYM_TEAM_EXP,double:c.DOUBLE_CHANCE,triple:c.TRIPLE,hitOdds:c.MULTI_HIT_ODDS,
    statusFx:c.STATUS_FX,bossStatus:c.BOSS_STATUS,resist:c.STATUS_RESIST,eliteResist:c.ELITE.RESIST,
    thaw:c.THAW_CHANCE,fullPara:c.FULL_PARA_CHANCE,confusion:c.CONFUSION_SELF_HIT,
    rounds:c.MAX_ROUNDS,stall:c.STALL_ROUNDS,rage:c.LEGEND_ZONE.RAGE,rageTeam:c.LEGEND_ZONE.RAGE_TEAM,burst:c.LEGEND_ZONE.BURST,chart:g.TYPE_CHART, weather:Object.fromEntries(Object.entries(c.WEATHER.TYPES).map(([key, x]) => [key, x.damage || {}])),
    crit:c.CRIT_CHANCE, critMult:c.CRIT_MULT, levelScale:c.HP_LEVEL_SCALE, maxHpScale:c.HP_LEVEL_MAX,
    hpBoost:c.HP_BOOST, gymDamage:c.GYM_DAMAGE,  perAlly:c.ENEMY_HP_PER_ALLY,
    statusChance:c.STATUS_MOVE_CHANCE, night:c.NIGHT_DAMAGE, elite:c.ELITE.BASE, hurt:c.ELITE.HURT,
    counter:c.LEGEND_ZONE.COUNTER,
    aura:c.LEGEND_ZONE.AURA,rank:c.UNDERGROUND.RANK_STAT, over:c.ELITE.OVER, maxRank:c.UNDERGROUND.RANK_MAX,
    size:c.TEAM_SIZE, cap:c.MAX_LEVEL, dotTurns:c.BOSS_STATUS.DOT_TURNS, bossHurt:c.BOSS_STATUS.HURT
  };
}

export function zoneRules(g,stats){
  const c=g.CONFIG,legends=g.LegendZones;
  const extraZones = [...legends.ROAM_ZONES,...legends.MEGA_ZONES].map(z=>({
    id:z.id, region:z.region, level:z.level||100, weather:z.weather || 'clear', mega:!!z.mega, roam:!!z.roam,
    power:z.power??c.LEGEND_ZONE.ROAM_POWER,hp:z.hp??c.LEGEND_ZONE.ROAM_HP, eliteId:z.id,burst:z.burst,counter:z.counter,adj:legends.ELITE_ADJ[z.id]
  }));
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
    const node=legends.get(z.id);
    if(g.CONFIG.POWER_HP&&node.forms){
      z.forms=Object.fromEntries(node.forms.map(id=>[id,{
        ...legends.knobs(z.id,id),
        tiers:c.ELITE.TIERS.map(n=>legends.eliteKnobs(z.id,id,n,0)),
        chroma:legends.eliteKnobs(z.id,id,5,2)
      }]));
    }
    z.damage=node.weatherDamage;
    z.night=!!(node.night||node.when==='night'||node.moon);
    if(!node.chromaOf){
      z.tiers=c.ELITE.TIERS.map(n=>g.LegendZones.eliteKnobs(z.id,z.eliteId,n,0));
      z.chroma=g.LegendZones.eliteKnobs(z.id,z.eliteId,5,2);
    }else if(c.VERSION==='0.6.41'){
      // A drive uses the parent's stage unlock, but can override its shiny power.
      // There is no corresponding Elite I–V series for these zones.
      z.chroma=legends.eliteKnobs(z.id,z.id,5,2);
    }
  }
  const shinyTargets=allZones.filter(z=>z.chroma).map(z=>z.id);
  return {zones,extraZones,shinyTargets};
}

export function undergroundRules(g,stats){
  const u=g.CONFIG.UNDERGROUND,regions=g.STORY.REGIONS,maxDex=g.Tower.maxDex();
  const ugThemes=u.THEMES.map(({key,types})=>{
    const pool=(lo,hi)=>Object.values(g.Game.DEX).filter(p=>p.id>=lo&&p.id<=hi&&!p.legendary&&!p.mythical&&!p.unique&&!p.baby&&
      p.types.some(t=>types.includes(t))&&!(g.EVOLUTIONS[p.id]||[]).some(e=>e.to<=hi&&stats[e.to])).map(p=>p.id);
    const bst=id=>Object.values(stats[id].base).reduce((sum,x)=>sum+x,0);
    const wild=pool(1,maxDex);
    const guard=pool(...regions.find(r=>r.key==='sinnoh').dex).sort((a,b)=>bst(b)-bst(a)).slice(0,u.GUARD_POOL);
    return {key,types,wild,guard:guard.length?guard:wild};
  });
  const timing={stepMs:u.STEP_MS,floorExtra:u.FLOOR_EXTRA,wallMs:u.WALL_MS,wallFrom:u.WALL_FROM,
    slow:u.WALL_SLOW,deep:u.WALL_DEEP};
  const l=u.LOOT;
  const loot={base:u.LOOT_MULT,startBonus:u.START_BONUS,bands:l.BANDS,fight:l.FIGHT,money:l.MONEY,
    shards:l.SHARDS,guardShards:l.GUARD_SHARDS,guardMult:l.GUARD_MULT,wallRolls:l.WALL_ROLLS,
    guardRolls:l.GUARD_ROLLS,plateTheme:l.PLATE_THEME,
    ...(l.PAST?{past:l.PAST,fossilAfter:l.FOSSIL_AFTER}:{}),
    items:l.ITEMS.map(({id,kind,guard,tier,w,g})=>({id,kind,guard,tier,w,g}))};
  return {size:u.TEAM,starts:[1,...u.START_FLOORS],themes:ugThemes,extra:u.EXTRA_FIGHTS,start:u.LV0,step:u.STEP,guard:u.GUARD_EVERY,guardMult:u.GUARD_MULT,cap:u.FLOORS,camp:u.CAMP,ranks:u.FOE_RANKS,over:u.OVER,timing,loot};
}

// Extract all fixed encounter schedules without stepping an Adventure.
export function scheduleRules(g,stats){
  const c=g.CONFIG,t=c.TOWER,w=c.WORLDBOSS,types=g.Tower.TYPES;
  const maxDex=g.Tower.maxDex(),wb=g.LegendZones.get(493);
  const tower={shiny:t.SHINY,teamSize:c.TEAM_SIZE,margin:t.MARGIN,above:t.ABOVE,
    trainers:g.STORY.arenaClasses().map(row=>[g.STORY.CLASS_TYPES[row.sprite]??null,
      row.duo?(row.f?g.STORY.TRAINER_NAMES_F:g.STORY.TRAINER_NAMES).length:0]),
    bp:t.BP_FLOOR,bossBp:t.BP_BOSS,pool:g.Tower.poolOf(types).map(p=>p.id),
    themeFloors:t.THEME_FLOORS,top:t.BOSS_TOP,over:t.RANKS.OVER_PT,size:t.SIZE,start:t.LEVEL_START,
    step:t.LEVEL_STEP,cap:t.LEVEL_MAX,curve:t.RANKS.CURVE,bossEvery:t.BOSS_EVERY,
    bossRank:t.RANKS.BOSS,bossLevel:t.BOSS_LEVEL};
  const world={typeBonus:w.TYPE_BONUS,id:493,hp:wb.hp,power:wb.power,burst:wb.burst,exp:w.RUN_EXP,
    min:w.MIN_S,max:w.MAX_S,dps:w.DPS,size:w.TEAM,seconds:w.RUN_S,base:w.REF,minHp:w.MIN_HP,catch:w.CATCH,spread:w.SPREAD};
  const candyPools=Object.fromEntries(types.map(type=>[type,g.CandyRun.poolOf(type,maxDex).map(m=>m.id)]));
  return {tower,world,candyPools,types,underground:undergroundRules(g,stats)};
}

export function boxRules(g,identity,regions){
  const c=g.CONFIG,dex=Object.values(g.Game.DEX);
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
  return {
    build:identity.build,version:c.VERSION,
    ...(c.POWER_HP?{sha256:identity.sha256}:{}),
    pools:Object.fromEntries(regions.map(r=>[r.key,g.Game.shinyDexIds(r)])),
    regions:Object.fromEntries(dex.map(({id})=>[id,g.Game.shinyRegion(id)])),
    forms:shinyDexForms(),
    unique:dex.filter(({id})=>g.Game.DEX[id].unique).map(p=>p.id).sort((a,b)=>a-b),
    noShiny:dex.filter(({id})=>g.SPECIALS.noShiny(id)).map(p=>p.id).sort((a,b)=>a-b),
    singles:Object.fromEntries(dex.filter(p=>g.Game.singleOf(p.id)).map(({id})=>[id,g.Game.singleOf(id)])),
    taste:{max:c.TASTES.MAX,cap:c.TASTES.CAP,linear:c.TASTES.LIN,dislike:c.TASTES.DIS0,raised:c.TASTES.RAISED}
  };
}
