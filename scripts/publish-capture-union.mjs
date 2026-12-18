// Read both freshly measured archives before replacing the separate capture release.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {supplement} from './solve-raid-chroma.mjs';
import {historyPlan,withRaidHistory} from './replay-raid-chroma.mjs';
import {captureHistoryPlan,checkedHistory,readHistory} from './replay-capture-history.mjs';
import {continuation} from './serial-capture.mjs';
import {plan, primaryEvidence, combine, readBranches, read, root, digest} from './solve-capture-union.mjs';
import {quotaGroups} from '../shared/challenge-quotas.mjs';
import {distinctCaptureVariants} from '../shared/elite-release.mjs';
import {variantLineup, compareRecommendation} from '../shared/challenge-recommendations.mjs';

const target = fileURLToPath(new URL('../docs/.vitepress/data/capture-union-v1.json',import.meta.url));
const roster = ids => [...ids].sort((a,b)=>a-b).join(',');
const signature = (ids,builds) => JSON.stringify(ids.map((id,i)=>{
  const b=builds[i];
  return [id,b.r,!!b.s,b.sd??0,b.t,b.fixed??null];
}));
function metrics(row,g) {
  const p=row.winRate/100, perRun=p*g.CONFIG.ELITE.CHROMA.CATCH;
  const expectedSteps=(row.avgSteps+p-perRun)/perRun;
  assert(Number.isFinite(expectedSteps)&&expectedSteps>0);
  return {expectedRuns:1/perRun,expectedSteps,expectedSeconds:expectedSteps*g.CONFIG.ACTION_MS/1000};
}

// Preserve the two search totals. A historical replay is not a search hit.
function includeHistory(groups,stats,history,core) {
  const byTeam=new Map(groups.map(g=>[g.compKey,g]));
  const byBuild=new Map(groups.flatMap(g=>g.variants.map(v=>[signature(v.ids,v.monBuilds),v])));
  const historicalTeams=new Set();
  let added=0;
  for(const row of history.qualifiedArchive){
    const compKey=roster(row.ids),key=signature(row.ids,row.monBuilds);
    historicalTeams.add(compKey);
    const found=byBuild.get(key);
    if(found){
      assert(!found.sources.includes('history'),'Duplicate history result');
      found.sources.push('history');
      continue;
    }
    if(!byTeam.has(compKey)){
      const group={compKey,coreCount:row.ids.filter(id=>core.has(id)).length,variants:[]};
      groups.push(group);
      byTeam.set(compKey,group);
    }
    const variant={...row,sources:['history']};
    byTeam.get(compKey).variants.push(variant);
    byBuild.set(key,variant);
    added++;
  }
  stats.history={teams:historicalTeams.size,builds:history.qualifiedArchive.length,
    tested:history.testedBuilds,battles:history.searchBattles,addedTeams:groups.length-stats.teams,addedBuilds:added};
  stats.teams=groups.length;
  stats.variants=byBuild.size;
  stats.peak=Math.max(stats.peak,history.bestTestedWinRate);
  stats.minCost=byBuild.size?Math.min(...Array.from(byBuild.values(),v=>v.costScore)):null;
}

export function buildBucket(job,branches,state) {
  // An unopened raid is not a defeat. Quarantine missing battles before any export.
  if (job.mode==='shiny' && state.g.LegendZones.get(job.spec.zoneId)?.mega) {
    for(const source of ['regular','preferred']) {
      const bucket=branches[source];
      assert.ok(bucket.bossHp>0, job.key+' '+source+': missing raid battle (check stage prerequisites)');
      for(const row of bucket.qualifiedArchive) assert.ok(row.bossHp>0 && row.avgTurns>0,job.key+' missing battle metrics');
    }
  }
  const {groups,stats}=combine(job,branches,state.core);
  if(branches.history){
    const h=branches.history;
    assert.equal(h.trials,100);
    assert(Number.isInteger(h.testedBuilds)&&h.testedBuilds>=h.qualifiedArchive.length);
    assert.equal(h.searchBattles,h.testedBuilds*100);
    if(h.testedBuilds)assert(h.bossHp>0,job.key+' unstarted history');
    if(job.mode==='shiny'&&state.g.LegendZones.get(job.spec.zoneId)?.mega)
      assert.equal(h.bossHp,branches.regular.bossHp);
    for(const row of h.qualifiedArchive){
      assert(row.bossHp>0&&row.avgTurns>0&&row.avgSteps>0);
      assert.equal(row._wins,row.winRate);
      assert(Number.isInteger(row.winRate)&&row.winRate>=80&&row.winRate<=100);
    }
    includeHistory(groups,stats,branches.history,state.core);
  }
  const shiny=job.mode==='shiny';
  const compare=(a,b)=>compareRecommendation(a,b,shiny?'cost':'stable');
  for(const group of groups) group.variants.sort(compare);
  groups.sort((a,b)=>compare(a.variants[0],b.variants[0]));
  const squads=groups.map(({compKey,coreCount,variants:rows},i)=>{
    const {ids,namesZh,legendCount,isZeroLegend}=rows[0];
    const variants=rows.map((row,j)=>{
      const {ids:order,namesZh:labels,rank,_wins,legendCount:count,isZeroLegend:zero,...v}=row;
      assert.equal(roster(order),compKey);
      assert.deepEqual(labels,order.map(id=>namesZh[ids.indexOf(id)]));
      return {...v,variantIdx:j+1,isZeroRank:v.monBuilds.every(b=>!b.r),isZeroTaste:v.monBuilds.every(b=>!b.t),
        isZeroShiny:v.monBuilds.every(b=>!b.s),...(order.some((id,k)=>id!==ids[k])?{orderIds:order}:{}),
        ...(shiny?{capture:metrics(v,state.g)}:{})};
    });
    const cheap=[...variants].sort((a,b)=>compareRecommendation(a,b,'cost'));
    const plain=cheap.find(v=>v.isZeroShiny);
    return {rank:i+1,compKey,ids,namesZh,coreCount,legendCount,isZeroLegend,variants,
      minCostScore:cheap[0].costScore,minCostSummary:cheap[0].costSummary,maxWinRate:Math.max(...variants.map(v=>v.winRate)),
      hasZeroRank:variants.some(v=>v.isZeroRank),hasZeroShiny:!!plain,hasZeroTaste:variants.some(v=>v.isZeroTaste),
      ...(plain?{minNoShinyCostScore:plain.costScore}:{})};
  });
  const top10=squads.slice(0,10).map(s=>{
    const v=s.variants[0],ids=v.orderIds??s.ids;
    return {...v,ids,namesZh:ids.map(id=>s.namesZh[s.ids.indexOf(id)]),rank:s.rank,legendCount:s.legendCount,isZeroLegend:s.isZeroLegend};
  });
  const first=groups.flatMap(g=>g.variants).sort((a,b)=>compareRecommendation(a,b,'cost'))[0];
  stats.displayVariants=squads.reduce((sum,sq)=>sum+distinctCaptureVariants(sq.ids,sq.variants).length,0);
  const result={elite:job.spec.elite,foeId:job.spec.foeId,captureUnion:true,gameVersion:state.manifest.version,
    trials:100,minCostScore:first?.costScore??null,minCostSummary:first?.costSummary??'',minTierKey:first?.tierKey??'',
    minTierLabel:first?.tierLabel??'',bossHp:first?.bossHp??branches.regular.bossHp,bestTestedWinRate:stats.peak,
    ...(shiny?{chromaPhase:2}:{}),top10,squads,quotaGroups:quotaGroups(squads),union:stats};
  verifyUnion(job,result,branches);
  return result;
}

// Independent readback: compare every ordered member and training field, including below-top-ten entries.
export function verifyUnion(job,bucket,branches){
  const expected=new Map();
  const sources=branches.history?['regular','preferred','history']:['regular','preferred'];
  for(const source of sources)for(const row of branches[source].qualifiedArchive){
    const key=signature(row.ids,row.monBuilds);
    if(!expected.has(key))expected.set(key,{row,sources:[]});
    const rec=expected.get(key);
    assert.equal(rec.row.winRate,row.winRate,'Conflicting final trials '+job.key);
    assert.equal(rec.row.costScore,row.costScore,'Conflicting cost '+job.key);
    for(const field of ['monBuilds','avgKo','avgTurns','avgSteps','bossHp'])
      assert.deepEqual(rec.row[field],row[field],job.key+' shared result differs: '+field);
    assert(!rec.sources.includes(source),'Duplicate ordered result '+job.key);
    rec.sources.push(source);
  }
  assert.equal(bucket.foeId,job.spec.foeId);
  assert.equal(bucket.trials,100);
  assert.equal(bucket.squads.length,new Set(bucket.squads.map(s=>s.compKey)).size);
  for(const sq of bucket.squads){
    assert.equal(sq.compKey,roster(sq.ids));
    assert(sq.variants.length);
    for(const v of sq.variants){
      const ids=variantLineup(sq.ids,v,true);
      assert(ids&&new Set(ids).size===6);
      const k=signature(ids,v.monBuilds),rec=expected.get(k);
      assert(rec,'Missing or repeated measured lineup '+job.key);
      assert(v.winRate>=80&&v.winRate<=100&&Number.isInteger(v.winRate));
      assert.deepEqual(rec.sources,v.sources);
      for(const field of ['monBuilds','winRate','costScore','costSummary','rankMaterials','shinyDexReqs','avgSteps','avgTurns','avgKo','bossHp'])assert.deepEqual(v[field],rec.row[field],job.key+' '+field);
      assert.equal(Boolean(v.capture),job.mode==='shiny');
      expected.delete(k);
    }
  }
  assert.equal(expected.size,0,job.key+' lost builds');
  assert.equal(bucket.union.teams,bucket.squads.length);
  assert.equal(bucket.union.variants,bucket.squads.reduce((n,s)=>n+s.variants.length,0));
  assert.equal(bucket.union.displayVariants,bucket.squads.reduce((n,sq)=>n+distinctCaptureVariants(sq.ids,sq.variants).length,0));
  assert.deepEqual(bucket.quotaGroups,quotaGroups(bucket.squads));
}

export async function publish({check=false,pilot=false}={}){
  const current=await plan();
  const state=primaryEvidence(current);
  const patch=pilot?null:supplement(current,state);
  const history=patch?historyPlan(patch):null;
  const archive=captureHistoryPlan(current,state);
  const extension=continuation(current,state);
  const resumed=!pilot&&fs.existsSync(extension.complete)?extension.proof(archive.jobs):null;
  const branchesFor=job=>{
    if(history?.candidates.has(job.key))return withRaidHistory(job,history);
    const branches=resumed?extension.branches(job,resumed):readBranches(job,state);
    const replay=pilot?readHistory(job,archive):checkedHistory(job,archive);
    return {...branches,history:replay};
  };
  assert.equal(digest(read(path.join(root,'plan.json'))),state.revision);
  const jobs=pilot?state.jobs.filter(j=>j.spec.foeId===720):state.jobs;
  if(!pilot){
    if(!resumed){
      const complete=read(path.join(root,'complete.json'));
      assert.equal(complete.revision,state.revision);
      assert.equal(complete.total,138);
      assert.deepEqual(complete.results.map(r=>r.key),jobs.map(j=>j.key));
    }else{
      const keys=[...resumed.keys,...patch.jobs.map(j=>j.key)];
      assert.equal(new Set(keys).size,138);
      assert.deepEqual(keys.sort(),jobs.map(j=>j.key).sort());
    }
    const file=path.join(patch.dir,'complete.json');
    assert(fs.existsSync(file),'Incomplete raid chroma evidence: '+patch.revision);
    const proof=read(file);
    assert.equal(proof.revision,patch.revision);
    assert.deepEqual(proof.completed.map(r=>r.key),patch.jobs.map(j=>j.key));
    assert(!proof.blocked.length&&!proof.failed.length);
  }
  const data={version:state.manifest.version,build:state.manifest.build,revision:state.revision,catchRate:state.g.CONFIG.ELITE.CHROMA.CATCH,normal:{},shiny:{}};
  if(resumed)data.continuation={revision:resumed.revision,hash:resumed.hash,branches:Object.fromEntries(
    Object.entries(resumed.receipts).map(([key,r])=>[key,r.revision]))};
  data.captureHistoryRevision=archive.revision;
  if(patch){
    data.raidRevision=patch.revision;
    data.historyRevision=history.revision;
  }
  const report={};
  for(const job of jobs){
    const branches=branchesFor(job);
    const bucket=buildBucket(job,branches,state);
    data[job.mode][job.spec.foeId]=bucket;
    const stats=report[job.mode]??={targets:0,teams:0,variants:0,displayVariants:0,regular:0,preferred:0,regularSlots:0,preferredSlots:0,battles:0,empty:[]};
    stats.targets++;
    stats.teams+=bucket.union.teams;
    stats.variants+=bucket.union.variants;
    stats.displayVariants+=bucket.union.displayVariants;
    for(const name of ['regular','preferred']){
      const branch=bucket.union[name];
      stats[name]+=branch.teams;
      stats[name+'Slots']+=branch.coreSlots;
      stats.battles+=branch.battles;
    }
    if(bucket.union.history){
      const h=bucket.union.history;
      stats.battles+=h.battles;
      stats.historyAddedTeams=(stats.historyAddedTeams??0)+h.addedTeams;
      stats.historyAddedBuilds=(stats.historyAddedBuilds??0)+h.addedBuilds;
    }
    if(!bucket.squads.length)stats.empty.push({id:job.spec.foeId,peak:bucket.bestTestedWinRate});
  }
  assert.equal(report.normal.targets,pilot?1:67);
  assert.equal(report.shiny.targets,pilot?1:71);
  const body=JSON.stringify(data)+'\n';
  const decoded=JSON.parse(body);
  for(const job of jobs)verifyUnion(job,decoded[job.mode][job.spec.foeId],branchesFor(job));
  const output=pilot?path.join(root,'pilot-preview.json'):target;
  if(check)assert(fs.readFileSync(output,'utf8')===body,'Capture archive is not reproducible');
  else {
    const tmp=output+'.'+process.pid+'.tmp';
    fs.writeFileSync(tmp,body,{flag:'wx'});
    fs.renameSync(tmp,output);
    fs.writeFileSync(path.join(root,pilot?'pilot-report.json':'union-report.json'),JSON.stringify(report,null,2));
  }
  console.log(JSON.stringify(report));
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await publish({check:process.argv.includes('--check'),pilot:process.argv.includes('--pilot')});
