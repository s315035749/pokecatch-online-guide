// One calculation owns its worker. Stop synchronous combat immediately on
// cancellation. The finite seed rows stay out of ordinary result caches.
export function runSeedWave({signal,onProgress,box,seed,...options}){
  if(signal?.aborted)return Promise.reject(new DOMException('Aborted','AbortError'));
  const {undergroundSeed,...stock}=box;
  const payload=JSON.parse(JSON.stringify({...options,box:stock,seed}));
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
