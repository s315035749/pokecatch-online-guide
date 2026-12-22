import {Worker} from 'node:worker_threads';
import {pathToFileURL} from 'node:url';
import {createUndergroundSolver} from '../docs/.vitepress/theme/utils/undergroundBoxSolver.mjs';
import db from '../docs/.vitepress/data/win-rules.json' with {type:'json'};

// The production scheduler speaks Web Worker messages. Only bridge the
// transport for the CLI, including cancellation of a running sample block.
export function nodeSolver(){
  const url=new URL('../docs/.vitepress/theme/utils/boxTeam/compute.worker.mjs',import.meta.url).href;
  const exits=[];
  const solver=createUndergroundSolver({workerFactory(){
    const worker=new Worker(`
      const {parentPort}=require('node:worker_threads');
      globalThis.self={postMessage:m=>parentPort.postMessage(m)};
      import(${JSON.stringify(url)}).then(()=>parentPort.on('message',data=>self.onmessage({data})));
    `,{eval:true,execArgv:[]});
    exits.push(new Promise(resolve=>worker.once('exit',resolve)));
    const api={postMessage:m=>worker.postMessage(m),terminate:()=>worker.terminate()};
    worker.on('error',err=>api.onerror(err));
    worker.on('message',data=>api.onmessage({data}));
    return api;
  }});
  return {...solver,async close(){solver.dispose();await Promise.all(exits);return exits.length;}};
}
export function example(size=24,slots=2){
  const species=Object.keys(db.stats).map(Number).filter(id=>id<650&&db.stats[id].learn.length>0);
  const mons=Array.from({length:size},(_,i)=>{
    const id=species[(19+i*67)%species.length];
    return {id,shiny:i%5===0,level:55+(13*i)%46,rank:i%4,source:'box',
      away:false,up:i%3===1?{atk:12}:{},h:i%3===1?'spa':'',ban:[]};
  });
  return {box:{format:'pc-box-1',mons,shinyDex:mons.filter(m=>m.shiny).map(m=>m.id),
    autoSwitch:false,linkTo:null,underground:{extra:slots-1,slots,best:79}},
    revision:12,context:{unlocked:true},target:{themes:['flooded','volcanic','dark','ancient'].slice(0,slots)},
    quality:'quick',windowMinutes:900};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const solver=nodeSolver();
  try{
    const q=example(Number(process.argv[2]??24),Number(process.argv[3]??2));
    q.quality=process.argv[4]??'quick';
    const report=await solver.start(q).result;
    console.log(JSON.stringify(report,null,2));
  }finally{await solver.close();}
}
