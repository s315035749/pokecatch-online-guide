import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {root,digest,read,verify,taskFor} from './solve-capture-union.mjs';
import {readHistory} from './replay-capture-history.mjs';
export const serialDir=path.join(root,'serial');
export function store(file,data,replace=false){
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const tmp=file+'.'+process.pid+'.part';
  fs.writeFileSync(tmp,JSON.stringify(data),{flag:'wx'});
  if(replace)fs.renameSync(tmp,file);
  else{try{fs.linkSync(tmp,file)}finally{fs.unlinkSync(tmp)}}
}
export function historyTask(job,h){
  const {firstSeed,keys}=h.manifest.inputs[job.key];
  const rows=h.candidates.get(job.key).map(({ids,builds},i)=>({ids,builds,key:keys[i]}));
  return {kind:'history',spec:job.spec,firstSeed,rows};
}
// A partial checkpoint is not a completion proof. Recheck both the record and
// its membership before using it for an independent union audit.
export function partialHistory(job,h,checkpoint){
  assert.equal(checkpoint.revision,h.revision);
  const record=read(path.join(h.dir,job.key+'.json'));
  assert.equal(checkpoint.hashes[job.key],record.hash,job.key+' missing checkpoint');
  return readHistory(job,h,record);
}
export async function runHistory(pool,h,progress,unavailable=[]){
  const blocked=[];
  const locked=new Map(unavailable.map(b=>[b.key,b]));
  assert.equal(digest(read(path.join(h.dir,'plan.json'))),h.revision);
  const file=job=>path.join(h.dir,job.key+'.json');
  const totals={},planned={normal:0,shiny:0},hashes={},pending=[];
  const summary=()=>({revision:h.revision,planned,completed:Object.keys(hashes).length,
    hashes:Object.fromEntries(h.jobs.filter(j=>hashes[j.key]).map(j=>[j.key,hashes[j.key]])),totals});
  const accept=(job,record)=>{
    const v=readHistory(job,h,record);
    const t=totals[job.mode]??={tested:0,battles:0,qualified:0,teams:0};
    t.tested+=v.testedBuilds;t.battles+=v.searchBattles;t.qualified+=v.qualifiedArchive.length;
    t.teams+=new Set(v.qualifiedArchive.map(x=>x.ids.slice().sort((a,b)=>a-b).join(','))).size;
    hashes[job.key]=record.hash;
  };
  for(const job of h.jobs){
    planned[job.mode]+=h.candidates.get(job.key).length;
    const count=h.candidates.get(job.key).length;
    if(locked.has(job.key)&&count){
      assert(job.spec.kind==='roam'&&job.mode==='normal');
      blocked.push({...locked.get(job.key),count});
    }else if(fs.existsSync(file(job)))accept(job,read(file(job)));else pending.push(job);
  }
  const report=()=>{
    const s=summary();store(path.join(h.dir,'progress.json'),s,true);
    progress({completed:s.completed,total:h.jobs.length,planned,totals,blocked});
  };
  const work=pending.sort((a,b)=>h.candidates.get(b.key).length-h.candidates.get(a.key).length).map(async job=>{
    const message=historyTask(job,h);
    const finals=message.rows.length?await pool.submit(message):[];
    const body={key:job.key,revision:h.revision,source:'history',firstSeed:message.firstSeed,finals};
    const record={...body,hash:digest(body)};
    readHistory(job,h,record);store(file(job),record);accept(job,read(file(job)));report();
  });
  report();
  const results=await Promise.allSettled(work);
  for(const r of results)if(r.status==='rejected')throw r.reason;
  const s=summary();assert.equal(s.completed+blocked.length,h.jobs.length);
  if(blocked.length){
    const held=blocked.reduce((v,x)=>v+x.count,0);
    assert.equal(s.totals.normal.tested+held,s.planned.normal);
    assert.equal(s.totals.shiny.tested,s.planned.shiny);
    return {...s,blocked};
  }
  for(const m of ['normal','shiny'])assert.equal(s.totals[m].tested,s.planned[m]);
  const target=path.join(h.dir,'complete.json');
  if(fs.existsSync(target))assert.deepEqual(read(target),s);else store(target,s);
  return s;
}

// Preserve original receipts under their actual worker revision. The extension
// directory is the only destination for new ordinary/shiny search results.
export function continuation(current,primary){
  const dir=path.join(root,'continuation',current.revision);
  const manifest={parent:primary.revision,revision:current.revision,plan:current.manifest};
  const file=(key,source,base)=>path.join(base,key+'-'+source+'.json');
  function existing(job,source){
    const original=file(job.key,source,root),added=file(job.key,source,dir);
    const old=fs.existsSync(original),fresh=fs.existsSync(added);
    assert(!(old&&fresh),'Ambiguous source '+job.key+' '+source);
    if(!old&&!fresh)return;
    const rec=read(old?original:added);
    assert.equal(rec.revision,old?primary.revision:current.revision);
    assert.equal(rec.key,job.key);assert.equal(rec.source,source);
    assert.equal(rec.hash,digest(rec.bucket));
    verify(job,source,rec.bucket,current.core);
    return rec;
  }
  const sources=['regular','preferred'];
  function branches(job,proof){
    return Object.fromEntries(sources.map(source=>{
      const rec=existing(job,source);assert(rec,job.key+' missing '+source);
      if(proof)assert.deepEqual(proof.receipts[job.key+'-'+source],{revision:rec.revision,hash:rec.hash});
      return [source,rec.bucket];
    }));
  }
  function open(jobs){
    const target=path.join(dir,'plan.json');
    if(!fs.existsSync(target))store(target,manifest);
    assert.equal(digest(read(target)),digest(manifest));
    const pending=[],receipts={};
    for(const job of jobs)for(const source of sources){
      const rec=existing(job,source);
      if(rec)receipts[job.key+'-'+source]={revision:rec.revision,hash:rec.hash};
      else pending.push({job,source});
    }
    return {pending,receipts};
  }
  async function compute(pool,job,source,receipts){
    const task=taskFor(job,source,current.core);
    const result=await pool.submit({kind:'search',task});
    assert.equal(result.foeId,job.spec.foeId);assert.equal(result.id,task.id);
    const {bucket}=result;verify(job,source,bucket,current.core);
    const rec={key:job.key,source,revision:current.revision,hash:digest(bucket),bucket};
    store(file(job.key,source,dir),rec);
    const saved=existing(job,source);
    receipts[job.key+'-'+source]={revision:saved.revision,hash:saved.hash};
  }
  const complete=path.join(dir,'complete.json');
  function proof(jobs){
    const result=read(complete);
    assert.equal(digest(read(path.join(dir,'plan.json'))),digest(manifest));
    assert.equal(result.revision,current.revision);assert.equal(result.parent,primary.revision);
    assert.deepEqual(result.keys,jobs.map(j=>j.key));
    assert.equal(Object.keys(result.receipts).length,2*jobs.length);
    assert.equal(result.hash,digest(result.receipts));
    return result;
  }
  function seal(jobs,receipts){
    const ordered=Object.fromEntries(Object.entries(receipts).sort(([a],[b])=>a.localeCompare(b)));
    const record={revision:current.revision,parent:primary.revision,keys:jobs.map(j=>j.key),receipts:ordered,hash:digest(ordered)};
    if(!fs.existsSync(complete))store(complete,record);
    assert.deepEqual(proof(jobs),record);
    return record;
  }
  return {dir,complete,existing,open,compute,branches,proof,seal};
}
