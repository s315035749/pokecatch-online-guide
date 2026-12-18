// node site/scripts/solve-raid-stages.mjs [--workers=10] [--only=73821]
// --after-history waits for an already running solve-raid-stages-history.mjs.
// Outputs are research artifacts only. Repeating the same command resumes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { beforeRaidReward, context, signature, summarizeHoldouts } from './raid-repeat.mjs';
import { handleSolveAndPruneBucket, prepareLegendCandidates } from './prune-worker.mjs';
import { evalTeamCostV2 } from './elite-cost-model.mjs';
import { readCorePool } from './elite-core-preference.mjs';
import { MAX_VARIANTS_PER_SQUAD } from './elite-frontier.mjs';
import { normalizeBuildsShiny } from './shiny-dex-helper.mjs';
import { sourceStats, rosterKey } from './union-raid-repeat.mjs';
import { quotaGroups } from '../shared/challenge-quotas.mjs';
import { build,version,byCost,config,digest,read,save,variants,samplePool,sample,windows,workerBudget } from './solve-raid-stages-samples.mjs';
import { root,baseline,history,historyProgress,snapshotInputs } from './solve-raid-stages-history.mjs';

const branches=['regular','preferred'];
const lanes={all:'111',zeroShiny:'110',zeroTaste:'101',zeroRank:'011',zeroShinyTaste:'100',zeroRankTaste:'001',
  zeroShinyRank:'010',zeroAll:'000',zeroLegend:'111',noLegendMega:'111',noRegularMega:'111',noMega:'111'};
const unique=rows=>[...new Map(rows.map(r=>[signature(r),r])).values()];
const file=(state,name)=>path.join(state.dir,name+'.json');

function waitFor(file,ctx){
  if(fs.existsSync(file))return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const check=(_,name)=>{
      try {
        if(fs.existsSync(file)){watcher.close();resolve();return;}
        if((!name || /^history-\d+-(initial|extra)\.json$/.test(name)) &&
           fs.existsSync(path.join(path.dirname(file),'history-plan.json')))historyProgress(ctx);
      } catch(e){watcher.close();reject(e);}
    };
    const watcher=fs.watch(path.dirname(file),check);
    watcher.once('error',reject);
    check();
  });
}

// Both stages are actually solved and measured separately. No inference of
// a first-clear result from the capture path, even for an identical lineup.
export function stages(state){
  const {mcap,...spec}=state.spec;
  assert.equal(mcap,true);
  assert.equal(spec.elite,1);
  const ctx=prepareLegendCandidates({spec,elite:1,existingTop10:[]});
  return {capture:state,elite1:{...state,spec,ctx,legal:ctx.eligible}};
}

export function taskFor(state,stage,source){
  const {spec,core,g,ctx}=state;
  const task={id:`${spec.foeId}-${stage}-${source}`,spec,elite:1,existingTop10:[],historyFirst:false,includeQualifiedArchive:true};
  if(source==='preferred')task.preferredCore=core;
  if(stage==='capture'){
    assert.equal(spec.mcap,true);
    task.forceAllQuotas=true;
    task.repeatMinRate=80;
    task.repeatLegalPool=beforeRaidReward(g,spec.foeId,ctx.spec.legalPool);
  }else assert(!Object.hasOwn(spec,'mcap'));
  return task;
}

async function search(state,stage,sources=branches){
  const archive={};
  for(const source of sources){
    const task=taskFor(state,stage,source);
    const input=digest([build,task,[...task.preferredCore??[]],[...task.repeatLegalPool??[]]]);
    const dest=file(state,`${stage}-${source}`);
    if(!fs.existsSync(dest)){
      console.log('search',task.id);
      const result=state.battlePool
        ? await state.battlePool.submit({kind:'search',task})
        : await handleSolveAndPruneBucket(task);
      assert.equal(result.foeId,state.spec.foeId);
      save(dest,{input,build,source,stage,result});
    }
    const previous=read(dest);
    assert.equal(previous.input,input);
    const {qualifiedArchive:rows,trials,searchBattles,testedBuilds}=previous.result.bucket;
    assert.equal(trials,100);
    for(const row of rows){
      assert(row._wins===row.winRate && row._wins>=(stage==='capture'?80:2));
      assert(state.legal(row.ids,row.monBuilds));
    }
    archive[source]=rows;
    console.log(task.id,{searchBattles,testedBuilds,variants:rows.length});
  }
  return archive;
}

// Keep roster order and training together; only the roster grouping is unordered.
export function union(entries){
  const rows=new Map();
  for(const source of [...branches,'special'])for(const row of entries[source]??[]){
    const key=signature(row);
    if(!rows.has(key))rows.set(key,{...row,sources:[]});
    const item=rows.get(key);
    assert.equal(item.costScore,row.costScore);
    if(!item.sources.includes(source))item.sources.push(source);
  }
  return [...rows.values()].sort(byCost);
}

// Keep all variants in evidence. In a ten-slot display reserve the cheapest,
// qualifying published variants, both search routes and different orders.
export function displayRows(sorted,keep){
  const out=[];
  for(const group of Map.groupBy(sorted,rosterKey).values()){
    if(group.length<=MAX_VARIANTS_PER_SQUAD){out.push(...group);continue;}
    const chosen=new Set([group[0],...group.filter(x=>keep.has(signature(x)))]);
    assert(chosen.size<=MAX_VARIANTS_PER_SQUAD,'Published variants exceed display capacity');
    function add(row){if(row&&chosen.size<MAX_VARIANTS_PER_SQUAD)chosen.add(row);}
    for(const source of [...branches,'special']) add(group.find(x=>x.sources.includes(source)));
    for(const order of Map.groupBy(group,x=>x.ids.join(',')).values())add(order[0]);
    add(group.reduce((a,b)=>a.winRate>=b.winRate?a:b));
    group.forEach(add);
    out.push(...chosen);
  }
  return out.sort(byCost);
}

export function makeBucket(state,rows,capture,keep=new Set()){
  const {core,cfg,legal,ctx}=state;
  const eligible=rows.filter(r=>capture?r.evidence.ci95[0]>=80:r.evidence.n===100&&r._wins>=2).sort(byCost);
  assert(eligible.length,`No eligible ${capture?'capture':'elite1'} for ${state.spec.foeId}`);
  const groups=new Map(),top10=[],included=[];
  for(const row of displayRows(eligible,keep)){
    const {rank,_wins,ids,namesZh,legendCount,isZeroLegend,...entry}=row;
    assert(legal(ids,entry.monBuilds));
    assert.equal(evalTeamCostV2(ctx.metasFor(ids),entry.monBuilds),entry.costScore);
    assert.equal(_wins,entry.evidence.wins);
    assert.equal(entry.winRate,100*_wins/entry.evidence.n);
    const compKey=rosterKey(row);
    if(!groups.has(compKey))groups.set(compKey,{compKey,ids,namesZh,legendCount,isZeroLegend,
      coreCount:ids.filter(id=>core.has(id)).length,variants:[]});
    const squad=groups.get(compKey);
    const v={...entry,variantIdx:squad.variants.length+1,isZeroRank:entry.monBuilds.every(b=>!b.r),
      isZeroShiny:entry.monBuilds.every(b=>!b.s),isZeroTaste:entry.monBuilds.every(b=>!b.t)};
    if(ids.some((id,i)=>id!==squad.ids[i]))v.orderIds=ids;
    squad.variants.push(v);
    included.push(row);
    const prev=top10.at(-1);
    if(top10.length<10 && (!prev || (entry.costScore>prev.costScore && entry.winRate>prev.winRate)))
      top10.push({...entry,rank:top10.length+1,ids,namesZh,legendCount,isZeroLegend});
  }
  const squads=[...groups.values()].map((s,i)=>{
    const a=s.variants,first=a[0],plain=a.find(v=>v.isZeroShiny);
    return {...s,rank:i+1,hasZeroShiny:!!plain,hasZeroRank:a.some(v=>v.isZeroRank),hasZeroTaste:a.some(v=>v.isZeroTaste),
      maxWinRate:Math.max(...a.map(v=>v.winRate)),minCostScore:first.costScore,minCostSummary:first.costSummary,
      ...(plain?{minNoShinyCostScore:plain.costScore}:{})};
  });
  const first=top10[0];
  return {elite:1,...(capture?{repeat:{...cfg,misses:[],union:sourceStats(included,core)}}:{trials:100}),
    minTierKey:first.tierKey,minTierLabel:first.tierLabel,minCostScore:first.costScore,minCostSummary:first.costSummary,
    bossHp:first.bossHp,top10,squads,quotaGroups:quotaGroups(squads),bestTestedWinRate:Math.max(...rows.map(v=>v.winRate))};
}

// Run the existing search worker in isolation so its engine is released as
// soon as the lane finishes. The other worker handlers ignore search messages.
async function runLane(task){
  const worker=new Worker(new URL('./search-raid-repeat.mjs',import.meta.url),{execArgv:[]});
  try {
    return await new Promise((resolve,reject)=>{
      worker.once('error',reject);
      worker.once('exit',code=>reject(Error(`Specialist ${task.lane} exited before reply (${code})`)));
      worker.once('message',msg=>msg.error?reject(Error(msg.error)):resolve(msg.result));
      worker.postMessage({repeatTask:task});
    });
  } finally { await worker.terminate(); }
}

// Reuse the old twelve specialist lanes, but give each boss a separate block
// of search seeds. Only the order is used from earlier first-clear lineups.
async function special(state,old,limit){
  const {foeId}=state.spec;
  const dest=file(state,'special');
  const ids=[...new Map(old.map(r=>[r.ids.join(','),{ids:r.ids}])).values()];
  const tasks=Object.entries(lanes).map(([lane,mask],i)=>({search:true,lane,mask,foeId,old:ids,index:state.index*12+i}));
  const input=digest([build,tasks]);
  if(!fs.existsSync(dest)){
    const checkpoint=t=>file(state,`special-${t.lane}`);
    const pending=tasks.filter(t=>!fs.existsSync(checkpoint(t)));
    const verify=(t,result)=>{
      assert.equal(result.lane,t.lane);
      assert.equal(result.mask,t.mask);
      assert(result.battles>0 && result.finalists.length>0,`Empty specialist lane: ${t.lane}`);
      for(const r of result.finalists)assert(state.legal(r.ids,r.monBuilds));
      return result;
    };
    while(pending.length){
      const count=state.battlePool?Math.min(limit,pending.length):workerBudget(Math.min(limit,pending.length,4));
      assert(count>0,'Specialist search needs 2560 MiB free for one worker; completed lanes are saved');
      const batch=pending.splice(0,count);
      console.log(foeId,'specialist workers',count,batch.map(t=>t.lane));
      const settled=await Promise.allSettled(batch.map(async t=>{
        const result=verify(t,await (state.battlePool?state.battlePool.submit({kind:'special',task:t}):runLane(t)));
        save(checkpoint(t),{build,foeId,input,result});
        console.log(foeId,'saved specialist',t.lane,result.battles);
      }));
      const failed=settled.find(r=>r.status==='rejected');
      if(failed)throw failed.reason;
    }
    const results=tasks.map(t=>{
      const previous=read(checkpoint(t));
      assert.equal(previous.input,input);
      assert.equal(previous.build,build);
      assert.equal(previous.foeId,foeId);
      return verify(t,previous.result);
    });
    save(dest,{build,foeId,input,results});
  }
  const data=read(dest);
  assert.equal(data.input,input);
  assert.equal(data.results.length,12);
  return data.results;
}

// Budget trims, position swaps and Fairy forms are supplementary only.
// Filter on actual form type AND pre-reward eligibility before simulating.
export function neighbors(state,anchors){
  const {g,ctx,legal,spec}=state;
  const pool=beforeRaidReward(g,spec.foeId,ctx.spec.legalPool);
  const fairy=[...pool].filter(id=>g.Game.DEX[id]?.types.includes('fairy') && g.FORMS.baseOf(id)!==id);
  const offers=new Map();
  const offer=(ids,builds,kind)=>{
    if(!legal(ids,builds))return;
    const metas=ctx.metasFor(ids);
    const monBuilds=normalizeBuildsShiny(metas,builds);
    if(!legal(ids,monBuilds))return;
    const row={ids,monBuilds,costScore:evalTeamCostV2(metas,monBuilds),kind};
    offers.set(signature(row),row);
  };
  for(const src of anchors){
    const copy=()=>src.monBuilds.map(b=>({r:b.r,t:b.t,s:b.s,sd:b.sd??0}));
    for(let i=0;i<6;i++){
      const b=src.monBuilds[i];
      for(const [field,value] of [['r',0],['r',b.r-1],['t',0],['t',1],['t',b.t-4],['sd',0],['sd',b.sd-1]]){
        if(!(value>=0&&value<b[field]))continue;
        const builds=copy();builds[i][field]=value;
        if(field==='sd'&&!value)builds[i].s=0;
        offer(src.ids,builds,'trim');
      }
      if(i){
        const ids=src.ids.slice(),builds=copy();
        [ids[0],ids[i]]=[ids[i],ids[0]];
        [builds[0],builds[i]]=[builds[i],builds[0]];
        offer(ids,builds,'order');
      }
      for(const id of fairy){
        if(src.ids.includes(id))continue;
        const ids=src.ids.slice(),builds=copy();ids[i]=id;
        if(g.Game.isLegend(id))Object.assign(builds[i],{s:0,sd:0});
        offer(ids,builds,'fairy');
      }
    }
  }
  return [...offers.values()];
}

export async function solve(state,limit){
  const {foeId}=state.spec;
  const {capture,elite1}=stages(state);
  const prior=foeId===73821?await history(state,limit):[];
  const old=foeId===73821?read(path.join(root,'0245-original','baseline.json')).old:
    baseline().bosses.find(b=>b.foeId===foeId).elites[1];
  const oldTeams=unique([...variants(old),...old.top10]);
  const oldLegal=oldTeams.filter(x=>capture.legal(x.ids,x.monBuilds));
  const parallelSearch=async (stageState,name)=>{
    const parts=await Promise.all(branches.map(source=>search(stageState,name,[source])));
    return Object.assign({},...parts);
  };
  const [cap,first,lanes]=state.battlePool
    ? await Promise.all([parallelSearch(capture,'capture'),parallelSearch(elite1,'elite1'),special(capture,oldLegal,limit)])
    : [await search(capture,'capture'),await search(elite1,'elite1'),await special(capture,oldLegal,limit)];
  const specialists=unique(lanes.flatMap(x=>x.finalists));
  const seen=new Map(prior.map(x=>[signature(x),x]));
  const existing=union({...cap,special:specialists});
  const candidates=unique([...prior.filter(x=>x.evidence.ci95[0]>=80),...existing.filter(x=>x.winRate>=80)]).sort(byCost);
  const anchors=[...Map.groupBy(candidates,rosterKey).values()].slice(0,6).map(g=>g[0]);
  const tested=new Set([...seen.keys(),...existing.map(signature)]);
  const moves=neighbors(capture,anchors).filter(x=>!tested.has(signature(x)));
  save(file(state,'incremental'),{build,foeId,anchors:anchors.map(signature),moves});
  const workers=state.battlePool?{
    run:tasks=>state.battlePool.map(tasks.map(task=>({kind:'sample',task}))),
    async close(){} // The serial coordinator owns this process pool.
  }:samplePool(limit);
  try {
    const probes=await sample({...capture,pool:workers},'probe',moves,100);
    const cheap=probes.filter(x=>x.winRate>=80).sort(byCost);
    // The old lanes include the best low-cost and high-rate variants. Probe
    // additional budget options without remeasuring any selected holdout.
    const additions=unique([...cheap.slice(0,12),...cheap.filter(x=>x.ids.some(id=>
      state.g.FORMS.baseOf(id)!==id && state.g.Game.DEX[id].types.includes('fairy'))).slice(0,3)]);
    const bySource={regular:[...cap.regular],preferred:[...cap.preferred],special:[...specialists,...additions]};
    for(const x of prior)for(const name of x.sources)bySource[name].push(x);
    const all=union(bySource);
    const fresh=all.filter(x=>!seen.has(signature(x)));
    const measured=await sample({...capture,pool:workers},'capture',fresh,10000);
    const summary=summarizeHoldouts(capture,lanes,prior,measured);
    const sources=new Map(all.map(x=>[signature(x),x.sources]));
    const verified=summary.final.map(x=>({...x,sources:sources.get(signature(x))}));
    assert.equal(verified.length,all.length);
    const bucket=makeBucket(capture,verified,true,new Set(prior.slice(0,76).map(signature)));
    const oldFirst=oldTeams.filter(x=>elite1.legal(x.ids,x.monBuilds)).map(x=>({...config(x),
      costScore:evalTeamCostV2(elite1.ctx.metasFor(x.ids),x.monBuilds),winRate:0}));
    const dual=union({...first,special:oldFirst});
    const clears=await sample({...elite1,pool:workers},'elite1',dual,100);
    const verifiedFirst=clears.map((x,i)=>({...x,sources:dual[i].sources}));
    const firstBucket=makeBucket(elite1,verifiedFirst,false);
    const output={foeId,build,capture:bucket,elite1:firstBucket};
    const included=new Set(variants(bucket).map(signature));
    for(const x of prior.slice(0,76))if(x.evidence.ci95[0]>=80)assert(included.has(signature(x)),'Qualified previous lineup lost');
    const evidence={build,version,foeId,capture:verified,elite1:verifiedFirst,categories:summary.categories,
      captureUnion:bucket.repeat.union,elite1Union:sourceStats(variants(firstBucket),state.core),
      command:'node site/scripts/solve-raid-stages.mjs --only='+foeId};
    save(file(state,'evidence'),evidence);
    const stats={build,foeId,history:prior.length,incremental:moves.length,fairy:moves.filter(x=>x.kind==='fairy').length,
      holdouts:verified.length,trials:verified.reduce((s,x)=>s+x.evidence.n,0),capture:included.size,
      captureCost:bucket.minCostScore,first:variants(firstBucket).length,firstCost:firstBucket.minCostScore};
    save(file(state,'summary'),stats);
    save(path.join(root,foeId+'.json'),output);
    console.log('completed',stats);
  } finally {await workers.close();}
}

async function main(args){
  const option=name=>args.find(v=>v.startsWith(`--${name}=`))?.split('=')[1];
  const limit=Number(option('workers')??10);
  assert(Number.isInteger(limit)&&limit>=1&&limit<=14);
  snapshotInputs();
  const first=await context(73821);
  const bosses=[...first.g.MegaRaid.BOSSES];
  const pos=bosses.indexOf(73821);
  const order=bosses.slice(pos).concat(bosses.slice(0,pos));
  assert.equal(new Set(order).size,8);
  const only=Number(option('only')??0);
  assert(!only||order.includes(only));
  const core=readCorePool();
  const manifest=path.join(root,'engine-check.json');
  const check=read(manifest);
  assert.equal(check.build,build);
  assert.equal(check.version,version);
  assert(check.passed && check.capture.mcap===true && check.capture.elite===1 && check.elite1.elite===1 && check.elite1.reward==='gem');
  assert.deepEqual(check.bosses.filter(x=>x.passed).map(x=>x.foeId).sort(),bosses.slice().sort());
  console.log('order',order,'workers',limit,'separate samples for both modes');
  if(args.includes('--after-history'))await waitFor(path.join(root,'73821','history-summary.json'),first.ctx);
  for(const [index,foeId] of order.entries()){
    if(only && foeId!==only)continue;
    const dir=path.join(root,String(foeId));
    fs.mkdirSync(dir,{recursive:true});
    const state=foeId===73821?first:await context(foeId);
    assert.equal(state.engine.manifest.build,build);
    assert.equal(state.g.CONFIG.VERSION,version);
    await solve({...state,core,index,dir,allocate:windows(bosses,foeId)},limit);
  }
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main(process.argv.slice(2));
