// Optional follow-up search: use a fresh directory with same-build holdouts.
// Resume the same two search archives and deterministic verification batches.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { beforeRaidReward, context, pool, readData, signature, wilson, summarizeHoldouts, seeds } from './raid-repeat.mjs';
import { readCorePool, eliteFinalSeed } from './elite-core-preference.mjs';
import { evalTeamCostV2 } from './elite-cost-model.mjs';

export const rosterKey = row => [...row.ids].sort((a,b)=>a-b).join(',');
const branches = ['regular','preferred'];
const coreKeys = core => [...core].sort((a,b)=>a-b);
const digest = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');
export function mergeScreens(regular,preferred,minRate) {
  // The branches have different search seeds. Their 100-battle scores are not evidence.
  const rows=new Map();
  for(const [source,items] of Object.entries({regular,preferred})){
    for(const row of items){
      assert(row.ids.length===6 && new Set(row.ids).size===6 && row.monBuilds.length===6);
      assert(Number.isInteger(row._wins) && row._wins===row.winRate && row._wins<=100 && row._wins>=minRate);
      const key=signature(row);
      if (!rows.has(key)) rows.set(key,{row,screens:{}});
      const item=rows.get(key);
      assert.equal(row.costScore,item.row.costScore,'Cost changed between sources');
      item.screens[source]=row._wins;
    }
  }
  return [...rows.values()].sort((a,b)=>a.row.costScore-b.row.costScore || signature(a.row).localeCompare(signature(b.row)));
}

export function sourceStats(rows,core){
  const groups=Map.groupBy(rows,rosterKey);
  const count=teams=>{
    const slots=teams.map(g=>g[0].ids.filter(id=>core.has(id)).length);
    return {teams:teams.length,coreSlots:slots.reduce((n,x)=>n+x,0),atLeastFour:slots.filter(x=>x>=4).length};
  };
  const all=[...groups.values()];
  const has=(g,source)=>g.some(x=>x.sources.includes(source));
  const teams=source=>all.filter(g=>has(g,source));
  const metrics={};
  for(const source of [...branches,'special'])metrics[source]={...count(teams(source)),variants:rows.filter(r=>r.sources.includes(source)).length};
  const pair=all.filter(g=>has(g,'regular')||has(g,'preferred'));
  const shared=pair.filter(g=>has(g,'regular')&&has(g,'preferred')).length;
  return {...metrics,shared,regularOnly:metrics.regular.teams-shared,preferredOnly:metrics.preferred.teams-shared,
    dual:count(pair),specialOnly:all.length-pair.length,combined:{...count(all),variants:rows.length}};
}

async function solve(source,state,allowed,core){
  const worker=new Worker(new URL('./prune-worker.mjs',import.meta.url),{execArgv:[]});
  const {spec,cfg}=state;
  try{
    const result=await new Promise((resolve,reject)=>{
      worker.once('error',reject);
      worker.once('message',m=>m.ok?resolve(m.result):reject(new Error(m.error)));
      worker.postMessage({id:source,elite:1,spec,existingTop10:[],historyFirst:false,forceAllQuotas:true,
        includeQualifiedArchive:true,repeatLegalPool:allowed,repeatMinRate:cfg.minRate,
        ...(source==='preferred'?{preferredCore:core}:{})});
    });
    return {cfg,foeId:spec.foeId,source,coreIds:source==='preferred'?coreKeys(core):[],poolSize:allowed.size,result};
  }finally{await worker.terminate()}
}

function combine(row,parts,start){
  let wins=0,n=0;
  for(const part of parts){
    assert.equal(signature(part),signature(row));
    assert.equal(part.costScore,row.costScore);
    assert.equal(part.evidence.start,start+n);
    n+=part.evidence.n;
    wins+=part.evidence.wins;
  }
  const mean=k=>+(parts.reduce((sum,t)=>sum+t[k]*t.evidence.n,0)/n).toFixed(2);
  return {...parts[0],_wins:wins,winRate:100*wins/n,avgTurns:mean('avgTurns'),avgSteps:mean('avgSteps'),avgKo:mean('avgKo'),
    evidence:{wins,n,start,ci95:wilson(wins,n)}};
}

async function main(dir,foeId){
  const state=await context(foeId);
  const {cfg,g,ctx,legal}=state;
  const core=readCorePool(),allowed=beforeRaidReward(g,foeId,ctx.spec.legalPool);
  const file=name=>path.join(dir,name+'.json');
  const read=name=>JSON.parse(fs.readFileSync(file(name),'utf8'));
  const exists=name=>fs.existsSync(file(name));
  function save(name,data){
    const tmp=file(name)+'.'+process.pid+'.part';
    fs.writeFileSync(tmp,JSON.stringify(data),{flag:'wx'});
    fs.linkSync(tmp,file(name));fs.unlinkSync(tmp);
    return data;
  }
  const current=readData().bosses.find(x=>x.foeId===foeId).capture;
  assert(current?.repeat?.build===cfg.build,'Generate both raid stages with solve-raid-stages.mjs first');
  const previous=exists('union-before')?read('union-before'):save('union-before',current);
  assert.equal(previous.repeat.build,cfg.build);
  assert.equal(previous.repeat.minRate,cfg.minRate);
  const archives=[];
  for(const source of branches){
    const name='union-'+source;
    const d=exists(name)?read(name):save(name,await solve(source,state,allowed,core));
    assert.deepEqual(d.cfg,cfg);assert.equal(d.source,source);assert.equal(d.foeId,foeId);
    assert.equal(d.poolSize,allowed.size);assert.deepEqual(d.coreIds,source==='preferred'?coreKeys(core):[]);
    assert.equal(d.result.elite,1);assert.equal(d.result.foeId,foeId);
    const b=d.result.bucket;
    assert.equal(b.trials,100);assert(Array.isArray(b.qualifiedArchive));
    archives.push(b.qualifiedArchive);
    console.log(source,{tested:b.testedBuilds,battles:b.searchBattles,teams:new Set(b.qualifiedArchive.map(rosterKey)).size,variants:b.qualifiedArchive.length});
  }
  const candidates=mergeScreens(...archives,cfg.minRate);
  const prior=['verified','refinement','value','trim','budget'].filter(exists).flatMap(name=>{
    const data=read(name);assert.equal(data.build,cfg.build);assert.equal(data.foeId,foeId);return data.final;
  });
  const special=summarizeHoldouts(state,[],prior);
  const known=new Map(special.final.map(row=>[signature(row),row]));
  for(const s of previous.squads)for(const v of s.variants){
    const row=known.get(signature({...v,ids:v.orderIds??s.ids}));
    assert(row && row.costScore===v.costScore && row.evidence.ci95[0]>=cfg.minRate);
    assert.deepEqual(row.evidence,v.evidence);
  }
  const screens=new Map(candidates.map(c=>[signature(c.row),c.screens]));
  const fresh=candidates.map(c=>c.row).filter(r=>!known.has(signature(r)));
  for(const {row} of candidates){
    assert(legal(row.ids,row.monBuilds));
    assert.equal(row.costScore,evalTeamCostV2(ctx.metasFor(row.ids),row.monBuilds));
  }
  const input=digest([cfg,foeId,coreKeys(core),candidates,prior]);
  const initial=candidates.map(c=>({...c.row,sources:Object.keys(c.screens)}));
  const screenStats=sourceStats(initial,core);
  console.log('screen',JSON.stringify(screenStats),'fresh',fresh.length);
  if(!exists('union-plan'))save('union-plan',{input,foeId,cfg,screenStats,candidates});
  assert.equal(read('union-plan').input,input);
  const forbidden=new Set();
  const seedBase=(foeId*5+1)*1024+12000000;
  for(let i=0;i<100;i++)forbidden.add(eliteFinalSeed(foeId,1,i));
  for(let i=0;i<1024;i++)forbidden.add(seedBase+i);
  const jobs=fresh.map((row,i)=>{
    let start=800000000+i*100000;
    assert(start+80000<2**32);
    if(seeds(start,40000).some(seed=>forbidden.has(seed)))start+=40000;
    assert(!seeds(start,40000).some(seed=>forbidden.has(seed)));
    return {row,i,start};
  });
  async function measureStage(group,n,offset){
    if(!group.length)return [];
    const size=500;
    const tasks=group.flatMap(({row,start})=>Array.from({length:n/size},(_,j)=>({row,foeId,start:start+offset+j*size,n:size})));
    const parts=await pool(tasks,undefined,18);
    return group.map(({row,start},i)=>combine(row,parts.slice(i*n/size,(i+1)*n/size),start+offset));
  }
  const final=[];
  for(let i=0;i<jobs.length;i+=10){
    const group=jobs.slice(i,i+10);
    const name='union-batch-'+i;
    if(!exists(name)){
      const first=exists(name+'-first')?read(name+'-first'):save(name+'-first',{input,rows:await measureStage(group,10000,0)});
      assert.equal(first.input,input);
      save(name,{input,rows:first.rows});
    }
    const batch=read(name);assert.equal(batch.input,input);assert.equal(batch.rows.length,group.length);
    for(const [k,row] of batch.rows.entries()){
      assert.equal(signature(row),signature(group[k].row));assert.equal(row.evidence.start,group[k].start);
      final.push(row);
    }
    console.log('holdouts',final.length,'/',jobs.length,'eligible',final.filter(r=>r.evidence.ci95[0]>=cfg.minRate).length);
  }
  const combined=summarizeHoldouts(state,[],prior,final);
  const evidence=combined.eligible.map(r=>({...r,sources:[...Object.keys(screens.get(signature(r))??{}),...(known.has(signature(r))?['special']:[])]}));
  const stats=sourceStats(evidence,core);
  const report={input,build:cfg.build,foeId,coreIds:coreKeys(core),screenStats,stats,final,origins:evidence.map(x=>[signature(x),x.sources])};
  if(exists('union'))assert.deepEqual(read('union'),report);else save('union',report);
  console.log('verified',JSON.stringify(stats),'trials',final.reduce((sum,x)=>sum+x.evidence.n,0),'maxVariants',Math.max(...[...Map.groupBy(evidence,rosterKey).values()].map(x=>x.length)));
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main(process.argv[2],Number(process.argv[3]??73821));
