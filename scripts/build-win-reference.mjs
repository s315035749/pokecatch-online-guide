// Build reference values offline; the published site only reads the resulting JSON.
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import { createEngine } from '../../sim/core/engine.mjs';
import {battleSource} from './win-battle-source.mjs';
import {pinBattleClock} from './win-battle-rules.mjs';
const cache=new URL('../../cache/',import.meta.url);
const cacheDir=fileURLToPath(cache);
const identity=battleSource(cacheDir);
const engine=await createEngine({cacheDir,autoUpdate:false,indexStoryForSimulation:false});
if(engine.g.CONFIG.VERSION!==identity.version)throw Error('Battle configuration version mismatch');
const dir=new URL('../docs/.vitepress/data/',import.meta.url);
const targets=JSON.parse(readFileSync(new URL('win-targets.json',dir)));
const rules=JSON.parse(readFileSync(new URL('win-rules.json',dir)));
for(const table of [targets,rules]){
  if(table.version!==identity.version||table.build!==identity.build||table.sha256!==identity.sha256)
    throw Error('Win reference input mismatch. Run build-win-rate first with the same engine.');
}
const env={time:pinBattleClock(engine.g),bossOnly:true,daytime:'day',weather:'clear',allowXp:false,maxSteps:500};
const hp={};
for(const {id,team} of targets.gyms){
  const r=await engine.simulate({mode:'chapter',target:id,team:[{id:7,level:100}],runs:1,seed:2026,trace:true,env});
  if(r.gameVersion!==targets.version || r.build!==targets.build) throw Error('Version mismatch');
  const first=r.sampleTrace.find(line=>line.includes('(gym')) || '';
  const values=[...first.matchAll(/HP (\d+)/g)].map(m=>Number(m[1]));
  if(values.length===team.length && values.every(v=>v>0)) hp[id]=values;
  else throw Error('Unexpected gym HP in chapter '+id);
}
const samples=[];
for(const [mode,target,ids,level,tier,rank] of [
  ['gym',1,[7,1],16,0,0],['gym',1,[7],16,0,0],['gym',1,[7,1,4],16,0,0],
  ['zone',150,[248,212,94],100,1,3],['zone',150,[248,212,94],100,0,0],['zone',150,[248,94,212,47,442,130],100,0,0]
]){
  const team=ids.map(id=>({id,level,rank,shiny:!!rank,taste:''}));
  const req={mode:mode==='gym'?'chapter':'zone',target,elite:tier,team,runs:100,seed:2026,zoneAttempt:true,env};
  const r=await engine.simulate(req);
  if(r.failHotspots.some(f=>/timeout|maxSteps|limit|zoneShut|zoneExit|noTeam/i.test(f.where))) throw Error('Incomplete sample');
  samples.push({mode,target,team,tier,dex:0,night:false,seed:req.seed,runs:r.runs,wins:r.wins,turns:r.avgTurns});
}
console.log('Gyms',Object.keys(hp).length,'samples',samples.map(s=>s.wins));
writeFileSync(new URL('win-reference.json',dir),JSON.stringify({...identity,hp,samples})+'\n');
