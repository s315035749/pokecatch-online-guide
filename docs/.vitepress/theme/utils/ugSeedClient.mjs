import { poolLimit } from './boxTeam/blockPool.mjs';
import { sampleCount } from './ugSeedRange.mjs';

// Each refresh route is independent. Keep all waves of a route in one
// worker, and merge contiguous slices in sample order, never finish order.
export async function runSeedWave({signal,onProgress,box,seed,workerLimit,...options}){
  if(signal?.aborted)throw new DOMException('Aborted','AbortError');
  const {undergroundSeed,...stock}=box;
  const payload=JSON.parse(JSON.stringify({...options,box:stock,seed}));
  const width=options.forecastState?Math.min(sampleCount,poolLimit(workerLimit)):1;
  if(width===1)return runWorker(payload,signal,onProgress);

  const group=new AbortController();
  const stop=()=>group.abort();
  signal?.addEventListener('abort',stop,{once:true});
  let done=0;
  const report=()=>onProgress?.({done:++done,total:sampleCount});
  const boundary=i=>Math.floor(i*sampleCount/width);
  try{
    const parts=await Promise.all(Array.from({length:width},(_,i)=>{
      const sampleRange={start:boundary(i),end:boundary(i+1)};
      return runWorker({...payload,sampleRange},group.signal,report);
    }));
    return {paths:parts.flatMap(part=>part.paths),calls:parts.reduce((n,part)=>n+part.calls,0)};
  }finally{
    signal?.removeEventListener('abort',stop);
    stop();
  }
}

// Stop synchronous combat immediately on cancellation. The finite seed
// rows stay out of ordinary result caches.
function runWorker(payload,signal,onProgress){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./ugSeed.worker.mjs',import.meta.url),{type:'module'});
    function finish(error,value){
      signal?.removeEventListener('abort',abort);
      worker.terminate();
      if(error)reject(error);
      else resolve(value);
    }
    const abort=()=>finish(new DOMException('Aborted','AbortError'));
    signal?.addEventListener('abort',abort,{once:true});
    worker.onmessage=({data})=>{
      if(data.progress)onProgress?.(data.progress);
      else if(data.error)finish(new Error(data.error));
      else finish(null,data.result);
    };
    worker.onerror=worker.onmessageerror=()=>finish(new Error('SEED_WORKER_FAILED'));
    try{worker.postMessage(payload);}
    catch(error){finish(error);}
  });
}
