import {simulateBatch} from '../winRate.mjs';
import {undergroundMatchups} from '../winCombat.mjs';

// Each physical worker (or local slot) has its own lifetime. Retain at most
// one formation and never carry a table across jobs, imports or modes.
export function createBlockComputer(){
  let job,revision,formation;
  return (data,send)=>{
    if(data.input.mode!=='underground')formation=undefined;
    else if(!formation||job!==data.jobId||revision!==data.revision){
      job=data.jobId;revision=data.revision;formation=undergroundMatchups();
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
    const result=simulateBatch(input,partial=>{
      const now=performance.now();
      if(now-last<100)return;
      last=now;
      send({jobId,revision,block,partial});
    },formation);
    send({jobId,revision,block,result});
  }catch(error){
    send({jobId,revision,block,error:error instanceof RangeError?'INVALID_SAMPLE':'COMPUTE_FAILED'});
  }
}
