// Node adapter for the same B1 worker used by the browser. No game or save.
import {Worker} from 'node:worker_threads';
import {pathToFileURL} from 'node:url';
import {createBlocSolver,blocCalendar} from '../docs/.vitepress/theme/utils/blocBox.mjs';
import {pickBox} from '../docs/.vitepress/theme/utils/box.mjs';

export function nodeSolver(events){
  const url=new URL('../docs/.vitepress/theme/utils/boxTeam/compute.worker.mjs',import.meta.url).href;
  const exits=[];
  function workerFactory(){
    const worker=new Worker(`
      const {parentPort}=require('node:worker_threads');
      globalThis.self={postMessage:m=>parentPort.postMessage(m)};
      import(${JSON.stringify(url)}).then(()=>parentPort.on('message',data=>self.onmessage({data})));
    `,{eval:true,execArgv:[]});
    const api={postMessage:data=>worker.postMessage(data),terminate:()=>worker.terminate()};
    worker.on('message',data=>api.onmessage({data}));
    worker.on('error',e=>api.onerror(e));
    exits.push(new Promise(resolve=>worker.once('exit',resolve)));
    return api;
  }
  const solver=createBlocSolver({workerFactory,events});
  return {...solver,async close(){solver.dispose();await Promise.all(exits);return exits.length;}};
}

export function example(date='2026-12-20',quality='quick'){
  const ids=[471,430,130,553,149,103,31,655,142,392,6,289,373,567,257,609];
  const levels=[95,95,98,94,96,96,96,95,96,95,96,94,94,94,94,94];
  const mons=ids.map((id,i)=>({id,level:levels[i]}));
  return {revision:12,box:pickBox({mons}),target:blocCalendar(date),context:{unlocked:true},quality};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const solver=nodeSolver();
  try{
    const request=example(process.argv[2],process.argv[3]);
    const result=await solver.start(request).result;
    if(result.status!=='complete')throw new Error(result.reason);
    const {target,scout,final,ms,recommended:{team,changes,selected}}=result;
    console.log(JSON.stringify({target,order:team.map(m=>[m.key,m.id,m.level]),changes,selected,scout,final,ms},null,2));
  }finally{await solver.close();}
}
