// Read completed evidence, not sampled guesses about worker throughput.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {inventory,select} from './solve-elite-dex-101.mjs';
import {read,digest} from './solve-capture-union.mjs';
const {runDir,revision,tasks,summary}=await inventory();
const state=read(path.join(runDir,'pipeline.json'));
assert.equal(state.revision,revision);
const files=new Set(fs.readdirSync(runDir));
const labels={pilot:'试跑',coverage:'逐关抽测',all:'全量降档',check:'证据复核'};
const taskList=new Map(tasks.map(t=>[t.id,t]));
const completed=new Set(), keys=new Set(), squads=new Set();
const phases=Object.keys(labels);
let battles=0,screened=0,finals=0,verified=0,accepted=0;
for(const file of files){
  if(!file.endsWith('.json'))continue;
  const task=taskList.get(file.slice(0,-5));
  if(!task)continue;
  const {result,input,hash,revision:rev}=read(path.join(runDir,file));
  assert.equal(rev,revision);assert.equal(input,digest(task));assert.equal(result.id,task.id);assert.equal(hash,digest(result));
  completed.add(task.id);keys.add(task.job.key);squads.add(task.job.key+'/'+task.compKey);
  battles+=result.stats.battles;screened+=result.stats.screened;finals+=result.stats.finals;verified+=result.stats.confirmed;accepted+=result.rows.length;
}
console.log('精英挑战 v1.0.1 · 关卡 '+summary.encounters+'，含闪光要求 '+summary.active+'，无需降档 '+(summary.encounters-summary.active));
for(const stage of phases){
  const ids=select(tasks,stage),done=state.completed.find(v=>v.stage===stage),report=done?.reviewStats;
  const current=state.stage===stage;
  const status=done?'完成':current?(state.failed?'失败':'进行中'):'待执行';
  const n=done?ids.length:stage==='check'?null:ids.filter(t=>completed.has(t.id)).length;
  const count=n===null?'':(' · '+n+'/'+ids.length+' 套');
  const detail=report?' · '+report.battles+' 场，'+report.teamsWithOptions+' 队有新档，'+report.teamsWithLowerMinimum+' 队最低成本下降':'';
  console.log(labels[stage]+'：'+status+count+detail);
}
console.log('已保存：'+keys.size+'/'+summary.active+' 关有样本，涉及 '+squads.size+'/'+summary.teams+' 队，'+completed.size+'/'+summary.variants+' 套原配置。');
console.log('去除阶段间重复计数：'+battles+' 场，'+screened+' 次初筛，'+finals+' 次百场复核，'+verified+' 次千场复测，'+accepted+' 个通过的候选（合并同档前）。');
if(state.failed){console.error(state.error);process.exitCode=1;}
