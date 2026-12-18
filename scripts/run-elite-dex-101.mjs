import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {inventory,store} from './solve-elite-dex-101.mjs';
import {review} from './review-elite-dex-101.mjs';

async function execute(stage){
  return new Promise((resolve,reject)=>{
    const worker=spawn(process.execPath,[fileURLToPath(new URL('./solve-elite-dex-101.mjs',import.meta.url)),'--'+stage],{stdio:'inherit'});
    worker.once('error',reject);
    worker.once('exit',(status,signal)=>status===0?resolve():reject(Error(stage+' failed: '+status+' '+signal)));
  });
}
const state=await inventory();
const status=path.join(state.runDir,'pipeline.json');
fs.mkdirSync(state.runDir,{recursive:true});
const stages=['pilot','coverage','all','check'];
const completed=[];
function update(stage,details={}){store(status,{revision:state.revision,summary:state.summary,completed,stage,updated:new Date().toISOString(),...details})}
for(const stage of stages){
  update(stage);
  try {
    console.log('Start',stage,new Date().toISOString());
    await execute(stage);
    assert.equal((await inventory()).revision,state.revision,'Source changed during run');
    const reviewStats=stage==='check'?null:await review(stage);
    completed.push({stage,finished:new Date().toISOString(),reviewStats});
  } catch(err){update(stage,{failed:true,error:String(err)});throw err;}
}
update('complete');
console.log('Verified',state.summary,'in',state.runDir);
