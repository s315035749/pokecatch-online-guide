import {createRenderer,ref} from 'vue';
import test from 'node:test';
import assert from 'node:assert/strict';
import {sample} from './box-team-fixtures.mjs';
import {useBoxTeam} from '../docs/.vitepress/theme/utils/boxTeam/useBoxTeam.js';

test('reactive changes and component unmount invalidate a request without automatic generation',async()=>{
  const request=ref(null),threads=[];
  const workerFactory=()=>{
    const worker={postMessage(){},terminate(){this.stopped=true;}};
    threads.push(worker);
    return worker;
  };
  const renderer=createRenderer({createComment:()=>({}),insert(){},remove(){},parentNode(){},nextSibling(){}});
  let bindings;
  const app=renderer.createApp({setup(){
    bindings=useBoxTeam(request,{workerFactory});
    return ()=>null;
  }});
  app.mount({});
  request.value=sample('elite');
  assert.equal(threads.length,0);
  for(const action of ['target','revision','public','unmount']){
    const result=bindings.generate();
    if(action==='target')request.value.target.id=151;
    if(action==='revision')request.value.revision++;
    if(action==='public')request.value=null;
    if(action==='unmount')app.unmount();
    assert.ok(threads.at(-1).stopped);
    assert.equal((await result).status,'cancelled');
    assert.equal(bindings.result.value,null);
    request.value=sample('elite');
  }
  assert.equal(threads.length,4);
});
