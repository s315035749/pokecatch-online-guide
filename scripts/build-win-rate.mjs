// Run after syncing data. Only numeric battle data and localized labels go to Pages.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {combatRules,pinBattleClock,boxRules} from './win-battle-rules.mjs';
import {createEngine} from '../../sim/core/engine.mjs';
import {battlePaths,battleSource,validatedConfig,chapterArchive} from './win-battle-source.mjs';
import {storyTables,scheduledTables,routesPerChapter} from './win-battle-tables.mjs';

const {cacheDir,dataDir,siteDir,outDir}=battlePaths();
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json'),'utf8'));
const raw=name=>read(join(dataDir,'raw'),name);
const write=(name,data)=>writeFileSync(join(outDir,name+'.json'),JSON.stringify(data)+'\n');
const identity=battleSource(cacheDir);
const archive=process.env.WIN_CHAPTER_ARCHIVE
  ?chapterArchive(identity,JSON.parse(readFileSync(process.env.WIN_CHAPTER_ARCHIVE,'utf8'))):null;
const engine=await createEngine({cacheDir,autoUpdate:false,indexStoryForSimulation:false});
const {g}=engine;
const dex=raw('pokedex');
const c=validatedConfig(g,identity,engine.manifest,{
  extracted:raw('config'),dex,index:read(siteDir,'pokemon-index'),
  rawMeta:read(dataDir,'meta'),meta:read(siteDir,'meta')
});
const time=pinBattleClock(g);
g.Game.load();
const zh=raw('i18n_zh_hans').dict,en=read(siteDir,'en-dict');
const combat=combatRules(g,identity);
const story=raw('story');
const tables=storyTables(g,c,combat.stats,story,raw('events_and_raids').eventLegends,zh,en);
const {gyms,regions}=tables;
// Sample actual generated nodes with all preceding badges. Only the encounter
// sequence and opponent numbers leave the offline engine.
const chapters=[],chapterRoutes={};
let nodeCalls=0;
for(const [i,ch] of story.CHAPTERS.entries()){
  const id=i+1,name=zh[ch.name]||ch.name, routes=[];
  const env={time,weather:'clear',daytime:'day',allowXp:false,maxSteps:1};
  await engine.runOnce({mode:'chapter',target:id,team:[{id:7,level:100}],env},2026+i,false);
  for(let sample=0;sample<(archive?1:routesPerChapter);sample++){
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
      nodeCalls++;
      g.Adventure.step();
      const battle=adv.battle;
      if(!battle)continue;
      const kind=battle.kind;
      const conditions={
        night:combat.battle.scopedNight&&node.night?true:undefined,
        weather:node.weather||undefined,damage:node.weatherDamage
      };
      route.push([kind,heal?1:0,battle.gym?.power??battle.power??1,
        battle.enemies.map(m=>[m.id,m.level,m.hp,...(m.shiny?[1]:[])]),
        ...(conditions.night||conditions.weather||conditions.damage?[conditions]:[])]);
      heal=false;
    }
    if(!route.length)throw Error('No encounters in chapter '+id);
    routes.push(route);
  }
  if(archive){
    // Fresh control at the identical seed in every chapter. Refuse stale
    // samples on drift, including weather, healing stops and enemy HP.
    if(JSON.stringify(routes[0])!==JSON.stringify(archive.routes[id][0]))
      throw Error('Chapter control differs from archive: '+id);
    routes.push(...archive.routes[id].slice(archive.source.firstIndex));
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
const {zones,...modes}=scheduledTables(g,c,combat.stats,tables,chapters,en);
write('box-rules',boxRules(g,identity,regions));
write('win-targets', { ...identity, zones, gyms, ...modes });
write('win-rules', {
  ...identity,...combat,chapterRoutes,...(archive&&{chapterArchive:archive.source})
});
console.log({zones:zones.length, gyms:gyms.length, species:dex.length, version:c.VERSION, first:gyms[0],initializations:chapters.length,routes:chapters.length*routesPerChapter,nodeCalls});
