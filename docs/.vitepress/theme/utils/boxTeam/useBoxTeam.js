import {onBeforeUnmount,shallowRef,toValue,watch} from 'vue';
import {createScheduler} from './scheduler.mjs';

// Pass a computed request (null in public mode). Watching only invalidates;
// calculations begin exclusively through generate().
export function useBoxTeam(request,options){
  const controller=createScheduler(options);
  const result=shallowRef(null),progress=shallowRef(null);
  let job;
  function cancel(){
    job?.cancel();
    job=undefined;
    progress.value=null;
  }
  function reset(){
    cancel();
    result.value=null;
  }
  watch(()=>toValue(request),reset,{deep:true,flush:'sync'});
  onBeforeUnmount(()=>{
    reset();
    controller.dispose();
  });
  async function generate(){
    reset();
    const input=toValue(request);
    if(!input)return;
    const current=controller.start(JSON.parse(JSON.stringify(input)),event=>{progress.value=event;});
    job=current;
    const outcome=await current.result;
    if(job===current){
      job=undefined;
      progress.value=null;
      if(outcome.status!=='cancelled')result.value=outcome;
    }
    return outcome;
  }
  return {generate,cancel,result,progress};
}
