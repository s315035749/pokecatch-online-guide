import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { context, readData, pool, signature, seeds } from './raid-repeat.mjs';
import { replayZoneTrials } from './prune-worker.mjs';
const [dir, id='73821']=process.argv.slice(2);
const foeId=Number(id), {engine,spec,cfg,legal}=await context(foeId);
const data=readData(), boss=data.bosses.find(b=>b.foeId===foeId);
const old=boss.capture ?? boss.elites[1];
assert(!old.repeat || old.repeat.build!==cfg.build,'Use the original baseline checkpoint for a rerun');
const rows=[...old.top10,...old.squads.flatMap(s=>s.variants.map(v=>({...v,ids:v.orderIds??s.ids})))];
const unique=[...new Map(rows.map(x=>[signature(x),x])).values()];
const reference=old.top10.at(-1), testSeeds=seeds(1000,12);
const {request,results}=await replayZoneTrials(spec,1,reference.ids,reference.monBuilds,testSeeds);
let victories=0;
for(const [i,s] of testSeeds.entries()) {
  const v=await engine.runOnce(request,s,false);
  assert.equal(v.meter.won,results[i].cleared,`meter mismatch ${i}`);
  victories+=Number(v.meter.won);
}
assert(victories>0);
console.log('engine-check',cfg.build,victories,'/',testSeeds.length,'old builds',unique.length);
fs.mkdirSync(dir,{recursive:true});
const tasks=unique.filter(x=>legal(x.ids,x.monBuilds)).map((row,i)=>({row,foeId,start:100000+i*12000,n:signature(row)===signature(old.top10[0])?10000:500}));
const res=await pool(tasks);
const report={foeId,build:cfg.build,oldBuild:old.repeat?.build??data.build,old,excluded:unique.length-res.length,measurements:res};
fs.writeFileSync(path.join(dir,'baseline.json'),JSON.stringify(report),{flag:'wx'});
console.log('baseline',res.map((v,i)=>[tasks[i].row.winRate,v.costScore,v.evidence.wins,v.evidence.n,v.winRate]));
