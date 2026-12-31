import {checkedCombat} from '../ugBoxCombat.mjs';
import {undergroundClock} from '../winFloors.mjs';
import {simulateBatch} from '../winRate.mjs';
import {boxMatchups} from '../undergroundBoxMatchups.mjs';

// Each physical worker (or local slot) has its own lifetime. Retain at most
// one formation and never carry a table across jobs, imports or modes.
export function createBlockComputer(){
  let job,revision,formation;
  return (data,send)=>{
    if(data.input.mode!=='underground')formation=undefined;
    else if(!formation||job!==data.jobId||revision!==data.revision){
      job=data.jobId;revision=data.revision;formation=boxMatchups();
    }
    computeBlock(data,send,formation);
  };
}

// One synchronous block per message. The owner can terminate even while
// this thread is busy. No Box, user identifiers or errors go to logs.
export function computeBlock(data,send,formation){
  const {jobId,revision,block,input}=data;
  try{
    let last=performance.now();
    const timed=input.mode==='underground'&&input.boxClock;
    const result=simulateBatch(timed?{...input,perSeed:true,underTiming:true}:input,partial=>{
      const now=performance.now();
      if(now-last<100)return;
      last=now;
      send({jobId,revision,block,partial});
    },formation,input.mode==='underground'?checkedCombat():undefined);
    if(timed){
      // Send only the joint (duration, terminal floor) observations. Last
      // cleared floor is 0..1000, so radix 1024 is lossless without bit ops.
      result.clock=result.trials.map(t=>undergroundClock(input.fromFloor,t).ms*1024+t.stage);
      delete result.trials;
    }
    send({jobId,revision,block,result});
  }catch(error){
    send({jobId,revision,block,error:error instanceof RangeError?'INVALID_SAMPLE':'COMPUTE_FAILED'});
  }
}
