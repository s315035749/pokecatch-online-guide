import assert from 'node:assert/strict';
import {createEngine} from '../../sim/core/engine.mjs';
import {tasteSteps} from './elite-frontier.mjs';
import {buildShinyDexReqs} from './shiny-dex-helper.mjs';

// Only a real public roaming location can admit a roaming capture.
// This check never changes the game's map, encounter list or ownership state.
export function unavailableRoam(jobs,g){
  const list=g.Roaming.update();
  assert(Array.isArray(list));
  const blocked=[];
  for(const {key,mode,spec} of jobs){
    if(mode!=='normal'||spec.kind!=='roam')continue;
    const {region,foeId}=spec;
    const unlocked=g.STORY.regionUnlocked(region,g.Adventure.state);
    const listed=list.some(r=>r.id===foeId&&Number.isInteger(r.ch));
    if(!unlocked||!listed)blocked.push({key,region,reason:unlocked?'ROAMING_NOT_LISTED':'ROAMING_CLOSED'});
  }
  return blocked;
}
export async function checkRoam(h,patch){
  const eng=await createEngine({autoUpdate:false,indexStoryForSimulation:true});
  const {g}=eng;
  g.Game.load();
  assert.equal(eng.manifest.build,h.manifest.build);
  const route=patch.jobs.find(j=>j.key==='shiny-73821');
  const {team:{ids,builds},metas}=patch.routes[route.key];
  const steps=tasteSteps(g.TASTES);
  const team=ids.map((id,i)=>{
    const b=builds[i],m=metas[i],s=steps[b.t];
    const taste=b.t?{h:m.dump,up:{[m.mainOff]:s.n},sw:{},n:s.k}:undefined;
    return {id,reg:g.LegendZones.get(382).region,level:100,rank:b.r,shiny:!!b.s,taste};
  });
  const shinyDex=Object.fromEntries(Object.entries(buildShinyDexReqs(metas,builds)??{}).map(([r,v])=>[r,v/10]));
  const env={time:route.spec.time,weather:'clear',allowCapture:true,shinyDex};
  const chapter=await eng.runOnce({mode:'chapter',target:g.STORY.CHAPTERS.length,team,env},8960031,false);
  assert(chapter.cleared,'Prerequisite chapter: '+chapter.failReason);
  return unavailableRoam(h.jobs,g);
}
