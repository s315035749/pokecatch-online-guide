import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath,pathToFileURL} from 'node:url';

const serial=fileURLToPath(new URL('../../capture-union-0247/serial/',import.meta.url));
const read=f=>JSON.parse(fs.readFileSync(path.join(serial,f+'.json'),'utf8'));
const now=()=>new Date().toISOString();
const done=new Set(['computed','computed-with-blocked-encounters']);
function save(name,data){
  const dest=path.join(serial,name+'.json'),tmp=dest+'.'+process.pid+'.part';
  fs.writeFileSync(tmp,JSON.stringify(data),{flag:'wx'});
  fs.renameSync(tmp,dest);
}
export function ready(parent,status,owner){
  assert.equal(status.pid,parent.pid,'Scheduler changed');
  assert.equal(status.started,parent.started,'Scheduler start time changed');
  assert.equal(status.revisions.solver,parent.revisions.solver);
  assert.equal(status.revisions.history,parent.revisions.history);
  if(owner)assert.equal(owner.pid,parent.pid,'Different lock owner');
  if(status.state==='running'){
    assert(owner,'Parent stopped without a final status');
    return false;
  }
  assert(done.has(status.state),'Parent did not finish: '+status.state);
  assert.deepEqual(status.finished.map(r=>r.name),['history','capture','kyogre','rotation']);
  return !owner;
}
function afterRelease(parent){
  return new Promise((resolve,reject)=>{
    const watcher=fs.watch(serial,(event,name)=>{
      if(!name||name==='active.json'||name==='status.json')check();
    });
    const fail=e=>{watcher.close();reject(e)};
    watcher.once('error',fail);
    function check(){
      try{
        let owner;
        try{owner=read('active')}catch(e){if(e.code!=='ENOENT')throw e}
        if(ready(parent,read('status'),owner)){watcher.close();resolve();}
      }catch(e){fail(e)}
    }
    check();
  });
}
export function combineReport(base,duels){
  const keys=Object.keys(duels.verified);
  assert.equal(keys.length,8);
  assert.equal(Object.keys(duels.branches).length,16);
  assert.equal(Object.values(duels.history).reduce((n,r)=>n+r.tested,0),45);
  assert.equal(Object.values(duels.history).reduce((n,r)=>n+r.battles,0),4500);
  const untested=new Set(base.blocked.map(b=>b.key));
  assert.equal(base.verified,base.results.length);
  for(const key of keys){
    assert(key.startsWith('normal-')&&untested.has(key)&&duels.verified[key].key===key,'Unexpected replacement: '+key);
    assert(duels.history[key]&&duels.branches[key+'-regular']&&duels.branches[key+'-preferred']);
  }
  const blocked=base.blocked.filter(r=>!keys.includes(r.key));
  const results=[...base.results,...Object.values(duels.verified)];
  const ids=new Set([...results,...blocked].map(r=>r.key));
  assert.equal(ids.size,138);assert.equal(results.length+blocked.length,138);
  return {scope:'offline-combat-only',revision:duels.revision,mode:duels.mode,history:base.history,verified:results.length,partial:blocked.length>0,blocked,results};
}
async function enqueue(){
  const parent=read('status');
  assert.equal(process.argv[2],'--after='+parent.pid);
  assert.equal(parent.capacity,14);
  const marker=path.join(serial,'roam-duel-pending.json');
  const ticket={parent:parent.pid,started:parent.started,pid:process.pid,queued:now(),capacity:14,history:45,branches:16};
  fs.writeFileSync(marker,JSON.stringify(ticket),{flag:'wx'});
  const report=(state,extra={})=>{
    const item={...ticket,state,updated:now(),...extra};
    save('roam-duel-queue',item);console.log(JSON.stringify(item));
  };
  try{
    const release=afterRelease(parent);
    report('queued');await release;
    report('starting');
    const {run}=await import('./solve-roam-duels.mjs');
    const duels=await run();
    const base=read('capture-audit');assert.equal(base.history,parent.revisions.history);
    const result=combineReport(base,duels);
    save('capture-duel-audit',result);
    report('computed',{revision:duels.revision,verified:result.verified,blocked:result.blocked.map(r=>r.key)});
  }catch(e){report('failed',{reason:e.message});throw e}
  finally{if(read('roam-duel-pending').pid===process.pid)fs.unlinkSync(marker)}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await enqueue();
