import {waveCandidates,guestPool,guestOptions} from './ugSeedPlanner.mjs';
import {searchSeedWave} from './ugSeedSearch.mjs';
import {predictSeedTrip} from './ugSeedEngine.mjs';
import {seedLoanCycle} from './ugSeedLoanCycle.mjs';
import {forecast} from './ugSeedRange.mjs';

function solve(data,onProgress,predict){
  const pool=guestPool(data);
  const trips=waveCandidates(data,pool);
  return searchSeedWave({...data,trips,predict,
    guestOptions:pool.length?group=>guestOptions(data,pool,group):undefined,
    onProgress,cancelled:()=>false});
}

export function seedHandler(post,predict){
  const progress=value=>post({progress:value});
  const plan=(input,report)=>solve(input,report,predict);
  return async({data})=>{
    try{
      let result;
      if(data.forecastState)result=await forecast(data,data.forecastState,plan,progress);
      else if(data.loanCycle)result=await seedLoanCycle(data,{predict,onProgress:progress});
      else result=await plan(data,progress);
      post({result});
    }catch(error){
      post({error:error.message||'SEED_WORKER_FAILED'});
    }
  };
}

self.onmessage=seedHandler(message=>self.postMessage(message),predictSeedTrip);
