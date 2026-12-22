import {simulateBatch} from '../winRate.mjs';

// One synchronous block per message. The owner can terminate even while
// this thread is busy. No Box, user identifiers or errors go to logs.
self.onmessage=({data})=>{
  const {jobId,revision,block,input}=data;
  try{
    let last=performance.now();
    const result=simulateBatch(input,partial=>{
      const now=performance.now();
      if(now-last<100)return;
      last=now;
      self.postMessage({jobId,revision,block,partial});
    });
    self.postMessage({jobId,revision,block,result});
  }catch(error){
    self.postMessage({jobId,revision,block,error:error instanceof RangeError?'INVALID_SAMPLE':'COMPUTE_FAILED'});
  }
};
