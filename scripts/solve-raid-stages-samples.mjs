// Deterministic, disjoint seed windows. Search probes use the worker's native
// seeds; none of them may leak into a verification or specialist window.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { Worker, workerData, parentPort } from 'node:worker_threads';
import { eliteFinalSeed } from './elite-core-preference.mjs';
import { finalizeEntry, replayZoneTrials } from './prune-worker.mjs';
import { signature, seeds, wilson } from './raid-repeat.mjs';

export const build = 'c3fc96bd86';
export const version = '0.6.247';
export const digest = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
export const read = file => JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
export function save(file, value) {
  if (fs.existsSync(file)) {
    assert.equal(digest(read(file)), digest(value), `Checkpoint changed: ${file}`);
    return value;
  }
  const tmp = `${file}.${process.pid}.part`;
  fs.writeFileSync(tmp, JSON.stringify(value), {flag:'wx'});
  try { fs.linkSync(tmp,file); } finally { fs.unlinkSync(tmp); }
  return value;
}
export const byCost = (a,b) => a.costScore-b.costScore || b.winRate-a.winRate || signature(a).localeCompare(signature(b));
export const variants = b => b.squads.flatMap(s => s.variants.map(v => ({...v,ids:v.orderIds??s.ids})));
export const config = ({ids,monBuilds}) => ({ids,monBuilds});
export const near = wins => wins >= 7800 && wins <= 8200;

export function windows(bosses,foeId) {
  const index = bosses.indexOf(foeId);
  assert(index>=0 && bosses.length===8);
  const base = 128000000 + index*480000000;
  const [zero,one] = seeds(0,2);
  const step = one-zero;
  let inverse = 1;
  for(let i=0;i<5;i++) inverse=Math.imul(inverse,2-Math.imul(step,inverse));
  assert.equal(Math.imul(step,inverse),1);
  const reserved = new Set();
  const reserve = seed => reserved.add(Math.imul(seed-zero,inverse)>>>0);
  for(const id of bosses){
    for(let i=0;i<1024;i++) reserve((id*5+1)*1024+12000000+i);
    for(let i=0;i<100;i++) reserve(eliteFinalSeed(id,1,i));
  }
  const ranges = {history:[0,60000000],capture:[60000000,380000000],probe:[380000000,430000000],elite1:[430000000,480000000]};
  return (phase,n,count) => {
    const [lo,hi] = ranges[phase];
    const blocked = new Set([...reserved].map(x=>Math.floor((x-base-lo)/n)));
    let slot=0;
    return Array.from({length:count},()=>{
      while(blocked.has(slot)) slot++;
      const start=base+lo+n*slot++;
      assert(start+n<=base+hi && start+n<=2**32,'Seed range exhausted');
      return start;
    });
  };
}

// Only raw integer sums travel across worker boundaries. Do not average
// rounded batch means or keep the luckier of two identical configurations.
export async function measurePart({spec,row:{ids,monBuilds},start,n}) {
  const {results,request}=await replayZoneTrials(spec,1,ids,monBuilds,seeds(start,n));
  assert.equal(results.length,n);
  assert.equal(!!request.mcap,!!spec.mcap,'mcap mismatch');
  const sum=key=>results.reduce((acc,r)=>acc+Number(r[key]),0);
  const part={start,n,wins:sum('cleared'),turns:sum('totalTurns'),steps:sum('steps'),ko:sum('ko'),bossHp:results[0].bossHp};
  assert(Object.values(part).every(Number.isFinite));
  return part;
}

if(workerData?.raidSamples) {
  parentPort.on('message',async ({repeatTask:t})=>{
    if(!t?.raidSamples) return;
    try {
      parentPort.postMessage({part:await measurePart(t)});
    } catch(e) { parentPort.postMessage({error:e.stack}); }
  });
}

// Leave 2 GiB free after budgeting 512 MiB for each additional engine.
export function workerBudget(limit,freeMiB=os.freemem()/2**20,cpus=os.availableParallelism()) {
  return Math.max(0,Math.min(limit,Math.max(1,cpus-4),Math.floor((freeMiB-2048)/512)));
}

export function samplePool(limit) {
  const count=workerBudget(limit);
  if(!count){
    console.log('sample workers 0; sequential replay on the existing engine');
    return {async run(tasks){
      const parts=[];
      for(const t of tasks)parts.push(await measurePart(t));
      return parts;
    },async close(){}};
  }
  const workers=Array.from({length:count},()=>new Worker(new URL(import.meta.url),{execArgv:[],workerData:{raidSamples:true}}));
  const failures = new Map();
  for(const w of workers) w.on('error',e=>failures.set(w,e));
  async function run(tasks){
    const parts=[];
    let next=0;
    await Promise.all(workers.map(async w=>{
      while(next<tasks.length){
        if(failures.has(w)) throw failures.get(w);
        const i=next++;
        parts[i]=await new Promise((resolve,reject)=>{
          function onError(e){ w.off('message',onMessage); reject(e); }
          function onMessage(msg){ w.off('error',onError); if(msg.error)reject(Error(msg.error));else resolve(msg.part); }
          w.once('message',onMessage); w.once('error',onError);
          w.postMessage({repeatTask:{search:true,raidSamples:true,...tasks[i]}});
        });
      }
    }));
    return parts;
  }
  console.log('sample workers',count);
  return {run,close:()=>Promise.all(workers.map(w=>w.terminate()))};
}

export function combine(ctx,row,start,parts) {
  const total={n:0,wins:0,turns:0,ko:0,steps:0};
  for(const part of parts){
    assert.equal(part.start,start+total.n);
    assert.equal(part.bossHp,parts[0].bossHp);
    for(const k of Object.keys(total)) total[k]+=part[k];
  }
  const {n,wins}=total;
  const avg=field=>+(total[field]/n).toFixed(2);
  const entry=finalizeEntry(row.ids,ctx.metasFor(row.ids),row.monBuilds,{wins,winRate:100*wins/n,
    avgTurns:avg('turns'),avgKo:avg('ko'),avgSteps:avg('steps'),bossHp:parts[0].bossHp});
  assert.equal(signature(entry),signature(row));
  return {...entry,evidence:{start,n,wins,ci95:wilson(wins,n)}};
}

// Old extension files are atomic batches. Only read them; the old 78–82%
// interval identifies the owner of each chunk, never a new sampling request.
export function archivedExtensions(record,key,group,initial){
  const extra=new Map();
  if(!record)return extra;
  assert.equal(record.key,key);
  let cursor=0;
  for(const {j,start} of group){
    const wins=initial.get(j).reduce((v,p)=>v+p.wins,0);
    if(!near(wins))continue;
    const block=record.parts.slice(cursor,cursor+60);
    assert.equal(block.length,60);
    assert(block.every((p,i)=>p.start===start+10000+i*500&&p.n===500));
    extra.set(j,block);
    cursor+=60;
  }
  assert.equal(cursor,record.parts.length);
  return extra;
}

export async function sample({dir,ctx,spec,legal,pool,allocate,onBatch},phase,rows,n) {
  const foeId=spec.foeId, holdout=n===10000;
  assert.equal(n,['history','capture'].includes(phase)?10000:100);
  assert.equal(!!spec.mcap,phase!=='elite1');
  assert.equal(spec.elite,1);
  assert.equal(new Set(rows.map(signature)).size,rows.length);
  for(const row of rows) assert(legal(row.ids,row.monBuilds),`Illegal ${phase}: ${signature(row)}`);
  // Preserve the historical stride for plan digests, not the number of trials.
  const starts=allocate(phase,holdout?40000:n,rows.length);
  const plan={build,version,foeId,spec,phase,n,starts,rows:rows.map(config)};
  const key=digest(plan);
  const file=name=>path.join(dir,phase+'-'+name+'.json');
  save(file('plan'),{key,...plan});
  const result=[];
  const size=holdout?6:100;
  for(let offset=0;offset<rows.length;offset+=size){
    const group=rows.slice(offset,offset+size).map((row,j)=>({row:config(row),start:starts[offset+j],j}));
    const dest=file(`${offset}-initial`);
    const chunk=Math.min(500,n),perRow=n/chunk;
    const fresh=!fs.existsSync(dest);
    if(fresh){
      const tasks=group.flatMap(({row,start})=>Array.from({length:perRow},(_,i)=>({spec,row,start:start+i*chunk,n:chunk})));
      const parts=await pool.run(tasks);
      save(dest,{key,parts});
    }
    const {key:previous,parts}=read(dest);
    assert.equal(key,previous);
    assert.equal(parts.length,group.length*perRow);
    const initial=new Map(group.map(({start,j})=>{
      const block=parts.slice(j*perRow,(j+1)*perRow);
      assert.equal(block[0].start,start);
      assert(block.every(p=>p.n===chunk));
      return [j,block];
    }));
    const wins=i=>initial.get(i).reduce((v,p)=>v+p.wins,0);
    const archive=file(`${offset}-extra`);
    const extra=archivedExtensions(holdout&&fs.existsSync(archive)?read(archive):null,key,group,initial);
    for(const {row,start,j} of group){
      const entry=combine(ctx,row,start,initial.get(j).concat(extra.get(j)??[]));
      if(extra.has(j)) entry.evidence.initialWins=wins(j);
      assert.equal(entry.evidence.n,extra.has(j)?40000:n);
      result.push(entry);
    }
    if(holdout)console.log(new Date().toISOString(),foeId,phase,result.length,'/',rows.length,fresh?'measured':'resumed','archived extensions',extra.size);
    if(fresh)onBatch?.();
  }
  save(file('samples'),{key,foeId,build,phase,rows:result});
  return result;
}
