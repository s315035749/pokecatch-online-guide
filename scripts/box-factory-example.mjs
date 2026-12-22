import {Worker} from 'node:worker_threads';
import {pathToFileURL} from 'node:url';
import {pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {createCandyBoxSolver} from '../docs/.vitepress/theme/utils/candyBox.mjs';

// Only the Node example needs a Web Worker adapter. In a browser call
// createCandyBoxSolver() without arguments and keep it for subsequent upgrades.
const workerUrl=new URL('../docs/.vitepress/theme/utils/boxTeam/compute.worker.mjs',import.meta.url);
export function nodeSolver(){
  const threads=new Set();
  const solver=createCandyBoxSolver({workerFactory(){
    const worker=new Worker(`
      const {parentPort}=require('node:worker_threads');
      globalThis.self={postMessage:value=>parentPort.postMessage(value)};
      import(${JSON.stringify(workerUrl.href)}).then(()=>parentPort.on('message',data=>self.onmessage({data})));
    `,{eval:true,execArgv:[]});
    const api={postMessage:data=>worker.postMessage(data),terminate:()=>worker.terminate()};
    worker.on('message',data=>api.onmessage({data}));
    worker.on('error',e=>api.onerror(e));
    const exit=new Promise(resolve=>worker.once('exit',resolve));
    threads.add(exit);
    exit.then(()=>threads.delete(exit));
    return api;
  }});
  return {...solver,async close(){solver.dispose();await Promise.all(threads);}};
}

export function example(date='2026-12-25',autoSwitch=true){
  const mons=[462,254,181,103,149,460,130].map((id,i)=>({
    id,level:[99,98,99,97,100,99,98][i],ban:id===103?['leaf-storm']:[]
  }));
  return {box:pickBox({mons,autoSwitch}),revision:11,mode:'candy',quality:'quick',
    target:{type:'water',date,fromFloor:1},context:{unlocked:true,factoryRunning:false}};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const solver=nodeSolver();
  try{
    const request=example();
    const result=await solver.start(request).result;
    if(result.status!=='complete')throw new Error(result.reason);
    const {work,recommendation:{team,opening,changes,selected}}=result;
    const {n,rare,xl,big,reach}=selected;
    console.dir({work,order:team.map(m=>[m.key,m.id]),opening,changes,n,rare,xl,big,
      through50:reach[50]},{depth:null});
  }finally{await solver.close();}
}
