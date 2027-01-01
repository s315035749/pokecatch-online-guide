// Build reference values offline; the published site only reads the resulting JSON.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createEngine} from '../../sim/core/engine.mjs';
import {battlePaths,battleSource,validateReferenceInputs,checkGymTrace} from './win-battle-source.mjs';
import {pinBattleClock} from './win-battle-rules.mjs';
import {referenceCases,runsPerCase} from './win-battle-tables.mjs';
const {cacheDir,outDir}=battlePaths();
const identity=battleSource(cacheDir);
const read=name=>JSON.parse(readFileSync(join(outDir,name+'.json')));
const targets=read('win-targets'),rules=read('win-rules');
validateReferenceInputs(identity,targets,rules,read('box-rules'));
const engine=await createEngine({cacheDir,autoUpdate:false,indexStoryForSimulation:false});
if(engine.g.CONFIG.VERSION!==identity.version)throw Error('Battle configuration version mismatch');
const env={time:pinBattleClock(engine.g),bossOnly:true,daytime:'day',weather:'clear',allowXp:false,maxSteps:500};
const hp={};
for(const gym of targets.gyms){
  const {id}=gym;
  const r=await engine.simulate({mode:'chapter',target:id,team:[{id:7,level:100}],runs:1,seed:2026,trace:true,env});
  if(r.gameVersion!==targets.version || r.build!==targets.build) throw Error('Version mismatch');
  const first=r.sampleTrace.find(line=>line.includes('(gym')) || '';
  const values=[...first.matchAll(/HP (\d+)/g)].map(m=>Number(m[1]));
  checkGymTrace(gym,rules,values);
  hp[id]=values;
}
const samples=[];
for(const [mode,target,ids,level,tier,rank] of referenceCases){
  const team=ids.map(id=>({id,level,rank,shiny:!!rank,taste:''}));
  const req={mode:mode==='gym'?'chapter':'zone',target,elite:tier,team,runs:runsPerCase,seed:2026,zoneAttempt:true,env};
  const r=await engine.simulate(req);
  if(r.runs!==runsPerCase||r.failHotspots.some(f=>/timeout|maxSteps|limit|zoneShut|zoneExit|noTeam/i.test(f.where))) throw Error('Incomplete sample');
  samples.push({mode,target,team,tier,dex:0,night:false,seed:req.seed,runs:r.runs,wins:r.wins,turns:r.avgTurns});
}
console.log('Gyms',Object.keys(hp).length,'samples',samples.map(s=>s.wins));
writeFileSync(join(outDir,'win-reference.json'),JSON.stringify({...identity,hp,samples})+'\n');
