import {towerExecutor} from './towerPriority.mjs';

let execute,last=0;
self.onmessage=({data:{input,task,id}})=>{
  if(input)execute=towerExecutor(input);
  const value=execute(task,done=>{
    const now=performance.now();
    if(now-last>=100){last=now;self.postMessage({id,done});}
  });
  self.postMessage({id,value});
};
