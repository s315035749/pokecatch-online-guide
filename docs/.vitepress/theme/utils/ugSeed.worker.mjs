import {waveCandidates,guestPool,guestOptions} from './ugSeedPlanner.mjs';
import {searchSeedWave} from './ugSeedSearch.mjs';
import {predictSeedTrip} from './ugSeedEngine.mjs';
import {seedLoanCycle} from './ugSeedLoanCycle.mjs';
import {matchesSeed} from './ugSeedRules.mjs';
import {forecast} from './ugSeedRange.mjs';

function solve(data,onProgress,predict){
  const pool=guestPool(data);
  const trips=waveCandidates(data,pool);
  return searchSeedWave({...data,trips,predict,compareStarts:true,
    guestOptions:pool.length?group=>guestOptions(data,pool,group):undefined,
    onProgress,cancelled:()=>false});
}

export function seedHandler(post,predict){
  const progress=value=>post({progress:value});
  const plan=(input,report)=>solve(input,report,predict);
  return async({data})=>{
    try{
      if(!matchesSeed(data.seed))throw new RangeError('SEED_VERSION');
      let result;
      if(data.forecastState)result=await forecast(data,data.forecastState,plan,progress,data.sampleRange);
      else if(data.loanCycle)result=await seedLoanCycle(data,{predict,onProgress:progress});
      else result=await plan(data,progress);
      post({result});
    }catch(error){
      post({error:error.message||'SEED_WORKER_FAILED'});
    }
  };
}

self.onmessage=seedHandler(message=>self.postMessage(message),predictSeedTrip);
