import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {inventory,store} from './solve-elite-dex-101.mjs';
import {review} from './review-elite-dex-101.mjs';
import {read,digest} from './solve-capture-union.mjs';
import {withDexRelease,selectionRule} from '../shared/capture-dex-101.mjs';
import {compareMeasured} from '../shared/minimum-dex.mjs';


const output=fileURLToPath(new URL('../docs/.vitepress/data/capture-dex-101.json',import.meta.url));
export function pack(base,report) {
  assert.equal(report.version,'1.0.1');assert.equal(report.mode,'all');assert.equal(report.full,true);
  assert.equal(report.source,digest(base));assert.equal(report.processed,4105);
  assert.equal(report.activeEncounters,80);assert.equal(report.examinedTeams,2197);
  const additions=report.additions.map(({key,compKey,rows})=>({key,compKey,rows}));
  assert.equal(additions.length,report.teamsWithOptions);
  assert.equal(report.selection,selectionRule);
  const payload={selection:selectionRule,sizes:report.sizes,version:report.version,build:base.build,baseRevision:base.revision,raidRevision:base.fixedRaids.revision,
    roamRevision:base.roaming.revision,source:report.source,proof:report.proof,revision:report.revision,full:true,additions};
  const result=withDexRelease(base,payload);assert.notEqual(result,base,'Supplement did not pass validation');
  const entries=new Map(additions.map(a=>[a.key+'/'+a.compKey,a.rows]));
  let retained=0;
  for(const mode of ['normal','shiny'])for(const [id,b] of Object.entries(base[mode])){
    const next=result[mode][id];assert.equal(next.squads.length,b.squads.length);
    for(const [i,s] of b.squads.entries()){
      const t=next.squads[i];assert.equal(s.compKey,t.compKey);
      const fresh=entries.get(b.union.key+'/'+s.compKey)??[];
      const pool=[...s.variants,...fresh];
      const isPlain=v=>v.monBuilds.every(m=>!m.s);
      const plain=pool.filter(isPlain),rows=t.variants;
      assert(rows.length>0);
      if(plain.length){assert.equal(rows.length,plain.length);assert(rows.every(isPlain));}
      else {
        assert.equal(rows.length,1,'Higher bonus survived '+b.union.key+'/'+s.compKey);
        for(const v of pool)assert(!(compareMeasured(v,rows[0],report.sizes)<0),'Missing lower tier');
      }
      for(const row of rows){
        if(row.dexCheck)retained++;
        const strip=({variantIdx,...other})=>other;
        assert(pool.some(v=>digest(strip(v))===digest(strip(row))),'Unmeasured configuration');
      }
      assert.equal(t.maxWinRate,Math.max(...rows.map(v=>v.winRate)));
      assert.equal(t.minCostScore,Math.min(...rows.map(v=>v.costScore)));
    }
  }
  assert.equal(retained,report.choices);assert.equal(digest(base),report.source);
  return payload;
}
export async function publish(mode){
  assert(['--write','--check'].includes(mode));
  const {data,revision,runDir}=await inventory();
  const pipeline=read(path.join(runDir,'pipeline.json'));
  assert.equal(pipeline.stage,'complete');assert.equal(pipeline.revision,revision);
  assert.deepEqual(pipeline.completed.map(s=>s.stage),['pilot','coverage','all','check']);
  const check=read(path.join(runDir,'check.json'));
  assert(check.complete&&check.processed===4105&&check.revision===revision);
  const reviewed=await review('all');assert.equal(reviewed.revision,revision);
  const report=read(path.join(runDir,'review-all.json'));
  assert.equal(reviewed.proof,report.proof);assert.equal(report.proof,pipeline.completed[2].reviewStats.proof);
  const release=pack(data,report);
  if(mode==='--write')store(output,release);
  assert.equal(digest(read(output)),digest(release));
  console.log('v'+release.version,reviewed.choices,'new builds',reviewed.teamsWithLowerMinimum,'lower team minima');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await publish(process.argv[2]);
