import {Worker} from 'node:worker_threads';
import {once} from 'node:events';
import {pathToFileURL} from 'node:url';
import {pickBox} from '../docs/.vitepress/theme/utils/box.mjs';
import {createEliteSolver} from '../docs/.vitepress/theme/utils/eliteBox.mjs';

// Synthetic import, with no supplied order or candidate list.
export function example({tier=1,autoSwitch=true}={}){
  const mons=[625,553,589,72141,462,430,623,461,212].map((id,i)=>{
    const special=id===462;
    return {id,level:i===1?96:100,rank:i===7?2:3,shiny:true,
      taste:{up:{[special?'spa':'atk']:i===1?12.5:25},h:special?'atk':'spa'},
      ban:id===589?['megahorn']:[]};
  });
  const dex=Object.fromEntries(mons.map(m=>[m.id,{shiny:true}]));
  const under={slots:[{mons:[150,130,149].map(id=>({id,level:100}))}]};
  return {box:pickBox({mons,dex,under,autoSwitch}),revision:21,target:{id:150,tier},
    context:{unlocked:true,eliteBest:tier-1},quality:'quick',night:false};
}

// Only adapt the B1 production worker's transport in Node.
export function nodeSolver(){
  const exits=[];
  const url=new URL('../docs/.vitepress/theme/utils/boxTeam/compute.worker.mjs',import.meta.url);
  function workerFactory(){
    const thread=new Worker(`
      const {parentPort}=require('node:worker_threads');
      globalThis.self={postMessage:data=>parentPort.postMessage(data)};
      import(`+JSON.stringify(url.href)+`).then(()=>parentPort.on('message',data=>self.onmessage({data})));`,
      {eval:true,execArgv:[]});
    exits.push(once(thread,'exit'));
    const api={postMessage:data=>thread.postMessage(data),terminate:()=>thread.terminate()};
    thread.on('message',data=>api.onmessage({data}));
    thread.on('error',error=>api.onerror(error));
    return api;
  }
  const solver=createEliteSolver({workerFactory});
  return {...solver,async close(){solver.dispose();await Promise.all(exits);return exits.length}};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const solver=nodeSolver();
  try{
    const result=await solver.start(example()).result;
    const {gate,pilot,coverage,plans,verification}=result;
    console.log(JSON.stringify({gate,pilot,coverage,verification,plan:plans[0]},null,2));
  }finally{await solver.close()}
}
