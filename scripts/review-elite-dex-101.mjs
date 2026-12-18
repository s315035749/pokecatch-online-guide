import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {inventory,select,validate,store} from './solve-elite-dex-101.mjs';
import {read,digest} from './solve-capture-union.mjs';
import {version,policy,statsOf,stepsOf,code,captureMetrics,qualifies,firstSeed,summarize} from './elite-dex-101.mjs';
import {prepareLegendCandidates,finalizeEntry} from './prune-worker.mjs';

const signature = row => statsOf(row.orderIds,row.monBuilds)+'/'+code(stepsOf(row.monBuilds));
import {compareMeasured} from '../shared/minimum-dex.mjs';
import {minimumForRoster,selectionRule} from '../shared/capture-dex-101.mjs';

// The release contains only winners over the archived roster, regardless of training.
export function selectMinimum(squad,list,sizes) {
  const distinct=new Map();
  for(const row of list){
    const key=signature(row),prev=distinct.get(key);
    if(prev){
      const strip=({dexCheck,...v})=>[v,dexCheck.wins,dexCheck.trials,dexCheck.need];
      assert.deepEqual(strip(row),strip(prev),'Conflicting results for the same ordered build');
      if(prev.dexCheck.sourceCost<=row.dexCheck.sourceCost)continue;
    }
    distinct.set(key,row);
  }
  const visible=minimumForRoster(squad,[...squad.variants,...distinct.values()],sizes);
  return visible.filter(v=>!squad.variants.includes(v)).sort((a,b)=>compareMeasured(a,b,sizes));
}
export function auditRecord(task,record) {
  validate(task,record);
  const rules=prepareLegendCandidates({spec:task.job.spec}),metas=rules.metasFor(task.ids);
  const probes=new Map(record.probes.map(p=>[code(p.steps),p]));
  assert.equal(probes.size,record.stats.screened);
  for(const row of record.rows){
    const check=row.dexCheck;
    assert.equal(check.sourceIdx,task.source.variantIdx);
    assert.equal(check.sourceCost,task.source.costScore);
    assert.equal(check.trials,policy.confirm);
    assert(qualifies(row.winRate,check.wins));
    const p=probes.get(code(stepsOf(row.monBuilds)));
    const builds=task.source.monBuilds.map((b,i)=>({s:p.steps[i]>0,sd:p.steps[i],r:b.r,t:b.t}));
    const entry=finalizeEntry(task.ids,metas,builds,summarize(p.primary,100));
    for(const k of ['monBuilds','rankMaterials','costScore','costSummary','tierKey','axisCode','shinyDexReqs'])assert.deepEqual(row[k],entry[k]);
    assert.equal(row.isZeroShiny,builds.every(b=>!b.s));
    assert.equal(row.isZeroRank,builds.every(b=>!b.r));
    assert.equal(row.isZeroTaste,builds.every(b=>!b.t));
    assert.deepEqual(row.sources,['special']);
    if(task.job.mode==='shiny')assert.deepEqual(row.capture,captureMetrics(row.winRate/100,row.avgSteps,task.chance,task.actionMs));
    else assert.equal(row.capture,undefined);
  }
}
export async function review(mode){
  assert(['pilot','coverage','all'].includes(mode));
  const state=await inventory(),{runDir,revision,summary}=state;
  const tasks=select(state.tasks,mode), receipt=read(path.join(runDir,mode+'.json'));
  assert.equal(receipt.revision,revision);assert.equal(receipt.mode,mode);assert.equal(receipt.complete,true);
  assert.equal(receipt.requested,tasks.length);assert.equal(receipt.processed,tasks.length);
  assert.deepEqual(receipt.rows.map(r=>r.id).sort(),tasks.map(t=>t.id).sort());
  const groups=new Map(), sampleKeys=new Set(),hashes=[],totals={screened:0,finals:0,confirmed:0,accepted:0,battles:0};
  for(const task of tasks){
    const r=read(path.join(runDir,task.id+'.json'));
    assert.equal(r.revision,revision);assert.equal(r.input,digest(task));assert.equal(r.hash,digest(r.result));
    auditRecord(task,r.result);hashes.push([task.id,r.hash]);
    for(const k of ['screened','finals','confirmed','battles'])totals[k]+=r.result.stats[k];
    totals.accepted+=r.result.rows.length;
    sampleKeys.add(task.job.key);
    const key=task.job.key+'/'+task.compKey;
    if(!groups.has(key))groups.set(key,{key:task.job.key,compKey:task.compKey,rank:task.rank,seed:firstSeed(task.job.spec),list:[]});
    groups.get(key).list.push(...r.result.rows);
  }
  for(const k of ['battles','confirmed','accepted'])assert.equal(totals[k],receipt[k]);
  if(mode!=='pilot')assert.equal(sampleKeys.size,summary.active);
  if(mode==='all'){
    assert.equal(tasks.length,summary.variants);assert.equal(groups.size,summary.teams);
    assert.deepEqual([...sampleKeys].sort(),state.coverage.filter(b=>b.variants).map(b=>b.key).sort());
  }
  const additions=[];
  for(const {list,...g} of groups.values()){

    const [mode,id]=g.key.split('-');const squad=state.data[mode][id].squads.find(s=>s.compKey===g.compKey);
    const rows=selectMinimum(squad,list,state.manifest.sizes);if(!rows.length)continue;
    const oldMin=Math.min(...squad.variants.map(v=>v.costScore));
    for(const row of rows){const src=squad.variants.find(v=>v.variantIdx===row.dexCheck.sourceIdx);assert(src);assert.deepEqual(row.orderIds,src.orderIds??squad.ids);assert(row.costScore<src.costScore);}
    additions.push({...g,oldMin,rows});
  }
  const regression=additions.find(g=>g.key==='shiny-73831'&&g.rank===3);
  assert(regression?.rows.some(v=>v.dexCheck.wins===836&&v.dexCheck.saved===28&&v.costScore===373737));
  assert.equal(regression.rows.length,1);assert.deepEqual(regression.rows[0].shinyDexReqs,{johto:20,hoenn:50});
  const sample=additions.find(g=>g.key==='shiny-73831'&&g.rank===4);
  assert(sample?.rows.some(v=>v.dexCheck.wins===847&&v.dexCheck.saved===9));
  const overview={version,mode,selection:selectionRule,sizes:state.manifest.sizes,full:mode==='all',revision,source:state.manifest.source,proof:digest(hashes),processed:tasks.length,activeEncounters:sampleKeys.size,examinedTeams:groups.size,...totals,
    teamsWithOptions:additions.length,teamsWithLowerMinimum:additions.filter(g=>g.rows.some(v=>v.costScore<g.oldMin)).length,choices:additions.reduce((n,g)=>n+g.rows.length,0)};
  const file=path.join(runDir,'review-'+mode+'.json');
  store(file,{...overview,additions});assert.equal(digest(read(file)),digest({...overview,additions}));
  console.log(JSON.stringify(overview));console.log('Groudon #3',JSON.stringify(regression.rows.map(v=>[v.shinyDexReqs,v.winRate,v.dexCheck.wins,v.dexCheck.saved])));
  return overview;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await review(process.argv[2]?.slice(2));
