import {computed,hasInjectionContext,inject,onScopeDispose,ref,shallowRef,watch} from 'vue';
import {canCycle} from './undergroundLoanSwap.mjs';

// This lifetime belongs to the visible result, not to the recommendation
// request. Neither selecting a guest nor changing N invalidates the day graph.
export function useUndergroundLoanCycle(props,visible,selected,now){
  const options=shallowRef({}),indices=ref({}),phase=ref(''),percent=ref(0),retry=ref(0);
  const adapter=hasInjectionContext()?inject('undergroundLoanCycle',null):null;
  let cycle,serial=0;
  function cancel(){
    serial++;
    cycle?.cancel();
    phase.value='cancelled';
  }
  function reset(){
    serial++;
    cycle?.dispose();
    cycle=undefined;
    options.value={};
    indices.value={};
    phase.value='';
  }
  onScopeDispose(reset);
  watch([()=>props.box,()=>props.revision,()=>props.report],reset,{flush:'sync'});
  watch([visible,selected,()=>props.borrowTier,()=>props.night,()=>props.loanCount,()=>props.workerLimit,retry],
    async ([trips,,tier,night,count,workerLimit])=>{
      const token=++serial;
      cycle?.cancel();
      options.value={};
      indices.value={};
      phase.value='';
      if(![1,3,5,10].includes(count)||tier===undefined||!trips.some(t=>canCycle(t)&&t.borrowTier===tier))return;
      phase.value='pending';
      percent.value=0;
      try{
        const factory=adapter??(await import('./undergroundLoanCycle.mjs')).createLoanCycle;
        if(serial!==token)return;
        cycle??=factory();
        const rows=await cycle.prepare({report:props.report,box:props.box,
          trips,count,night,tier,workerLimit,paired:!!props.report.dynamic,
          now:props.report.dynamic?now.value:trips[0].start,
          progress:({done,total})=>{if(serial===token)percent.value=Math.floor(100*done/total);}});
        if(serial!==token)return;
        options.value=rows;
        phase.value='ready';
      }catch(error){
        if(serial!==token)return;
        cycle?.dispose();
        cycle=undefined;
        phase.value='failed';
        console.error(error);
      }
    },{immediate:true});
  function size(t){
    return t.loan&&!t.protected&&!t.conditional&&visible.value.some(v=>v.slot===t.slot&&v.theme===t.theme&&v.wave===t.wave)?
      (options.value[t.slot]?.length??1)-1:0;
  }
  function advance(t){
    indices.value[t.slot]=((indices.value[t.slot]??0)+1)%(size(t)+1);
  }
  function resolve(t){
    // Do not let completion of an optional batch select a different team.
    const index=indices.value[t.slot];
    return index?options.value[t.slot][index]:t;
  }
  const changed=computed(()=>visible.value.some(t=>resolve(t).swap));
  return {phase,percent,indices,changed,cancel,retry:()=>retry.value++,advance,resolve,size};
}
