import assert from 'node:assert/strict';
import {handleSolveAndPruneBucket,replayZoneTrials} from './prune-worker.mjs';
assert(process.send,'This worker must be forked by the battle coordinator');
process.on('disconnect',()=>process.exit(0));
async function work(m){
  switch(m.kind){
    case 'ping':return process.pid;
    case 'roam-duel':return (await import('./solve-roam-duels.mjs')).work(m);
    case 'search':return handleSolveAndPruneBucket(m.task);
    case 'history':{
      const {spec,firstSeed,rows}=m;
      const seeds=Array.from({length:100},(_,i)=>firstSeed+i),finals=[];
      for(const {ids,builds,key} of rows){
        const {results}=await replayZoneTrials(spec,spec.elite,ids,builds,seeds);
        finals.push({key,samples:results.map(r=>[+r.cleared,r.totalTurns,r.steps,r.ko,r.bossHp])});
      }
      return finals;
    }
    case 'special':return (await import('./search-raid-repeat.mjs')).search(m.task);
    case 'sample':return (await import('./solve-raid-stages-samples.mjs')).measurePart(m.task);
    default:throw new Error('Unknown work type '+m.kind);
  }
}
process.on('message',async msg=>{
  try{const result=await work(msg);if(process.connected)process.send({result})}
  catch(e){if(process.connected)process.send({error:e.stack})}
});
