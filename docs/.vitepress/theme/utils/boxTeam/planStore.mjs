// Only completed reports go to IndexedDB. Keep solver batches and Box data out.
const storeName='reports';
export const limit=3;
export function openPlans(factory){
  return new Promise((resolve,reject)=>{
    const request=factory.open('pokecatch-guide:box-plans',1);
    request.onupgradeneeded=()=>request.result.createObjectStore(storeName);
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      db.onversionchange=()=>db.close();
      resolve(db);
    };
  });
}

// Each mode has one bounded list. Reading and replacing it in the same
// transaction preserves results completed concurrently in different tabs.
export function plans(db,mode,change){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(storeName,change||!mode?'readwrite':'readonly');
    const store=tx.objectStore(storeName);
    let result;
    tx.oncomplete=()=>resolve(result);
    tx.onabort=()=>reject(tx.error);
    if(!mode){store.clear();return;}
    const request=store.get(mode);
    request.onsuccess=()=>{
      result=request.result;
      if(change){
        const {scope,key,report}=change;
        const old=result?.scope===scope?result.entries:[];
        const entries=old.filter(e=>e.key!==key).slice(1-limit);
        entries.push({key,report});
        store.put({scope,entries},mode);
      }
    };
  });
}
