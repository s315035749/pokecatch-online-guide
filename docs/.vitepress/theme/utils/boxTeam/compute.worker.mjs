import {simulateBatch} from '../winRate.mjs';

// One synchronous block per message. The owner can terminate even while
// this thread is busy. No Box, user identifiers or errors go to logs.
self.onmessage=({data})=>{
  const {jobId,revision,block,input}=data;
  try{
    self.postMessage({jobId,revision,block,result:simulateBatch(input)});
  }catch(error){
    self.postMessage({jobId,revision,block,error:error instanceof RangeError?'INVALID_SAMPLE':'COMPUTE_FAILED'});
  }
};
